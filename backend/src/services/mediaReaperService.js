/**
 * @file Lease-locked background media reaper for expired temp files, stale uploads, retries, and orphans.
 */

const crypto = require("crypto");
const FileAsset = require("../models/FileAsset");
const PendingDeletion = require("../models/PendingDeletion");
const logger = require("../utils/logger");
const storageService = require("./storageService");
const { unlinkAndClearPending } = require("./mediaCleanupService");
const {
    acquireLeaseLock,
    releaseLeaseLock,
    runOptionalTransaction,
} = require("./governanceLockService");

const REAPER_LOCK_KEY = "media_reaper";
const REAPER_LOCK_LEASE_MS = 60_000;
const REAPER_INTERVAL_MS = 15 * 60 * 1000;
const REAPER_BATCH_LIMIT = 100;
const ORPHAN_LOOKUP_CHUNK_SIZE = 100;
const TMP_MAX_AGE_MS = 2 * 3600_000;
const PENDING_MAX_AGE_MS = 24 * 3600_000;
const DELETING_MAX_AGE_MS = 60_000;
const ORPHAN_MAX_AGE_MS = 3600_000;

let reaperTimer = null;

const recordSweepFailure = (phase, item, err, counter) => {
    counter.failures += 1;
    logger.error("Media reaper item failed", {
        phase,
        item,
        error: err?.message,
    });
};

const isEntryOlderThan = async (filePath, cutoffMs) => {
    try {
        const stats = await storageService.statFile(filePath);
        return stats.mtimeMs <= cutoffMs;
    } catch (err) {
        if (err && err.code === "ENOENT") return false;
        throw err;
    }
};

const unlinkTmpIfExpired = async (name, cutoffMs) => {
    const safePath = storageService.resolveSafeTmpPath(name);
    if (!(await isEntryOlderThan(safePath, cutoffMs))) return false;
    await storageService.safeUnlink(safePath);
    return true;
};

/**
 * Sweeps expired temporary upload files from UPLOAD_ROOT/tmp up to REAPER_BATCH_LIMIT.
 *
 * @param {number} tmpMaxAgeMs - Age threshold in milliseconds before a temp file is deleted.
 * @param {{ failures: number }} counter - Mutable failure tally for the current cycle.
 * @returns {Promise<number>} Count of deleted temp files.
 */
const sweepExpiredTempFiles = async (tmpMaxAgeMs, counter) => {
    const entries = await storageService.listDirEntries(storageService.getTmpDir());
    const cutoffMs = Date.now() - tmpMaxAgeMs;
    let swept = 0;

    for (const entry of entries) {
        if (swept >= REAPER_BATCH_LIMIT) break;
        if (!entry.isFile()) continue;
        try {
            if (await unlinkTmpIfExpired(entry.name, cutoffMs)) swept += 1;
        } catch (err) {
            recordSweepFailure("tmp", entry.name, err, counter);
        }
    }
    return swept;
};

const restoreClaimedAssetStatus = (assetId) =>
    FileAsset.updateOne(
        { _id: assetId, status: "deleting" },
        { $set: { status: "pending" } },
        { session: null }
    ).catch(() => {});

/**
 * Atomically transitions a stale pending asset to deleting and queues its PendingDeletion row.
 *
 * @param {import("mongoose").Types.ObjectId} candidateId - Pending FileAsset ID to claim.
 * @returns {Promise<object|null>} Inserted PendingDeletion record, or null if already claimed.
 */
const claimPendingAssetAtomically = (candidateId) =>
    runOptionalTransaction(async (session) => {
        const claimed = await FileAsset.findOneAndUpdate(
            { _id: candidateId, status: "pending" },
            { $set: { status: "deleting", lesson: null, assignment: null, submission: null } },
            { returnDocument: "after" }
        );
        if (!claimed) return null;

        try {
            const [pendingRecord] = await PendingDeletion.create([{
                fileAssetId: claimed._id,
                storageKey: claimed.storageKey,
                status: "pending",
                attempts: 0,
                nextRetryAt: new Date(Date.now() + 60_000),
            }]);
            return pendingRecord;
        } catch (err) {
            // Without a transaction, restore status manually so the asset is not stuck deleting.
            if (!session) await restoreClaimedAssetStatus(claimed._id);
            throw err;
        }
    });

/**
 * Reclaims pending FileAssets older than `pendingMaxAgeMs` and attempts immediate unlink.
 *
 * @param {number} pendingMaxAgeMs - Age threshold in milliseconds for abandoned pending uploads.
 * @param {{ failures: number }} counter - Mutable failure tally for the current cycle.
 * @returns {Promise<number>} Count of stale pending assets successfully deleted.
 */
const sweepStalePendingAssets = async (pendingMaxAgeMs, counter) => {
    const cutoff = new Date(Date.now() - pendingMaxAgeMs);
    const staleAssets = await FileAsset.find({ status: "pending", createdAt: { $lte: cutoff } })
        .select("_id")
        .limit(REAPER_BATCH_LIMIT)
        .lean();

    let swept = 0;
    for (const asset of staleAssets) {
        try {
            const pendingRecord = await claimPendingAssetAtomically(asset._id);
            if (!pendingRecord) continue;
            if (await unlinkAndClearPending(pendingRecord)) swept += 1;
            else counter.failures += 1;
        } catch (err) {
            recordSweepFailure("pending", String(asset._id), err, counter);
        }
    }
    return swept;
};

const enqueueUnqueuedDeletingAsset = async (assetId) => {
    const claimed = await FileAsset.findOneAndUpdate(
        { _id: assetId, status: "deleting" },
        { $set: { lesson: null, assignment: null, submission: null } },
        { returnDocument: "after", session: null }
    );
    if (!claimed) return;
    if (await PendingDeletion.exists({ fileAssetId: claimed._id })) return;

    await PendingDeletion.create([{
        fileAssetId: claimed._id,
        storageKey: claimed.storageKey,
        status: "pending",
        attempts: 0,
        nextRetryAt: new Date(),
    }]);
};

const findUnqueuedDeletingCandidates = async (cutoff) => {
    const candidates = await FileAsset.find({ status: "deleting", updatedAt: { $lte: cutoff } })
        .select("_id")
        .limit(REAPER_BATCH_LIMIT)
        .lean();
    if (candidates.length === 0) return [];

    const candidateIds = candidates.map((asset) => asset._id);
    const queuedIds = await PendingDeletion.distinct("fileAssetId", { fileAssetId: { $in: candidateIds } });
    const queuedSet = new Set(queuedIds.map((id) => String(id)));
    return candidates.filter((asset) => !queuedSet.has(String(asset._id)));
};

/**
 * Re-queues aged `deleting` assets that lack a PendingDeletion row (crash-window recovery).
 *
 * @param {number} deletingMaxAgeMs - Minimum age before treating an unqueued deleting asset as stuck.
 * @param {{ failures: number }} counter - Mutable failure tally for the current cycle.
 * @returns {Promise<void>}
 */
const recoverUnqueuedDeletingAssets = async (deletingMaxAgeMs, counter) => {
    const cutoff = new Date(Date.now() - deletingMaxAgeMs);
    const unqueued = await findUnqueuedDeletingCandidates(cutoff);

    for (const asset of unqueued) {
        try {
            await enqueueUnqueuedDeletingAsset(asset._id);
        } catch (err) {
            recordSweepFailure("deleting", String(asset._id), err, counter);
        }
    }
};

/**
 * Retries due PendingDeletion rows whose exponential backoff `nextRetryAt` has elapsed.
 *
 * @param {{ failures: number }} counter - Mutable failure tally for the current cycle.
 * @returns {Promise<number>} Count of retried deletions that succeeded.
 */
const retryPendingDeletions = async (counter) => {
    // Backoff intervals are maintained by mediaCleanupService on each unlink failure.
    const dueRecords = await PendingDeletion.find({ status: "pending", nextRetryAt: { $lte: new Date() } })
        .limit(REAPER_BATCH_LIMIT)
        .lean();

    let retried = 0;
    for (const record of dueRecords) {
        try {
            if (await unlinkAndClearPending(record)) retried += 1;
            else counter.failures += 1;
        } catch (err) {
            recordSweepFailure("retry", String(record._id), err, counter);
        }
    }
    return retried;
};

const inspectAgedCandidate = async (name, cutoffMs, counter) => {
    try {
        const safePath = storageService.resolveSafeFilePath(name);
        return (await isEntryOlderThan(safePath, cutoffMs)) ? { name, safePath } : null;
    } catch (err) {
        recordSweepFailure("orphan_stat", name, err, counter);
        return null;
    }
};

const collectAgedFileCandidates = async (entries, cutoffMs, counter) => {
    const candidates = [];
    for (const entry of entries) {
        if (!entry.isFile()) continue;
        const candidate = await inspectAgedCandidate(entry.name, cutoffMs, counter);
        if (candidate) candidates.push(candidate);
    }
    return candidates;
};

const fetchProtectedKeysChunk = async (keys) => {
    const [assetKeys, pendingKeys] = await Promise.all([
        FileAsset.distinct("storageKey", { storageKey: { $in: keys } }),
        PendingDeletion.distinct("storageKey", { storageKey: { $in: keys } }),
    ]);
    return new Set([...assetKeys, ...pendingKeys]);
};

const processOrphanChunk = async (chunk, remaining, counter) => {
    const protectedKeys = await fetchProtectedKeysChunk(chunk.map((item) => item.name));
    let swept = 0;
    for (const item of chunk) {
        if (swept >= remaining) break;
        if (protectedKeys.has(item.name)) continue;
        try {
            await storageService.safeUnlink(item.safePath);
            swept += 1;
        } catch (err) {
            recordSweepFailure("orphan_unlink", item.name, err, counter);
        }
    }
    return swept;
};

/**
 * Sweeps aged files in UPLOAD_ROOT/files absent from both FileAsset and PendingDeletion.
 *
 * @param {number} orphanMaxAgeMs - Minimum file age before considering it orphaned.
 * @param {{ failures: number }} counter - Mutable failure tally for the current cycle.
 * @returns {Promise<number>} Count of orphaned disk files deleted.
 */
const sweepOrphanDiskFiles = async (orphanMaxAgeMs, counter) => {
    const entries = await storageService.listDirEntries(storageService.getFilesDir());
    const candidates = await collectAgedFileCandidates(entries, Date.now() - orphanMaxAgeMs, counter);
    let swept = 0;

    // Chunk DB membership checks to bound $in query size when scanning large upload directories.
    for (let i = 0; i < candidates.length; i += ORPHAN_LOOKUP_CHUNK_SIZE) {
        if (swept >= REAPER_BATCH_LIMIT) break;
        const chunk = candidates.slice(i, i + ORPHAN_LOOKUP_CHUNK_SIZE);
        swept += await processOrphanChunk(chunk, REAPER_BATCH_LIMIT - swept, counter);
    }
    return swept;
};

const processOrphanS3Chunk = async (chunk, remaining, counter) => {
    const protectedKeys = await fetchProtectedKeysChunk(chunk.map((item) => item.key));
    let swept = 0;
    for (const item of chunk) {
        if (swept >= remaining) break;
        if (protectedKeys.has(item.key)) continue;
        try {
            await storageService.deleteObject(item.key);
            swept += 1;
        } catch (err) {
            recordSweepFailure("orphan_unlink", item.key, err, counter);
        }
    }
    return swept;
};

/**
 * Sweeps aged objects under the S3 `files/` prefix absent from both FileAsset and PendingDeletion.
 *
 * @param {number} orphanMaxAgeMs - Minimum object age before considering it orphaned.
 * @param {{ failures: number }} counter - Mutable failure tally for the current cycle.
 * @returns {Promise<number>} Count of orphaned S3 objects deleted.
 */
const sweepOrphanS3Objects = async (orphanMaxAgeMs, counter) => {
    const objects = await storageService.listStoredObjects();
    const cutoffMs = Date.now() - orphanMaxAgeMs;
    const candidates = objects.filter((item) => item.lastModifiedMs <= cutoffMs);
    let swept = 0;

    for (let i = 0; i < candidates.length; i += ORPHAN_LOOKUP_CHUNK_SIZE) {
        if (swept >= REAPER_BATCH_LIMIT) break;
        const chunk = candidates.slice(i, i + ORPHAN_LOOKUP_CHUNK_SIZE);
        swept += await processOrphanS3Chunk(chunk, REAPER_BATCH_LIMIT - swept, counter);
    }
    return swept;
};

const resolveMaxAgeOption = (value, fallback) =>
    value === undefined || value === null ? fallback : value;

const resolveReaperMaxAges = (options) => ({
    tmpMaxAgeMs: resolveMaxAgeOption(options.tmpMaxAgeMs, TMP_MAX_AGE_MS),
    pendingMaxAgeMs: resolveMaxAgeOption(options.pendingMaxAgeMs, PENDING_MAX_AGE_MS),
    deletingMaxAgeMs: resolveMaxAgeOption(options.deletingMaxAgeMs, DELETING_MAX_AGE_MS),
    orphanMaxAgeMs: resolveMaxAgeOption(options.orphanMaxAgeMs, ORPHAN_MAX_AGE_MS),
});

/**
 * Executes one non-transactional media reaper pass under the "media_reaper" lease lock.
 *
 * @param {{ tmpMaxAgeMs?: number, pendingMaxAgeMs?: number, deletingMaxAgeMs?: number, orphanMaxAgeMs?: number }} [options={}]
 * @returns {Promise<{ skipped: true } | { skipped: false, tmpSwept: number, pendingSwept: number, pendingRetried: number, orphanSwept: number, failures: number }>}
 */
const runReaperCycle = async (options = {}) => {
    const ownerToken = crypto.randomUUID();
    const acquired = await acquireLeaseLock(REAPER_LOCK_KEY, ownerToken, REAPER_LOCK_LEASE_MS);
    if (!acquired) return { skipped: true };

    const ages = resolveReaperMaxAges(options);
    const counter = { failures: 0 };
    try {
        const isS3 = storageService.isS3Driver();
        if (!isS3) {
            await storageService.ensureUploadDirs();
        }
        const tmpSwept = isS3 ? 0 : await sweepExpiredTempFiles(ages.tmpMaxAgeMs, counter);
        const pendingSwept = await sweepStalePendingAssets(ages.pendingMaxAgeMs, counter);
        await recoverUnqueuedDeletingAssets(ages.deletingMaxAgeMs, counter);
        const pendingRetried = await retryPendingDeletions(counter);
        const orphanSwept = isS3
            ? await sweepOrphanS3Objects(ages.orphanMaxAgeMs, counter)
            : await sweepOrphanDiskFiles(ages.orphanMaxAgeMs, counter);
        return { skipped: false, tmpSwept, pendingSwept, pendingRetried, orphanSwept, failures: counter.failures };
    } finally {
        await releaseLeaseLock(REAPER_LOCK_KEY, ownerToken);
    }
};

/**
 * Starts the periodic media reaper interval (idempotent if already running).
 *
 * @returns {NodeJS.Timeout} Active interval handle.
 */
const startMediaReaper = () => {
    if (reaperTimer) return reaperTimer;
    reaperTimer = setInterval(() => {
        runReaperCycle().catch((err) => {
            logger.error("Media reaper cycle failed", { error: err?.message });
        });
    }, REAPER_INTERVAL_MS);
    // Unref so the background interval never blocks graceful process shutdown.
    if (typeof reaperTimer.unref === "function") {
        reaperTimer.unref();
    }
    return reaperTimer;
};

/**
 * Stops the periodic media reaper interval if running.
 *
 * @returns {void}
 */
const stopMediaReaper = () => {
    if (!reaperTimer) return;
    clearInterval(reaperTimer);
    reaperTimer = null;
};

module.exports = {
    runReaperCycle,
    startMediaReaper,
    stopMediaReaper,
};

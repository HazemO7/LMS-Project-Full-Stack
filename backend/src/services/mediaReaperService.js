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
            if (!session) await restoreClaimedAssetStatus(claimed._id);
            throw err;
        }
    });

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

const retryPendingDeletions = async (counter) => {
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

const sweepOrphanDiskFiles = async (orphanMaxAgeMs, counter) => {
    const entries = await storageService.listDirEntries(storageService.getFilesDir());
    const candidates = await collectAgedFileCandidates(entries, Date.now() - orphanMaxAgeMs, counter);
    let swept = 0;

    for (let i = 0; i < candidates.length; i += ORPHAN_LOOKUP_CHUNK_SIZE) {
        if (swept >= REAPER_BATCH_LIMIT) break;
        const chunk = candidates.slice(i, i + ORPHAN_LOOKUP_CHUNK_SIZE);
        swept += await processOrphanChunk(chunk, REAPER_BATCH_LIMIT - swept, counter);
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
 */
const runReaperCycle = async (options = {}) => {
    const ownerToken = crypto.randomUUID();
    const acquired = await acquireLeaseLock(REAPER_LOCK_KEY, ownerToken, REAPER_LOCK_LEASE_MS);
    if (!acquired) return { skipped: true };

    const ages = resolveReaperMaxAges(options);
    const counter = { failures: 0 };
    try {
        await storageService.ensureUploadDirs();
        const tmpSwept = await sweepExpiredTempFiles(ages.tmpMaxAgeMs, counter);
        const pendingSwept = await sweepStalePendingAssets(ages.pendingMaxAgeMs, counter);
        await recoverUnqueuedDeletingAssets(ages.deletingMaxAgeMs, counter);
        const pendingRetried = await retryPendingDeletions(counter);
        const orphanSwept = await sweepOrphanDiskFiles(ages.orphanMaxAgeMs, counter);
        return { skipped: false, tmpSwept, pendingSwept, pendingRetried, orphanSwept, failures: counter.failures };
    } finally {
        await releaseLeaseLock(REAPER_LOCK_KEY, ownerToken);
    }
};

const startMediaReaper = () => {
    if (reaperTimer) return reaperTimer;
    reaperTimer = setInterval(() => {
        runReaperCycle().catch((err) => {
            logger.error("Media reaper cycle failed", { error: err?.message });
        });
    }, REAPER_INTERVAL_MS);
    if (typeof reaperTimer.unref === "function") {
        reaperTimer.unref();
    }
    return reaperTimer;
};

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

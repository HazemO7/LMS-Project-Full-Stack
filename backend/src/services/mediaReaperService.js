const crypto = require("crypto");
const FileAsset = require("../models/FileAsset");
const PendingDeletion = require("../models/PendingDeletion");
const logger = require("../utils/logger");
const storageService = require("./storageService");
const { unlinkAndClearPending } = require("./mediaCleanupService");
const { acquireLeaseLock, releaseLeaseLock } = require("./governanceLockService");

const REAPER_LOCK_KEY = "media_reaper";
const REAPER_LOCK_LEASE_MS = 60_000;
const REAPER_INTERVAL_MS = 15 * 60 * 1000;
const REAPER_BATCH_LIMIT = 100;
const TMP_MAX_AGE_MS = 2 * 3600_000;
const PENDING_MAX_AGE_MS = 24 * 3600_000;
const ORPHAN_MAX_AGE_MS = 3600_000;

let reaperTimer = null;

const isEntryOlderThan = async (filePath, cutoffMs) => {
    try {
        const stats = await storageService.statFile(filePath);
        return stats.mtimeMs <= cutoffMs;
    } catch (err) {
        if (err && err.code === "ENOENT") return false;
        throw err;
    }
};

const sweepExpiredTempFiles = async (tmpMaxAgeMs) => {
    const entries = await storageService.listDirEntries(storageService.getTmpDir());
    const cutoffMs = Date.now() - tmpMaxAgeMs;
    let swept = 0;

    for (const entry of entries) {
        if (swept >= REAPER_BATCH_LIMIT) break;
        if (!entry.isFile()) continue;
        const safePath = storageService.resolveSafeTmpPath(entry.name);
        if (await isEntryOlderThan(safePath, cutoffMs)) {
            await storageService.safeUnlink(safePath);
            swept += 1;
        }
    }
    return swept;
};

const claimAndUnlinkStalePendingAsset = async (candidateId) => {
    const claimed = await FileAsset.findOneAndUpdate(
        { _id: candidateId, status: "pending" },
        { $set: { status: "deleting", lesson: null } },
        { returnDocument: "after", session: null }
    );
    if (!claimed) return false;

    let pendingRecord;
    try {
        pendingRecord = await PendingDeletion.create([{
            fileAssetId: claimed._id,
            storageKey: claimed.storageKey,
            status: "pending",
            attempts: 0,
            nextRetryAt: new Date(Date.now() + 60_000),
        }]);
    } catch (err) {
        await FileAsset.updateOne(
            { _id: claimed._id, status: "deleting" },
            { $set: { status: "pending" } },
            { session: null }
        ).catch(() => {});
        throw err;
    }
    await unlinkAndClearPending(pendingRecord[0]);
    return true;
};

const sweepStalePendingAssets = async (pendingMaxAgeMs) => {
    const cutoff = new Date(Date.now() - pendingMaxAgeMs);
    const staleAssets = await FileAsset.find({
        status: "pending",
        createdAt: { $lte: cutoff },
    })
        .select("_id")
        .limit(REAPER_BATCH_LIMIT)
        .lean();

    let swept = 0;
    for (const asset of staleAssets) {
        if (await claimAndUnlinkStalePendingAsset(asset._id)) {
            swept += 1;
        }
    }
    return swept;
};

const retryPendingDeletions = async () => {
    const dueRecords = await PendingDeletion.find({
        status: "pending",
        nextRetryAt: { $lte: new Date() },
    })
        .limit(REAPER_BATCH_LIMIT)
        .lean();

    let retried = 0;
    for (const record of dueRecords) {
        await unlinkAndClearPending(record);
        retried += 1;
    }
    return retried;
};

const sweepOrphanDiskFiles = async (orphanMaxAgeMs) => {
    const entries = await storageService.listDirEntries(storageService.getFilesDir());
    const cutoffMs = Date.now() - orphanMaxAgeMs;
    let swept = 0;

    for (const entry of entries) {
        if (swept >= REAPER_BATCH_LIMIT) break;
        if (!entry.isFile()) continue;
        const safePath = storageService.resolveSafeFilePath(entry.name);
        if (!(await isEntryOlderThan(safePath, cutoffMs))) continue;

        const [inAssets, inPending] = await Promise.all([
            FileAsset.exists({ storageKey: entry.name }),
            PendingDeletion.exists({ storageKey: entry.name }),
        ]);
        if (!inAssets && !inPending) {
            await storageService.safeUnlink(safePath);
            swept += 1;
        }
    }
    return swept;
};

/**
 * Executes one non-transactional media reaper pass under the "media_reaper" lease lock.
 */
const runReaperCycle = async (options = {}) => {
    const ownerToken = crypto.randomUUID();
    const acquired = await acquireLeaseLock(REAPER_LOCK_KEY, ownerToken, REAPER_LOCK_LEASE_MS);
    if (!acquired) return { skipped: true };

    try {
        await storageService.ensureUploadDirs();
        const tmpSwept = await sweepExpiredTempFiles(options.tmpMaxAgeMs ?? TMP_MAX_AGE_MS);
        const pendingSwept = await sweepStalePendingAssets(options.pendingMaxAgeMs ?? PENDING_MAX_AGE_MS);
        const pendingRetried = await retryPendingDeletions();
        const orphanSwept = await sweepOrphanDiskFiles(options.orphanMaxAgeMs ?? ORPHAN_MAX_AGE_MS);
        return { skipped: false, tmpSwept, pendingSwept, pendingRetried, orphanSwept };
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

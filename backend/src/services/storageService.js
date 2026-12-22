/**
 * @file Dual-mode storage facade dispatching between local POSIX disk storage and AWS S3
 * based on `STORAGE_DRIVER` (`"local"` default, or `"s3"`).
 */
const localStorageAdapter = require("./localStorageAdapter");
const s3StorageAdapter = require("./s3StorageAdapter");

const S3_DELIVERY_MODES = new Set(["hybrid", "redirect", "proxy"]);

/**
 * Returns the active storage driver (`"local"` or `"s3"`), defaulting to `"local"`.
 */
const getStorageDriver = () =>
    String(process.env.STORAGE_DRIVER || "local").trim().toLowerCase() === "s3" ? "s3" : "local";

/**
 * Returns true when `STORAGE_DRIVER` is set to `"s3"`.
 */
const isS3Driver = () => getStorageDriver() === "s3";

/**
 * Returns the configured S3 delivery mode (`"hybrid"`, `"redirect"`, or `"proxy"`), defaulting to `"hybrid"`.
 */
const getS3DeliveryMode = () => {
    const normalized = String(process.env.S3_DELIVERY_MODE || "hybrid").trim().toLowerCase();
    return S3_DELIVERY_MODES.has(normalized) ? normalized : "hybrid";
};

const storageService = {
    getStorageDriver,
    isS3Driver,
    getS3DeliveryMode,

    // Existing local POSIX adapter surface (preserved for local mode and test spies)
    getUploadRoot: localStorageAdapter.getUploadRoot,
    getTmpDir: localStorageAdapter.getTmpDir,
    getFilesDir: localStorageAdapter.getFilesDir,
    ensureUploadDirs: localStorageAdapter.ensureUploadDirs,
    getFreeBytes: localStorageAdapter.getFreeBytes,
    resolveSafeFilePath: localStorageAdapter.resolveSafeFilePath,
    resolveSafeTmpPath: localStorageAdapter.resolveSafeTmpPath,
    promoteTempFile: localStorageAdapter.promoteTempFile,
    safeUnlink: localStorageAdapter.safeUnlink,
    listDirEntries: localStorageAdapter.listDirEntries,
    statFile: localStorageAdapter.statFile,

    // Driver-aware object operations
    deleteObject: async (storageKey) => {
        if (isS3Driver()) {
            return s3StorageAdapter.deleteObject(storageKey);
        }
        const safePath = storageService.resolveSafeFilePath(storageKey);
        return storageService.safeUnlink(safePath);
    },
    listStoredObjects: (options) => {
        if (isS3Driver()) {
            return s3StorageAdapter.listStoredObjects(options);
        }
        return localStorageAdapter.listStoredObjects();
    },

    // S3 direct-upload and delivery operations
    assertS3Config: s3StorageAdapter.assertS3Config,
    createPresignedPutUrl: s3StorageAdapter.createPresignedPutUrl,
    headStagingObject: s3StorageAdapter.headStagingObject,
    readStagingHeadBytes: s3StorageAdapter.readStagingHeadBytes,
    promoteStagedObject: s3StorageAdapter.promoteStagedObject,
    deleteStagingObject: s3StorageAdapter.deleteStagingObject,
    getPresignedGetUrl: s3StorageAdapter.getPresignedGetUrl,
    getObjectStream: s3StorageAdapter.getObjectStream,
    resetClientCache: s3StorageAdapter.resetClientCache,
};

module.exports = storageService;

/**
 * @file Local POSIX filesystem storage adapter for `UPLOAD_ROOT/tmp` and `UPLOAD_ROOT/files`.
 */
const fs = require("fs/promises");
const path = require("path");

const DEFAULT_UPLOAD_ROOT = "/usr/src/app/uploads";
const UNSAFE_SEGMENT_REGEX = /[/\\\0]/;

const getUploadRoot = () => path.resolve(process.env.UPLOAD_ROOT || DEFAULT_UPLOAD_ROOT);
const getTmpDir = () => path.join(getUploadRoot(), "tmp");
const getFilesDir = () => path.join(getUploadRoot(), "files");

const buildInvalidKeyError = () => {
    const err = new Error("Invalid storage key");
    err.code = "INVALID_STORAGE_KEY";
    return err;
};

const isSafeSingleSegment = (value) => {
    if (typeof value !== "string" || value.length === 0) return false;
    if (value === "." || value === "..") return false;
    return !UNSAFE_SEGMENT_REGEX.test(value);
};

const resolveInDirectory = (dirPath, segment) => {
    if (!isSafeSingleSegment(segment)) throw buildInvalidKeyError();
    const resolvedDir = path.resolve(dirPath);
    const resolvedTarget = path.resolve(resolvedDir, segment);
    const expectedPrefix = resolvedDir.endsWith(path.sep) ? resolvedDir : resolvedDir + path.sep;
    if (!resolvedTarget.startsWith(expectedPrefix) || path.basename(resolvedTarget) !== segment) {
        throw buildInvalidKeyError();
    }
    return resolvedTarget;
};

/**
 * Ensures UPLOAD_ROOT/tmp and UPLOAD_ROOT/files exist before disk operations or statfs.
 */
const ensureUploadDirs = async () => {
    await fs.mkdir(getTmpDir(), { recursive: true });
    await fs.mkdir(getFilesDir(), { recursive: true });
};

/**
 * Returns available free bytes on the UPLOAD_ROOT filesystem.
 */
const getFreeBytes = async () => {
    const stats = await fs.statfs(getUploadRoot());
    return Number(stats.bavail) * Number(stats.bsize);
};

/**
 * Resolves a storageKey within UPLOAD_ROOT/files while preventing path traversal.
 */
const resolveSafeFilePath = (storageKey) => resolveInDirectory(getFilesDir(), storageKey);

/**
 * Resolves a temporary filename within UPLOAD_ROOT/tmp while preventing path traversal.
 */
const resolveSafeTmpPath = (tmpName) => resolveInDirectory(getTmpDir(), tmpName);

/**
 * Atomically promotes a validated temporary upload into UPLOAD_ROOT/files.
 */
const promoteTempFile = async (tmpPath, storageKey) => {
    const destPath = resolveSafeFilePath(storageKey);
    await fs.rename(tmpPath, destPath);
    return destPath;
};

/**
 * Unlinks a file path safely, ignoring ENOENT when already removed.
 */
const safeUnlink = async (filePath) => {
    if (!filePath) return;
    try {
        await fs.unlink(filePath);
    } catch (err) {
        if (err && err.code === "ENOENT") return;
        throw err;
    }
};

/**
 * Lists directory entries for reaper reconciliation, returning [] when missing.
 */
const listDirEntries = async (dirPath) => {
    try {
        return await fs.readdir(dirPath, { withFileTypes: true });
    } catch (err) {
        if (err && err.code === "ENOENT") return [];
        throw err;
    }
};

const statFile = (filePath) => fs.stat(filePath);

/**
 * Deletes a stored file by storageKey from UPLOAD_ROOT/files, ignoring ENOENT.
 */
const deleteObject = (storageKey) => safeUnlink(resolveSafeFilePath(storageKey));

const readEntryModifiedMs = async (name) => {
    try {
        const stats = await statFile(resolveSafeFilePath(name));
        return stats.mtimeMs;
    } catch (err) {
        if (err && err.code === "ENOENT") return null;
        throw err;
    }
};

/**
 * Lists stored objects in UPLOAD_ROOT/files with `{ key, lastModifiedMs }` metadata.
 */
const listStoredObjects = async () => {
    const entries = await listDirEntries(getFilesDir());
    const objects = [];
    for (const entry of entries) {
        if (!entry.isFile()) continue;
        const lastModifiedMs = await readEntryModifiedMs(entry.name);
        if (lastModifiedMs !== null) {
            objects.push({ key: entry.name, lastModifiedMs });
        }
    }
    return objects;
};

module.exports = {
    isSafeSingleSegment,
    buildInvalidKeyError,
    getUploadRoot,
    getTmpDir,
    getFilesDir,
    ensureUploadDirs,
    getFreeBytes,
    resolveSafeFilePath,
    resolveSafeTmpPath,
    promoteTempFile,
    safeUnlink,
    listDirEntries,
    statFile,
    deleteObject,
    listStoredObjects,
};

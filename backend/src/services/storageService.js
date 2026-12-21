/**
 * @file Sandboxed local filesystem storage helpers for upload directories, path containment, and atomic promotion.
 */

const fs = require("fs/promises");
const path = require("path");

const DEFAULT_UPLOAD_ROOT = "/usr/src/app/uploads";
const UNSAFE_SEGMENT_REGEX = /[/\\\0]/;

/**
 * Resolves the configured upload root directory.
 *
 * @returns {string} Absolute path to `UPLOAD_ROOT`.
 */
const getUploadRoot = () => path.resolve(process.env.UPLOAD_ROOT || DEFAULT_UPLOAD_ROOT);

/**
 * Resolves the temporary upload staging directory (`UPLOAD_ROOT/tmp`).
 *
 * @returns {string} Absolute path to temp directory.
 */
const getTmpDir = () => path.join(getUploadRoot(), "tmp");

/**
 * Resolves the permanent uploaded files directory (`UPLOAD_ROOT/files`).
 *
 * @returns {string} Absolute path to files directory.
 */
const getFilesDir = () => path.join(getUploadRoot(), "files");

const buildInvalidKeyError = () => {
    const err = new Error("Invalid storage key");
    err.code = "INVALID_STORAGE_KEY";
    return err;
};

const isSafeSingleSegment = (value) => {
    if (typeof value !== "string" || value.length === 0) return false;
    if (value === "." || value === "..") return false;
    // Reject slashes, backslashes, and null bytes so storage keys remain flat single segments.
    return !UNSAFE_SEGMENT_REGEX.test(value);
};

const resolveInDirectory = (dirPath, segment) => {
    if (!isSafeSingleSegment(segment)) throw buildInvalidKeyError();
    const resolvedDir = path.resolve(dirPath);
    const resolvedTarget = path.resolve(resolvedDir, segment);
    // Append path.sep so sibling prefixes (e.g., /files-evil) cannot pass startsWith containment.
    const expectedPrefix = resolvedDir.endsWith(path.sep) ? resolvedDir : resolvedDir + path.sep;
    if (!resolvedTarget.startsWith(expectedPrefix) || path.basename(resolvedTarget) !== segment) {
        throw buildInvalidKeyError();
    }
    return resolvedTarget;
};

/**
 * Ensures `UPLOAD_ROOT/tmp` and `UPLOAD_ROOT/files` exist before disk operations or `statfs`.
 *
 * @returns {Promise<void>}
 */
const ensureUploadDirs = async () => {
    await fs.mkdir(getTmpDir(), { recursive: true });
    await fs.mkdir(getFilesDir(), { recursive: true });
};

/**
 * Returns available free bytes on the `UPLOAD_ROOT` filesystem for upload headroom checks.
 *
 * @returns {Promise<number>} Unprivileged free byte count (`bavail * bsize`).
 */
const getFreeBytes = async () => {
    const stats = await fs.statfs(getUploadRoot());
    // Use bavail (not bfree) to exclude blocks reserved for privileged/root processes.
    return Number(stats.bavail) * Number(stats.bsize);
};

/**
 * Resolves a `storageKey` within `UPLOAD_ROOT/files` while preventing path traversal.
 *
 * @param {string} storageKey - Single-segment storage filename.
 * @returns {string} Contained absolute file path.
 * @throws {Error} With `code = "INVALID_STORAGE_KEY"` when the key escapes or is malformed.
 */
const resolveSafeFilePath = (storageKey) => resolveInDirectory(getFilesDir(), storageKey);

/**
 * Resolves a temporary filename within `UPLOAD_ROOT/tmp` while preventing path traversal.
 *
 * @param {string} tmpName - Single-segment temporary filename.
 * @returns {string} Contained absolute temp path.
 * @throws {Error} With `code = "INVALID_STORAGE_KEY"` when the name escapes or is malformed.
 */
const resolveSafeTmpPath = (tmpName) => resolveInDirectory(getTmpDir(), tmpName);

/**
 * Atomically promotes a validated temporary upload into `UPLOAD_ROOT/files`.
 *
 * @param {string} tmpPath - Existing temporary file path under `UPLOAD_ROOT/tmp`.
 * @param {string} storageKey - Destination single-segment key under `UPLOAD_ROOT/files`.
 * @returns {Promise<string>} Final absolute path inside `UPLOAD_ROOT/files`.
 * @throws {Error} On invalid `storageKey` or filesystem rename failure.
 */
const promoteTempFile = async (tmpPath, storageKey) => {
    const destPath = resolveSafeFilePath(storageKey);
    // rename is atomic when tmp and files reside on the same UPLOAD_ROOT filesystem.
    await fs.rename(tmpPath, destPath);
    return destPath;
};

/**
 * Unlinks a file path safely, ignoring `ENOENT` when already removed.
 *
 * @param {string|null|undefined} filePath - Path to delete.
 * @returns {Promise<void>}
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
 * Lists directory entries for reaper reconciliation, returning `[]` when missing.
 *
 * @param {string} dirPath - Directory path to inspect.
 * @returns {Promise<Array<import("fs").Dirent>>} Directory entries or empty array on `ENOENT`.
 */
const listDirEntries = async (dirPath) => {
    try {
        return await fs.readdir(dirPath, { withFileTypes: true });
    } catch (err) {
        if (err && err.code === "ENOENT") return [];
        throw err;
    }
};

/**
 * Retrieves filesystem metadata (`fs.Stats`) for the given path.
 *
 * @param {string} filePath - Path to stat.
 * @returns {Promise<import("fs").Stats>}
 */
const statFile = (filePath) => fs.stat(filePath);

module.exports = {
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
};

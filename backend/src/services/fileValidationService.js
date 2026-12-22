/**
 * @file Upload filename sanitization, magic-byte content sniffing, and per-kind size limit validation.
 */

const fs = require("fs/promises");
const path = require("path");
const AppError = require("../utils/AppError");

const HEADER_BYTES = 512;
const MAX_FILENAME_LENGTH = 180;
const PDF_SIGNATURE = Buffer.from("%PDF-", "latin1");
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const PK_SIGNATURE = Buffer.from([0x50, 0x4b]);
const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MP4_MAJOR_BRANDS = new Set(["isom", "iso2", "mp41", "mp42", "avc1", "M4V "]);
const DANGEROUS_TEXT_PREFIXES = ["<svg", "<?xml", "<!doctype", "<html"];

const KIND_LIMIT_FIELDS = {
    video: { field: "maxVideoSizeMB", fallbackMB: 250 },
    document: { field: "maxDocumentSizeMB", fallbackMB: 25 },
    image: { field: "maxImageSizeMB", fallbackMB: 10 },
};

const sliceSafeUtf16 = (str, maxLen) => {
    if (maxLen <= 0) return "";
    let end = Math.min(str.length, maxLen);
    const lastCode = str.charCodeAt(end - 1);
    // Avoid slicing between a UTF-16 high surrogate and its trailing low surrogate pair.
    if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
        end -= 1;
    }
    return str.slice(0, end);
};

const truncateFilename = (cleaned) => {
    if (cleaned.length <= MAX_FILENAME_LENGTH) return cleaned;
    const ext = path.extname(cleaned);
    if (ext.length >= MAX_FILENAME_LENGTH) return sliceSafeUtf16(cleaned, MAX_FILENAME_LENGTH);
    const stem = sliceSafeUtf16(cleaned, MAX_FILENAME_LENGTH - ext.length);
    return `${stem}${ext}`;
};

/**
 * Sanitizes an uploaded filename by stripping directories, control bytes, and excess length.
 * @param {*} rawName - Untrusted original filename supplied in multipart metadata.
 * @returns {string} Safe display filename capped at `MAX_FILENAME_LENGTH` UTF-16 code units.
 */
const sanitizeOriginalName = (rawName) => {
    const base = path.basename(String(rawName || "file"));
    const cleaned = base.replace(/[\x00-\x1f\x7f]/g, "").trim();
    if (!cleaned) return "file";
    return truncateFilename(cleaned);
};

const readHeadBytes = async (filePath) => {
    const fh = await fs.open(filePath, "r");
    try {
        const buffer = Buffer.alloc(HEADER_BYTES);
        const { bytesRead } = await fh.read(buffer, 0, HEADER_BYTES, 0);
        return buffer.subarray(0, bytesRead);
    } finally {
        await fh.close();
    }
};

const hasPrefixBytes = (head, signature) =>
    head.length >= signature.length && head.subarray(0, signature.length).equals(signature);

const stripUtf8BomAndWhitespace = (head) => {
    const slice = hasPrefixBytes(head, UTF8_BOM) ? head.subarray(3) : head;
    return slice.toString("utf8").trimStart().toLowerCase();
};

const hasDangerousActivePrefix = (head) => {
    // Reject ZIP/Office containers (`PK`) and SVG/XML/HTML active-content preambles before magic matching.
    if (hasPrefixBytes(head, PK_SIGNATURE)) return true;
    const text = stripUtf8BomAndWhitespace(head);
    return DANGEROUS_TEXT_PREFIXES.some((prefix) => text.startsWith(prefix));
};

const isPdfMagic = (head) => hasPrefixBytes(head, PDF_SIGNATURE);

const isPngMagic = (head) => hasPrefixBytes(head, PNG_SIGNATURE);

const isJpegMagic = (head) => hasPrefixBytes(head, JPEG_SIGNATURE);

const isWebpMagic = (head) => {
    if (head.length < 12) return false;
    return head.subarray(0, 4).toString("latin1") === "RIFF"
        && head.subarray(8, 12).toString("latin1") === "WEBP";
};

const isMp4Magic = (head) => {
    if (head.length < 12) return false;
    return head.subarray(4, 8).toString("latin1") === "ftyp"
        && MP4_MAJOR_BRANDS.has(head.subarray(8, 12).toString("latin1"));
};

const MAGIC_DETECTORS = [
    {
        match: isPdfMagic,
        meta: { kind: "document", mimeType: "application/pdf", canonicalExt: ".pdf", allowedExts: [".pdf"] },
    },
    {
        match: isPngMagic,
        meta: { kind: "image", mimeType: "image/png", canonicalExt: ".png", allowedExts: [".png"] },
    },
    {
        match: isJpegMagic,
        meta: { kind: "image", mimeType: "image/jpeg", canonicalExt: ".jpg", allowedExts: [".jpg", ".jpeg"] },
    },
    {
        match: isWebpMagic,
        meta: { kind: "image", mimeType: "image/webp", canonicalExt: ".webp", allowedExts: [".webp"] },
    },
    {
        match: isMp4Magic,
        meta: { kind: "video", mimeType: "video/mp4", canonicalExt: ".mp4", allowedExts: [".mp4"] },
    },
];

const detectAllowedFileType = (head) => {
    // Detect solely from file header magic bytes, ignoring untrusted client-declared MIME headers.
    if (hasDangerousActivePrefix(head)) return null;
    const found = MAGIC_DETECTORS.find((entry) => entry.match(head));
    return found ? found.meta : null;
};

const enforceKindSizeCap = (kind, size, settings) => {
    const config = KIND_LIMIT_FIELDS[kind];
    const limitMB = Number(settings?.[config.field] ?? config.fallbackMB);
    const maxBytes = limitMB * 1024 * 1024;
    if (size > maxBytes) {
        throw new AppError(`Uploaded ${kind} exceeds the ${limitMB} MB platform limit.`, 413);
    }
};

const assertAllowedKind = (kind, allowedKinds) => {
    if (!Array.isArray(allowedKinds)) return;
    if (!allowedKinds.includes(kind)) {
        throw new AppError("File type is not allowed for this upload.", 415);
    }
};

/**
 * Validates an uploaded temp file's non-empty size, magic bytes, extension, and per-kind cap.
 * @param {Object} params - Validation inputs.
 * @param {string} params.tmpPath - Path to the temporary uploaded file on disk.
 * @param {string} params.originalName - Client-supplied original filename.
 * @param {number} params.size - File size in bytes.
 * @param {Object} [params.settings] - Platform settings document supplying per-kind MB caps.
 * @param {Array<string>} [params.allowedKinds] - Optional allowlist of kinds (`video`, `document`, `image`).
 * @returns {Promise<{ kind: string, mimeType: string, ext: string, originalName: string }>} Canonical detected metadata.
 * @throws {AppError} 415 for empty/spoofed/disallowed files or extension mismatches, 413 when exceeding size cap.
 */
const EXT_METADATA_MAP = {
    ".pdf": { kind: "document", mimeType: "application/pdf", canonicalExt: ".pdf" },
    ".png": { kind: "image", mimeType: "image/png", canonicalExt: ".png" },
    ".jpg": { kind: "image", mimeType: "image/jpeg", canonicalExt: ".jpg" },
    ".jpeg": { kind: "image", mimeType: "image/jpeg", canonicalExt: ".jpg" },
    ".webp": { kind: "image", mimeType: "image/webp", canonicalExt: ".webp" },
    ".mp4": { kind: "video", mimeType: "video/mp4", canonicalExt: ".mp4" },
};

const assertNonEmptySize = (size) => {
    if (!Number.isFinite(size) || size <= 0) {
        throw new AppError("Uploaded file must not be empty.", 415);
    }
};

/**
 * Validates pre-upload metadata (extension, allowed kind, size cap) before minting an S3 presigned URL.
 * @param {Object} params - Declared upload metadata.
 * @param {string} params.originalName - Client-supplied original filename.
 * @param {number} params.size - Declared file size in bytes.
 * @param {Object} [params.settings] - Platform settings document supplying per-kind MB caps.
 * @param {Array<string>} [params.allowedKinds] - Optional allowlist of kinds (`video`, `document`, `image`).
 * @returns {{ kind: string, mimeType: string, canonicalExt: string, originalName: string }} Canonical metadata.
 * @throws {AppError} 415 for empty/unsupported/disallowed files, 413 when exceeding size cap.
 */
const resolvePreUploadFileMeta = ({ originalName, size, settings, allowedKinds }) => {
    assertNonEmptySize(size);
    const sanitizedName = sanitizeOriginalName(originalName);
    const ext = path.extname(sanitizedName).toLowerCase();
    const meta = EXT_METADATA_MAP[ext];
    if (!meta) {
        throw new AppError("Unsupported file extension.", 415);
    }
    assertAllowedKind(meta.kind, allowedKinds);
    enforceKindSizeCap(meta.kind, size, settings);
    return {
        kind: meta.kind,
        mimeType: meta.mimeType,
        canonicalExt: meta.canonicalExt,
        originalName: sanitizedName,
    };
};

/**
 * Validates an uploaded file's leading byte buffer, non-empty size, extension, and per-kind cap.
 * @param {Object} params - Validation inputs.
 * @param {Buffer} params.headBuffer - Leading bytes of the uploaded file (up to 512 bytes).
 * @param {string} params.originalName - Client-supplied original filename.
 * @param {number} params.size - Actual file size in bytes.
 * @param {Object} [params.settings] - Platform settings document supplying per-kind MB caps.
 * @param {Array<string>} [params.allowedKinds] - Optional allowlist of kinds (`video`, `document`, `image`).
 * @returns {{ kind: string, mimeType: string, ext: string, originalName: string }} Canonical detected metadata.
 * @throws {AppError} 415 for empty/spoofed/disallowed files or extension mismatches, 413 when exceeding size cap.
 */
const validateUploadedBuffer = ({ headBuffer, originalName, size, settings, allowedKinds }) => {
    assertNonEmptySize(size);

    const sanitizedName = sanitizeOriginalName(originalName);
    const head = Buffer.isBuffer(headBuffer) ? headBuffer : Buffer.alloc(0);
    const detected = detectAllowedFileType(head);
    if (!detected) {
        throw new AppError("Unsupported or spoofed file content.", 415);
    }
    assertAllowedKind(detected.kind, allowedKinds);

    const ext = path.extname(sanitizedName).toLowerCase();
    if (!detected.allowedExts.includes(ext)) {
        throw new AppError("File extension does not match detected file type.", 415);
    }

    enforceKindSizeCap(detected.kind, size, settings);
    return {
        kind: detected.kind,
        mimeType: detected.mimeType,
        ext: detected.canonicalExt,
        originalName: sanitizedName,
    };
};

const validateUploadedFile = async ({ tmpPath, originalName, size, settings, allowedKinds }) => {
    assertNonEmptySize(size);
    const headBuffer = await readHeadBytes(tmpPath);
    return validateUploadedBuffer({ headBuffer, originalName, size, settings, allowedKinds });
};

module.exports = {
    sanitizeOriginalName,
    resolvePreUploadFileMeta,
    validateUploadedBuffer,
    validateUploadedFile,
};

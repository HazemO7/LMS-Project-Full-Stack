const fs = require("fs/promises");
const path = require("path");
const AppError = require("../utils/AppError");

const HEADER_BYTES = 512;
const MAX_FILENAME_LENGTH = 180;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MP4_MAJOR_BRANDS = new Set(["isom", "iso2", "mp41", "mp42", "avc1", "M4V "]);
const DANGEROUS_TEXT_PREFIXES = ["<svg", "<?xml", "<!doctype", "<html"];

const KIND_LIMIT_FIELDS = {
    video: { field: "maxVideoSizeMB", fallbackMB: 250 },
    document: { field: "maxDocumentSizeMB", fallbackMB: 25 },
    image: { field: "maxImageSizeMB", fallbackMB: 10 },
};

const truncateFilename = (cleaned) => {
    if (cleaned.length <= MAX_FILENAME_LENGTH) return cleaned;
    const ext = path.extname(cleaned);
    if (ext.length >= MAX_FILENAME_LENGTH) return cleaned.slice(0, MAX_FILENAME_LENGTH);
    const stem = cleaned.slice(0, MAX_FILENAME_LENGTH - ext.length);
    return `${stem}${ext}`;
};

/**
 * Sanitizes an uploaded filename by stripping directories, control bytes, and excess length.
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

const stripUtf8BomAndWhitespace = (head) => {
    const hasBom = head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf;
    const slice = hasBom ? head.subarray(3) : head;
    return slice.toString("utf8").trimStart().toLowerCase();
};

const hasDangerousActivePrefix = (head) => {
    if (head.length >= 2 && head[0] === 0x50 && head[1] === 0x4b) return true;
    const text = stripUtf8BomAndWhitespace(head);
    return DANGEROUS_TEXT_PREFIXES.some((prefix) => text.startsWith(prefix));
};

const isPdfMagic = (head) =>
    head.length >= 5 && head.subarray(0, 5).toString("ascii") === "%PDF-";

const isPngMagic = (head) =>
    head.length >= 8 && head.subarray(0, 8).equals(PNG_SIGNATURE);

const isJpegMagic = (head) =>
    head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;

const isWebpMagic = (head) =>
    head.length >= 12
    && head.subarray(0, 4).toString("ascii") === "RIFF"
    && head.subarray(8, 12).toString("ascii") === "WEBP";

const isMp4Magic = (head) =>
    head.length >= 12
    && head.subarray(4, 8).toString("ascii") === "ftyp"
    && MP4_MAJOR_BRANDS.has(head.subarray(8, 12).toString("ascii"));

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

/**
 * Validates an uploaded temp file's non-empty size, magic bytes, extension, and per-kind cap.
 */
const validateUploadedFile = async ({ tmpPath, originalName, size, settings }) => {
    if (!Number.isFinite(size) || size <= 0) {
        throw new AppError("Uploaded file must not be empty.", 415);
    }

    const sanitizedName = sanitizeOriginalName(originalName);
    const head = await readHeadBytes(tmpPath);
    const detected = detectAllowedFileType(head);
    if (!detected) {
        throw new AppError("Unsupported or spoofed file content.", 415);
    }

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

module.exports = {
    sanitizeOriginalName,
    validateUploadedFile,
};

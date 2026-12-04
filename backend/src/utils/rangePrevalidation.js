const path = require("path");

const buildUnsatisfiable = (size) => ({
    action: "unsatisfiable",
    contentRange: `bytes */${size}`,
});

const parseSuffixRange = (endStr, size) => {
    const suffix = BigInt(endStr);
    if (suffix <= 0n) return null;
    const sizeBig = BigInt(size);
    return suffix > sizeBig ? `bytes=0-${size - 1}` : `bytes=-${suffix}`;
};

const parseStartRange = (startStr, endStr, size) => {
    const start = BigInt(startStr);
    const sizeBig = BigInt(size);
    if (start >= sizeBig) return null;
    if (!endStr) return `bytes=${start}-`;
    const end = BigInt(endStr);
    if (end < start) return null;
    const clampedEnd = end >= sizeBig ? sizeBig - 1n : end;
    return `bytes=${start}-${clampedEnd}`;
};

const parseBytePair = (spec, size) => {
    const match = /^(\d*)-(\d*)$/.exec(spec.trim());
    if (!match) return null;
    const [, startStr, endStr] = match;
    if (!startStr && !endStr) return null;
    return startStr ? parseStartRange(startStr, endStr, size) : parseSuffixRange(endStr, size);
};

const extractBytesSpec = (rawHeader) => {
    if (typeof rawHeader !== "string" || rawHeader.trim() === "") return { invalid: true };
    const unitMatch = /^\s*([!#$%&'*+\-.^_`|~0-9A-Za-z]+)\s*=(.*)$/.exec(rawHeader);
    if (!unitMatch) return { invalid: true };
    if (unitMatch[1].toLowerCase() !== "bytes") return { unknownUnit: true };
    return { spec: unitMatch[2] };
};

const isUnsatisfiableParsedRange = (parsed, size) => {
    if (parsed.invalid || size <= 0) return true;
    return parsed.spec.includes(",");
};

/**
 * Validates and normalizes HTTP Range headers ahead of Express 5 res.sendFile().
 */
const prevalidateRange = (req, size) => {
    const rawHeader = req.headers.range;
    if (rawHeader === undefined) return { action: "full" };

    const parsed = extractBytesSpec(rawHeader);
    if (parsed.unknownUnit) {
        delete req.headers.range;
        return { action: "full" };
    }
    if (isUnsatisfiableParsedRange(parsed, size)) {
        return buildUnsatisfiable(size);
    }

    const normalized = parseBytePair(parsed.spec, size);
    if (!normalized) return buildUnsatisfiable(size);
    req.headers.range = normalized;
    return { action: "range" };
};

const encodeRfc5987Value = (str) =>
    encodeURIComponent(str).replace(/['()*!]/g, (ch) =>
        `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
    );

const buildAsciiFallback = (cleanName) => {
    const ext = path.extname(cleanName).replace(/[^\x20-\x7e]|["\\;]/g, "");
    const stem = path.basename(cleanName, path.extname(cleanName)).replace(/[^a-zA-Z0-9._-]/g, "");
    const safeStem = /[a-zA-Z0-9]/.test(stem) ? stem : "download";
    return `${safeStem}${ext}`;
};

/**
 * Builds an inline or RFC 5987 UTF-8 Content-Disposition header value.
 */
const buildContentDisposition = (originalName, isDownload) => {
    if (!isDownload) return "inline";
    const cleanName = String(originalName || "download").replace(/[\r\n\0]/g, "").trim() || "download";
    const asciiFallback = buildAsciiFallback(cleanName);
    const rfc5987 = encodeRfc5987Value(cleanName);
    return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${rfc5987}`;
};

module.exports = {
    prevalidateRange,
    buildContentDisposition,
};

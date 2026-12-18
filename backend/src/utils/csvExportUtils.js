const { buildContentDisposition } = require("./rangePrevalidation");

const UTF8_BOM = "\uFEFF";
const FORMULA_TRIGGER_REGEX = /^[\s]*[=+\-@\t\r]/;
const MAX_FILENAME_STEM_LENGTH = 136;
const FILENAME_SUFFIX = "-gradebook.csv";
const DEFAULT_FILENAME = "gradebook.csv";

const PREFIX_MAP = {
    Quiz: "Quiz: ",
    "Quiz: ": "Quiz: ",
    Assignment: "Assignment: ",
    "Assignment: ": "Assignment: ",
};

/**
 * Prefixes spreadsheet formula-injection triggers with a leading apostrophe.
 */
const neutralizeCsvFormula = (value) => {
    const str = String(value ?? "");
    return FORMULA_TRIGGER_REGEX.test(str) ? `'${str}` : str;
};

/**
 * Neutralizes and RFC 4180-quotes a single CSV cell value.
 */
const escapeCsvCell = (value) => {
    if (value === null || value === undefined) return "";
    const safe = neutralizeCsvFormula(String(value));
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * Formats an array of cells into a CRLF-terminated CSV row.
 */
const formatCsvRow = (cells) =>
    `${(Array.isArray(cells) ? cells : []).map(escapeCsvCell).join(",")}\r\n`;

const normalizeAssessmentPrefix = (prefix) => {
    const raw = String(prefix ?? "");
    if (Object.hasOwn(PREFIX_MAP, raw)) return PREFIX_MAP[raw];
    const trimmed = raw.trimEnd();
    if (!trimmed) return "";
    return trimmed.endsWith(":") ? `${trimmed} ` : `${trimmed}: `;
};

const buildAssessmentLabel = (normalizedPrefix, safeTitle, points, counter) => {
    const suffix = counter > 1 ? ` (#${counter})` : "";
    return `${normalizedPrefix}${safeTitle}${suffix} (/${points})`;
};

const resolveUniqueAssessmentLabel = (normalizedPrefix, item, pointsKey, seen) => {
    const safeTitle = neutralizeCsvFormula(item?.title ?? "");
    const points = item?.[pointsKey] ?? 0;
    let counter = 1;
    let label = buildAssessmentLabel(normalizedPrefix, safeTitle, points, counter);
    while (seen.has(label)) {
        counter += 1;
        label = buildAssessmentLabel(normalizedPrefix, safeTitle, points, counter);
    }
    seen.add(label);
    return label;
};

/**
 * Normalizes prefix, neutralizes raw assessment titles, and appends (#N) suffixes on collisions.
 */
const disambiguateAssessmentTitles = (items, prefix, pointsKey) => {
    const normalizedPrefix = normalizeAssessmentPrefix(prefix);
    const seen = new Set();
    return (Array.isArray(items) ? items : []).map((item) =>
        resolveUniqueAssessmentLabel(normalizedPrefix, item, pointsKey, seen)
    );
};

const truncateSurrogateSafe = (str, maxLength) => {
    if (str.length <= maxLength) return str;
    const sliced = str.slice(0, maxLength);
    const lastCode = sliced.charCodeAt(sliced.length - 1);
    const isHighSurrogate = lastCode >= 0xd800 && lastCode <= 0xdbff;
    return isHighSurrogate ? sliced.slice(0, -1) : sliced;
};

const buildUtf8FilenameStem = (courseTitle) => {
    const cleaned = String(courseTitle ?? "")
        .replace(/[/\\\x00-\x1f\x7f]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    return truncateSurrogateSafe(cleaned, MAX_FILENAME_STEM_LENGTH).trim();
};

const buildAsciiFilenameStem = (utf8Stem) => {
    const replaced = utf8Stem
        .replace(/[^a-zA-Z0-9._-]+/g, "-")
        .replace(/^[-._]+|[-._]+$/g, "");
    const truncated = truncateSurrogateSafe(replaced, MAX_FILENAME_STEM_LENGTH)
        .replace(/[-._]+$/g, "");
    return /[a-zA-Z0-9]/.test(truncated) ? truncated : "";
};

/**
 * Builds an RFC 5987 Content-Disposition header value with safe ASCII and UTF-8 CSV filenames.
 */
const buildGradebookExportFilename = (courseTitle) => {
    const utf8Stem = buildUtf8FilenameStem(courseTitle);
    const asciiStem = buildAsciiFilenameStem(utf8Stem);
    const utf8Filename = utf8Stem ? `${utf8Stem}${FILENAME_SUFFIX}` : DEFAULT_FILENAME;
    const asciiFilename = asciiStem ? `${asciiStem}${FILENAME_SUFFIX}` : DEFAULT_FILENAME;
    const disposition = buildContentDisposition(utf8Filename, true);
    return disposition.replace(/filename="[^"]*"/, `filename="${asciiFilename}"`);
};

module.exports = {
    UTF8_BOM,
    neutralizeCsvFormula,
    escapeCsvCell,
    formatCsvRow,
    disambiguateAssessmentTitles,
    buildGradebookExportFilename,
};

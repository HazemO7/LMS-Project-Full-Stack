/**
 * @file Shared asset ID extraction, byte formatting, URL safety checks, and course-status badge metadata.
 */

// Matches relative, cookie-authenticated file endpoints (Mongo ObjectId + optional download flag).
const MEDIA_PATH_REGEX = /^\/api\/files\/[0-9a-fA-F]{24}(\?download=1)?$/;
// Markdown links permit mailto:, whereas external resource cards allow http(s) only.
const MARKDOWN_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:']);
const SIZE_UNITS = ['B', 'KB', 'MB', 'GB'];

const COURSE_STATUS_META = {
  draft: {
    key: 'courseStatus.draft',
    badgeClass: 'border border-warning-border bg-warning-bg text-warning',
  },
  published: {
    key: 'courseStatus.published',
    badgeClass: 'border border-success-border bg-success-bg text-success',
  },
  archived: {
    key: 'courseStatus.archived',
    badgeClass: 'border border-mountain bg-recessed text-ink-secondary',
  },
};

const isPrintableChar = (code) => code >= 32 && code !== 127;

// Strip ASCII control chars (e.g. tabs/newlines) that could disguise dangerous schemes before URL parsing.
const stripControlChars = (value) =>
  Array.from(value)
    .filter((ch) => isPrintableChar(ch.charCodeAt(0)))
    .join('');

const cleanUrlString = (rawUrl) => {
  if (typeof rawUrl !== 'string') return '';
  return stripControlChars(rawUrl).trim();
};

const parseAllowedProtocolUrl = (cleaned, allowedProtocols) => {
  try {
    const parsed = new URL(cleaned);
    return allowedProtocols.has(parsed.protocol) ? cleaned : '';
  } catch {
    return '';
  }
};

const formatScaledSize = (size, unitIdx) => {
  if (unitIdx === 0) return `${size} B`;
  const decimals = size >= 10 || unitIdx === 1 ? 1 : 2;
  return `${size.toFixed(decimals)} ${SIZE_UNITS[unitIdx]}`;
};

/**
 * Extracts a string ID from either a populated asset object (`_id`/`id`) or a raw ID string.
 *
 * @param {object|string|null|undefined} asset Asset reference.
 * @returns {string} Asset ID string, or `''` when absent.
 */
export const getAssetId = (asset) => {
  if (!asset) return '';
  if (typeof asset === 'string') return asset;
  return asset._id || asset.id || '';
};

/**
 * Formats a byte count into a compact human-readable string (`B`, `KB`, `MB`, `GB`).
 *
 * @param {number|string} bytes Raw file size in bytes.
 * @returns {string} Formatted size string (`'0 B'` for invalid or negative inputs).
 */
export const formatFileSize = (bytes) => {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return '0 B';
  let size = value;
  let unitIdx = 0;
  while (size >= 1024 && unitIdx < SIZE_UNITS.length - 1) {
    size /= 1024;
    unitIdx += 1;
  }
  return formatScaledSize(size, unitIdx);
};

/**
 * Sanitizes URLs inside Markdown links/images, allowing only protected `/api/files/...` paths
 * or `http:`, `https:`, and `mailto:` URLs.
 *
 * @param {string} rawUrl Untrusted URL from Markdown content.
 * @returns {string} Cleaned allowed URL, or `''` if rejected.
 */
export const sanitizeMarkdownUrl = (rawUrl) => {
  const cleaned = cleanUrlString(rawUrl);
  if (!cleaned) return '';
  if (MEDIA_PATH_REGEX.test(cleaned)) return cleaned;
  return parseAllowedProtocolUrl(cleaned, MARKDOWN_PROTOCOLS);
};

/**
 * Reports whether a URL points to a protected `/api/files/<24-hex-id>` media endpoint requiring the `lms_media` cookie.
 *
 * @param {string} url Candidate URL string.
 * @returns {boolean} `true` when the URL matches `MEDIA_PATH_REGEX`.
 */
export const isProtectedMediaPath = (url) =>
  typeof url === 'string' && MEDIA_PATH_REGEX.test(url);

/**
 * Validates that an external resource link uses strictly `http:` or `https:` after stripping control characters.
 *
 * @param {string} rawUrl Candidate external URL.
 * @returns {boolean} `true` when safe to render as an external anchor.
 */
export const isSafeExternalUrl = (rawUrl) => {
  const cleaned = cleanUrlString(rawUrl);
  if (!cleaned) return false;
  return Boolean(parseAllowedProtocolUrl(cleaned, EXTERNAL_PROTOCOLS));
};

/**
 * Returns the translation key and badge styling for a course status, defaulting unknown values to `published`.
 *
 * @param {'draft'|'published'|'archived'|string} status Course lifecycle status.
 * @returns {{ key: string, badgeClass: string }} Localization key and Tailwind badge classes.
 */
export const getCourseStatusMeta = (status) =>
  COURSE_STATUS_META[status] || COURSE_STATUS_META.published;

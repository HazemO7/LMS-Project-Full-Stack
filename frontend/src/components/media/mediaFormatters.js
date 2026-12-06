const MEDIA_PATH_REGEX = /^\/api\/files\/[0-9a-fA-F]{24}(\?download=1)?$/;
const MARKDOWN_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:']);
const SIZE_UNITS = ['B', 'KB', 'MB', 'GB'];

const COURSE_STATUS_META = {
  draft: {
    key: 'courseStatus.draft',
    badgeClass: 'bg-[#FEF3C7] text-[#92400E] ring-1 ring-[#FDE68A]',
  },
  published: {
    key: 'courseStatus.published',
    badgeClass: 'bg-[#D1FAE5] text-[#065F46] ring-1 ring-[#A7F3D0]',
  },
  archived: {
    key: 'courseStatus.archived',
    badgeClass: 'bg-[#E2E8F0] text-[#334155] ring-1 ring-[#CBD5E1]',
  },
};

const isPrintableChar = (code) => code >= 32 && code !== 127;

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

export const getAssetId = (asset) => {
  if (!asset) return '';
  if (typeof asset === 'string') return asset;
  return asset._id || asset.id || '';
};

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

export const sanitizeMarkdownUrl = (rawUrl) => {
  const cleaned = cleanUrlString(rawUrl);
  if (!cleaned) return '';
  if (MEDIA_PATH_REGEX.test(cleaned)) return cleaned;
  return parseAllowedProtocolUrl(cleaned, MARKDOWN_PROTOCOLS);
};

export const isProtectedMediaPath = (url) =>
  typeof url === 'string' && MEDIA_PATH_REGEX.test(url);

export const isSafeExternalUrl = (rawUrl) => {
  const cleaned = cleanUrlString(rawUrl);
  if (!cleaned) return false;
  return Boolean(parseAllowedProtocolUrl(cleaned, EXTERNAL_PROTOCOLS));
};

export const getCourseStatusMeta = (status) =>
  COURSE_STATUS_META[status] || COURSE_STATUS_META.published;

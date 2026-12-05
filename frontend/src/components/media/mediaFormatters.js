const MEDIA_PATH_REGEX = /^\/api\/files\/[0-9a-fA-F]{24}(\?download=1)?$/;
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

const stripControlChars = (value) => {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      out += value[i];
    }
  }
  return out;
};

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

export const getAssetId = (asset) => {
  if (!asset) return '';
  if (typeof asset === 'string') return asset;
  return asset._id || asset.id || '';
};

export const formatFileSize = (bytes) => {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return '0 B';
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB'];
  let size = value / 1024;
  let unitIdx = 0;
  while (size >= 1024 && unitIdx < units.length - 1) {
    size /= 1024;
    unitIdx += 1;
  }
  const decimals = size >= 10 || unitIdx === 0 ? 1 : 2;
  return `${size.toFixed(decimals)} ${units[unitIdx]}`;
};

export const sanitizeMarkdownUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string') return '';
  const cleaned = stripControlChars(rawUrl).trim();
  if (!cleaned) return '';
  if (MEDIA_PATH_REGEX.test(cleaned)) return cleaned;

  try {
    const parsed = new URL(cleaned);
    return ALLOWED_PROTOCOLS.has(parsed.protocol) ? cleaned : '';
  } catch {
    return '';
  }
};

export const isSafeExternalUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string') return false;
  const cleaned = stripControlChars(rawUrl).trim();
  if (!cleaned) return false;
  try {
    const parsed = new URL(cleaned);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const getCourseStatusMeta = (status) =>
  COURSE_STATUS_META[status] || COURSE_STATUS_META.published;

let linkRowCounter = 0;

export const createExternalLinkRow = (link = {}) => ({
  _key: `link-${++linkRowCounter}`,
  title: link?.title || '',
  url: link?.url || '',
});

export const normalizeExternalLinks = (links) =>
  Array.isArray(links) ? links.map(createExternalLinkRow) : [];

const isInvalidLinkEntry = (link) => {
  const title = (link?.title || '').trim();
  const url = (link?.url || '').trim();
  if (!title && !url) return false;
  if (!title) return true;
  return !isSafeExternalUrl(url);
};

const hasInvalidExternalLink = (links) => (links || []).some(isInvalidLinkEntry);

export const validateLessonResources = ({ content, videoSourceType, videoFile, externalLinks, t }) => {
  if (content !== undefined && !String(content).trim()) {
    return t('modal.lessonNotesRequired');
  }
  if (videoSourceType === 'uploaded_video' && !getAssetId(videoFile)) {
    return t('modal.videoFileRequired');
  }
  if (hasInvalidExternalLink(externalLinks)) {
    return t('modal.externalLinkInvalid');
  }
  return '';
};

const hasPopulatedLinkText = (link) =>
  Boolean((link?.title || '').trim() || (link?.url || '').trim());

const cleanExternalLinks = (links) =>
  (links || [])
    .filter(hasPopulatedLinkText)
    .map((link) => ({ title: (link.title || '').trim(), url: (link.url || '').trim() }));

const resolveVideoUrl = (videoSourceType, rawUrl) => {
  if (videoSourceType !== 'external_url') return '';
  return (rawUrl || '').trim();
};

const resolveVideoFileId = (videoSourceType, rawVideoFile) => {
  if (videoSourceType !== 'uploaded_video') return null;
  return getAssetId(rawVideoFile) || null;
};

export const buildLessonMediaPayload = (formData) => {
  const videoSourceType = formData.videoSourceType || 'none';
  return {
    title: formData.title,
    description: formData.description,
    content: formData.content,
    videoSourceType,
    videoUrl: resolveVideoUrl(videoSourceType, formData.videoUrl),
    videoFile: resolveVideoFileId(videoSourceType, formData.videoFile),
    attachments: (formData.attachments || []).map(getAssetId).filter(Boolean),
    externalLinks: cleanExternalLinks(formData.externalLinks),
  };
};


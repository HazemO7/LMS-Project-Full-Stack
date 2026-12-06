import { getAssetId, isSafeExternalUrl } from './mediaFormatters.js';

let linkRowCounter = 0;

export const EMPTY_LESSON_FORM = {
  title: '',
  description: '',
  content: '',
  videoSourceType: 'none',
  videoUrl: '',
  videoFile: null,
  attachments: [],
  externalLinks: [],
};

const asString = (value) => value || '';

const trimmed = (value) => asString(value).trim();

const asArray = (value) => (Array.isArray(value) ? value : []);

const normalizeLinkEntry = (link) => {
  const item = link || {};
  return { title: trimmed(item.title), url: trimmed(item.url) };
};

export const createExternalLinkRow = (link = {}) => {
  const item = link || {};
  return {
    _key: `link-${++linkRowCounter}`,
    title: asString(item.title),
    url: asString(item.url),
  };
};

export const normalizeExternalLinks = (links) => asArray(links).map(createExternalLinkRow);

const isInvalidLinkEntry = (link) => {
  const { title, url } = normalizeLinkEntry(link);
  if (!title) return Boolean(url);
  return !isSafeExternalUrl(url);
};

const isBlankNotes = (content) => content !== undefined && !String(content).trim();

const isMissingUploadedVideo = (videoSourceType, videoFile) =>
  videoSourceType === 'uploaded_video' && !getAssetId(videoFile);

export const validateLessonResources = ({ content, videoSourceType, videoFile, externalLinks, t }) => {
  if (isBlankNotes(content)) return t('modal.lessonNotesRequired');
  if (isMissingUploadedVideo(videoSourceType, videoFile)) return t('modal.videoFileRequired');
  if (asArray(externalLinks).some(isInvalidLinkEntry)) return t('modal.externalLinkInvalid');
  return '';
};

const hasPopulatedLinkText = (link) => Boolean(link.title || link.url);

const cleanExternalLinks = (links) =>
  asArray(links).map(normalizeLinkEntry).filter(hasPopulatedLinkText);

const resolveVideoUrl = (videoSourceType, rawUrl) => {
  if (videoSourceType !== 'external_url') return '';
  return trimmed(rawUrl);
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
    attachments: asArray(formData.attachments).map(getAssetId).filter(Boolean),
    externalLinks: cleanExternalLinks(formData.externalLinks),
  };
};

const resolveInitialSourceType = (src) => {
  if (src.videoSourceType) return src.videoSourceType;
  if (src.videoFile) return 'uploaded_video';
  return src.videoUrl ? 'external_url' : 'none';
};

export const buildLessonForm = (lessonData) => {
  const src = lessonData || {};
  return {
    title: asString(src.title),
    description: asString(src.description),
    content: asString(src.content),
    videoSourceType: resolveInitialSourceType(src),
    videoUrl: asString(src.videoUrl),
    videoFile: src.videoFile || null,
    attachments: asArray(src.attachments),
    externalLinks: normalizeExternalLinks(src.externalLinks),
  };
};

const deleteIfUnattached = (id, keptIds, deleteFile) => {
  if (id && !keptIds.has(id)) {
    deleteFile(id).catch(() => {});
  }
};

export const cleanupUnattachedPending = (pendingIds, deleteFile, keptIds = new Set()) => {
  pendingIds.forEach((id) => deleteIfUnattached(id, keptIds, deleteFile));
};

export const trackPendingAsset = (pendingIdsRef, asset) => {
  const id = getAssetId(asset);
  if (id) pendingIdsRef.current.push(id);
};

export const validateBeforeSubmit = ({ isUploading, formData, setNotesTab, setError, t }) => {
  if (isUploading) {
    setError(t('media.waitForUpload'));
    return false;
  }
  const resourceError = validateLessonResources({ ...formData, t });
  if (!resourceError) return true;
  if (!formData.content.trim()) setNotesTab('write');
  setError(resourceError);
  return false;
};

const extractLessonResponse = (res) => res.lesson || res.data || res;

export const submitLessonUpdate = async ({
  lessonId,
  formData,
  pendingIdsRef,
  updateLesson,
  deleteFile,
}) => {
  const payload = buildLessonMediaPayload(formData);
  const res = await updateLesson(lessonId, payload);
  const keptIds = new Set([payload.videoFile, ...payload.attachments].filter(Boolean));
  cleanupUnattachedPending(pendingIdsRef.current, deleteFile, keptIds);
  pendingIdsRef.current = [];
  return extractLessonResponse(res);
};

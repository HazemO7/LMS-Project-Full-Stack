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

export const validateLessonResources = ({ content, videoSourceType, videoFile, externalLinks, t }) => {
  if (content !== undefined && !String(content).trim()) {
    return t('modal.lessonNotesRequired');
  }
  if (videoSourceType === 'uploaded_video' && !getAssetId(videoFile)) {
    return t('modal.videoFileRequired');
  }
  if ((externalLinks || []).some(isInvalidLinkEntry)) {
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

const resolveInitialSourceType = (lessonData) => {
  if (lessonData?.videoSourceType) return lessonData.videoSourceType;
  if (lessonData?.videoFile) return 'uploaded_video';
  return lessonData?.videoUrl ? 'external_url' : 'none';
};

export const buildLessonForm = (lessonData) => ({
  title: lessonData?.title || '',
  description: lessonData?.description || '',
  content: lessonData?.content || '',
  videoSourceType: resolveInitialSourceType(lessonData),
  videoUrl: lessonData?.videoUrl || '',
  videoFile: lessonData?.videoFile || null,
  attachments: Array.isArray(lessonData?.attachments) ? lessonData.attachments : [],
  externalLinks: normalizeExternalLinks(lessonData?.externalLinks),
});

export const cleanupUnattachedPending = (pendingIds, deleteFile, keptIds = new Set()) => {
  pendingIds.forEach((id) => {
    if (id && !keptIds.has(id)) {
      deleteFile(id).catch(() => {});
    }
  });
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
  return res.lesson || res.data || res;
};

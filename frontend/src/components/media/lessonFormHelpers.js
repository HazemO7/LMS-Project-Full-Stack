/**
 * @file Pure form state builders, validation, payload serialization, and orphan-upload cleanup for lesson editing.
 */

import { getAssetId, isSafeExternalUrl } from './mediaFormatters.js';

// Monotonic counter assigns stable React keys to editable external-link rows without relying on array indices.
let linkRowCounter = 0;

/**
 * Default blank state used when initializing a new lesson form.
 * @type {{ title: string, description: string, content: string, videoSourceType: string, videoUrl: string, videoFile: null, attachments: Array, externalLinks: Array }}
 */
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

/**
 * Creates a keyed external-link row object for controlled form editing.
 *
 * @param {{ title?: string, url?: string }} [link={}] Initial link values.
 * @returns {{ _key: string, title: string, url: string }} Keyed row entry.
 */
export const createExternalLinkRow = (link = {}) => {
  const item = link || {};
  return {
    _key: `link-${++linkRowCounter}`,
    title: asString(item.title),
    url: asString(item.url),
  };
};

/**
 * Converts an API external-links array into keyed rows suitable for React list rendering.
 *
 * @param {Array<{ title?: string, url?: string }>} links Raw external link entries.
 * @returns {Array<{ _key: string, title: string, url: string }>} Keyed row array.
 */
export const normalizeExternalLinks = (links) => asArray(links).map(createExternalLinkRow);

// Partial rows are rejected; populated rows must provide a title and a safe http/https URL.
const isInvalidLinkEntry = (link) => {
  const { title, url } = normalizeLinkEntry(link);
  if (!title) return Boolean(url);
  return !isSafeExternalUrl(url);
};

const isBlankNotes = (content) => content !== undefined && !String(content).trim();

const isMissingUploadedVideo = (videoSourceType, videoFile) =>
  videoSourceType === 'uploaded_video' && !getAssetId(videoFile);

/**
 * Validates required lesson notes, uploaded video presence, and external link title/URL safety.
 *
 * @param {object} options Validation inputs.
 * @param {string|undefined} options.content Markdown notes string.
 * @param {'none'|'external_url'|'uploaded_video'} options.videoSourceType Selected video source mode.
 * @param {object|string|null} options.videoFile Uploaded video asset or ID.
 * @param {Array<{ title?: string, url?: string }>} options.externalLinks Editable link rows.
 * @param {Function} options.t Translation function.
 * @returns {string} Localized validation error message, or `''` when valid.
 */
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

/**
 * Builds the API payload for creating or updating a lesson, stripping inactive video fields and empty links.
 *
 * @param {object} formData Controlled lesson form state.
 * @returns {object} Sanitized lesson media payload with asset IDs.
 */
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

/**
 * Hydrates lesson form state from an existing lesson record, inferring legacy `videoSourceType` when absent.
 *
 * @param {object|null} lessonData Lesson document from the API.
 * @returns {object} Normalized controlled form state.
 */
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

/**
 * Best-effort cleanup that deletes pending uploaded files not referenced by the saved lesson.
 *
 * @param {Array<string>} pendingIds Asset IDs uploaded during the current editing session.
 * @param {Function} deleteFile Async delete helper receiving an asset ID.
 * @param {Set<string>} [keptIds=new Set()] Asset IDs retained in the saved lesson payload.
 * @returns {void}
 */
export const cleanupUnattachedPending = (pendingIds, deleteFile, keptIds = new Set()) => {
  pendingIds.forEach((id) => deleteIfUnattached(id, keptIds, deleteFile));
};

/**
 * Records a newly uploaded asset ID so it can be cleaned up if the user cancels or replaces it before saving.
 *
 * @param {{ current: Array<string> }} pendingIdsRef Mutable ref accumulating pending asset IDs.
 * @param {object|string} asset Newly uploaded asset or ID.
 * @returns {void}
 */
export const trackPendingAsset = (pendingIdsRef, asset) => {
  const id = getAssetId(asset);
  if (id) pendingIdsRef.current.push(id);
};

/**
 * Blocks lesson submission while uploads are still active or resource validation fails.
 *
 * @param {object} options Guard options.
 * @param {boolean} options.isUploading Whether any file upload/removal is currently in progress.
 * @param {object} options.formData Controlled lesson form state.
 * @param {Function} options.setNotesTab Switches back to `'write'` when required notes are blank.
 * @param {Function} options.setError Error banner setter.
 * @param {Function} options.t Translation function.
 * @returns {boolean} `true` when submission may proceed.
 */
export const validateBeforeSubmit = ({ isUploading, formData, setNotesTab, setError, t }) => {
  if (isUploading) {
    setError(t('media.waitForUpload'));
    return false;
  }
  const resourceError = validateLessonResources({ ...formData, t });
  if (!resourceError) return true;
  // Return focus context to the textarea so the user sees which required field failed.
  if (!formData.content.trim()) setNotesTab('write');
  setError(resourceError);
  return false;
};

const extractLessonResponse = (res) => res.lesson || res.data || res;

/**
 * Persists lesson edits and cleans up any session-uploaded pending files excluded from the final payload.
 *
 * @param {object} options Update options.
 * @param {string} options.lessonId Target lesson ID.
 * @param {object} options.formData Controlled lesson form state.
 * @param {{ current: Array<string> }} options.pendingIdsRef Ref of asset IDs uploaded during this edit session.
 * @param {Function} options.updateLesson API update function receiving `(lessonId, payload)`.
 * @param {Function} options.deleteFile Async delete helper for orphaned pending assets.
 * @returns {Promise<object>} Updated lesson record unwrapped from the API response.
 */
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

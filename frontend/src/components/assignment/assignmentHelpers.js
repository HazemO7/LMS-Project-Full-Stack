/**
 * @file Pure helpers, constants, validation, and payload builders for assignments,
 * student submissions, and instructor grading workflows.
 */

import { getAssetId, isSafeExternalUrl } from '../media/mediaFormatters';

export const PROMPT_ATTACHMENT_ACCEPT = '.pdf,application/pdf,image/jpeg,image/png,image/webp';
export const SUBMISSION_FILE_ACCEPT = '.pdf,application/pdf,image/jpeg,image/png,image/webp';
export const MAX_PROMPT_ATTACHMENTS = 10;
export const MAX_SUBMISSION_FILES = 5;
export const SUBMISSION_FILTER_KEYS = ['all', 'submitted', 'resubmit_requested', 'graded', 'late'];

const SUBMISSION_STATUS_META = {
  submitted: {
    key: 'submission.statusSubmitted',
    badgeClass: 'border border-valley-line bg-valley text-valley-ink',
  },
  resubmit_requested: {
    key: 'submission.statusResubmitRequested',
    badgeClass: 'border border-warning-border bg-warning-bg text-warning',
  },
  graded: {
    key: 'submission.statusGraded',
    badgeClass: 'border border-success-border bg-success-bg text-success',
  },
  not_submitted: {
    key: 'submission.statusNotSubmitted',
    badgeClass: 'border border-mountain bg-recessed text-ink-secondary',
  },
};

/**
 * Extracts a normalized string ID from an entity object or raw ID value.
 * @param {object|string|null|undefined} item - Entity object or identifier.
 * @returns {string} Normalized entity ID, or an empty string if missing.
 */
export const getEntityId = (item) => getAssetId(item);

/**
 * Resolves the owning module ID from a populated or unpopulated assignment.
 * @param {object|null|undefined} assignment - Assignment record.
 * @returns {string|null} Module ID, or `null` for course-final assignments.
 */
export const getAssignmentModuleId = (assignment) => {
  if (!assignment?.module) return null;
  if (typeof assignment.module === 'object') return getEntityId(assignment.module) || null;
  return assignment.module;
};

const padTwo = (value) => String(value).padStart(2, '0');

/**
 * Formats an ISO timestamp into the local `YYYY-MM-DDTHH:mm` string required by `<input type="datetime-local">`.
 * @param {string|null|undefined} isoDate - ISO date string from the API.
 * @returns {string} Local datetime input value, or an empty string if invalid.
 */
export const toDatetimeLocalValue = (isoDate) => {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = padTwo(date.getMonth() + 1);
  const day = padTwo(date.getDate());
  const hours = padTwo(date.getHours());
  const minutes = padTwo(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
};

/**
 * Converts a local `datetime-local` input string back into a UTC ISO timestamp.
 * Returns `null` when cleared and `undefined` when unparseable so validation can distinguish them.
 * @param {string|null|undefined} localStr - Value from `<input type="datetime-local">`.
 * @returns {string|null|undefined} UTC ISO string, `null` for empty input, or `undefined` if invalid.
 */
export const fromDatetimeLocalValue = (localStr) => {
  const trimmed = String(localStr || '').trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
};

/**
 * Formats an ISO assignment/submission date using the active UI locale.
 * @param {string|null|undefined} isoDate - ISO date string.
 * @param {string} lang - Active language code (`'ar'` or `'en'`).
 * @returns {string} Localized medium date with short time, or an empty string if invalid.
 */
export const formatAssignmentDate = (isoDate, lang) => {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const locale = lang === 'ar' ? 'ar-EG' : 'en-US';
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  } catch {
    return date.toLocaleString();
  }
};

/**
 * Checks whether `nowMs` has passed the assignment's due timestamp.
 * @param {string|null|undefined} dueDate - ISO due date string.
 * @param {number} [nowMs=Date.now()] - Current epoch time in milliseconds.
 * @returns {boolean} `true` when a valid due date exists and is strictly in the past.
 */
export const isPastDueDate = (dueDate, nowMs = Date.now()) => {
  if (!dueDate) return false;
  const parsedMs = Date.parse(dueDate);
  return Number.isFinite(parsedMs) && nowMs > parsedMs;
};

// Graded submissions stay locked for different reasons; resubmit_requested intentionally
// bypasses late-submission cutoffs so students can fulfill instructor revision requests.
const isLateBlockedForStatus = (assignment, status, isPastDue) => {
  if (status === 'graded' || status === 'resubmit_requested') return false;
  if (!isPastDue) return false;
  return !assignment?.allowLateSubmission;
};

/**
 * Derives editability and deadline flags for a student's submission panel.
 * @param {object} params - Lock computation inputs.
 * @param {object|null|undefined} params.assignment - Assignment metadata (`dueDate`, `allowLateSubmission`).
 * @param {object|null|undefined} params.submission - Existing student submission, if any.
 * @param {number} [params.nowMs=Date.now()] - Reference timestamp for deadline evaluation.
 * @returns {{isGraded: boolean, isResubmitRequested: boolean, isPastDue: boolean, isLateBlocked: boolean, canEdit: boolean}} Computed lock state.
 */
export const computeSubmissionLockState = ({ assignment, submission, nowMs = Date.now() }) => {
  const status = submission?.status || '';
  const isGraded = status === 'graded';
  const isResubmitRequested = status === 'resubmit_requested';
  const isPastDue = isPastDueDate(assignment?.dueDate, nowMs);
  const isLateBlocked = isLateBlockedForStatus(assignment, status, isPastDue);
  return {
    isGraded,
    isResubmitRequested,
    isPastDue,
    isLateBlocked,
    canEdit: !isGraded && !isLateBlocked,
  };
};

/**
 * Returns the i18n label key and badge classes for a submission status.
 * @param {string|null|undefined} status - Submission status (`submitted`, `resubmit_requested`, `graded`, or empty).
 * @returns {{key: string, badgeClass: string}} Status display metadata, defaulting to `not_submitted`.
 */
export const getSubmissionStatusMeta = (status) =>
  SUBMISSION_STATUS_META[status] || SUBMISSION_STATUS_META.not_submitted;

/**
 * Resolves the display name of the instructor/admin who graded a submission.
 * @param {object|string|null|undefined} gradedBy - Populated grader object or ID.
 * @param {Function} t - Translation function.
 * @returns {string} Grader name, or a deleted-grader fallback label.
 */
export const getGraderDisplayName = (gradedBy, t) => {
  if (!gradedBy || typeof gradedBy !== 'object') return t('grading.deletedGrader');
  return gradedBy.name || t('grading.deletedGrader');
};

const classifySubmissionFile = (item, buckets) => {
  if (!item || typeof item !== 'object') return;
  if (item.kind === 'image') {
    buckets.images.push(item);
    return;
  }
  if (item.kind === 'document' || item.mimeType === 'application/pdf') {
    buckets.pdfDocs.push(item);
    return;
  }
  buckets.otherFiles.push(item);
};

/**
 * Splits submission file assets into PDF documents, images, and other downloadable files.
 * @param {Array<object>} [files=[]] - FileAsset records attached to a submission.
 * @returns {{pdfDocs: Array<object>, images: Array<object>, otherFiles: Array<object>}} Categorized file buckets.
 */
export const partitionSubmissionFiles = (files = []) => {
  const buckets = { pdfDocs: [], images: [], otherFiles: [] };
  const list = Array.isArray(files) ? files : [];
  list.forEach((item) => classifySubmissionFile(item, buckets));
  return buckets;
};

const createEmptyAssignmentForm = (defaultModuleId) => ({
  title: '',
  instructions: '',
  module: defaultModuleId || '',
  order: '0',
  maxPoints: '100',
  dueDate: '',
  allowLateSubmission: true,
  isPublished: false,
  attachments: [],
});

const getAssignmentOrderStr = (assignment) => String(assignment.order ?? 0);
const getAssignmentMaxPointsStr = (assignment) => String(assignment.maxPoints ?? 100);
const getAssignmentAttachments = (assignment) =>
  Array.isArray(assignment.attachments) ? assignment.attachments : [];

const hydrateExistingAssignment = (assignment) => ({
  title: assignment.title || '',
  instructions: assignment.instructions || '',
  module: getAssignmentModuleId(assignment) || '',
  order: getAssignmentOrderStr(assignment),
  maxPoints: getAssignmentMaxPointsStr(assignment),
  dueDate: toDatetimeLocalValue(assignment.dueDate),
  allowLateSubmission: assignment.allowLateSubmission ?? true,
  isPublished: Boolean(assignment.isPublished),
  attachments: getAssignmentAttachments(assignment),
});

/**
 * Creates initial assignment modal form state for create or edit mode.
 * @param {object|null|undefined} initialAssignment - Existing assignment to edit, or falsy for create mode.
 * @param {string|null} [defaultModuleId=null] - Pre-selected module ID for new assignments.
 * @returns {object} Controlled form state object.
 */
export const hydrateAssignmentForm = (initialAssignment, defaultModuleId = null) =>
  initialAssignment
    ? hydrateExistingAssignment(initialAssignment)
    : createEmptyAssignmentForm(defaultModuleId);

const parseStrictNumber = (rawValue) => {
  const text = String(rawValue ?? '').trim();
  if (!text) return null;
  const num = Number(text);
  return Number.isFinite(num) ? num : null;
};

const isValidMaxPoints = (rawValue) => {
  const maxPoints = parseStrictNumber(rawValue);
  if (maxPoints === null) return false;
  return maxPoints >= 1 && maxPoints <= 1000;
};

const isValidOrder = (rawValue) => {
  const normalized = rawValue === '' ? '0' : rawValue;
  const order = parseStrictNumber(normalized);
  if (order === null) return false;
  return Number.isInteger(order) && order >= 0;
};

const validateAssignmentNumbers = (formState, t) => {
  if (!isValidMaxPoints(formState.maxPoints)) return t('assignment.errMaxPointsRange');
  if (!isValidOrder(formState.order)) return t('assignment.errOrderRange');
  if (formState.dueDate && fromDatetimeLocalValue(formState.dueDate) === undefined) {
    return t('assignment.errDueDateInvalid');
  }
  return '';
};

const validateTitle = (rawTitle, t) => {
  const title = String(rawTitle || '').trim();
  if (!title) return t('assignment.errTitleRequired');
  return title.length > 200 ? t('assignment.errTitleLength') : '';
};

const validateInstructions = (rawInstructions, t) => {
  const instructions = String(rawInstructions || '').trim();
  if (!instructions) return t('assignment.errInstructionsRequired');
  return instructions.length > 20000 ? t('assignment.errInstructionsLength') : '';
};

/**
 * Extracts unique non-empty asset IDs from a list of asset objects or raw IDs.
 * @param {Array<object|string>} [assets=[]] - Uploaded or hydrated file assets.
 * @returns {Array<string>} Deduplicated asset ID list preserving insertion order.
 */
export const dedupeAssetIds = (assets = []) => {
  const list = Array.isArray(assets) ? assets : [];
  return [...new Set(list.map(getEntityId).filter(Boolean))];
};

/**
 * Validates assignment create/edit form fields against API constraints.
 * @param {object} formState - Controlled assignment modal state.
 * @param {Function} t - Translation function for error messages.
 * @returns {string} First localized validation error message, or an empty string if valid.
 */
export const validateAssignmentForm = (formState, t) => {
  const titleErr = validateTitle(formState.title, t);
  if (titleErr) return titleErr;
  const instructionsErr = validateInstructions(formState.instructions, t);
  if (instructionsErr) return instructionsErr;
  const attachmentIds = dedupeAssetIds(formState.attachments);
  if (attachmentIds.length > MAX_PROMPT_ATTACHMENTS) {
    return t('assignment.errAttachmentsMax', { max: MAX_PROMPT_ATTACHMENTS });
  }
  return validateAssignmentNumbers(formState, t);
};

const parseOrderNumber = (rawOrder) => (rawOrder === '' ? 0 : Number(rawOrder));

// datetime-local inputs truncate seconds/milliseconds, so preserve the original ISO string
// unchanged when the user did not modify the due date field.
const resolveDueDateIso = (rawDueDate, initialDueDate) => {
  if (!rawDueDate) return null;
  if (initialDueDate && rawDueDate === toDatetimeLocalValue(initialDueDate)) {
    return initialDueDate;
  }
  return fromDatetimeLocalValue(rawDueDate);
};

/**
 * Serializes assignment form state into the API create/update request body.
 * @param {object} formState - Controlled assignment modal state.
 * @param {object} options - Serialization options.
 * @param {string} options.courseId - Owning course ID (attached only on create).
 * @param {boolean} options.isEdit - Whether building an update payload.
 * @param {string|null} [options.initialDueDate=null] - Original dueDate ISO string for lossless round-tripping.
 * @returns {object} Request payload for `assignmentsAPI.create` or `assignmentsAPI.update`.
 */
export const buildAssignmentPayload = (
  formState,
  { courseId, isEdit, initialDueDate = null }
) => {
  const payload = {
    module: formState.module || null,
    order: parseOrderNumber(formState.order),
    title: String(formState.title || '').trim(),
    instructions: String(formState.instructions || '').trim(),
    attachments: dedupeAssetIds(formState.attachments),
    maxPoints: Number(formState.maxPoints),
    dueDate: resolveDueDateIso(formState.dueDate, initialDueDate),
    allowLateSubmission: Boolean(formState.allowLateSubmission),
    isPublished: Boolean(formState.isPublished),
  };
  if (!isEdit) payload.course = courseId;
  return payload;
};

const validateSubmissionLengths = (cleanText, cleanUrl, t) => {
  if (cleanText.length > 20000) return t('submission.errTextLength');
  if (cleanUrl.length > 2000) return t('submission.errUrlLength');
  if (cleanUrl && !isSafeExternalUrl(cleanUrl)) return t('submission.errUrlInvalid');
  return '';
};

const hasAnySubmissionInput = (cleanText, cleanUrl, fileIds) => {
  if (cleanText || cleanUrl) return true;
  return fileIds.length > 0;
};

/**
 * Validates student submission text, external URL safety/length, file cap, and non-emptiness.
 * @param {object} params - Submission inputs.
 * @param {string} params.text - Free-text response.
 * @param {string} params.externalUrl - Optional external submission URL.
 * @param {Array<object|string>} params.files - Attached private submission file assets.
 * @param {Function} params.t - Translation function.
 * @returns {string} Localized validation error message, or an empty string if valid.
 */
export const validateStudentSubmission = ({ text, externalUrl, files, t }) => {
  const cleanText = String(text || '').trim();
  const cleanUrl = String(externalUrl || '').trim();
  const lengthErr = validateSubmissionLengths(cleanText, cleanUrl, t);
  if (lengthErr) return lengthErr;

  const fileIds = dedupeAssetIds(files);
  if (fileIds.length > MAX_SUBMISSION_FILES) {
    return t('media.maxFilesExceeded', { max: MAX_SUBMISSION_FILES });
  }
  return hasAnySubmissionInput(cleanText, cleanUrl, fileIds) ? '' : t('submission.errEmpty');
};

/**
 * Serializes trimmed text, URL, and deduplicated private file IDs for `PUT /submission`.
 * @param {object} params - Submission form values.
 * @param {string} params.text - Free-text response.
 * @param {string} params.externalUrl - Optional external URL.
 * @param {Array<object|string>} params.files - Attached file assets.
 * @returns {{text: string, externalUrl: string, files: Array<string>}} API request body.
 */
export const buildSubmissionPayload = ({ text, externalUrl, files }) => ({
  text: String(text || '').trim(),
  externalUrl: String(externalUrl || '').trim(),
  files: dedupeAssetIds(files),
});

const isScoreInRange = (scoreInput, maxPoints) => {
  const score = parseStrictNumber(scoreInput);
  if (score === null || score < 0) return false;
  return score <= Number(maxPoints);
};

/**
 * Validates instructor grading inputs; requesting resubmission requires feedback instead of a score.
 * @param {object} params - Grading form inputs.
 * @param {'graded'|'resubmit_requested'} params.decision - Selected grading outcome.
 * @param {string|number} params.scoreInput - Raw score input string or number.
 * @param {string} params.feedback - Instructor feedback text.
 * @param {number} params.maxPoints - Assignment maximum point value.
 * @param {Function} params.t - Translation function.
 * @returns {string} Localized validation error message, or an empty string if valid.
 */
export const validateGradeForm = ({ decision, scoreInput, feedback, maxPoints, t }) => {
  const cleanFeedback = String(feedback || '').trim();
  if (cleanFeedback.length > 5000) return t('grading.errFeedbackLength');
  if (decision === 'resubmit_requested') {
    return cleanFeedback ? '' : t('grading.errFeedbackRequired');
  }
  return isScoreInRange(scoreInput, maxPoints)
    ? ''
    : t('grading.errScoreRange', { max: maxPoints });
};

/**
 * Builds the grading request body, attaching `expectedSubmissionCount` for optimistic concurrency control.
 * @param {object} params - Grading submission fields.
 * @param {'graded'|'resubmit_requested'} params.decision - Selected grading outcome.
 * @param {string|number} params.scoreInput - Score value (sent only when `decision === 'graded'`).
 * @param {string} params.feedback - Trimmed instructor feedback.
 * @param {number} [params.expectedSubmissionCount] - Revision number viewed by the grader to detect 409 conflicts.
 * @returns {object} API payload for `assignmentsAPI.gradeSubmission`.
 */
export const buildGradePayload = ({ decision, scoreInput, feedback, expectedSubmissionCount }) => {
  const payload = {
    status: decision,
    feedback: String(feedback || '').trim(),
  };
  if (decision === 'graded') {
    payload.score = Number(scoreInput);
  }
  if (Number.isInteger(expectedSubmissionCount) && expectedSubmissionCount >= 1) {
    payload.expectedSubmissionCount = expectedSubmissionCount;
  }
  return payload;
};

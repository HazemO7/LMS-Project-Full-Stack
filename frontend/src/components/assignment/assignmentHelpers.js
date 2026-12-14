import { getAssetId, isSafeExternalUrl } from '../media/mediaFormatters';

export const PROMPT_ATTACHMENT_ACCEPT = '.pdf,application/pdf,image/jpeg,image/png,image/webp';
export const SUBMISSION_FILE_ACCEPT = '.pdf,application/pdf,image/jpeg,image/png,image/webp';
export const MAX_PROMPT_ATTACHMENTS = 10;
export const MAX_SUBMISSION_FILES = 5;
export const SUBMISSION_FILTER_KEYS = ['all', 'submitted', 'resubmit_requested', 'graded', 'late'];

const SUBMISSION_STATUS_META = {
  submitted: {
    key: 'submission.statusSubmitted',
    badgeClass: 'bg-[#CCFBF1] text-[#0F766E]',
  },
  resubmit_requested: {
    key: 'submission.statusResubmitRequested',
    badgeClass: 'bg-[#FEF3C7] text-[#92400E]',
  },
  graded: {
    key: 'submission.statusGraded',
    badgeClass: 'bg-[#D1FAE5] text-[#065F46]',
  },
  not_submitted: {
    key: 'submission.statusNotSubmitted',
    badgeClass: 'bg-[#E6F7F5] text-[#335C5D]',
  },
};

export const getEntityId = (item) => getAssetId(item);

export const getAssignmentModuleId = (assignment) => {
  if (!assignment?.module) return null;
  if (typeof assignment.module === 'object') return getEntityId(assignment.module) || null;
  return assignment.module;
};

const padTwo = (value) => String(value).padStart(2, '0');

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

export const fromDatetimeLocalValue = (localStr) => {
  const trimmed = String(localStr || '').trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
};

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

export const isPastDueDate = (dueDate, nowMs = Date.now()) => {
  if (!dueDate) return false;
  const parsedMs = Date.parse(dueDate);
  return Number.isFinite(parsedMs) && nowMs > parsedMs;
};

const isLateBlockedForStatus = (assignment, status, isPastDue) => {
  if (status === 'graded' || status === 'resubmit_requested') return false;
  if (!isPastDue) return false;
  return !assignment?.allowLateSubmission;
};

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

export const getSubmissionStatusMeta = (status) =>
  SUBMISSION_STATUS_META[status] || SUBMISSION_STATUS_META.not_submitted;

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

export const dedupeAssetIds = (assets = []) => {
  const list = Array.isArray(assets) ? assets : [];
  return [...new Set(list.map(getEntityId).filter(Boolean))];
};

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

const resolveDueDateIso = (rawDueDate, initialDueDate) => {
  if (!rawDueDate) return null;
  if (initialDueDate && rawDueDate === toDatetimeLocalValue(initialDueDate)) {
    return initialDueDate;
  }
  return fromDatetimeLocalValue(rawDueDate);
};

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

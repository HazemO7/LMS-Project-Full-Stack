import { formatAssignmentDate } from '../assignment/assignmentHelpers';
import { sortAssignments, sortQuizzes } from '../course/useCurriculumNavigation';

export const GRADEBOOK_SORT_OPTIONS = [
  'enrolled_desc',
  'enrolled_asc',
  'name_asc',
  'name_desc',
];

export const DEFAULT_GRADEBOOK_LIMIT = 25;
export const DEFAULT_EXPORT_LIMIT = 5000;

export const GRADEBOOK_TONE_CLASSES = {
  neutral: 'bg-[#E6F7F5] text-[#335C5D]',
  info: 'bg-[#CCFBF1] text-[#0F766E]',
  warning: 'bg-[#FEF3C7] text-[#92400E]',
  success: 'bg-[#D1FAE5] text-[#065F46]',
  danger: 'bg-[#FEF2F2] text-[#991B1B] ring-1 ring-[#FECACA]',
};

const ASSIGNMENT_VALID_STATUSES = new Set([
  'submitted',
  'resubmit_requested',
  'graded',
]);

const ASSIGNMENT_STATUS_MAP = {
  not_submitted: { badgeKey: 'gradebook.statusNotSubmitted', tone: 'neutral' },
  submitted: { badgeKey: 'gradebook.statusNeedsGrading', tone: 'info' },
  resubmit_requested: { badgeKey: 'gradebook.statusResubmitRequested', tone: 'warning' },
  graded: { badgeKey: 'gradebook.statusGraded', tone: 'success' },
};

const STATIC_QUIZ_DISPLAY = {
  not_attempted: {
    status: 'not_attempted',
    scoreText: '—',
    badgeKey: 'gradebook.statusNotAttempted',
    tone: 'neutral',
    attemptsUsed: 0,
  },
  in_progress: {
    status: 'in_progress',
    scoreText: '—',
    badgeKey: 'gradebook.statusInProgress',
    tone: 'info',
    attemptsUsed: 0,
  },
};

const parseNumeric = (value) => {
  if (value === null || value === undefined) return null;
  if (value === '' || typeof value === 'boolean') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

const toNonNegativeInt = (value, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : fallback;
};

const toPositiveInt = (value, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) && num >= 1 ? Math.trunc(num) : fallback;
};

const getEntityId = (item) => {
  if (!item) return '';
  return String(item._id || item.id || '');
};

const normalizePagination = (raw) => {
  const source = raw || {};
  return {
    page: toPositiveInt(source.page, 1),
    limit: toPositiveInt(source.limit, DEFAULT_GRADEBOOK_LIMIT),
    total: toNonNegativeInt(source.total, 0),
    totalPages: toPositiveInt(source.totalPages, 1),
  };
};

const normalizeAssessments = (raw) => {
  const source = raw || {};
  return {
    quizzes: Array.isArray(source.quizzes) ? source.quizzes : [],
    assignments: Array.isArray(source.assignments) ? source.assignments : [],
    totalLessons: toNonNegativeInt(source.totalLessons, 0),
    totalPossiblePoints: Math.max(0, parseNumeric(source.totalPossiblePoints) ?? 0),
  };
};

/**
 * Clamps a numeric score into [0, maxPoints], falling back to 0 for non-numeric inputs.
 */
export const clampPointsToMax = (earned, maxPoints) => {
  const safeEarned = parseNumeric(earned) ?? 0;
  const safeMax = Math.max(0, parseNumeric(maxPoints) ?? 0);
  return Math.min(Math.max(0, safeEarned), safeMax);
};

/**
 * Computes rounded overall grade percentage, returning null when totalPoints is 0 or invalid.
 */
export const computeOverallGradePercentage = (earnedPoints, totalPoints) => {
  const total = parseNumeric(totalPoints);
  if (total === null || total <= 0) return null;
  const earned = Math.max(0, parseNumeric(earnedPoints) ?? 0);
  return Math.round((earned / total) * 100);
};

/**
 * Formats accumulated or individual points to at most 4 decimals without trailing zeros.
 */
export const formatPointsValue = (value) => {
  const num = parseNumeric(value);
  if (num === null) return '0';
  const rounded = Number(num.toFixed(4));
  return String(rounded === 0 ? 0 : rounded);
};

/**
 * Formats a grade or progress percentage for display, returning '—' when null/non-finite.
 */
export const formatGradePercentage = (value) => {
  const num = parseNumeric(value);
  if (num === null) return '—';
  return `${Math.round(num)}%`;
};

/**
 * Clamps a progress percentage to an integer width in [0, 100].
 */
export const clampProgressWidth = (value) => {
  const num = parseNumeric(value);
  if (num === null || num <= 0) return 0;
  return num >= 100 ? 100 : Math.round(num);
};

/**
 * Formats an ISO timestamp for gradebook cells using formatAssignmentDate, falling back to '—'.
 */
export const formatGradebookDate = (isoDate, lang) =>
  formatAssignmentDate(isoDate, lang) || '—';

/**
 * Builds an ASCII-safe fallback CSV filename for client-side gradebook downloads.
 */
export const buildFallbackCsvFilename = (courseTitle) => {
  const cleaned = String(courseTitle || '')
    .replace(/[/\\]+/g, ' ')
    .replace(/[^a-zA-Z0-9._-\s]+/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80)
    .replace(/^[-._]+|[-._]+$/g, '')
    .toLowerCase();
  return cleaned ? `${cleaned}-gradebook.csv` : 'gradebook.csv';
};

const hasBrowserDownloadApi = () =>
  typeof document !== 'undefined' && typeof URL !== 'undefined';

/**
 * Triggers a browser file download for a Blob and revokes the temporary object URL after 1s.
 */
export const triggerBlobDownload = (blob, filename) => {
  if (!blob || !hasBrowserDownloadApi()) return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename || 'gradebook.csv';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * Normalizes a GET /api/courses/:id/gradebook response envelope with safe defaults.
 */
export const normalizeGradebookPayload = (res) => {
  const data = res?.data || res || {};
  return {
    course: data.course || null,
    assessments: normalizeAssessments(data.assessments),
    students: Array.isArray(data.students) ? data.students : [],
    pagination: normalizePagination(data.pagination),
    exportLimit: toPositiveInt(data.exportLimit, DEFAULT_EXPORT_LIMIT),
  };
};

const parseNonNegative = (value) => Math.max(0, parseNumeric(value) ?? 0);

const buildExpiredQuizDisplay = (safeTotal, attemptsUsed) => ({
  status: 'expired',
  scoreText: `0 / ${formatPointsValue(safeTotal)}`,
  badgeKey: 'gradebook.statusExpiredZero',
  tone: 'danger',
  attemptsUsed,
});

const formatSubmittedQuizDisplay = (cell, safeTotal, attemptsUsed) => {
  const clamped = clampPointsToMax(cell.earnedPoints, safeTotal);
  const passed = Boolean(cell.passed);
  return {
    status: 'submitted',
    scoreText: `${formatPointsValue(clamped)} / ${formatPointsValue(safeTotal)}`,
    badgeKey: passed ? 'gradebook.statusPassed' : 'gradebook.statusFailed',
    tone: passed ? 'success' : 'danger',
    attemptsUsed,
  };
};

/**
 * Maps a gradebook quiz cell and totalPoints into display text, translation key, and badge tone.
 */
export const getQuizCellDisplay = (cell, totalPoints) => {
  const safeCell = cell || {};
  const safeTotal = parseNonNegative(totalPoints);
  const status = safeCell.status || 'not_attempted';
  const attemptsUsed = toNonNegativeInt(safeCell.attemptsUsed, 0);
  if (status === 'expired') return buildExpiredQuizDisplay(safeTotal, attemptsUsed);
  if (status === 'submitted') return formatSubmittedQuizDisplay(safeCell, safeTotal, attemptsUsed);
  return STATIC_QUIZ_DISPLAY[status] || STATIC_QUIZ_DISPLAY.not_attempted;
};

const normalizeAssignmentStatus = (rawStatus) =>
  ASSIGNMENT_STATUS_MAP[rawStatus] ? rawStatus : 'not_submitted';

const formatAssignmentScore = (status, score, safeMax) =>
  status === 'graded'
    ? `${formatPointsValue(clampPointsToMax(score, safeMax))} / ${formatPointsValue(safeMax)}`
    : '—';

/**
 * Maps a gradebook assignment cell and maxPoints into display text, translation key, badge tone, and lateness.
 */
export const getAssignmentCellDisplay = (cell, maxPoints) => {
  const safeCell = cell || {};
  const safeMax = parseNonNegative(maxPoints);
  const status = normalizeAssignmentStatus(safeCell.status);
  const meta = ASSIGNMENT_STATUS_MAP[status];
  return {
    status,
    scoreText: formatAssignmentScore(status, safeCell.score, safeMax),
    badgeKey: meta.badgeKey,
    tone: meta.tone,
    isLate: Boolean(safeCell.isLate),
  };
};

const filterPublished = (items) => {
  const list = Array.isArray(items) ? items : [];
  return list.filter((item) => item && item.isPublished !== false);
};

const resolveStudentQuizCell = (quiz, attemptsUsed) => {
  if (attemptsUsed > 0) {
    return {
      status: 'submitted',
      earnedPoints: quiz.bestEarnedPoints,
      passed: Boolean(quiz.passed),
      attemptsUsed,
    };
  }
  const status = quiz.hasInProgressAttempt ? 'in_progress' : 'not_attempted';
  return { status, earnedPoints: null, passed: false, attemptsUsed: 0 };
};

const mapStudentQuizRow = (quiz) => {
  const totalPoints = Math.max(0, parseNumeric(quiz.totalPoints) ?? 0);
  const attemptsUsed = toNonNegativeInt(quiz.attemptsUsed, 0);
  const cell = resolveStudentQuizCell(quiz, attemptsUsed);
  const display = getQuizCellDisplay(cell, totalPoints);
  const earnedPoints = attemptsUsed > 0 ? clampPointsToMax(quiz.bestEarnedPoints, totalPoints) : null;
  return {
    id: getEntityId(quiz),
    title: quiz.title || '',
    totalPoints,
    earnedPoints,
    passed: Boolean(quiz.passed),
    ...display,
  };
};

const normalizeStudentSubmissionStatus = (rawStatus) =>
  ASSIGNMENT_VALID_STATUSES.has(rawStatus) ? rawStatus : 'not_submitted';

const buildStudentSubmissionCell = (status, submission) => ({
  status,
  score: status === 'graded' ? submission.score : null,
  isLate: Boolean(submission.isLate),
});

const resolveGradedEarned = (status, score, maxPoints) =>
  status === 'graded' ? clampPointsToMax(score, maxPoints) : null;

const mapStudentAssignmentRow = (assignment) => {
  const maxPoints = parseNonNegative(assignment.maxPoints);
  const submission = assignment.mySubmission || {};
  const status = normalizeStudentSubmissionStatus(submission.status);
  const cell = buildStudentSubmissionCell(status, submission);
  const display = getAssignmentCellDisplay(cell, maxPoints);
  return {
    id: getEntityId(assignment),
    title: assignment.title || '',
    maxPoints,
    earnedPoints: resolveGradedEarned(status, submission.score, maxPoints),
    dueDate: assignment.dueDate || null,
    submittedAt: submission.submittedAt || null,
    ...display,
  };
};

const sumRowPoints = (rows, maxKey) =>
  rows.reduce(
    (acc, row) => ({
      earned: acc.earned + (row.earnedPoints ?? 0),
      total: acc.total + (row[maxKey] ?? 0),
    }),
    { earned: 0, total: 0 }
  );

const resolveGradebookTotals = (quizRows, assignmentRows) => {
  const quizTotals = sumRowPoints(quizRows, 'totalPoints');
  const assignmentTotals = sumRowPoints(assignmentRows, 'maxPoints');
  return {
    earnedPoints: quizTotals.earned + assignmentTotals.earned,
    totalPoints: quizTotals.total + assignmentTotals.total,
  };
};

const readProgressPercentage = (progressData) => {
  const overall = progressData?.overall;
  return parseNumeric(overall?.percentage ?? progressData?.percentage);
};

/**
 * Derives Student "My Grades" summary metrics and rows strictly from loaded Phase 3 payloads.
 */
export const deriveStudentGradesSummary = ({ quizzes, assignments, progressData }) => {
  const quizRows = sortQuizzes(filterPublished(quizzes)).map(mapStudentQuizRow);
  const assignmentRows = sortAssignments(filterPublished(assignments)).map(mapStudentAssignmentRow);
  const { earnedPoints, totalPoints } = resolveGradebookTotals(quizRows, assignmentRows);
  return {
    quizRows,
    assignmentRows,
    earnedPoints,
    totalPoints,
    overallGradePercentage: computeOverallGradePercentage(earnedPoints, totalPoints),
    progressPercentage: readProgressPercentage(progressData),
    totalAssessments: quizRows.length + assignmentRows.length,
  };
};

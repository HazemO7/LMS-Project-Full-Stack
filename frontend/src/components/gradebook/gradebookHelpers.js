/**
 * @file Pure formatting, normalization, cell-mapping, CSV download, and student
 * summary derivation helpers shared across the gradebook components.
 */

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
  neutral: 'border border-mountain bg-recessed text-ink-secondary',
  info: 'border border-valley-line bg-valley text-valley-ink',
  warning: 'border border-warning-border bg-warning-bg text-warning',
  success: 'border border-success-border bg-success-bg text-success',
  danger: 'border border-danger-border bg-danger-bg text-danger',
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

// Reject empty strings and booleans because Number('') === 0 and Number(true) === 1.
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
 *
 * @param {number|string|null|undefined} earned - Raw earned score.
 * @param {number|string|null|undefined} maxPoints - Upper bound for the score.
 * @returns {number} Clamped score in [0, maxPoints].
 */
export const clampPointsToMax = (earned, maxPoints) => {
  const safeEarned = parseNumeric(earned) ?? 0;
  const safeMax = Math.max(0, parseNumeric(maxPoints) ?? 0);
  return Math.min(Math.max(0, safeEarned), safeMax);
};

/**
 * Computes rounded overall grade percentage, returning null when totalPoints is 0 or invalid.
 *
 * @param {number|string|null|undefined} earnedPoints - Accumulated earned points.
 * @param {number|string|null|undefined} totalPoints - Total possible points.
 * @returns {number|null} Rounded percentage, or null when no points denominator exists.
 */
export const computeOverallGradePercentage = (earnedPoints, totalPoints) => {
  const total = parseNumeric(totalPoints);
  if (total === null || total <= 0) return null;
  const earned = Math.max(0, parseNumeric(earnedPoints) ?? 0);
  return Math.round((earned / total) * 100);
};

/**
 * Formats accumulated or individual points to at most 4 decimals without trailing zeros.
 *
 * @param {number|string|null|undefined} value - Raw point value.
 * @returns {string} Formatted numeric string ('0' for invalid values or negative zero).
 */
export const formatPointsValue = (value) => {
  const num = parseNumeric(value);
  if (num === null) return '0';
  const rounded = Number(num.toFixed(4));
  // Normalize -0 (from negative fractional values rounding to zero) to '0'.
  return String(rounded === 0 ? 0 : rounded);
};

/**
 * Formats a grade or progress percentage for display, returning '—' when null/non-finite.
 *
 * @param {number|string|null|undefined} value - Percentage value.
 * @returns {string} Rounded percentage label (e.g. '85%') or '—'.
 */
export const formatGradePercentage = (value) => {
  const num = parseNumeric(value);
  if (num === null) return '—';
  return `${Math.round(num)}%`;
};

/**
 * Clamps a progress percentage to an integer width in [0, 100].
 *
 * @param {number|string|null|undefined} value - Raw percentage value.
 * @returns {number} Integer CSS width value between 0 and 100.
 */
export const clampProgressWidth = (value) => {
  const num = parseNumeric(value);
  if (num === null || num <= 0) return 0;
  return num >= 100 ? 100 : Math.round(num);
};

/**
 * Formats an ISO timestamp for gradebook cells using formatAssignmentDate, falling back to '—'.
 *
 * @param {string|null|undefined} isoDate - ISO date string.
 * @param {string} lang - Active locale code.
 * @returns {string} Localized date string or '—'.
 */
export const formatGradebookDate = (isoDate, lang) =>
  formatAssignmentDate(isoDate, lang) || '—';

/**
 * Builds an ASCII-safe fallback CSV filename for client-side gradebook downloads.
 * Used when the response lacks a valid Content-Disposition filename or filename* header.
 *
 * @param {string|null|undefined} courseTitle - Course title to slugify.
 * @returns {string} Safe CSV filename ending in '.csv'.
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
 *
 * @param {Blob|null|undefined} blob - Downloaded file content.
 * @param {string} [filename='gradebook.csv'] - Suggested download filename.
 * @returns {void}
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
  // Defer revocation so the browser finishes starting the async download stream.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * Normalizes a GET /api/courses/:id/gradebook response envelope with safe defaults.
 *
 * @param {object} res - Raw API response envelope or unwrapped payload.
 * @returns {{ course: object|null, assessments: object, students: Array<object>, pagination: object, exportLimit: number }}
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

// Show explicit 0 / total for expired quiz attempts instead of '—' so the zero penalty is clear.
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
 *
 * @param {object|null|undefined} cell - Quiz matrix cell state from the API or student mapper.
 * @param {number|string|null|undefined} totalPoints - Maximum points possible on the quiz.
 * @returns {{ status: string, scoreText: string, badgeKey: string, tone: string, attemptsUsed: number }}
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
 *
 * @param {object|null|undefined} cell - Assignment matrix cell state from the API or student mapper.
 * @param {number|string|null|undefined} maxPoints - Maximum points possible on the assignment.
 * @returns {{ status: string, scoreText: string, badgeKey: string, tone: string, isLate: boolean }}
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

// Exclude only explicit isPublished === false so partial payloads omitting the flag still appear.
const filterPublished = (items) => {
  const list = Array.isArray(items) ? items : [];
  return list.filter((item) => item && item.isPublished !== false);
};

// The student quiz list payload summarizes finalized attempts via attemptsUsed/bestEarnedPoints;
// treat in_progress as the fallback only when no finalized attempt has been recorded yet.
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
 *
 * @param {object} params
 * @param {Array<object>} [params.quizzes] - Loaded course quizzes payload.
 * @param {Array<object>} [params.assignments] - Loaded course assignments payload.
 * @param {object} [params.progressData] - Unified course progress payload.
 * @returns {{ quizRows: Array<object>, assignmentRows: Array<object>, earnedPoints: number, totalPoints: number, overallGradePercentage: number|null, progressPercentage: number|null, totalAssessments: number }}
 */
const computePendingSummary = (assignmentRows, totalPoints, earnedPoints) => {
  const pendingRows = assignmentRows.filter((row) => row.status === 'submitted');
  const pendingGradingCount = pendingRows.length;
  const pendingPoints = pendingRows.reduce((sum, row) => sum + (row.maxPoints ?? 0), 0);
  const gradedPossiblePoints = Math.max(0, totalPoints - pendingPoints);
  return {
    pendingGradingCount,
    pendingPoints,
    gradedOverallPercentage: computeOverallGradePercentage(earnedPoints, gradedPossiblePoints),
  };
};

export const deriveStudentGradesSummary = ({ quizzes, assignments, progressData }) => {
  const quizRows = sortQuizzes(filterPublished(quizzes)).map(mapStudentQuizRow);
  const assignmentRows = sortAssignments(filterPublished(assignments)).map(mapStudentAssignmentRow);
  const { earnedPoints, totalPoints } = resolveGradebookTotals(quizRows, assignmentRows);
  const pending = computePendingSummary(assignmentRows, totalPoints, earnedPoints);
  return {
    quizRows,
    assignmentRows,
    earnedPoints,
    totalPoints,
    overallGradePercentage: computeOverallGradePercentage(earnedPoints, totalPoints),
    ...pending,
    progressPercentage: readProgressPercentage(progressData),
    totalAssessments: quizRows.length + assignmentRows.length,
  };
};

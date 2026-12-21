/**
 * @file Pure gradebook calculation helpers for lesson, quiz, and assignment progress, clamping, and read-time expiry projection.
 */

const { GRACE_WINDOW_MS } = require("./quizService");

const toFiniteNumber = (value) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

const extractLessonId = (item) => (item && item._id ? item._id : item);

const addUniqueLessonId = (unique, item) => {
    const id = extractLessonId(item);
    if (!id) return;
    const key = String(id);
    if (!unique.has(key)) unique.set(key, id);
};

/**
 * Collects unique lesson IDs from course.modules, normalizing populated Lesson docs and raw ObjectIds.
 * @param {Object} course - Course object containing an optional `modules` array.
 * @returns {Array<string|Object>} Deduplicated lesson IDs in encounter order.
 */
const collectCourseLessonIds = (course) => {
    const modules = Array.isArray(course?.modules) ? course.modules : [];
    const unique = new Map();
    for (const mod of modules) {
        if (mod && Array.isArray(mod.lesson)) {
            mod.lesson.forEach((item) => addUniqueLessonId(unique, item));
        }
    }
    return Array.from(unique.values());
};

/**
 * Clamps a numeric earned score into [0, maxPoints], returning 0 for non-numeric or NaN inputs.
 * @param {number} earned - Raw earned score value.
 * @param {number} maxPoints - Maximum points allowed for the assessment.
 * @returns {number} Bounded score inside `[0, max(0, maxPoints)]`.
 */
const clampPointsToMax = (earned, maxPoints) => {
    const safeEarned = toFiniteNumber(earned);
    const safeMax = Math.max(0, toFiniteNumber(maxPoints));
    // Clamp into [0, maxPoints] so corrupted, negative, or lowered-cap scores cannot skew totals.
    return Math.min(Math.max(0, safeEarned), safeMax);
};

/**
 * Returns true iff an in_progress quiz attempt has passed its expiresAt + GRACE_WINDOW_MS deadline.
 * @param {Object|null|undefined} attempt - QuizAttempt document or plain object.
 * @param {number} [nowMs=Date.now()] - Reference timestamp in epoch milliseconds.
 * @returns {boolean} True when past the expiry grace window.
 */
const isOverdueInProgressAttempt = (attempt, nowMs = Date.now()) => {
    if (!attempt) return false;
    if (attempt.status !== "in_progress") return false;
    if (!attempt.expiresAt) return false;
    // Include GRACE_WINDOW_MS so in-flight submissions near the deadline aren't projected as expired early.
    return new Date(attempt.expiresAt).getTime() + GRACE_WINDOW_MS < nowMs;
};

/**
 * Pure read-time projection of an overdue in_progress attempt as expired with 0 points.
 * @param {Object} attempt - QuizAttempt document or plain object.
 * @param {number} [nowMs=Date.now()] - Reference timestamp in epoch milliseconds.
 * @returns {Object} Original attempt if active/finalized, or a shallow expired copy without mutating the DB.
 */
const projectAttemptForRead = (attempt, nowMs = Date.now()) => {
    if (!isOverdueInProgressAttempt(attempt, nowMs)) return attempt;
    const base = typeof attempt.toObject === "function" ? attempt.toObject() : attempt;
    return { ...base, status: "expired", earnedPoints: 0, passed: false };
};

const isFinalizedQuizStatus = (status) => status === "submitted" || status === "expired";

const isBetterFinalizedAttempt = (candidate, currentBest) => {
    if (!currentBest) return true;
    if (candidate.earnedPoints !== currentBest.earnedPoints) {
        return candidate.earnedPoints > currentBest.earnedPoints;
    }
    // On score ties, prefer an explicit `submitted` attempt over an `expired` projection.
    return candidate.status === "submitted" && currentBest.status !== "submitted";
};

const recordFinalizedQuizAttempt = (projected, qid, state) => {
    const prevCount = state.attemptsUsedByQuiz.get(qid) || 0;
    state.attemptsUsedByQuiz.set(qid, prevCount + 1);
    // Only explicitly submitted attempts can grant passing credit.
    if (projected.status === "submitted" && projected.passed === true) {
        state.passedSet.add(qid);
    }
    const maxPts = state.maxPointsByQuiz.get(qid);
    const candidate = {
        earnedPoints: clampPointsToMax(projected.earnedPoints, maxPts),
        status: projected.status,
    };
    if (isBetterFinalizedAttempt(candidate, state.bestByQuiz.get(qid))) {
        state.bestByQuiz.set(qid, candidate);
    }
};

const processQuizAttempt = (attempt, nowMs, state) => {
    if (!attempt) return;
    const qid = String(attempt.quiz);
    if (!state.maxPointsByQuiz.has(qid)) return;

    const projected = projectAttemptForRead(attempt, nowMs);
    if (projected.status === "in_progress") {
        state.inProgressSet.add(qid);
        return;
    }
    if (!isFinalizedQuizStatus(projected.status)) return;
    recordFinalizedQuizAttempt(projected, qid, state);
};

const buildQuizCell = (qid, state) => {
    const best = state.bestByQuiz.get(qid);
    if (best) {
        return {
            status: best.status,
            earnedPoints: best.earnedPoints,
            passed: state.passedSet.has(qid),
            attemptsUsed: state.attemptsUsedByQuiz.get(qid) || 0,
        };
    }
    const status = state.inProgressSet.has(qid) ? "in_progress" : "not_attempted";
    return { status, earnedPoints: null, passed: false, attemptsUsed: 0 };
};

const createQuizProgressState = (quizzes) => ({
    maxPointsByQuiz: new Map(quizzes.map((q) => [String(q._id), toFiniteNumber(q.totalPoints)])),
    inProgressSet: new Set(),
    passedSet: new Set(),
    attemptsUsedByQuiz: new Map(),
    bestByQuiz: new Map(),
});

const buildQuizCellsAndTotals = (quizzes, state) => {
    const cells = {};
    let totalPoints = 0;
    let earnedPoints = 0;
    for (const quiz of quizzes) {
        const qid = String(quiz._id);
        totalPoints += state.maxPointsByQuiz.get(qid);
        const cell = buildQuizCell(qid, state);
        cells[qid] = cell;
        earnedPoints += cell.earnedPoints || 0;
    }
    return { cells, totalPoints, earnedPoints };
};

/**
 * Summarizes a student's quiz progress, points, and per-quiz cells across published quizzes.
 * @param {Array<Object>} publishedQuizzes - Published Quiz summaries with `_id` and `totalPoints`.
 * @param {Array<Object>} attempts - Student's QuizAttempt records.
 * @param {number} [nowMs=Date.now()] - Reference timestamp used for overdue grace-window projection.
 * @returns {{ summary: Object, quizPoints: { earnedPoints: number, totalPoints: number }, cells: Object }} Aggregated quiz breakdown.
 */
const summarizeQuizProgress = (publishedQuizzes, attempts, nowMs = Date.now()) => {
    const quizzes = Array.isArray(publishedQuizzes) ? publishedQuizzes : [];
    const attemptList = Array.isArray(attempts) ? attempts : [];
    const state = createQuizProgressState(quizzes);
    attemptList.forEach((attempt) => processQuizAttempt(attempt, nowMs, state));

    const { cells, totalPoints, earnedPoints } = buildQuizCellsAndTotals(quizzes, state);
    const passedIds = Array.from(state.passedSet);
    return {
        summary: { passed: passedIds.length, total: quizzes.length, passedIds },
        quizPoints: { earnedPoints, totalPoints },
        cells,
    };
};

const buildAssignmentCell = (sub, maxPts) => {
    if (!sub) {
        return { status: "not_submitted", score: null, isLate: false, submissionId: null };
    }
    // Count scores only once explicitly graded so ungraded/resubmit statuses show null earned points.
    const isGradedNumeric = sub.status === "graded" && typeof sub.score === "number";
    return {
        status: sub.status,
        score: isGradedNumeric ? clampPointsToMax(sub.score, maxPts) : null,
        isLate: Boolean(sub.isLate),
        submissionId: sub._id || null,
    };
};

const indexPublishedSubmissions = (submissions, publishedIds) => {
    const byAssignment = new Map();
    for (const sub of submissions) {
        const aid = sub && sub.assignment ? String(sub.assignment) : "";
        if (publishedIds.has(aid)) byAssignment.set(aid, sub);
    }
    return byAssignment;
};

const recordAssignmentCellOutcome = (aid, cell, state) => {
    if (cell.status === "submitted" || cell.status === "graded") {
        state.completedIds.push(aid);
    } else if (cell.status === "resubmit_requested") {
        state.resubmitRequestedIds.push(aid);
    }
    state.earnedPoints += cell.score || 0;
};

/**
 * Summarizes a student's assignment progress, points, and per-assignment cells across published assignments.
 * @param {Array<Object>} publishedAssignments - Published Assignment summaries with `_id` and `maxPoints`.
 * @param {Array<Object>} submissions - Student's Submission records.
 * @returns {{ summary: Object, assignmentPoints: { earnedPoints: number, totalPoints: number }, cells: Object }} Aggregated assignment breakdown.
 */
const summarizeAssignmentProgress = (publishedAssignments, submissions) => {
    const assignments = Array.isArray(publishedAssignments) ? publishedAssignments : [];
    const subList = Array.isArray(submissions) ? submissions : [];
    const publishedIds = new Set(assignments.map((a) => String(a._id)));
    const byAssignment = indexPublishedSubmissions(subList, publishedIds);

    const state = {
        completedIds: [],
        resubmitRequestedIds: [],
        earnedPoints: 0,
        totalPoints: 0,
        cells: {},
    };
    for (const asgn of assignments) {
        const aid = String(asgn._id);
        const maxPts = toFiniteNumber(asgn.maxPoints);
        state.totalPoints += maxPts;
        const cell = buildAssignmentCell(byAssignment.get(aid), maxPts);
        state.cells[aid] = cell;
        recordAssignmentCellOutcome(aid, cell, state);
    }

    return {
        summary: {
            completed: state.completedIds.length,
            total: assignments.length,
            completedIds: state.completedIds,
            resubmitRequestedIds: state.resubmitRequestedIds,
        },
        assignmentPoints: { earnedPoints: state.earnedPoints, totalPoints: state.totalPoints },
        cells: state.cells,
    };
};

const computeGradeRowMetrics = (lessonsCompleted, totalLessons, quizResult, assignmentResult) => {
    const overallCompleted = lessonsCompleted + quizResult.summary.passed + assignmentResult.summary.completed;
    const overallTotal = totalLessons + quizResult.summary.total + assignmentResult.summary.total;
    const progressPercentage = overallTotal === 0 ? 0 : Math.round((overallCompleted / overallTotal) * 100);
    const earnedPoints = quizResult.quizPoints.earnedPoints + assignmentResult.assignmentPoints.earnedPoints;
    const totalPossiblePoints = quizResult.quizPoints.totalPoints + assignmentResult.assignmentPoints.totalPoints;
    // Return null instead of 0% when there are no scored assessments yet.
    const overallGradePercentage =
        totalPossiblePoints === 0 ? null : Math.round((earnedPoints / totalPossiblePoints) * 100);
    return { progressPercentage, earnedPoints, totalPossiblePoints, overallGradePercentage };
};

/**
 * Builds a single student's gradebook row combining lesson, quiz, and assignment progress and scores.
 * @param {Object} studentInput - Student profile, enrollment date, counts, assessments, attempts, submissions, and optional `nowMs`.
 * @returns {Object} Normalized gradebook row with percentages, point totals, and per-assessment cells.
 */
const buildStudentGradeRow = (studentInput) => {
    const {
        student,
        enrolledAt,
        totalLessons,
        lessonsCompleted,
        publishedQuizzes,
        publishedAssignments,
        attempts,
        submissions,
        nowMs,
    } = studentInput;
    const safeLessonsCompleted = toFiniteNumber(lessonsCompleted);
    const safeTotalLessons = toFiniteNumber(totalLessons);
    const quizResult = summarizeQuizProgress(publishedQuizzes, attempts, nowMs);
    const assignmentResult = summarizeAssignmentProgress(publishedAssignments, submissions);
    const metrics = computeGradeRowMetrics(safeLessonsCompleted, safeTotalLessons, quizResult, assignmentResult);

    return {
        student,
        enrolledAt: enrolledAt || null,
        lessonsCompleted: safeLessonsCompleted,
        ...metrics,
        quizzes: quizResult.cells,
        assignments: assignmentResult.cells,
    };
};

/**
 * Computes rounded average completion percentage across a course's enrolled students.
 * @param {Object} params - Course progress counts.
 * @param {number} params.enrolledCount - Number of enrolled students.
 * @param {number} params.overallTotal - Total completable items (lessons + published quizzes + assignments).
 * @param {number} params.completedPairsCount - Sum of completed `(student, item)` pairs.
 * @returns {number|null} Rounded percentage `[0, 100]`, `0` when no items exist, or `null` when no students are enrolled.
 */
const computeAverageCourseProgress = ({ enrolledCount, overallTotal, completedPairsCount }) => {
    if (!enrolledCount || enrolledCount <= 0) return null;
    if (!overallTotal || overallTotal <= 0) return 0;
    const safeCompleted = toFiniteNumber(completedPairsCount);
    return Math.round((safeCompleted / (enrolledCount * overallTotal)) * 100);
};

/**
 * Computes rounded mean across finite numeric course averages, or null when none exist.
 * @param {Array<number|null|undefined>} courseAverages - Per-course completion percentages.
 * @returns {number|null} Rounded platform mean, or null when the input contains no finite numbers.
 */
const computePlatformAverageProgress = (courseAverages) => {
    if (!Array.isArray(courseAverages)) return null;
    const valid = courseAverages.filter((val) => typeof val === "number" && Number.isFinite(val));
    if (valid.length === 0) return null;
    const sum = valid.reduce((acc, val) => acc + val, 0);
    return Math.round(sum / valid.length);
};

module.exports = {
    collectCourseLessonIds,
    clampPointsToMax,
    isOverdueInProgressAttempt,
    projectAttemptForRead,
    summarizeQuizProgress,
    summarizeAssignmentProgress,
    buildStudentGradeRow,
    computeAverageCourseProgress,
    computePlatformAverageProgress,
};

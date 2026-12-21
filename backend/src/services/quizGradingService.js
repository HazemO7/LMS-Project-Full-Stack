/**
 * @file Pure quiz validation, question ordering, student projection, and grading helpers.
 */

const crypto = require("crypto");
const AppError = require("../utils/AppError");

// Integer scale factor prevents IEEE-754 rounding drift at percentage passing-score boundaries.
const PASSING_SCORE_SCALE = 10_000;

const QUESTION_RULES = {
    single_choice: { minOptions: 2, maxOptions: 6, minCorrect: 1, maxCorrect: 1 },
    multiple_choice: { minOptions: 2, maxOptions: 6, minCorrect: 1, maxCorrect: 6 },
    true_false: { minOptions: 2, maxOptions: 2, minCorrect: 1, maxCorrect: 1 },
};

const isOutOfRange = (value, min, max) => value < min || value > max;

const validateQuestionPoints = (question, label) => {
    const points = question.points ?? 1;
    if (!Number.isInteger(points)) {
        throw new AppError(`${label} points must be an integer between 1 and 100`, 400);
    }
    if (isOutOfRange(points, 1, 100)) {
        throw new AppError(`${label} points must be an integer between 1 and 100`, 400);
    }
};

const validateOptionCount = (options, rule, questionType, label) => {
    if (isOutOfRange(options.length, rule.minOptions, rule.maxOptions)) {
        throw new AppError(
            `${label} (${questionType}) must have between ${rule.minOptions} and ${rule.maxOptions} options`,
            400
        );
    }
};

const validateCorrectOptionCount = (options, rule, questionType, label) => {
    const correctCount = options.filter((opt) => opt.isCorrect === true).length;
    if (isOutOfRange(correctCount, rule.minCorrect, rule.maxCorrect)) {
        throw new AppError(
            `${label} (${questionType}) must mark between ${rule.minCorrect} and ${rule.maxCorrect} correct option(s)`,
            400
        );
    }
};

const validateQuestionOptions = (question, rule, label) => {
    const options = Array.isArray(question.options) ? question.options : [];
    validateOptionCount(options, rule, question.type, label);
    validateCorrectOptionCount(options, rule, question.type, label);
};

const validateSingleQuestion = (question, index) => {
    const label = `Question ${index + 1}`;
    const rule = QUESTION_RULES[question?.type];
    if (!rule) {
        throw new AppError(`${label} has an unsupported question type`, 400);
    }
    validateQuestionPoints(question, label);
    validateQuestionOptions(question, rule, label);
};

/**
 * Validates all quiz questions against uniform option-set rules.
 *
 * @param {Array<object>} questions - Raw question definitions to validate.
 * @returns {void}
 * @throws {AppError} 400 when question count, type, points, or option rules fail.
 */
const validateQuizQuestions = (questions) => {
    if (!Array.isArray(questions)) {
        throw new AppError("Quiz must contain between 1 and 100 questions", 400);
    }
    if (isOutOfRange(questions.length, 1, 100)) {
        throw new AppError("Quiz must contain between 1 and 100 questions", 400);
    }
    questions.forEach(validateSingleQuestion);
};

/**
 * Sums integer point values across all quiz questions.
 *
 * @param {Array<object>} questions - Quiz questions (defaults missing `points` to 1).
 * @returns {number} Total possible points.
 */
const computeTotalPoints = (questions) =>
    (questions || []).reduce((sum, question) => sum + (question.points ?? 1), 0);

/**
 * Builds the frozen `questionOrder` array for a new attempt, optionally shuffling via `crypto.randomInt`.
 *
 * @param {Array<object>} questions - Quiz question documents.
 * @param {boolean} [shuffleQuestions=false] - Whether to randomize question sequence.
 * @returns {Array<import("mongoose").Types.ObjectId>} Frozen question ID sequence.
 */
const buildQuestionOrder = (questions, shuffleQuestions = false) => {
    const order = (questions || []).map((q) => q._id);
    if (!shuffleQuestions || order.length < 2) return order;

    // Fisher-Yates shuffle with CSPRNG to avoid biased modulo shuffling.
    for (let i = order.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(i + 1);
        [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
};

const stripSingleQuestionForStudent = (question) => ({
    _id: question._id,
    type: question.type,
    prompt: question.prompt,
    points: question.points ?? 1,
    options: (question.options || []).map((opt) => ({
        _id: opt._id,
        text: opt.text,
    })),
});

const resolveOrderedQuestionIds = (questions, questionOrder) => {
    if (Array.isArray(questionOrder) && questionOrder.length > 0) {
        return questionOrder.map(String);
    }
    return (questions || []).map((q) => String(q._id));
};

/**
 * Projects ordered quiz questions for an active student attempt, stripping answer keys and explanations.
 *
 * @param {Array<object>} questions - Full quiz questions with answer flags.
 * @param {Array} [questionOrder=[]] - Frozen attempt question ID sequence.
 * @returns {Array<object>} Student-safe ordered questions.
 */
const stripQuestionsForStudent = (questions, questionOrder = []) => {
    const byId = new Map((questions || []).map((q) => [String(q._id), q]));
    const orderedIds = resolveOrderedQuestionIds(questions, questionOrder);

    return orderedIds
        .map((id) => byId.get(id))
        .filter(Boolean)
        .map(stripSingleQuestionForStudent);
};

const toNormalizedIdSet = (ids) =>
    new Set(Array.from(ids || [], (id) => String(id).toLowerCase()));

/**
 * Set-normalized exact equality for option ID collections across all question types.
 *
 * @param {Iterable} selectedIds - Option IDs submitted by the student.
 * @param {Iterable} correctIds - Authoritative correct option IDs.
 * @returns {boolean} True when both sets contain the exact same normalized IDs.
 */
const areOptionSetsEqual = (selectedIds, correctIds) => {
    const selectedSet = toNormalizedIdSet(selectedIds);
    const correctSet = toNormalizedIdSet(correctIds);
    if (selectedSet.size !== correctSet.size) return false;
    return Array.from(selectedSet).every((id) => correctSet.has(id));
};

const buildAnswerMap = (answers = []) => {
    const answerMap = new Map();
    for (const entry of answers) {
        // Normalize hex casing so uppercase/lowercase ObjectId strings collide properly.
        const key = String(entry.questionId).toLowerCase();
        if (answerMap.has(key)) {
            throw new AppError("Duplicate questionId in answers payload", 400);
        }
        const selected = new Set((entry.selectedOptionIds || []).map((id) => String(id).toLowerCase()));
        answerMap.set(key, selected);
    }
    return answerMap;
};

const gradeSingleQuestion = (question, answerMap) => {
    const correctOptionIds = (question.options || [])
        .filter((opt) => opt.isCorrect === true)
        .map((opt) => opt._id);
    const selectedSet = answerMap.get(String(question._id).toLowerCase()) || new Set();
    const isCorrect = areOptionSetsEqual(selectedSet, correctOptionIds);
    const points = question.points ?? 1;

    return {
        questionId: question._id,
        prompt: question.prompt,
        type: question.type,
        points,
        earnedPoints: isCorrect ? points : 0,
        isCorrect,
        selectedOptionIds: Array.from(selectedSet),
        correctOptionIds,
        options: (question.options || []).map((opt) => ({ _id: opt._id, text: opt.text })),
        explanation: question.explanation || "",
    };
};

const hasMetPassingScore = (earnedPoints, totalPoints, passingScoreSnapshot) => {
    if (totalPoints <= 0) return false;
    const scaledEarned = earnedPoints * 100 * PASSING_SCORE_SCALE;
    const scaledThreshold = Math.round(passingScoreSnapshot * PASSING_SCORE_SCALE) * totalPoints;
    return scaledEarned >= scaledThreshold;
};

/**
 * Grades submitted answers strictly against `quiz.questions` using set-normalized option equality.
 *
 * @param {object} quiz - Quiz document containing authoritative `questions` and `totalPoints`.
 * @param {Array<object>} answers - Student answer entries (`{ questionId, selectedOptionIds }`).
 * @param {number} passingScoreSnapshot - Passing percentage captured when the attempt started.
 * @returns {{ earnedPoints: number, totalPoints: number, percentage: number, passed: boolean, gradedItems: Array<object> }}
 * @throws {AppError} 400 if duplicate `questionId` entries are present.
 */
const gradeAttemptAnswers = (quiz, answers, passingScoreSnapshot) => {
    const answerMap = buildAnswerMap(answers);
    const gradedItems = (quiz.questions || []).map((question) => gradeSingleQuestion(question, answerMap));
    const earnedPoints = gradedItems.reduce((sum, item) => sum + item.earnedPoints, 0);
    const totalPoints = quiz.totalPoints || computeTotalPoints(quiz.questions);
    const percentage = totalPoints > 0 ? Math.round((earnedPoints * 100) / totalPoints) : 0;
    const passed = hasMetPassingScore(earnedPoints, totalPoints, passingScoreSnapshot);

    return {
        earnedPoints,
        totalPoints,
        percentage,
        passed,
        gradedItems,
    };
};

/**
 * Computes quiz-level answer-key reveal eligibility for a student.
 *
 * @param {{ hasPassedAnyAttempt: boolean, maxAttempts: number, finalizedCount: number }} params
 * @returns {boolean} True after passing or exhausting finite attempts; unlimited quizzes stay hidden unless passed.
 */
const computeCanRevealAnswers = ({ hasPassedAnyAttempt, maxAttempts, finalizedCount }) => {
    if (hasPassedAnyAttempt) return true;
    // maxAttempts <= 0 denotes unlimited attempts, so never reveal on count exhaustion.
    if (maxAttempts <= 0) return false;
    return finalizedCount >= maxAttempts;
};

/**
 * Projects a QuizAttempt document, omitting `gradedItems` whenever answer reveal is not permitted.
 *
 * @param {object} attempt - Mongoose QuizAttempt document or plain object.
 * @param {{ canRevealAnswers: boolean }} options - Reveal authorization flag.
 * @returns {object} Plain attempt object safe to return to the actor.
 */
const projectAttemptForActor = (attempt, { canRevealAnswers }) => {
    const plain = attempt.toObject ? attempt.toObject() : { ...attempt };
    if (!canRevealAnswers) {
        delete plain.gradedItems;
    }
    return plain;
};

module.exports = {
    QUESTION_RULES,
    validateQuizQuestions,
    computeTotalPoints,
    buildQuestionOrder,
    stripQuestionsForStudent,
    areOptionSetsEqual,
    gradeAttemptAnswers,
    computeCanRevealAnswers,
    projectAttemptForActor,
};

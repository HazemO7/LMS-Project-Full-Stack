const crypto = require("crypto");
const AppError = require("../utils/AppError");

const QUESTION_RULES = {
    single_choice: { minOptions: 2, maxOptions: 6, minCorrect: 1, maxCorrect: 1 },
    multiple_choice: { minOptions: 2, maxOptions: 6, minCorrect: 1, maxCorrect: 6 },
    true_false: { minOptions: 2, maxOptions: 2, minCorrect: 1, maxCorrect: 1 },
};

const validateQuestionPoints = (question, label) => {
    const points = question.points ?? 1;
    if (!Number.isInteger(points) || points < 1 || points > 100) {
        throw new AppError(`${label} points must be an integer between 1 and 100`, 400);
    }
};

const validateQuestionOptions = (question, rule, label) => {
    const options = Array.isArray(question.options) ? question.options : [];
    if (options.length < rule.minOptions || options.length > rule.maxOptions) {
        throw new AppError(
            `${label} (${question.type}) must have between ${rule.minOptions} and ${rule.maxOptions} options`,
            400
        );
    }
    const correctCount = options.filter((opt) => opt.isCorrect === true).length;
    if (correctCount < rule.minCorrect || correctCount > rule.maxCorrect) {
        throw new AppError(
            `${label} (${question.type}) must mark between ${rule.minCorrect} and ${rule.maxCorrect} correct option(s)`,
            400
        );
    }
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
 */
const validateQuizQuestions = (questions) => {
    if (!Array.isArray(questions) || questions.length < 1 || questions.length > 100) {
        throw new AppError("Quiz must contain between 1 and 100 questions", 400);
    }
    questions.forEach(validateSingleQuestion);
};

/**
 * Sums integer point values across all quiz questions.
 */
const computeTotalPoints = (questions) =>
    (questions || []).reduce((sum, question) => sum + (question.points ?? 1), 0);

/**
 * Builds the frozen questionOrder array for a new attempt, optionally shuffling via crypto.randomInt.
 */
const buildQuestionOrder = (questions, shuffleQuestions = false) => {
    const order = (questions || []).map((q) => q._id);
    if (!shuffleQuestions || order.length < 2) return order;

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

/**
 * Projects ordered quiz questions for an active student attempt, stripping answer keys and explanations.
 */
const stripQuestionsForStudent = (questions, questionOrder = []) => {
    const byId = new Map((questions || []).map((q) => [String(q._id), q]));
    const orderedIds = Array.isArray(questionOrder) && questionOrder.length > 0
        ? questionOrder.map(String)
        : (questions || []).map((q) => String(q._id));

    const result = [];
    for (const id of orderedIds) {
        const question = byId.get(id);
        if (question) result.push(stripSingleQuestionForStudent(question));
    }
    return result;
};

/**
 * Set-normalized exact equality for option ID collections across all question types.
 */
const areOptionSetsEqual = (selectedIds, correctIds) => {
    const selectedSet = new Set(Array.from(selectedIds || [], (id) => String(id).toLowerCase()));
    const correctSet = new Set(Array.from(correctIds || [], (id) => String(id).toLowerCase()));
    if (selectedSet.size !== correctSet.size) return false;
    for (const id of selectedSet) {
        if (!correctSet.has(id)) return false;
    }
    return true;
};

const buildAnswerMap = (answers = []) => {
    const answerMap = new Map();
    for (const entry of answers) {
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

/**
 * Grades submitted answers strictly against quiz.questions using set-normalized option equality.
 */
const gradeAttemptAnswers = (quiz, answers, passingScoreSnapshot) => {
    const answerMap = buildAnswerMap(answers);
    const gradedItems = (quiz.questions || []).map((question) => gradeSingleQuestion(question, answerMap));
    const earnedPoints = gradedItems.reduce((sum, item) => sum + item.earnedPoints, 0);
    const totalPoints = quiz.totalPoints || computeTotalPoints(quiz.questions);
    const rawPercentage = totalPoints > 0 ? (earnedPoints / totalPoints) * 100 : 0;
    const percentage = Math.round(rawPercentage);
    const passed = rawPercentage >= passingScoreSnapshot;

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
 */
const computeCanRevealAnswers = ({ hasPassedAnyAttempt, maxAttempts, finalizedCount }) =>
    Boolean(hasPassedAnyAttempt || (maxAttempts > 0 && finalizedCount >= maxAttempts));

/**
 * Projects a QuizAttempt document, omitting gradedItems whenever answer reveal is not permitted.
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

const Course = require("../models/Course");
const Module = require("../models/Module");
const Enrollment = require("../models/Enrollment");
const User = require("../models/User");
const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const { isAdminRole } = require("../middleware/authmiddleware");
const {
    runOptionalTransaction,
    withGovernanceLock,
    withSuperAdminLock,
} = require("./governanceLockService");
const { isValidObjectId, resolveCurriculumActor } = require("./curriculumService");
const {
    validateQuizQuestions,
    computeTotalPoints,
    buildQuestionOrder,
    stripQuestionsForStudent,
    gradeAttemptAnswers,
    computeCanRevealAnswers,
    projectAttemptForActor,
} = require("./quizGradingService");
const { deleteQuizWithAttempts } = require("./assessmentCleanupService");
const AppError = require("../utils/AppError");

const GRACE_WINDOW_MS = 30_000;
const QUIZ_LIST_PROJECTION =
    "course module order title description questions._id totalPoints timeLimitMinutes passingScore maxAttempts shuffleQuestions isPublished hasAttempts createdAt updatedAt";

const QUIZ_UPDATE_FIELDS = [
    "module",
    "order",
    "title",
    "description",
    "questions",
    "timeLimitMinutes",
    "passingScore",
    "maxAttempts",
    "shuffleQuestions",
    "isPublished",
];

const assertValidObjectId = (id, label = "ID") => {
    if (!isValidObjectId(String(id || ""))) {
        throw new AppError(`Invalid ${label}`, 400);
    }
};

const isPublishedOrUnsetCourse = (course) => !course.status || course.status === "published";

const isCourseManager = (course, actor) => {
    if (isAdminRole(actor.role)) return true;
    return actor.role === "instructor" && Boolean(course.instructor?.equals(actor._id));
};

const resolveQuizManagerActor = async (userId) => {
    const { actor, error } = await resolveCurriculumActor(userId, true);
    if (error) {
        throw new AppError(error.body?.message || "Not authorized", error.status);
    }
    return actor;
};

const resolveQuizReaderActor = async (userId) => {
    const actor = await User.findById(userId).select("_id role isActive");
    if (!actor) throw new AppError("User no longer exists", 401);
    if (actor.isActive === false) {
        throw new AppError("Your account has been suspended. Please contact administration.", 403);
    }
    return actor;
};

const resolveActiveStudent = async (userId) => {
    const actor = await resolveQuizReaderActor(userId);
    if (actor.role !== "student") {
        throw new AppError("Forbidden: insufficient role privileges", 403);
    }
    return actor;
};

const assertCourseOwnership = (course, actor) => {
    if (!isCourseManager(course, actor)) {
        throw new AppError("Not authorized to manage quizzes for this course", 403);
    }
};

const assertQuizPublished = (quiz) => {
    if (!quiz.isPublished) {
        throw new AppError("Quiz is not currently available", 403);
    }
};

const assertUnderAttemptCap = (maxAttempts, finalizedCount) => {
    if (maxAttempts <= 0) return;
    if (finalizedCount >= maxAttempts) {
        throw new AppError("Maximum quiz attempts reached", 403);
    }
};

const assertStudentCourseAccess = async (studentId, course) => {
    if (!isPublishedOrUnsetCourse(course)) {
        throw new AppError("Course is not currently available", 403);
    }
    const enrolled = await Enrollment.exists({ user: studentId, course: course._id });
    if (!enrolled) {
        throw new AppError("You must be enrolled to access this course content", 403);
    }
};

const assertModuleBelongsToCourse = async (moduleId, course) => {
    if (!moduleId) return null;
    const mod = await Module.findById(moduleId).select("_id course");
    if (!mod) {
        throw new AppError("Selected module was not found", 400);
    }
    const belongs = mod.course
        ? mod.course.equals(course._id)
        : (course.modules || []).some((m) => m.equals(mod._id));
    if (!belongs) {
        throw new AppError("Selected module does not belong to this course", 400);
    }
    return mod._id;
};

const loadCourseOrFail = async (courseId) => {
    const course = await Course.findById(courseId).select("_id instructor status modules");
    if (!course) throw new AppError("Course not found", 404);
    return course;
};

const loadQuizOrFail = async (quizId) => {
    const quiz = await Quiz.findById(quizId);
    if (!quiz) throw new AppError("Quiz not found", 404);
    return quiz;
};

const buildExpiredAttemptUpdate = (expiresAt) => ({
    status: "expired",
    earnedPoints: 0,
    percentage: 0,
    passed: false,
    submittedAt: expiresAt,
    gradedItems: [],
});

const buildOverdueAttemptFilter = ({ courseId, studentId, quizId }) => {
    const filter = {
        student: studentId,
        status: "in_progress",
        expiresAt: { $ne: null, $lt: new Date(Date.now() - GRACE_WINDOW_MS) },
    };
    if (courseId) filter.course = courseId;
    if (quizId) filter.quiz = quizId;
    return filter;
};

const expireSingleOverdueAttempt = async (item) => {
    const updated = await QuizAttempt.findOneAndUpdate(
        { _id: item._id, status: "in_progress" },
        { $set: buildExpiredAttemptUpdate(item.expiresAt) },
        { returnDocument: "after" }
    );
    return updated ? 1 : 0;
};

/**
 * Lazily expires overdue in_progress attempts past expiresAt + 30s grace window.
 */
const expireOverdueAttemptsForStudent = async ({ courseId, studentId, quizId } = {}) => {
    if (!studentId) return 0;
    const overdue = await QuizAttempt.find(
        buildOverdueAttemptFilter({ courseId, studentId, quizId })
    ).select("_id expiresAt");

    let expiredCount = 0;
    for (const item of overdue) {
        expiredCount += await expireSingleOverdueAttempt(item);
    }
    return expiredCount;
};

const computeStudentQuizCanReveal = async (quiz, studentId) => {
    const finalized = await QuizAttempt.find({
        quiz: quiz._id,
        student: studentId,
        status: { $in: ["submitted", "expired"] },
    }).select("passed");
    const hasPassedAnyAttempt = finalized.some((a) => a.passed === true);
    return computeCanRevealAnswers({
        hasPassedAnyAttempt,
        maxAttempts: quiz.maxAttempts,
        finalizedCount: finalized.length,
    });
};

const buildBaseQuizMetadata = (quiz) => ({
    _id: quiz._id,
    course: quiz.course,
    module: quiz.module,
    order: quiz.order,
    title: quiz.title,
    description: quiz.description,
    questionCount: (quiz.questions || []).length,
    totalPoints: quiz.totalPoints,
    timeLimitMinutes: quiz.timeLimitMinutes,
    passingScore: quiz.passingScore,
    maxAttempts: quiz.maxAttempts,
    shuffleQuestions: quiz.shuffleQuestions,
    isPublished: quiz.isPublished,
    createdAt: quiz.createdAt,
    updatedAt: quiz.updatedAt,
});

const summarizeStudentAttemptsForQuiz = (attempts) => {
    const finalized = attempts.filter((a) => a.status !== "in_progress");
    const inProgress = attempts.find((a) => a.status === "in_progress") || null;
    const bestPercentage = finalized.length > 0
        ? Math.max(...finalized.map((a) => a.percentage))
        : null;
    const bestEarnedPoints = finalized.length > 0
        ? Math.max(...finalized.map((a) => a.earnedPoints))
        : null;

    return {
        attemptsUsed: finalized.length,
        bestPercentage,
        bestEarnedPoints,
        passed: finalized.some((a) => a.passed === true),
        hasInProgressAttempt: Boolean(inProgress),
        inProgressAttemptId: inProgress ? inProgress._id : null,
    };
};

const listQuizzesForManager = async (courseId) => {
    const [quizzes, counts] = await Promise.all([
        Quiz.find({ course: courseId }).select(QUIZ_LIST_PROJECTION).sort({ module: 1, order: 1, createdAt: 1 }),
        QuizAttempt.aggregate([
            { $match: { course: courseId } },
            { $group: { _id: "$quiz", count: { $sum: 1 } } },
        ]),
    ]);
    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
    return quizzes.map((quiz) => ({
        ...buildBaseQuizMetadata(quiz),
        hasAttempts: quiz.hasAttempts,
        attemptCount: countMap.get(String(quiz._id)) || 0,
    }));
};

const groupAttemptsByQuiz = (attempts) => {
    const grouped = new Map();
    for (const attempt of attempts) {
        const key = String(attempt.quiz);
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(attempt);
    }
    return grouped;
};

const listQuizzesForStudent = async (course, studentId) => {
    await assertStudentCourseAccess(studentId, course);
    await expireOverdueAttemptsForStudent({ courseId: course._id, studentId });

    const [quizzes, attempts] = await Promise.all([
        Quiz.find({ course: course._id, isPublished: true }).select(QUIZ_LIST_PROJECTION).sort({ module: 1, order: 1, createdAt: 1 }),
        QuizAttempt.find({ course: course._id, student: studentId })
            .select("quiz status earnedPoints percentage passed"),
    ]);

    const byQuiz = groupAttemptsByQuiz(attempts);
    return quizzes.map((quiz) => ({
        ...buildBaseQuizMetadata(quiz),
        ...summarizeStudentAttemptsForQuiz(byQuiz.get(String(quiz._id)) || []),
    }));
};

const listCourseQuizzes = async (courseId, user) => {
    assertValidObjectId(courseId, "course ID");
    const course = await loadCourseOrFail(courseId);
    const actor = await resolveQuizReaderActor(user._id);

    if (isCourseManager(course, actor)) {
        return listQuizzesForManager(course._id);
    }
    if (actor.role === "student") {
        return listQuizzesForStudent(course, actor._id);
    }
    throw new AppError("Access denied", 403);
};

const buildCompactAttemptSummary = (attempt) => ({
    _id: attempt._id,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    earnedPoints: attempt.earnedPoints,
    totalPoints: attempt.totalPoints,
    percentage: attempt.percentage,
    passed: attempt.passed,
});

const getQuizDetailForStudent = async (quiz, course, studentId) => {
    await assertStudentCourseAccess(studentId, course);
    assertQuizPublished(quiz);
    await expireOverdueAttemptsForStudent({ courseId: course._id, studentId, quizId: quiz._id });

    const attempts = await QuizAttempt.find({ quiz: quiz._id, student: studentId }).sort({ attemptNumber: -1 });
    const inProgress = attempts.find((a) => a.status === "in_progress") || null;
    const finalized = attempts.filter((a) => a.status !== "in_progress");
    const canRevealAnswers = computeCanRevealAnswers({
        hasPassedAnyAttempt: finalized.some((a) => a.passed === true),
        maxAttempts: quiz.maxAttempts,
        finalizedCount: finalized.length,
    });

    return {
        ...buildBaseQuizMetadata(quiz),
        attemptsUsed: finalized.length,
        canRevealAnswers,
        inProgressAttemptId: inProgress ? inProgress._id : null,
        attempts: finalized.map(buildCompactAttemptSummary),
    };
};

const getQuizDetail = async (quizId, user) => {
    assertValidObjectId(quizId, "quiz ID");
    const quiz = await loadQuizOrFail(quizId);
    const course = await loadCourseOrFail(quiz.course);
    const actor = await resolveQuizReaderActor(user._id);

    if (isCourseManager(course, actor)) {
        return { ...quiz.toObject(), questionCount: quiz.questions.length };
    }
    if (actor.role === "student") {
        return getQuizDetailForStudent(quiz, course, actor._id);
    }
    throw new AppError("Access denied", 403);
};

const createQuiz = (body, userId) => {
    validateQuizQuestions(body.questions);
    return withSuperAdminLock(async () => {
        const actor = await resolveQuizManagerActor(userId);
        const course = await loadCourseOrFail(body.course);
        assertCourseOwnership(course, actor);

        const moduleId = await assertModuleBelongsToCourse(body.module, course);
        const totalPoints = computeTotalPoints(body.questions);

        return Quiz.create({
            ...body,
            course: course._id,
            module: moduleId,
            totalPoints,
            hasAttempts: false,
            createdBy: actor._id,
        });
    });
};

const buildQuizUpdateSet = async (body, course) => {
    const updateSet = {};
    for (const key of QUIZ_UPDATE_FIELDS) {
        if (body[key] !== undefined) updateSet[key] = body[key];
    }
    if (body.module !== undefined) {
        updateSet.module = await assertModuleBelongsToCourse(body.module, course);
    }
    if (body.questions !== undefined) {
        updateSet.totalPoints = computeTotalPoints(body.questions);
    }
    return updateSet;
};

const applyQuizUpdate = async ({ quizId, updateSet, isStructuralEdit }) => {
    const filter = isStructuralEdit ? { _id: quizId, hasAttempts: false } : { _id: quizId };
    const updated = await Quiz.findOneAndUpdate(
        filter,
        { $set: updateSet },
        { returnDocument: "after", runValidators: true }
    );
    if (updated) return updated;

    if (isStructuralEdit && (await Quiz.exists({ _id: quizId }))) {
        throw new AppError("Cannot modify quiz questions or passingScore after attempts have started", 409);
    }
    throw new AppError("Quiz not found", 404);
};

const updateQuiz = (quizId, body, userId) => {
    assertValidObjectId(quizId, "quiz ID");
    if (body.questions !== undefined) {
        validateQuizQuestions(body.questions);
    }

    const isStructuralEdit = body.questions !== undefined || body.passingScore !== undefined;

    return withSuperAdminLock(async () => {
        const actor = await resolveQuizManagerActor(userId);
        const quiz = await loadQuizOrFail(quizId);
        const course = await loadCourseOrFail(quiz.course);
        assertCourseOwnership(course, actor);

        const updateSet = await buildQuizUpdateSet(body, course);
        return applyQuizUpdate({ quizId: quiz._id, updateSet, isStructuralEdit });
    });
};

const deleteQuiz = (quizId, userId) => {
    assertValidObjectId(quizId, "quiz ID");
    return withSuperAdminLock(async () => {
        const actor = await resolveQuizManagerActor(userId);
        const quiz = await loadQuizOrFail(quizId);
        const course = await loadCourseOrFail(quiz.course);
        assertCourseOwnership(course, actor);
        await deleteQuizWithAttempts(quiz._id);
    });
};

const buildInProgressAttemptResponse = (attempt, questions) => ({
    attempt: projectAttemptForActor(attempt, { canRevealAnswers: false }),
    questions: stripQuestionsForStudent(questions, attempt.questionOrder),
    serverNow: new Date().toISOString(),
});

const claimQuizForAttempt = async (quizId) => {
    const lockedQuiz = await Quiz.findOneAndUpdate(
        { _id: quizId, isPublished: true },
        { $set: { hasAttempts: true }, $inc: { __v: 1 } },
        { returnDocument: "after" }
    );
    if (lockedQuiz) return lockedQuiz;

    if (await Quiz.exists({ _id: quizId })) {
        throw new AppError("Quiz is not currently available", 403);
    }
    throw new AppError("Quiz not found", 404);
};

const computeNextAttemptNumber = async (quizId, studentId) => {
    const lastAttempt = await QuizAttempt.findOne({ quiz: quizId, student: studentId })
        .sort({ attemptNumber: -1 })
        .select("attemptNumber");
    return lastAttempt ? lastAttempt.attemptNumber + 1 : 1;
};

const computeAttemptExpiresAt = (startedAt, timeLimitMinutes) =>
    timeLimitMinutes ? new Date(startedAt.getTime() + timeLimitMinutes * 60_000) : null;

const releaseUnusedAttemptLock = async (quizId, wasUnlocked, claimedVersion) => {
    if (!wasUnlocked) return;
    if (await QuizAttempt.exists({ quiz: quizId })) return;
    await Quiz.updateOne(
        { _id: quizId, hasAttempts: true, __v: claimedVersion },
        { $set: { hasAttempts: false }, $inc: { __v: 1 } }
    ).catch(() => {});
};

const fenceEnrollmentForAttempt = async ({ courseId, studentId, quizId, wasUnlocked, claimedVersion }) => {
    const fenced = await Enrollment.updateOne(
        { user: studentId, course: courseId },
        { $set: { updatedAt: new Date() } }
    );
    if (fenced.matchedCount) return;
    await releaseUnusedAttemptLock(quizId, wasUnlocked, claimedVersion);
    throw new AppError("You must be enrolled to access this course content", 403);
};

const insertAttemptWithRecovery = async ({ lockedQuiz, courseId, studentId, wasUnlocked }) => {
    const startedAt = new Date();
    try {
        const attemptNumber = await computeNextAttemptNumber(lockedQuiz._id, studentId);
        return await QuizAttempt.create({
            quiz: lockedQuiz._id,
            course: courseId,
            student: studentId,
            attemptNumber,
            status: "in_progress",
            questionOrder: buildQuestionOrder(lockedQuiz.questions, lockedQuiz.shuffleQuestions),
            startedAt,
            expiresAt: computeAttemptExpiresAt(startedAt, lockedQuiz.timeLimitMinutes),
            totalPoints: lockedQuiz.totalPoints,
            passingScoreSnapshot: lockedQuiz.passingScore,
        });
    } catch (error) {
        await releaseUnusedAttemptLock(lockedQuiz._id, wasUnlocked, lockedQuiz.__v);
        throw error;
    }
};

const resolveIntegrityError = ({ quizExists, activeUserExists, enrolled }) => {
    if (!quizExists) return new AppError("Quiz not found", 404);
    if (!activeUserExists) return new AppError("User account is no longer active", 401);
    if (!enrolled) return new AppError("You must be enrolled to access this course content", 403);
    return null;
};

const verifyPostInsertIntegrity = async ({ attempt, quizId, courseId, studentId, wasUnlocked, claimedVersion }) => {
    const [quizExists, activeUserExists, enrolled] = await Promise.all([
        Quiz.exists({ _id: quizId }),
        User.exists({ _id: studentId, isActive: { $ne: false } }),
        Enrollment.exists({ user: studentId, course: courseId }),
    ]);
    const integrityError = resolveIntegrityError({ quizExists, activeUserExists, enrolled });
    if (!integrityError) return;

    await QuizAttempt.deleteOne({ _id: attempt._id }).catch(() => {});
    if (quizExists) await releaseUnusedAttemptLock(quizId, wasUnlocked, claimedVersion);
    throw integrityError;
};

const assertClaimedQuizCap = async (lockedQuiz, finalizedCount, wasUnlocked) => {
    try {
        assertUnderAttemptCap(lockedQuiz.maxAttempts, finalizedCount);
    } catch (error) {
        await releaseUnusedAttemptLock(lockedQuiz._id, wasUnlocked, lockedQuiz.__v);
        throw error;
    }
};

const createNewStudentAttempt = async (quiz, courseId, studentId) => {
    const finalizedCount = await QuizAttempt.countDocuments({
        quiz: quiz._id,
        student: studentId,
        status: { $in: ["submitted", "expired"] },
    });
    assertUnderAttemptCap(quiz.maxAttempts, finalizedCount);

    const wasUnlocked = !quiz.hasAttempts;
    const lockedQuiz = await claimQuizForAttempt(quiz._id);
    await assertClaimedQuizCap(lockedQuiz, finalizedCount, wasUnlocked);
    await fenceEnrollmentForAttempt({
        courseId,
        studentId,
        quizId: lockedQuiz._id,
        wasUnlocked,
        claimedVersion: lockedQuiz.__v,
    });

    const attempt = await insertAttemptWithRecovery({
        lockedQuiz,
        courseId,
        studentId,
        wasUnlocked,
    });
    await verifyPostInsertIntegrity({
        attempt,
        quizId: lockedQuiz._id,
        courseId,
        studentId,
        wasUnlocked,
        claimedVersion: lockedQuiz.__v,
    });

    return buildInProgressAttemptResponse(attempt, lockedQuiz.questions);
};

const startQuizAttempt = (quizId, userId) => {
    assertValidObjectId(quizId, "quiz ID");
    return withGovernanceLock(`quiz_attempt:${quizId}:${userId}`, async () => {
        const actor = await resolveActiveStudent(userId);
        const quiz = await loadQuizOrFail(quizId);
        const course = await loadCourseOrFail(quiz.course);
        await assertStudentCourseAccess(actor._id, course);
        assertQuizPublished(quiz);

        await expireOverdueAttemptsForStudent({ courseId: course._id, studentId: actor._id, quizId: quiz._id });
        const existing = await QuizAttempt.findOne({ quiz: quiz._id, student: actor._id, status: "in_progress" });
        if (existing) {
            return { statusCode: 200, data: buildInProgressAttemptResponse(existing, quiz.questions) };
        }

        const data = await createNewStudentAttempt(quiz, course._id, actor._id);
        return { statusCode: 201, data };
    });
};

const authorizeAttemptReader = async (attempt, course, quiz, actor) => {
    if (isCourseManager(course, actor)) return true;
    if (actor.role !== "student" || !attempt.student.equals(actor._id)) {
        throw new AppError("Not authorized to view this quiz attempt", 403);
    }
    await assertStudentCourseAccess(actor._id, course);
    assertQuizPublished(quiz);
    return false;
};

const refreshInProgressAttempt = async (attempt, courseId, quizId) => {
    if (attempt.status !== "in_progress") return attempt;
    await expireOverdueAttemptsForStudent({
        courseId,
        studentId: attempt.student,
        quizId,
    });
    const refreshed = await QuizAttempt.findById(attempt._id);
    if (!refreshed) throw new AppError("Quiz attempt not found", 404);
    return refreshed;
};

const getQuizAttempt = async (attemptId, user) => {
    assertValidObjectId(attemptId, "attempt ID");
    const initialAttempt = await QuizAttempt.findById(attemptId);
    if (!initialAttempt) throw new AppError("Quiz attempt not found", 404);

    const [quiz, course, actor] = await Promise.all([
        loadQuizOrFail(initialAttempt.quiz),
        loadCourseOrFail(initialAttempt.course),
        resolveQuizReaderActor(user._id),
    ]);
    const isManager = await authorizeAttemptReader(initialAttempt, course, quiz, actor);
    const attempt = await refreshInProgressAttempt(initialAttempt, course._id, quiz._id);

    if (attempt.status === "in_progress") {
        return buildInProgressAttemptResponse(attempt, quiz.questions);
    }

    const canRevealAnswers = isManager
        ? true
        : await computeStudentQuizCanReveal(quiz, attempt.student);
    return {
        attempt: projectAttemptForActor(attempt, { canRevealAnswers }),
        canRevealAnswers,
    };
};

const assertStudentOwnsInProgressAttempt = (attempt, studentId) => {
    if (!attempt) throw new AppError("Quiz attempt not found", 404);
    if (!attempt.student.equals(studentId)) {
        throw new AppError("Not authorized to submit this quiz attempt", 403);
    }
    if (attempt.status !== "in_progress") {
        throw new AppError("Quiz attempt has already been finalized", 409);
    }
};

const loadSubmittableAttemptContext = async (attemptId, studentId) => {
    const attempt = await QuizAttempt.findById(attemptId);
    assertStudentOwnsInProgressAttempt(attempt, studentId);

    const [quiz, course] = await Promise.all([
        loadQuizOrFail(attempt.quiz),
        loadCourseOrFail(attempt.course),
    ]);
    await assertStudentCourseAccess(studentId, course);
    assertQuizPublished(quiz);
    return { attempt, quiz };
};

const isAttemptPastGraceWindow = (attempt, now) => {
    if (!attempt.expiresAt) return false;
    return now.getTime() > attempt.expiresAt.getTime() + GRACE_WINDOW_MS;
};

const buildSubmissionUpdateSet = (attempt, quiz, answers) => {
    const now = new Date();
    if (isAttemptPastGraceWindow(attempt, now)) {
        return buildExpiredAttemptUpdate(attempt.expiresAt);
    }
    return {
        status: "submitted",
        submittedAt: now,
        ...gradeAttemptAnswers(quiz, answers, attempt.passingScoreSnapshot),
    };
};

const submitQuizAttempt = (attemptId, answers, userId) => {
    assertValidObjectId(attemptId, "attempt ID");
    return runOptionalTransaction(async () => {
        const actor = await resolveActiveStudent(userId);
        const { attempt, quiz } = await loadSubmittableAttemptContext(attemptId, actor._id);
        const updateSet = buildSubmissionUpdateSet(attempt, quiz, answers);

        const updated = await QuizAttempt.findOneAndUpdate(
            { _id: attempt._id, student: actor._id, status: "in_progress" },
            { $set: updateSet },
            { returnDocument: "after" }
        );
        if (!updated) {
            throw new AppError("Quiz attempt has already been finalized", 409);
        }

        const canRevealAnswers = await computeStudentQuizCanReveal(quiz, actor._id);
        return {
            attempt: projectAttemptForActor(updated, { canRevealAnswers }),
            canRevealAnswers,
        };
    });
};

module.exports = {
    GRACE_WINDOW_MS,
    expireOverdueAttemptsForStudent,
    releaseUnusedAttemptLock,
    listCourseQuizzes,
    getQuizDetail,
    createQuiz,
    updateQuiz,
    deleteQuiz,
    startQuizAttempt,
    getQuizAttempt,
    submitQuizAttempt,
};

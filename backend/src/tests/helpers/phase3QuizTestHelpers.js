process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key";

const request = require("supertest");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const app = require("../../../app");
const User = require("../../models/User");
const Course = require("../../models/Course");
const Module = require("../../models/Module");
const Lesson = require("../../models/Lesson");
const Enrollment = require("../../models/Enrollment");
const Progress = require("../../models/Progress");
const Quiz = require("../../models/Quiz");
const QuizAttempt = require("../../models/QuizAttempt");
const GovernanceLock = require("../../models/GovernanceLock");

const createUserWithToken = async (overrides = {}) => {
    const hashedPassword = await bcrypt.hash(overrides.password || "Password123!", 10);
    const user = await User.create({
        name: overrides.name || "Quiz Test User",
        email: overrides.email || `qtest-${Date.now()}-${Math.random()}@example.com`,
        password: hashedPassword,
        role: overrides.role || "student",
        isActive: overrides.isActive ?? true,
    });
    const token = jwt.sign(
        { id: user._id, role: user.role, tokenVersion: user.tokenVersion ?? 0 },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
    );
    return { user, token };
};

const clearQuizCollections = () =>
    Promise.all([
        User.deleteMany({}),
        Course.deleteMany({}),
        Module.deleteMany({}),
        Lesson.deleteMany({}),
        Enrollment.deleteMany({}),
        Progress.deleteMany({}),
        Quiz.deleteMany({}),
        QuizAttempt.deleteMany({}),
        GovernanceLock.deleteMany({}),
    ]);

const registerQuizTestLifecycle = () => {
    let mongoServer;

    beforeAll(async () => {
        mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
        await mongoose.connect(mongoServer.getUri());
        await GovernanceLock.syncIndexes();
    }, 60_000);

    afterAll(async () => {
        await mongoose.disconnect();
        if (mongoServer) await mongoServer.stop();
    });

    beforeEach(async () => {
        await clearQuizCollections();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });
};

const buildSampleQuestions = () => [
    {
        type: "single_choice",
        prompt: "What is 2 + 2?",
        points: 1,
        explanation: "Basic arithmetic.",
        options: [
            { text: "3", isCorrect: false },
            { text: "4", isCorrect: true },
        ],
    },
    {
        type: "multiple_choice",
        prompt: "Select prime numbers",
        points: 1,
        explanation: "2 and 3 are prime.",
        options: [
            { text: "2", isCorrect: true },
            { text: "3", isCorrect: true },
            { text: "4", isCorrect: false },
        ],
    },
    {
        type: "true_false",
        prompt: "Node.js uses an event loop",
        points: 1,
        explanation: "Single-threaded event loop.",
        options: [
            { text: "True", isCorrect: true },
            { text: "False", isCorrect: false },
        ],
    },
];

const setupQuizCourseFixture = async () => {
    const adminAuth = await createUserWithToken({ role: "super_admin", name: "Super Admin" });
    const instAuth = await createUserWithToken({ role: "instructor", name: "Owner Instructor" });
    const otherInstAuth = await createUserWithToken({ role: "instructor", name: "Other Instructor" });
    const stuAuth = await createUserWithToken({ role: "student", name: "Student One" });
    const outsiderAuth = await createUserWithToken({ role: "student", name: "Outsider Student" });

    const course = await Course.create({
        title: "Quiz Course",
        description: "Course description",
        instructor: instAuth.user._id,
        status: "published",
    });
    const mod = await Module.create({
        title: "Module 1",
        description: "Desc",
        content: "Content",
        course: course._id,
    });
    await Course.updateOne({ _id: course._id }, { $set: { modules: [mod._id] } });
    await Enrollment.create({ user: stuAuth.user._id, course: course._id });

    return { adminAuth, instAuth, otherInstAuth, stuAuth, outsiderAuth, course, mod };
};

const createQuizViaApi = (token, courseId, overrides = {}) =>
    request(app)
        .post("/api/quizzes")
        .set("Authorization", `Bearer ${token}`)
        .send({
            course: String(courseId),
            title: "Sample Quiz",
            questions: buildSampleQuestions(),
            isPublished: true,
            ...overrides,
        });

const startAttemptViaApi = (token, quizId) =>
    request(app)
        .post(`/api/quizzes/${quizId}/attempts`)
        .set("Authorization", `Bearer ${token}`)
        .send({});

const submitAttemptViaApi = (token, attemptId, answers) =>
    request(app)
        .post(`/api/quizzes/attempts/${attemptId}/submit`)
        .set("Authorization", `Bearer ${token}`)
        .send({ answers });

const buildCorrectAnswersForQuiz = (quizDoc) =>
    quizDoc.questions.map((q) => ({
        questionId: String(q._id),
        selectedOptionIds: q.options.filter((o) => o.isCorrect).map((o) => String(o._id)),
    }));

const buildWrongAnswersForQuiz = (quizDoc) =>
    quizDoc.questions.map((q) => ({
        questionId: String(q._id),
        selectedOptionIds: q.options.filter((o) => !o.isCorrect).slice(0, 1).map((o) => String(o._id)),
    }));

module.exports = {
    createUserWithToken,
    registerQuizTestLifecycle,
    buildSampleQuestions,
    setupQuizCourseFixture,
    createQuizViaApi,
    startAttemptViaApi,
    submitAttemptViaApi,
    buildCorrectAnswersForQuiz,
    buildWrongAnswersForQuiz,
};

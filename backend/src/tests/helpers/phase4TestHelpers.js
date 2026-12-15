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
const PlatformSettings = require("../../models/PlatformSettings");
const FileAsset = require("../../models/FileAsset");
const PendingDeletion = require("../../models/PendingDeletion");
const GovernanceLock = require("../../models/GovernanceLock");
const Quiz = require("../../models/Quiz");
const QuizAttempt = require("../../models/QuizAttempt");
const Assignment = require("../../models/Assignment");
const Submission = require("../../models/Submission");
const mediaReaperService = require("../../services/mediaReaperService");

const buildTestEmail = () => `p4test-${Date.now()}-${Math.random()}@example.com`;

const createUserWithToken = async ({
    password = "Password123!",
    name = "Phase4 User",
    email = buildTestEmail(),
    role = "student",
    isActive = true,
} = {}) => {
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashedPassword, role, isActive });
    const token = jwt.sign(
        { id: user._id, role: user.role, tokenVersion: user.tokenVersion ?? 0 },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
    );
    return { user, token };
};

const clearAllCollections = () =>
    Promise.all([
        User.deleteMany({}),
        Course.deleteMany({}),
        Module.deleteMany({}),
        Lesson.deleteMany({}),
        Enrollment.deleteMany({}),
        Progress.deleteMany({}),
        PlatformSettings.deleteMany({}),
        FileAsset.deleteMany({}),
        PendingDeletion.deleteMany({}),
        GovernanceLock.deleteMany({}),
        Quiz.deleteMany({}),
        QuizAttempt.deleteMany({}),
        Assignment.deleteMany({}),
        Submission.deleteMany({}),
    ]);

const syncPhase4Indexes = () =>
    Promise.all([
        Course.syncIndexes(),
        Enrollment.syncIndexes(),
        Progress.syncIndexes(),
        QuizAttempt.syncIndexes(),
        GovernanceLock.syncIndexes(),
    ]);

const registerPhase4TestLifecycle = () => {
    let mongoServer;

    beforeAll(async () => {
        mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
        await mongoose.connect(mongoServer.getUri());
        await syncPhase4Indexes();
    }, 60_000);

    afterAll(async () => {
        mediaReaperService.stopMediaReaper();
        await mongoose.disconnect();
        if (mongoServer) await mongoServer.stop();
    });

    beforeEach(async () => {
        await clearAllCollections();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });
};

const createLessonsForModule = async (moduleId, lessonCount) => {
    const lessons = [];
    for (let i = 0; i < lessonCount; i += 1) {
        const lesson = await Lesson.create({
            title: `Lesson ${i + 1}`,
            description: "Lesson desc",
            content: "Lesson content",
            module: moduleId,
        });
        lessons.push(lesson);
    }
    return lessons;
};

const createCourseWithCurriculum = async ({
    instructorId,
    title = "Phase 4 Course",
    status = "published",
    lessonCount = 1,
} = {}) => {
    const course = await Course.create({
        title,
        description: "Course description",
        instructor: instructorId,
        status,
    });
    const mod = await Module.create({
        title: "Module 1",
        description: "Module desc",
        content: "Module content",
        course: course._id,
    });
    const lessons = await createLessonsForModule(mod._id, lessonCount);
    await Module.updateOne({ _id: mod._id }, { $set: { lesson: lessons.map((l) => l._id) } });
    await Course.updateOne({ _id: course._id }, { $set: { modules: [mod._id] } });
    return { course, mod, lessons };
};

const createQuizDoc = async ({
    courseId,
    createdBy,
    title = "Sample Quiz",
    totalPoints = 20,
    isPublished = true,
} = {}) =>
    Quiz.create({
        course: courseId,
        title,
        questions: [
            {
                type: "true_false",
                prompt: "Question 1",
                points: totalPoints,
                options: [
                    { text: "True", isCorrect: true },
                    { text: "False", isCorrect: false },
                ],
            },
        ],
        totalPoints,
        timeLimitMinutes: 10,
        passingScore: 70,
        isPublished,
        createdBy,
    });

const createAssignmentDoc = async ({
    courseId,
    createdBy,
    title = "Sample Assignment",
    maxPoints = 100,
    isPublished = true,
} = {}) =>
    Assignment.create({
        course: courseId,
        title,
        instructions: "Complete all assignment tasks.",
        maxPoints,
        isPublished,
        createdBy,
    });

const createSubmissionDoc = async ({
    assignmentId,
    courseId,
    studentId,
    status = "submitted",
    overrides = {},
} = {}) => {
    const now = new Date();
    return Submission.create({
        assignment: assignmentId,
        course: courseId,
        student: studentId,
        status,
        text: "Submission response text",
        feedback: status === "resubmit_requested" ? "Please revise" : "",
        originalSubmittedAt: now,
        submittedAt: now,
        score: status === "graded" ? 80 : null,
        ...overrides,
    });
};

const createQuizAttemptDoc = async ({
    quizId,
    courseId,
    studentId,
    overrides = {},
} = {}) =>
    QuizAttempt.create({
        quiz: quizId,
        course: courseId,
        student: studentId,
        attemptNumber: 1,
        status: "submitted",
        startedAt: new Date(),
        earnedPoints: 20,
        totalPoints: 20,
        percentage: 100,
        passed: true,
        passingScoreSnapshot: 70,
        ...overrides,
    });

const buildQueryString = (query = {}) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
            params.append(key, String(value));
        }
    });
    const qs = params.toString();
    return qs ? `?${qs}` : "";
};

const sendAuthedGet = (urlPath, token) => {
    const req = request(app).get(urlPath);
    return token ? req.set("Authorization", `Bearer ${token}`) : req;
};

const getDashboardViaApi = (token, query = {}) =>
    sendAuthedGet(`/api/instructor/dashboard${buildQueryString(query)}`, token);

const getPendingSubmissionsViaApi = (token, query = {}) =>
    sendAuthedGet(`/api/instructor/pending-submissions${buildQueryString(query)}`, token);

const listAssignmentSubmissionsViaApi = (token, assignmentId, query = {}) =>
    sendAuthedGet(`/api/assignments/${assignmentId}/submissions${buildQueryString(query)}`, token);

const getCourseProgressViaApi = (token, courseId) =>
    sendAuthedGet(`/api/courses/${courseId}/progress`, token);

const assertIndexPresent = (indexes, expectedKey) => {
    const expectedJson = JSON.stringify(expectedKey);
    const found = indexes.some((idx) => JSON.stringify(idx.key) === expectedJson);
    expect(found).toBe(true);
};

const assertNoSecretOrHeavySubmissionFields = (item) => {
    expect(item.student).toBeDefined();
    expect(Object.keys(item.student).sort()).toEqual(["_id", "email", "isActive", "name"]);
    expect(item.student.password).toBeUndefined();
    expect(item.student.tokenVersion).toBeUndefined();
    expect(item.student.resetPasswordToken).toBeUndefined();
    expect(item.text).toBeUndefined();
    expect(item.externalUrl).toBeUndefined();
    expect(item.files).toBeUndefined();
    expect(item.feedback).toBeUndefined();
};

const setupProgressParityScenario = async () => {
    const instAuth = await createUserWithToken({ role: "instructor", name: "Inst" });
    const stuAuth = await createUserWithToken({ role: "student", name: "Stu" });
    const { course, lessons } = await createCourseWithCurriculum({ instructorId: instAuth.user._id, lessonCount: 2 });
    await Enrollment.create({ user: stuAuth.user._id, course: course._id });
    await Progress.create([
        { user: stuAuth.user._id, course: course._id, lesson: lessons[0]._id, completed: true },
        { user: stuAuth.user._id, course: course._id, lesson: new mongoose.Types.ObjectId(), completed: true },
    ]);
    const pubQuiz = await createQuizDoc({ courseId: course._id, createdBy: instAuth.user._id, totalPoints: 20 });
    await createQuizDoc({ courseId: course._id, createdBy: instAuth.user._id, totalPoints: 40, isPublished: false });
    await createQuizAttemptDoc({ quizId: pubQuiz._id, courseId: course._id, studentId: stuAuth.user._id });
    const pubAsgn = await createAssignmentDoc({ courseId: course._id, createdBy: instAuth.user._id, maxPoints: 80 });
    await createAssignmentDoc({ courseId: course._id, createdBy: instAuth.user._id, maxPoints: 50, isPublished: false });
    await createSubmissionDoc({ assignmentId: pubAsgn._id, courseId: course._id, studentId: stuAuth.user._id, status: "graded", overrides: { score: 60 } });
    return { stuAuth, course, lessons };
};

const setupAssignmentSubmissionsScenario = async () => {
    const instAuth = await createUserWithToken({ role: "instructor", name: "Owner" });
    const activeStu = await createUserWithToken({ role: "student", name: "Active Stu", isActive: true });
    const suspendedStu = await createUserWithToken({ role: "student", name: "Suspended Stu", isActive: false });
    const unenrolledStu = await createUserWithToken({ role: "student", name: "Unenrolled Stu", isActive: true });
    const { course } = await createCourseWithCurriculum({ instructorId: instAuth.user._id, lessonCount: 1 });
    await Enrollment.create([
        { user: activeStu.user._id, course: course._id },
        { user: suspendedStu.user._id, course: course._id },
    ]);
    const asgn = await createAssignmentDoc({ courseId: course._id, createdBy: instAuth.user._id });
    const emptyAsgn = await createAssignmentDoc({ courseId: course._id, createdBy: instAuth.user._id, title: "Empty" });
    await createSubmissionDoc({ assignmentId: asgn._id, courseId: course._id, studentId: activeStu.user._id });
    await createSubmissionDoc({ assignmentId: asgn._id, courseId: course._id, studentId: suspendedStu.user._id });
    await createSubmissionDoc({ assignmentId: asgn._id, courseId: course._id, studentId: unenrolledStu.user._id });
    return { instAuth, activeStu, suspendedStu, unenrolledStu, asgn, emptyAsgn };
};

const seedDashboardC1Assessments = async (instId, courseId, students) => {
    const pubAsgn = await createAssignmentDoc({ courseId, createdBy: instId, title: "A1" });
    const draftAsgn = await createAssignmentDoc({ courseId, createdBy: instId, title: "A Draft", isPublished: false });
    await createSubmissionDoc({ assignmentId: pubAsgn._id, courseId, studentId: students.stu1._id, status: "submitted" });
    await createSubmissionDoc({ assignmentId: pubAsgn._id, courseId, studentId: students.suspendedStu._id, status: "submitted" });
    await createSubmissionDoc({ assignmentId: pubAsgn._id, courseId, studentId: students.resubmitStu._id, status: "resubmit_requested" });
    await createSubmissionDoc({ assignmentId: pubAsgn._id, courseId, studentId: students.unenrolledStu._id, status: "submitted" });
    await createSubmissionDoc({ assignmentId: pubAsgn._id, courseId, studentId: students.deletedStu._id, status: "submitted" });
    await createSubmissionDoc({ assignmentId: draftAsgn._id, courseId, studentId: students.stu1._id, status: "submitted" });
};

const setupDashboardUsers = async () => {
    const [adminAuth, inst1Auth, inst2Auth, stu1Auth, suspendedStuAuth, resubmitStuAuth, unenrolledStuAuth, deletedStuAuth] =
        await Promise.all([
            createUserWithToken({ role: "admin", name: "Admin User" }),
            createUserWithToken({ role: "instructor", name: "Instructor One" }),
            createUserWithToken({ role: "instructor", name: "Instructor Two" }),
            createUserWithToken({ role: "student", name: "Student One" }),
            createUserWithToken({ role: "student", name: "Suspended Student", isActive: false }),
            createUserWithToken({ role: "student", name: "Resubmit Student" }),
            createUserWithToken({ role: "student", name: "Unenrolled Student" }),
            createUserWithToken({ role: "student", name: "Deleted Student" }),
        ]);
    return { adminAuth, inst1Auth, inst2Auth, stu1Auth, suspendedStuAuth, resubmitStuAuth, unenrolledStuAuth, deletedStuAuth };
};

const setupDashboardKpiScenario = async () => {
    const users = await setupDashboardUsers();
    const { adminAuth, inst1Auth, inst2Auth, stu1Auth, suspendedStuAuth, resubmitStuAuth, deletedStuAuth, unenrolledStuAuth } = users;
    const { course: c1 } = await createCourseWithCurriculum({ instructorId: inst1Auth.user._id, title: "C1 Pub", status: "published" });
    const { course: c2 } = await createCourseWithCurriculum({ instructorId: inst1Auth.user._id, title: "C2 Draft", status: "draft" });
    const { course: c3 } = await createCourseWithCurriculum({ instructorId: inst2Auth.user._id, title: "C3 Arch", status: "archived", lessonCount: 0 });
    const { course: c4 } = await createCourseWithCurriculum({ instructorId: inst2Auth.user._id, title: "C4 Legacy", status: "published", lessonCount: 0 });
    await Course.collection.updateOne({ _id: c4._id }, { $unset: { status: "" } });

    await Enrollment.create([
        { user: stu1Auth.user._id, course: c1._id },
        { user: suspendedStuAuth.user._id, course: c1._id },
        { user: resubmitStuAuth.user._id, course: c1._id },
        { user: stu1Auth.user._id, course: c2._id },
        { user: stu1Auth.user._id, course: c4._id },
    ]);
    await seedDashboardC1Assessments(inst1Auth.user._id, c1._id, {
        stu1: stu1Auth.user,
        suspendedStu: suspendedStuAuth.user,
        resubmitStu: resubmitStuAuth.user,
        unenrolledStu: unenrolledStuAuth.user,
        deletedStu: deletedStuAuth.user,
    });
    const a2 = await createAssignmentDoc({ courseId: c2._id, createdBy: inst1Auth.user._id, title: "A2" });
    await createSubmissionDoc({ assignmentId: a2._id, courseId: c2._id, studentId: stu1Auth.user._id, status: "submitted" });
    await User.deleteOne({ _id: deletedStuAuth.user._id });

    return { adminAuth, inst1Auth, inst2Auth, stu1Auth, c1, c2, c3, c4 };
};

const setupDashboardProgressScenario = async () => {
    const instAuth = await createUserWithToken({ role: "instructor", name: "Prog Inst" });
    const stuAuth = await createUserWithToken({ role: "student", name: "Prog Stu" });
    const { course: cBounded, lessons } = await createCourseWithCurriculum({ instructorId: instAuth.user._id, title: "Bounded", lessonCount: 1 });
    const { course: cZeroItems } = await createCourseWithCurriculum({ instructorId: instAuth.user._id, title: "Zero Items", lessonCount: 0 });
    await createCourseWithCurriculum({ instructorId: instAuth.user._id, title: "Zero Enrolled", lessonCount: 1 });

    await Enrollment.create([
        { user: stuAuth.user._id, course: cBounded._id },
        { user: stuAuth.user._id, course: cZeroItems._id },
    ]);
    await Progress.create([
        { user: stuAuth.user._id, course: cBounded._id, lesson: lessons[0]._id, completed: true },
        { user: stuAuth.user._id, course: cBounded._id, lesson: new mongoose.Types.ObjectId(), completed: true },
    ]);
    const quiz = await createQuizDoc({ courseId: cBounded._id, createdBy: instAuth.user._id, totalPoints: 10 });
    await createQuizAttemptDoc({ quizId: quiz._id, courseId: cBounded._id, studentId: stuAuth.user._id, overrides: { attemptNumber: 1 } });
    await createQuizAttemptDoc({ quizId: quiz._id, courseId: cBounded._id, studentId: stuAuth.user._id, overrides: { attemptNumber: 2 } });
    return { instAuth, cBounded, cZeroItems };
};

const seedPendingSubmissionsForC1 = async ({ instId, c1Id, stu1, suspendedStu, unenrolledStu, deletedStu }) => {
    const pubA = await createAssignmentDoc({ courseId: c1Id, createdBy: instId, title: "Pub A1", maxPoints: 50 });
    const draftA = await createAssignmentDoc({ courseId: c1Id, createdBy: instId, title: "Draft A", isPublished: false });
    const t1 = new Date("2026-01-01T10:00:00.000Z");
    const t2 = new Date("2026-01-02T10:00:00.000Z");
    const subFirst = await createSubmissionDoc({ assignmentId: pubA._id, courseId: c1Id, studentId: stu1._id, overrides: { submittedAt: t1, originalSubmittedAt: t1 } });
    const subSecond = await createSubmissionDoc({ assignmentId: pubA._id, courseId: c1Id, studentId: suspendedStu._id, overrides: { submittedAt: t2, originalSubmittedAt: t2 } });
    await createSubmissionDoc({ assignmentId: pubA._id, courseId: c1Id, studentId: unenrolledStu._id, overrides: { submittedAt: t1 } });
    await createSubmissionDoc({ assignmentId: pubA._id, courseId: c1Id, studentId: deletedStu._id, overrides: { submittedAt: t1 } });
    await createSubmissionDoc({ assignmentId: draftA._id, courseId: c1Id, studentId: stu1._id, overrides: { submittedAt: t1 } });
    return { subFirst, subSecond, pubA, t1 };
};

const setupPendingSubmissionsScenario = async () => {
    const users = await setupDashboardUsers();
    const { adminAuth, inst1Auth, inst2Auth, stu1Auth, suspendedStuAuth, resubmitStuAuth, unenrolledStuAuth, deletedStuAuth } = users;
    const { course: c1 } = await createCourseWithCurriculum({ instructorId: inst1Auth.user._id, title: "Pending C1" });
    const { course: c2 } = await createCourseWithCurriculum({ instructorId: inst2Auth.user._id, title: "Pending C2" });
    await Enrollment.create([
        { user: stu1Auth.user._id, course: c1._id },
        { user: suspendedStuAuth.user._id, course: c1._id },
        { user: resubmitStuAuth.user._id, course: c1._id },
        { user: stu1Auth.user._id, course: c2._id },
    ]);
    const seeded = await seedPendingSubmissionsForC1({
        instId: inst1Auth.user._id, c1Id: c1._id, stu1: stu1Auth.user,
        suspendedStu: suspendedStuAuth.user, unenrolledStu: unenrolledStuAuth.user, deletedStu: deletedStuAuth.user,
    });
    const pubA1b = await createAssignmentDoc({ courseId: c1._id, createdBy: inst1Auth.user._id, title: "Pub A1b" });
    await createSubmissionDoc({ assignmentId: pubA1b._id, courseId: c1._id, studentId: resubmitStuAuth.user._id, status: "resubmit_requested" });
    await createSubmissionDoc({ assignmentId: pubA1b._id, courseId: c1._id, studentId: stu1Auth.user._id, status: "graded" });
    const pubA2 = await createAssignmentDoc({ courseId: c2._id, createdBy: inst2Auth.user._id, title: "Pub A2" });
    const subC2 = await createSubmissionDoc({ assignmentId: pubA2._id, courseId: c2._id, studentId: stu1Auth.user._id, overrides: { submittedAt: seeded.t1 } });
    await User.deleteOne({ _id: deletedStuAuth.user._id });
    return { adminAuth, inst1Auth, inst2Auth, stu1Auth, c1, c2, subFirst: seeded.subFirst, subSecond: seeded.subSecond, subC2 };
};

module.exports = {
    createUserWithToken,
    clearAllCollections,
    syncPhase4Indexes,
    registerPhase4TestLifecycle,
    createCourseWithCurriculum,
    createQuizDoc,
    createAssignmentDoc,
    createSubmissionDoc,
    createQuizAttemptDoc,
    getDashboardViaApi,
    getPendingSubmissionsViaApi,
    listAssignmentSubmissionsViaApi,
    getCourseProgressViaApi,
    assertIndexPresent,
    assertNoSecretOrHeavySubmissionFields,
    setupProgressParityScenario,
    setupAssignmentSubmissionsScenario,
    setupDashboardKpiScenario,
    setupDashboardProgressScenario,
    setupPendingSubmissionsScenario,
};

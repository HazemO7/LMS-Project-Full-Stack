const { EventEmitter } = require("events");
const request = require("supertest");
const mongoose = require("mongoose");
const app = require("../../../app");
const User = require("../../models/User");
const Course = require("../../models/Course");
const Enrollment = require("../../models/Enrollment");
const Progress = require("../../models/Progress");
const {
    registerPhase4TestLifecycle,
    createUserWithToken,
    createCourseWithCurriculum,
    createQuizDoc,
    createAssignmentDoc,
    createSubmissionDoc,
    createQuizAttemptDoc,
} = require("./phase4TestHelpers");

const DUMMY_BCRYPT_HASH = "$2b$10$dummyhashvalueforbulktestusers123456789012345678901";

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

const sendAuthedGet = (urlPath, token, headers = {}) => {
    const req = request(app).get(urlPath);
    if (token) req.set("Authorization", `Bearer ${token}`);
    Object.entries(headers).forEach(([key, value]) => {
        req.set(key, value);
    });
    return req;
};

const getCourseGradebookViaApi = (token, courseId, query = {}, headers = {}) =>
    sendAuthedGet(`/api/courses/${courseId}/gradebook${buildQueryString(query)}`, token, headers);

const exportCourseGradebookViaApi = (token, courseId, headers = {}) =>
    sendAuthedGet(`/api/courses/${courseId}/gradebook/export`, token, headers);

const readQuotedCell = (text, startIndex) => {
    let i = startIndex + 1;
    let value = "";
    while (i < text.length) {
        if (text[i] === '"' && text[i + 1] === '"') {
            value += '"';
            i += 2;
        } else if (text[i] === '"') {
            return { value, nextIndex: i + 1 };
        } else {
            value += text[i];
            i += 1;
        }
    }
    return { value, nextIndex: i };
};

const CSV_CELL_TERMINATORS = new Set([",", "\r", "\n"]);

const readUnquotedCell = (text, startIndex) => {
    let i = startIndex;
    while (i < text.length && !CSV_CELL_TERMINATORS.has(text[i])) {
        i += 1;
    }
    return { value: text.slice(startIndex, i), nextIndex: i };
};

const skipLineBreak = (text, index) => {
    if (text[index] === "\r" && text[index + 1] === "\n") return index + 2;
    if (text[index] === "\n" || text[index] === "\r") return index + 1;
    return index;
};

const parseCsvRow = (text, startIndex) => {
    const row = [];
    let i = startIndex;
    while (i <= text.length) {
        const cell = text[i] === '"' ? readQuotedCell(text, i) : readUnquotedCell(text, i);
        row.push(cell.value);
        i = cell.nextIndex;
        if (text[i] !== ",") {
            return { row, nextIndex: skipLineBreak(text, i) };
        }
        i += 1;
    }
    return { row, nextIndex: i };
};

const parseRfc4180Csv = (rawText) => {
    const hasBom = rawText.startsWith("\uFEFF");
    const body = hasBom ? rawText.slice(1) : rawText;
    const rows = [];
    let i = 0;
    while (i < body.length) {
        const parsed = parseCsvRow(body, i);
        rows.push(parsed.row);
        i = parsed.nextIndex;
    }
    return { hasBom, rows, headers: rows[0] || [], dataRows: rows.slice(1) };
};

const applyMockWriteSideEffects = (res, state, options) => {
    if (options.throwAtWrite === state.writeCount) {
        throw new Error("Simulated stream write failure");
    }
    if (options.closeAtWrite === state.writeCount) {
        setImmediate(() => res.emit("close"));
        return false;
    }
    if (options.backpressureAtWrite === state.writeCount) {
        setImmediate(() => res.emit("drain"));
        return false;
    }
    return true;
};

const createMockCsvResponse = (options = {}) => {
    const res = new EventEmitter();
    const state = { writeCount: 0, headers: {}, chunks: [] };
    res.statusCode = 200;
    res.headersSent = false;
    res.writableFinished = false;
    res.destroyed = false;
    res.destroyError = null;
    res.jsonBody = null;
    res.setHeader = (name, value) => { state.headers[String(name).toLowerCase()] = value; };
    res.getHeader = (name) => state.headers[String(name).toLowerCase()];
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (body) => { res.headersSent = true; res.jsonBody = body; return res; };
    res.write = (chunk) => {
        res.headersSent = true;
        state.writeCount += 1;
        state.chunks.push(String(chunk));
        return applyMockWriteSideEffects(res, state, options);
    };
    res.end = () => { res.writableFinished = true; return res; };
    res.destroy = (err) => { res.destroyed = true; res.destroyError = err || null; };
    res.getBodyText = () => state.chunks.join("");
    res.getWriteCount = () => state.writeCount;
    return res;
};

const createBulkUsers = async (count, prefix) => {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const docs = Array.from({ length: count }, (_, idx) => ({
        name: `${prefix} User ${String(idx + 1).padStart(3, "0")}`,
        email: `${prefix.toLowerCase()}-${stamp}-${idx + 1}@example.com`,
        password: DUMMY_BCRYPT_HASH,
        role: "student",
        isActive: true,
    }));
    return User.insertMany(docs);
};

const bulkSeedDatedEnrollments = async ({ courseId, count, baseTimeMs, prefix = "Dated" }) => {
    const users = await createBulkUsers(count, prefix);
    const docs = users.map((u, idx) => ({
        user: u._id,
        course: courseId,
        createdAt: new Date(baseTimeMs - idx * 1000),
        updatedAt: new Date(baseTimeMs - idx * 1000),
    }));
    await Enrollment.insertMany(docs);
    return users;
};

const seedLegacyNullCreatedAtEnrollments = async ({ courseId, count, prefix = "Legacy" }) => {
    const users = await createBulkUsers(count, prefix);
    const inserted = await Enrollment.insertMany(
        users.map((u) => ({ user: u._id, course: courseId }))
    );
    const ids = inserted.map((doc) => doc._id);
    await Enrollment.collection.updateMany({ _id: { $in: ids } }, { $unset: { createdAt: "" } });
    return users;
};

const setupTwoBatchCsvCourse = async (instructorId) => {
    const { course } = await createCourseWithCurriculum({ instructorId, title: "Batch 260 Course", lessonCount: 1 });
    const quiz = await createQuizDoc({ courseId: course._id, createdBy: instructorId, title: "Batch Quiz", totalPoints: 20 });
    const assignment = await createAssignmentDoc({ courseId: course._id, createdBy: instructorId, title: "Batch Lab", maxPoints: 80 });
    const datedUsers = await bulkSeedDatedEnrollments({ courseId: course._id, count: 258, baseTimeMs: Date.now() });
    const legacyUsers = await seedLegacyNullCreatedAtEnrollments({ courseId: course._id, count: 2 });
    await Enrollment.create({ user: new mongoose.Types.ObjectId(), course: course._id });
    return { course, quiz, assignment, datedUsers, legacyUsers, expectedCount: 260 };
};

const setupGradebookRbacFixture = async () => {
    const [ownerInst, otherInst, adminAuth, superAdminAuth, studentAuth, suspendedStaff] = await Promise.all([
        createUserWithToken({ role: "instructor", name: "Owner Inst" }),
        createUserWithToken({ role: "instructor", name: "Other Inst" }),
        createUserWithToken({ role: "admin", name: "Admin User" }),
        createUserWithToken({ role: "super_admin", name: "Super Admin" }),
        createUserWithToken({ role: "student", name: "Enrolled Stu" }),
        createUserWithToken({ role: "instructor", name: "Suspended Inst", isActive: false }),
    ]);
    const [pub, draft, arch, legacy] = await Promise.all([
        createCourseWithCurriculum({ instructorId: ownerInst.user._id, title: "Published C", status: "published" }),
        createCourseWithCurriculum({ instructorId: ownerInst.user._id, title: "Draft C", status: "draft" }),
        createCourseWithCurriculum({ instructorId: ownerInst.user._id, title: "Archived C", status: "archived" }),
        createCourseWithCurriculum({ instructorId: ownerInst.user._id, title: "Legacy C", status: "published" }),
    ]);
    await Course.collection.updateOne({ _id: legacy.course._id }, { $unset: { status: "" } });
    await Enrollment.create({ user: studentAuth.user._id, course: pub.course._id });
    return {
        ownerInst, otherInst, adminAuth, superAdminAuth, studentAuth, suspendedStaff,
        courses: { pub: pub.course, draft: draft.course, arch: arch.course, legacy: legacy.course },
    };
};

const setupSearchSortFixture = async () => {
    const inst = await createUserWithToken({ role: "instructor", name: "Sort Inst" });
    const [zoe, bob, special, alice, deleted] = await Promise.all([
        createUserWithToken({ role: "student", name: "Zoe", email: "zoe@example.com" }),
        createUserWithToken({ role: "student", name: "Bob", email: "bob@example.com" }),
        createUserWithToken({ role: "student", name: "Jane+QA(1).x", email: "qa+test(1).x@example.com" }),
        createUserWithToken({ role: "student", name: "alice", email: "alice@example.com" }),
        createUserWithToken({ role: "student", name: "Orphan User" }),
    ]);
    const { course } = await createCourseWithCurriculum({ instructorId: inst.user._id, title: "Sort Course" });
    const base = new Date("2026-01-01T00:00:00.000Z").getTime();
    await Enrollment.insertMany([
        { user: zoe.user._id, course: course._id, createdAt: new Date(base + 1000) },
        { user: bob.user._id, course: course._id, createdAt: new Date(base + 2000) },
        { user: special.user._id, course: course._id, createdAt: new Date(base + 3000) },
        { user: alice.user._id, course: course._id, createdAt: new Date(base + 4000) },
        { user: deleted.user._id, course: course._id, createdAt: new Date(base + 5000) },
    ]);
    await User.deleteOne({ _id: deleted.user._id });
    return { inst, course, zoe: zoe.user, bob: bob.user, special: special.user, alice: alice.user };
};

const seedScoringAssessments = async (instId, courseId) => {
    const pubQuiz1 = await createQuizDoc({ courseId, createdBy: instId, title: "=SUM(A1:A2)", totalPoints: 20 });
    const pubQuiz2 = await createQuizDoc({ courseId, createdBy: instId, title: "Midterm", totalPoints: 10 });
    const pubQuiz2Dup = await createQuizDoc({ courseId, createdBy: instId, title: "Midterm", totalPoints: 10 });
    const draftQuiz = await createQuizDoc({ courseId, createdBy: instId, title: "Draft Q", totalPoints: 50, isPublished: false });
    const pubAsgn = await createAssignmentDoc({ courseId, createdBy: instId, title: 'Lab "1"', maxPoints: 80 });
    const draftAsgn = await createAssignmentDoc({ courseId, createdBy: instId, title: "Draft A", maxPoints: 50, isPublished: false });
    return { pubQuiz1, pubQuiz2, pubQuiz2Dup, draftQuiz, pubAsgn, draftAsgn };
};

const seedScoringStudents = async () => {
    const [sZero, sOverdue, sSuspended, sGradedZero, sFull, sOrphan] = await Promise.all([
        createUserWithToken({ role: "student", name: "Alpha Zero", email: "alpha@test.com" }),
        createUserWithToken({ role: "student", name: "Beta Overdue", email: "beta@test.com" }),
        createUserWithToken({ role: "student", name: "Gamma Suspended", email: "gamma@test.com", isActive: false }),
        createUserWithToken({ role: "student", name: '=HYPERLINK("http://evil","Click")', email: "delta@test.com" }),
        createUserWithToken({ role: "student", name: "+cmd|'/C calc'!A0", email: "epsilon@test.com" }),
        createUserWithToken({ role: "student", name: "Deleted Stu", email: "deleted@test.com" }),
    ]);
    return { sZero, sOverdue, sSuspended, sGradedZero, sFull, sOrphan };
};

const seedScoringOutcomes = async ({ course, lessons, assessments, students }) => {
    const { pubQuiz1, pubQuiz2, pubQuiz2Dup, pubAsgn } = assessments;
    const { sZero, sOverdue, sSuspended, sGradedZero, sFull } = students;
    const nowMs = Date.now();
    await Progress.create([
        { user: sZero.user._id, course: course._id, lesson: lessons[0]._id, completed: true },
        { user: sZero.user._id, course: course._id, lesson: lessons[1]._id, completed: true },
        { user: sZero.user._id, course: course._id, lesson: new mongoose.Types.ObjectId(), completed: true },
        { user: sFull.user._id, course: course._id, lesson: lessons[0]._id, completed: true },
        { user: sFull.user._id, course: course._id, lesson: lessons[1]._id, completed: true },
    ]);
    const overdueAttempt = await createQuizAttemptDoc({
        quizId: pubQuiz1._id, courseId: course._id, studentId: sOverdue.user._id,
        overrides: { status: "in_progress", earnedPoints: 15, passed: true, expiresAt: new Date(nowMs - 60_000) },
    });
    await createQuizAttemptDoc({
        quizId: pubQuiz1._id, courseId: course._id, studentId: sZero.user._id,
        overrides: { attemptNumber: 1, status: "expired", earnedPoints: 0, passed: false },
    });
    await createQuizAttemptDoc({
        quizId: pubQuiz1._id, courseId: course._id, studentId: sZero.user._id,
        overrides: { attemptNumber: 2, status: "submitted", earnedPoints: 0, passed: false },
    });
    await createQuizAttemptDoc({
        quizId: pubQuiz1._id, courseId: course._id, studentId: sSuspended.user._id,
        overrides: { status: "in_progress", earnedPoints: 18, passed: true, expiresAt: new Date(nowMs + 300_000) },
    });
    await createQuizAttemptDoc({
        quizId: pubQuiz1._id, courseId: course._id, studentId: sFull.user._id,
        overrides: { status: "submitted", earnedPoints: 16, passed: true },
    });
    await createQuizAttemptDoc({
        quizId: pubQuiz2._id, courseId: course._id, studentId: sFull.user._id,
        overrides: { status: "submitted", earnedPoints: 10, passed: true },
    });
    await createQuizAttemptDoc({
        quizId: pubQuiz2Dup._id, courseId: course._id, studentId: sFull.user._id,
        overrides: { status: "submitted", earnedPoints: 8, passed: true },
    });
    await createSubmissionDoc({ assignmentId: pubAsgn._id, courseId: course._id, studentId: sZero.user._id, status: "resubmit_requested" });
    await createSubmissionDoc({ assignmentId: pubAsgn._id, courseId: course._id, studentId: sSuspended.user._id, status: "submitted", overrides: { score: null } });
    await createSubmissionDoc({ assignmentId: pubAsgn._id, courseId: course._id, studentId: sGradedZero.user._id, status: "graded", overrides: { score: 0 } });
    await createSubmissionDoc({ assignmentId: pubAsgn._id, courseId: course._id, studentId: sFull.user._id, status: "graded", overrides: { score: 70 } });
    return { overdueAttempt };
};

const setupScoringAndMatrixFixture = async () => {
    const inst = await createUserWithToken({ role: "instructor", name: "Matrix Inst" });
    const { course, lessons } = await createCourseWithCurriculum({
        instructorId: inst.user._id,
        title: "مسار / التطوير = 101",
        lessonCount: 2,
    });
    const assessments = await seedScoringAssessments(inst.user._id, course._id);
    const students = await seedScoringStudents();
    const base = new Date("2026-02-01T00:00:00.000Z").getTime();
    await Enrollment.insertMany([
        { user: students.sZero.user._id, course: course._id, createdAt: new Date(base + 5000) },
        { user: students.sOverdue.user._id, course: course._id, createdAt: new Date(base + 4000) },
        { user: students.sSuspended.user._id, course: course._id, createdAt: new Date(base + 3000) },
        { user: students.sGradedZero.user._id, course: course._id, createdAt: new Date(base + 2000) },
        { user: students.sFull.user._id, course: course._id, createdAt: new Date(base + 1000) },
        { user: students.sOrphan.user._id, course: course._id, createdAt: new Date(base) },
    ]);
    const { overdueAttempt } = await seedScoringOutcomes({ course, lessons, assessments, students });
    await User.deleteOne({ _id: students.sOrphan.user._id });
    return { inst, course, lessons, assessments, students, overdueAttempt };
};

const setupZeroAssessmentFixture = async () => {
    const inst = await createUserWithToken({ role: "instructor", name: "Zero Inst" });
    const stu = await createUserWithToken({ role: "student", name: "Zero Stu", email: "zero@test.com" });
    const { course, lessons } = await createCourseWithCurriculum({
        instructorId: inst.user._id,
        title: "مسار التطوير",
        lessonCount: 2,
    });
    await Enrollment.create({ user: stu.user._id, course: course._id });
    await Progress.create({ user: stu.user._id, course: course._id, lesson: lessons[0]._id, completed: true });
    return { inst, stu, course };
};

const assertSafeStudentProjection = (student) => {
    expect(student).toBeDefined();
    expect(Object.keys(student).sort()).toEqual(["_id", "email", "isActive", "name"]);
    expect(student.password).toBeUndefined();
    expect(student.tokenVersion).toBeUndefined();
    expect(student.resetPasswordToken).toBeUndefined();
};

const assertNoQuizQuestions = (quizzes) => {
    quizzes.forEach((quiz) => {
        expect(quiz.questions).toBeUndefined();
    });
};

const assertNoPiiInLoggerCalls = (infoSpy, forbiddenStrings) => {
    const serialized = infoSpy.mock.calls.map((args) => JSON.stringify(args)).join("\n");
    forbiddenStrings.forEach((secret) => {
        expect(serialized).not.toContain(secret);
    });
};

const buildStubEnrollmentBatch = (studentId, count, offset) => {
    const base = new Date("2026-03-01T00:00:00.000Z").getTime();
    return Array.from({ length: count }, (_, idx) => ({
        _id: new mongoose.Types.ObjectId(),
        user: studentId,
        enrolledAt: new Date(base - (offset + idx) * 1000),
        createdAt: new Date(base - (offset + idx) * 1000),
    }));
};

const mockMidStreamEnrollmentOverflow = (studentId) => {
    jest.spyOn(Enrollment, "countDocuments").mockResolvedValueOnce(5000);
    let offset = 0;
    let requestedLimit = 250;
    const findSpy = jest.spyOn(Enrollment, "find").mockImplementation(() => {
        const chain = {
            select: () => chain,
            sort: () => chain,
            limit: (n) => { requestedLimit = n; return chain; },
            lean: async () => {
                const batch = buildStubEnrollmentBatch(studentId, requestedLimit, offset);
                offset += batch.length;
                return batch;
            },
        };
        return chain;
    });
    return findSpy;
};

const invokeExportWithMockRes = async (controller, courseId, user, options) => {
    const res = createMockCsvResponse(options);
    const next = jest.fn();
    await controller.exportCourseGradebookCsv(
        { params: { id: String(courseId) }, user, id: "mock-req-id" },
        res,
        next
    );
    return { res, next };
};

module.exports = {
    registerPhase4TestLifecycle,
    createUserWithToken,
    createCourseWithCurriculum,
    createQuizDoc,
    createAssignmentDoc,
    createSubmissionDoc,
    createQuizAttemptDoc,
    getCourseGradebookViaApi,
    exportCourseGradebookViaApi,
    parseRfc4180Csv,
    createMockCsvResponse,
    mockMidStreamEnrollmentOverflow,
    invokeExportWithMockRes,
    setupTwoBatchCsvCourse,
    setupGradebookRbacFixture,
    setupSearchSortFixture,
    setupScoringAndMatrixFixture,
    setupZeroAssessmentFixture,
    assertSafeStudentProjection,
    assertNoQuizQuestions,
    assertNoPiiInLoggerCalls,
};

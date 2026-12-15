const mongoose = require("mongoose");
const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");
const Progress = require("../models/Progress");
const QuizAttempt = require("../models/QuizAttempt");
const Submission = require("../models/Submission");
const gradebookCalculationService = require("../services/gradebookCalculationService");
const {
    registerPhase4TestLifecycle,
    createUserWithToken,
    createCourseWithCurriculum,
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
} = require("./helpers/phase4TestHelpers");

registerPhase4TestLifecycle();

describe("PR #4a: Schema Indexes & Gradebook Calculation Service", () => {
    it("verifies Phase 4 read indexes on Course, Enrollment, Progress and unchanged 4 indexes on QuizAttempt", async () => {
        const [courseIndexes, enrollmentIndexes, progressIndexes, attemptIndexes] = await Promise.all([
            Course.collection.indexes(),
            Enrollment.collection.indexes(),
            Progress.collection.indexes(),
            QuizAttempt.collection.indexes(),
        ]);

        assertIndexPresent(courseIndexes, { instructor: 1, status: 1 });
        assertIndexPresent(enrollmentIndexes, { course: 1, createdAt: -1, _id: -1 });
        assertIndexPresent(progressIndexes, { course: 1, completed: 1, user: 1 });
        expect(QuizAttempt.schema.indexes()).toHaveLength(4);
        expect(attemptIndexes).toHaveLength(5);
    });

    it("collectCourseLessonIds normalizes populated objects and raw ObjectIds while deduplicating", () => {
        const l1 = new mongoose.Types.ObjectId();
        const l2 = new mongoose.Types.ObjectId();
        const ids = gradebookCalculationService.collectCourseLessonIds({
            modules: [
                { lesson: [{ _id: l1 }, l2] },
                { lesson: [l1, null] },
                {},
            ],
        });

        expect(ids.map(String)).toEqual([String(l1), String(l2)]);
        expect(gradebookCalculationService.collectCourseLessonIds(null)).toEqual([]);
    });

    it("projectAttemptForRead projects overdue in_progress attempts without mutating MongoDB", async () => {
        const inst = await createUserWithToken({ role: "instructor" });
        const stu = await createUserWithToken({ role: "student" });
        const nowMs = Date.now();
        const attempt = await createQuizAttemptDoc({
            quizId: new mongoose.Types.ObjectId(),
            courseId: new mongoose.Types.ObjectId(),
            studentId: stu.user._id,
            overrides: {
                status: "in_progress",
                earnedPoints: 15,
                passed: true,
                expiresAt: new Date(nowMs - 31_000),
            },
        });

        const projected = gradebookCalculationService.projectAttemptForRead(attempt.toObject(), nowMs);
        expect(projected.status).toBe("expired");
        expect(projected.earnedPoints).toBe(0);
        expect(projected.passed).toBe(false);

        const withinGrace = gradebookCalculationService.projectAttemptForRead(
            { status: "in_progress", earnedPoints: 10, passed: false, expiresAt: new Date(nowMs - 10_000) },
            nowMs
        );
        expect(withinGrace.status).toBe("in_progress");
        expect((await QuizAttempt.findById(attempt._id)).status).toBe("in_progress");
        expect(inst.user._id).toBeTruthy();
    });

    it("summarizeQuizProgress skips unexpired in_progress, clamps points, and breaks equal-score ties for submitted", () => {
        const nowMs = Date.now();
        const q1 = { _id: new mongoose.Types.ObjectId(), totalPoints: 20 };
        const q2 = { _id: new mongoose.Types.ObjectId(), totalPoints: 10 };
        const attempts = [
            { quiz: q1._id, status: "in_progress", earnedPoints: 20, passed: true, expiresAt: new Date(nowMs + 60_000) },
            { quiz: q1._id, status: "expired", earnedPoints: 0, passed: false },
            { quiz: q1._id, status: "submitted", earnedPoints: 0, passed: false },
            { quiz: q2._id, status: "submitted", earnedPoints: 25, passed: true },
        ];

        const res = gradebookCalculationService.summarizeQuizProgress([q1, q2], attempts, nowMs);
        expect(res.summary).toEqual({ passed: 1, total: 2, passedIds: [String(q2._id)] });
        expect(res.quizPoints).toEqual({ earnedPoints: 10, totalPoints: 30 });
        expect(res.cells[String(q1._id)]).toMatchObject({ status: "submitted", earnedPoints: 0, attemptsUsed: 2 });

        const row = gradebookCalculationService.buildStudentGradeRow({
            student: { _id: "s1", name: "S1", email: "s1@test.com", isActive: true },
            enrolledAt: new Date(nowMs),
            lessonsCompleted: 0,
            totalLessons: 0,
            publishedQuizzes: [q1, q2],
            publishedAssignments: [],
            attempts,
            submissions: [],
            nowMs,
        });
        expect(row.quizzes[String(q1._id)].status).toBe("submitted");
    });

    it("summarizeAssignmentProgress tracks completed/resubmit statuses and clamps graded scores", () => {
        const a1 = { _id: new mongoose.Types.ObjectId(), maxPoints: 50 };
        const a2 = { _id: new mongoose.Types.ObjectId(), maxPoints: 30 };
        const aDraft = new mongoose.Types.ObjectId();
        const submissions = [
            { assignment: a1._id, status: "graded", score: 75 },
            { assignment: a2._id, status: "resubmit_requested", score: null },
            { assignment: aDraft, status: "graded", score: 100 },
        ];

        const res = gradebookCalculationService.summarizeAssignmentProgress([a1, a2], submissions);
        expect(res.summary).toEqual({
            completed: 1,
            total: 2,
            completedIds: [String(a1._id)],
            resubmitRequestedIds: [String(a2._id)],
        });
        expect(res.assignmentPoints).toEqual({ earnedPoints: 50, totalPoints: 80 });
    });

    it("buildStudentGradeRow returns overallGradePercentage null when course has zero assessments", () => {
        const row = gradebookCalculationService.buildStudentGradeRow({
            student: { _id: "s1", name: "Zero", email: "z@test.com", isActive: true },
            enrolledAt: new Date(),
            lessonsCompleted: 1,
            totalLessons: 2,
            publishedQuizzes: [],
            publishedAssignments: [],
            attempts: [],
            submissions: [],
            nowMs: Date.now(),
        });

        expect(row.progressPercentage).toBe(50);
        expect(row.earnedPoints).toBe(0);
        expect(row.totalPossiblePoints).toBe(0);
        expect(row.overallGradePercentage).toBeNull();
    });

    it("computeAverageCourseProgress and computePlatformAverageProgress handle empty, zero-item, and mixed courses", () => {
        const emptyCourse = gradebookCalculationService.computeAverageCourseProgress({ enrolledCount: 0, overallTotal: 3, completedPairsCount: 0 });
        const zeroItemCourse = gradebookCalculationService.computeAverageCourseProgress({ enrolledCount: 2, overallTotal: 0, completedPairsCount: 0 });
        const activeCourse = gradebookCalculationService.computeAverageCourseProgress({ enrolledCount: 2, overallTotal: 4, completedPairsCount: 5 });

        expect(emptyCourse).toBeNull();
        expect(zeroItemCourse).toBe(0);
        expect(activeCourse).toBe(63);
        expect(gradebookCalculationService.computePlatformAverageProgress([null, null])).toBeNull();
        expect(gradebookCalculationService.computePlatformAverageProgress([null, 50, 75])).toBe(63);
    });
});

describe("PR #4a: Backward-Compatible Progress & Assignment Submission Annotations", () => {
    it("GET /api/courses/:id/progress excludes orphaned Progress lessons and keeps 1-level populate parity", async () => {
        const { stuAuth, course, lessons } = await setupProgressParityScenario();
        const res = await getCourseProgressViaApi(stuAuth.token, course._id);

        expect(res.statusCode).toBe(200);
        expect(res.body.status).toBe("success");
        expect(res.body.completedCount).toBe(1);
        expect(res.body.totalLessons).toBe(2);
        expect(res.body.percentage).toBe(50);
        expect(res.body.completedLessons.map(String)).toEqual([String(lessons[0]._id)]);
        expect(res.body.overall).toEqual({ completed: 3, total: 4, percentage: 75 });
        expect(res.body.gradebook).toEqual({ earnedPoints: 80, totalPoints: 100 });
    });

    it("GET /api/assignments/:id/submissions populates student.isActive, batches isEnrolled, and skips Enrollment.find when empty", async () => {
        const { instAuth, activeStu, suspendedStu, unenrolledStu, asgn, emptyAsgn } = await setupAssignmentSubmissionsScenario();
        const enrollSpy = jest.spyOn(Enrollment, "find");

        const emptyRes = await listAssignmentSubmissionsViaApi(instAuth.token, emptyAsgn._id);
        expect(emptyRes.statusCode).toBe(200);
        expect(emptyRes.body.data).toEqual([]);
        expect(enrollSpy).not.toHaveBeenCalled();

        const listRes = await listAssignmentSubmissionsViaApi(instAuth.token, asgn._id);
        expect(listRes.statusCode).toBe(200);
        expect(enrollSpy).toHaveBeenCalledTimes(1);
        expect(listRes.body.data).toHaveLength(3);

        const byStudent = new Map(listRes.body.data.map((row) => [String(row.student._id), row]));
        expect(byStudent.get(String(activeStu.user._id))).toMatchObject({ isEnrolled: true, student: { isActive: true } });
        expect(byStudent.get(String(suspendedStu.user._id))).toMatchObject({ isEnrolled: true, student: { isActive: false } });
        expect(byStudent.get(String(unenrolledStu.user._id))).toMatchObject({ isEnrolled: false, student: { isActive: true } });
    });
});

describe("PR #4a: GET /api/instructor/dashboard", () => {
    it("enforces auth, student 403, instructor scope=all 403, and 400 validation on invalid query params", async () => {
        const inst = await createUserWithToken({ role: "instructor" });
        const stu = await createUserWithToken({ role: "student" });

        expect((await getDashboardViaApi(null)).statusCode).toBe(401);
        expect((await getDashboardViaApi(stu.token)).statusCode).toBe(403);
        expect((await getDashboardViaApi(inst.token, { scope: "all" })).statusCode).toBe(403);

        for (const badQuery of [{ scope: "global" }, { status: "deleted" }, { page: 0 }, { limit: 101 }]) {
            const res = await getDashboardViaApi(inst.token, badQuery);
            expect(res.statusCode).toBe(400);
            expect(res.body).toEqual({ status: "fail", message: expect.any(String) });
        }
    });

    it("computes scoped KPIs, excludes resubmit/unpublished/unenrolled/deleted rows, and buckets unset status as published", async () => {
        const { adminAuth, inst1Auth, c1, c2, c4 } = await setupDashboardKpiScenario();

        const instMine = await getDashboardViaApi(inst1Auth.token);
        expect(instMine.statusCode).toBe(200);
        expect(instMine.body.data.scope).toBe("mine");
        expect(instMine.body.data.kpis).toMatchObject({
            totalCourses: 2,
            statusCounts: { published: 1, draft: 1, archived: 0 },
            totalEnrolledStudents: 4,
            pendingGradingCount: 3,
        });
        expect(instMine.body.data.courses.map((c) => String(c._id)).sort()).toEqual([String(c1._id), String(c2._id)].sort());

        const adminMine = await getDashboardViaApi(adminAuth.token);
        expect(adminMine.statusCode).toBe(200);
        expect(adminMine.body.data.kpis).toMatchObject({ totalCourses: 0, averageProgressPercentage: null });

        const adminAll = await getDashboardViaApi(adminAuth.token, { scope: "all" });
        expect(adminAll.statusCode).toBe(200);
        expect(adminAll.body.data.kpis).toMatchObject({
            totalCourses: 4,
            statusCounts: { published: 2, draft: 1, archived: 1 },
            totalEnrolledStudents: 5,
            pendingGradingCount: 3,
        });
        const legacyRow = adminAll.body.data.courses.find((c) => String(c._id) === String(c4._id));
        expect(legacyRow.status).toBe("published");
    });

    it("filters and paginates courses while preserving full-scope KPIs", async () => {
        const { inst1Auth, c2 } = await setupDashboardKpiScenario();
        const filtered = await getDashboardViaApi(inst1Auth.token, { status: "draft", page: 1, limit: 1 });

        expect(filtered.statusCode).toBe(200);
        expect(filtered.body.data.kpis.totalCourses).toBe(2);
        expect(filtered.body.data.kpis.statusCounts).toEqual({ published: 1, draft: 1, archived: 0 });
        expect(filtered.body.data.courses).toHaveLength(1);
        expect(String(filtered.body.data.courses[0]._id)).toBe(String(c2._id));
        expect(filtered.body.data.pagination).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });
    });

    it("computes bounded averageProgressPercentage deduping passing quizzes and ignoring orphaned Progress", async () => {
        const { instAuth, cBounded, cZeroItems } = await setupDashboardProgressScenario();
        const res = await getDashboardViaApi(instAuth.token);

        expect(res.statusCode).toBe(200);
        expect(res.body.data.kpis.averageProgressPercentage).toBe(50);

        const byId = new Map(res.body.data.courses.map((c) => [String(c._id), c]));
        expect(byId.get(String(cBounded._id)).averageProgressPercentage).toBe(100);
        expect(byId.get(String(cZeroItems._id)).averageProgressPercentage).toBe(0);
        const zeroEnrolled = res.body.data.courses.find((c) => c.title === "Zero Enrolled");
        expect(zeroEnrolled.averageProgressPercentage).toBeNull();
    });
});

describe("PR #4a: GET /api/instructor/pending-submissions", () => {
    it("enforces scope, courseId validation, 404 nonexistent course, 403 unowned course, and empty courseId", async () => {
        const { inst1Auth, stu1Auth, c1, c2 } = await setupPendingSubmissionsScenario();
        const missingCourseId = new mongoose.Types.ObjectId().toString();

        expect((await getPendingSubmissionsViaApi(stu1Auth.token)).statusCode).toBe(403);
        expect((await getPendingSubmissionsViaApi(inst1Auth.token, { scope: "all" })).statusCode).toBe(403);
        expect((await getPendingSubmissionsViaApi(inst1Auth.token, { courseId: "bad-id" })).statusCode).toBe(400);
        expect((await getPendingSubmissionsViaApi(inst1Auth.token, { courseId: missingCourseId })).statusCode).toBe(404);
        expect((await getPendingSubmissionsViaApi(inst1Auth.token, { courseId: String(c2._id) })).statusCode).toBe(403);

        const emptyCourseRes = await getPendingSubmissionsViaApi(inst1Auth.token, { courseId: "" });
        expect(emptyCourseRes.statusCode).toBe(200);
        expect(emptyCourseRes.body.data.items).toHaveLength(2);

        const ownedRes = await getPendingSubmissionsViaApi(inst1Auth.token, { courseId: String(c1._id) });
        expect(ownedRes.statusCode).toBe(200);
        expect(ownedRes.body.data.items).toHaveLength(2);
    });

    it("sorts oldest-first with _id tie-break, paginates, enforces filters, and projects safely", async () => {
        const { adminAuth, inst1Auth, subFirst, subSecond, subC2 } = await setupPendingSubmissionsScenario();

        const instPage1 = await getPendingSubmissionsViaApi(inst1Auth.token, { page: 1, limit: 1 });
        expect(instPage1.statusCode).toBe(200);
        expect(instPage1.body.data.pagination).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });
        expect(String(instPage1.body.data.items[0].submissionId)).toBe(String(subFirst._id));
        assertNoSecretOrHeavySubmissionFields(instPage1.body.data.items[0]);

        const instPage2 = await getPendingSubmissionsViaApi(inst1Auth.token, { page: 2, limit: 1 });
        expect(String(instPage2.body.data.items[0].submissionId)).toBe(String(subSecond._id));
        expect(instPage2.body.data.items[0].student.isActive).toBe(false);

        const adminAll = await getPendingSubmissionsViaApi(adminAuth.token, { scope: "all" });
        expect(adminAll.statusCode).toBe(200);
        expect(adminAll.body.data.items.map((i) => String(i.submissionId))).toEqual([
            String(subFirst._id),
            String(subC2._id),
            String(subSecond._id),
        ]);
        adminAll.body.data.items.forEach(assertNoSecretOrHeavySubmissionFields);
    });

    it("enforces scope=mine ownership for admins on explicit courseId and drops courses transferred mid-read", async () => {
        const { adminAuth, inst1Auth, inst2Auth, stu1Auth, c1 } = await setupPendingSubmissionsScenario();

        expect((await getPendingSubmissionsViaApi(adminAuth.token, { courseId: String(c1._id) })).statusCode).toBe(403);
        const adminAllCourse = await getPendingSubmissionsViaApi(adminAuth.token, { scope: "all", courseId: String(c1._id) });
        expect(adminAllCourse.statusCode).toBe(200);
        expect(adminAllCourse.body.data.items).toHaveLength(2);

        const { course: adminOwned } = await createCourseWithCurriculum({ instructorId: adminAuth.user._id, title: "Admin Owned" });
        await Enrollment.create({ user: stu1Auth.user._id, course: adminOwned._id });
        const adminAsgn = await createAssignmentDoc({ courseId: adminOwned._id, createdBy: adminAuth.user._id, title: "Admin A" });
        await createSubmissionDoc({ assignmentId: adminAsgn._id, courseId: adminOwned._id, studentId: stu1Auth.user._id });
        expect((await getPendingSubmissionsViaApi(adminAuth.token, { courseId: String(adminOwned._id) })).statusCode).toBe(200);

        const origAggregate = Submission.aggregate.bind(Submission);
        jest.spyOn(Submission, "aggregate").mockImplementationOnce(async (pipeline) => {
            await Course.updateOne({ _id: c1._id }, { $set: { instructor: inst2Auth.user._id } });
            return origAggregate(pipeline);
        });
        const postTransfer = await getPendingSubmissionsViaApi(inst1Auth.token, { courseId: String(c1._id) });
        expect(postTransfer.statusCode).toBe(200);
        expect(postTransfer.body.data.items).toEqual([]);
    });
});

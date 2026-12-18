const mongoose = require("mongoose");
const Enrollment = require("../models/Enrollment");
const QuizAttempt = require("../models/QuizAttempt");
const logger = require("../utils/logger");
const csvExportUtils = require("../utils/csvExportUtils");
const gradebookController = require("../controllers/gradebookController");
const gradebookService = require("../services/gradebookService");
const {
    registerPhase4TestLifecycle,
    createUserWithToken,
    createCourseWithCurriculum,
    getCourseGradebookViaApi,
    exportCourseGradebookViaApi,
    parseRfc4180Csv,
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
} = require("./helpers/phase4bTestHelpers");

registerPhase4TestLifecycle();

describe("PR #4b: csvExportUtils Unit Tests", () => {
    it("exports UTF8_BOM and neutralizes formula triggers with and without leading spaces", () => {
        expect(csvExportUtils.UTF8_BOM).toBe("\uFEFF");
        for (const trigger of ["=1+1", "+cmd", "-2", "@SUM", "\t1", "\r=1", "  =SUM(A1)", " \t-5"]) {
            expect(csvExportUtils.neutralizeCsvFormula(trigger)).toBe(`'${trigger}`);
        }
        expect(csvExportUtils.neutralizeCsvFormula("Alice")).toBe("Alice");
        expect(csvExportUtils.neutralizeCsvFormula(null)).toBe("");
    });

    it("escapes null/undefined, commas, doubled quotes, CRLF, and formula cells via RFC 4180", () => {
        expect(csvExportUtils.escapeCsvCell(null)).toBe("");
        expect(csvExportUtils.escapeCsvCell(undefined)).toBe("");
        expect(csvExportUtils.escapeCsvCell(0)).toBe("0");
        expect(csvExportUtils.escapeCsvCell("Doe, Jane")).toBe('"Doe, Jane"');
        expect(csvExportUtils.escapeCsvCell('Lab "1"')).toBe('"Lab ""1"""');
        expect(csvExportUtils.escapeCsvCell("a\r\nb")).toBe('"a\r\nb"');
        expect(csvExportUtils.escapeCsvCell("=1,2")).toBe('"\'=1,2"');
        expect(csvExportUtils.formatCsvRow(["A,B", "=1", null])).toBe('"A,B",\'=1,\r\n');
    });

    it("neutralizes raw assessment titles before prefixing and disambiguates literal (#2) collisions", () => {
        const labels = csvExportUtils.disambiguateAssessmentTitles(
            [
                { title: "=SUM(A1:A2)", totalPoints: 20 },
                { title: "Midterm", totalPoints: 10 },
                { title: "Midterm (#2)", totalPoints: 10 },
                { title: "Midterm", totalPoints: 10 },
            ],
            "Quiz",
            "totalPoints"
        );
        expect(labels).toEqual([
            "Quiz: '=SUM(A1:A2) (/20)",
            "Quiz: Midterm (/10)",
            "Quiz: Midterm (#2) (/10)",
            "Quiz: Midterm (#3) (/10)",
        ]);
        expect(csvExportUtils.disambiguateAssessmentTitles([{ title: "Task", pts: 5 }], "Custom", "pts")).toEqual(["Custom: Task (/5)"]);
        expect(csvExportUtils.disambiguateAssessmentTitles([{ title: "Task", pts: 5 }], "Custom:", "pts")).toEqual(["Custom: Task (/5)"]);
        expect(csvExportUtils.disambiguateAssessmentTitles([{ title: "Task", pts: 5 }], "", "pts")).toEqual(["Task (/5)"]);
    });

    it("builds safe RFC 5987 filenames for Arabic, slash-only, empty, CR/LF, and >150-char titles", () => {
        expect(csvExportUtils.buildGradebookExportFilename("مسار / التطوير = 101")).toContain('filename="101-gradebook.csv"');
        expect(csvExportUtils.buildGradebookExportFilename("مسار التطوير")).toContain('filename="gradebook.csv"');
        expect(csvExportUtils.buildGradebookExportFilename("///")).toContain('filename="gradebook.csv"');
        expect(csvExportUtils.buildGradebookExportFilename("")).toContain('filename="gradebook.csv"');

        const longHeader = csvExportUtils.buildGradebookExportFilename(`${"A".repeat(170)}\r\nB`);
        const match = /filename="([^"]+)"/.exec(longHeader);
        expect(match[1].length).toBeLessThanOrEqual(150);
        expect(longHeader).not.toMatch(/[\r\n]/);
    });
});

describe("PR #4b: Gradebook RBAC, Route Ordering & CORS", () => {
    it("enforces 401 unauthenticated, 403 enrolled student, 403 non-owner, and 403 suspended staff", async () => {
        const { otherInst, studentAuth, suspendedStaff, courses } = await setupGradebookRbacFixture();
        const gid = courses.pub._id;

        expect((await getCourseGradebookViaApi(null, gid)).statusCode).toBe(401);
        expect((await exportCourseGradebookViaApi(null, gid)).statusCode).toBe(401);
        expect((await getCourseGradebookViaApi(studentAuth.token, gid)).statusCode).toBe(403);
        expect((await exportCourseGradebookViaApi(studentAuth.token, gid)).statusCode).toBe(403);
        expect((await getCourseGradebookViaApi(suspendedStaff.token, gid)).statusCode).toBe(403);

        const nonOwnerRes = await getCourseGradebookViaApi(otherInst.token, gid);
        expect(nonOwnerRes.statusCode).toBe(403);
        expect(nonOwnerRes.body.message).toBe("Not authorized to view this course gradebook");
        expect((await exportCourseGradebookViaApi(otherInst.token, gid)).statusCode).toBe(403);
        await expect(gradebookService.getCourseGradebook(gid, new mongoose.Types.ObjectId())).rejects.toMatchObject({ statusCode: 401 });
    });

    it("allows owner, admin, and super_admin across published, draft, archived, and unset-status courses", async () => {
        const { ownerInst, adminAuth, superAdminAuth, courses } = await setupGradebookRbacFixture();
        for (const course of Object.values(courses)) {
            expect((await getCourseGradebookViaApi(ownerInst.token, course._id)).statusCode).toBe(200);
            expect((await getCourseGradebookViaApi(adminAuth.token, course._id)).statusCode).toBe(200);
            expect((await getCourseGradebookViaApi(superAdminAuth.token, course._id)).statusCode).toBe(200);
        }
        const exportRes = await exportCourseGradebookViaApi(ownerInst.token, courses.draft._id);
        expect(exportRes.statusCode).toBe(200);
    });

    it("validates invalid courseId (400), missing course (404), and exposes Content-Disposition via CORS", async () => {
        const { ownerInst, courses } = await setupGradebookRbacFixture();
        const missingId = new mongoose.Types.ObjectId().toString();

        expect((await getCourseGradebookViaApi(ownerInst.token, "not-an-id")).statusCode).toBe(400);
        expect((await exportCourseGradebookViaApi(ownerInst.token, "not-an-id")).statusCode).toBe(400);
        expect((await getCourseGradebookViaApi(ownerInst.token, missingId)).statusCode).toBe(404);
        expect((await exportCourseGradebookViaApi(ownerInst.token, missingId)).statusCode).toBe(404);

        const corsRes = await exportCourseGradebookViaApi(ownerInst.token, courses.pub._id, {
            Origin: "http://localhost:5173",
        });
        expect(corsRes.statusCode).toBe(200);
        expect(corsRes.headers["access-control-expose-headers"]).toContain("Content-Disposition");
    });
});

describe("PR #4b: Express 5 Query Validation, Bounded Sort, Collation & Search", () => {
    it("rejects invalid sort, page=0, limit=101, and search >100 chars with 400", async () => {
        const { inst, course } = await setupSearchSortFixture();
        const badQueries = [
            { sort: "grade_desc" },
            { sort: "progress_desc" },
            { page: 0 },
            { limit: 101 },
            { search: "x".repeat(101) },
        ];
        for (const query of badQueries) {
            const res = await getCourseGradebookViaApi(inst.token, course._id, query);
            expect(res.statusCode).toBe(400);
            expect(res.body).toEqual({ status: "fail", message: expect.any(String) });
        }
    });

    it("sorts by enrolled_desc, enrolled_asc, and case-insensitive name_asc/name_desc while dropping orphans", async () => {
        const { inst, course, alice, bob, special, zoe } = await setupSearchSortFixture();
        const desc = await getCourseGradebookViaApi(inst.token, course._id, { sort: "enrolled_desc" });
        const asc = await getCourseGradebookViaApi(inst.token, course._id, { sort: "enrolled_asc" });
        const nameAsc = await getCourseGradebookViaApi(inst.token, course._id, { sort: "name_asc" });
        const nameDesc = await getCourseGradebookViaApi(inst.token, course._id, { sort: "name_desc" });

        expect(desc.body.data.pagination.total).toBe(4);
        expect(desc.body.data.students.map((s) => String(s.student._id))).toEqual(
            [alice._id, special._id, bob._id, zoe._id].map(String)
        );
        expect(asc.body.data.students.map((s) => String(s.student._id))).toEqual(
            [zoe._id, bob._id, special._id, alice._id].map(String)
        );
        expect(nameAsc.body.data.students.map((s) => s.student.name)).toEqual(["alice", "Bob", "Jane+QA(1).x", "Zoe"]);
        expect(nameDesc.body.data.students.map((s) => s.student.name)).toEqual(["Zoe", "Jane+QA(1).x", "Bob", "alice"]);
    });

    it("escapes regex special chars in search and projects safe student and quiz fields", async () => {
        const { inst, course, special } = await setupSearchSortFixture();
        const byName = await getCourseGradebookViaApi(inst.token, course._id, { search: "Jane+QA(1).x" });
        const byEmail = await getCourseGradebookViaApi(inst.token, course._id, { search: "qa+test(1).x@" });

        expect(byName.statusCode).toBe(200);
        expect(byName.body.data.students).toHaveLength(1);
        expect(String(byName.body.data.students[0].student._id)).toBe(String(special._id));
        expect(byEmail.body.data.students).toHaveLength(1);

        assertSafeStudentProjection(byName.body.data.students[0].student);
        assertNoQuizQuestions(byName.body.data.assessments.quizzes);
    });

    it("paginates valid numeric page/limit params via API and coerces string params in gradebookService", async () => {
        const { inst, course } = await setupSearchSortFixture();
        const pageRes = await getCourseGradebookViaApi(inst.token, course._id, {
            page: 2,
            limit: 2,
            sort: "name_asc",
        });
        expect(pageRes.statusCode).toBe(200);
        expect(pageRes.body.data.pagination).toEqual({ page: 2, limit: 2, total: 4, totalPages: 2 });
        expect(pageRes.body.data.students.map((s) => s.student.name)).toEqual(["Jane+QA(1).x", "Zoe"]);

        const direct = await gradebookService.getCourseGradebook(course._id, inst.user._id, {
            page: "2",
            limit: "2",
            sort: "name_asc",
        });
        expect(direct.pagination).toEqual({ page: 2, limit: 2, total: 4, totalPages: 2 });
        expect(direct.students.map((s) => s.student.name)).toEqual(["Jane+QA(1).x", "Zoe"]);
    });
});

describe("PR #4b: Scoring Parity & Edge Cases", () => {
    it("excludes unpublished assessments, ignores orphaned Progress lessons, and reports exportLimit 5000", async () => {
        const { inst, course, students } = await setupScoringAndMatrixFixture();
        const res = await getCourseGradebookViaApi(inst.token, course._id);

        expect(res.statusCode).toBe(200);
        expect(res.body.data.exportLimit).toBe(5000);
        expect(res.body.data.assessments.totalPossiblePoints).toBe(120);
        expect(res.body.data.assessments.quizzes).toHaveLength(3);
        expect(res.body.data.assessments.assignments).toHaveLength(1);

        const zeroRow = res.body.data.students.find((r) => String(r.student._id) === String(students.sZero.user._id));
        expect(zeroRow.lessonsCompleted).toBe(2);
        expect(zeroRow.progressPercentage).toBe(33);
    });

    it("projects overdue in_progress quiz attempts without DB writes and breaks 0-point ties for submitted", async () => {
        const { inst, course, assessments, students, overdueAttempt } = await setupScoringAndMatrixFixture();
        const res = await getCourseGradebookViaApi(inst.token, course._id);
        const byId = new Map(res.body.data.students.map((r) => [String(r.student._id), r]));
        const q1Id = String(assessments.pubQuiz1._id);

        expect(byId.get(String(students.sOverdue.user._id)).quizzes[q1Id]).toMatchObject({
            status: "expired",
            earnedPoints: 0,
            attemptsUsed: 1,
        });
        expect((await QuizAttempt.findById(overdueAttempt._id)).status).toBe("in_progress");
        expect(byId.get(String(students.sZero.user._id)).quizzes[q1Id]).toMatchObject({
            status: "submitted",
            earnedPoints: 0,
            attemptsUsed: 2,
        });
        expect(byId.get(String(students.sSuspended.user._id)).quizzes[q1Id]).toMatchObject({
            status: "in_progress",
            earnedPoints: null,
            attemptsUsed: 0,
        });
    });

    it("distinguishes scored 0 vs null states, includes suspended students, and handles zero-assessment courses", async () => {
        const { inst, course, assessments, students } = await setupScoringAndMatrixFixture();
        const res = await getCourseGradebookViaApi(inst.token, course._id);
        const byId = new Map(res.body.data.students.map((r) => [String(r.student._id), r]));
        const q1Id = String(assessments.pubQuiz1._id);
        const aId = String(assessments.pubAsgn._id);

        expect(byId.get(String(students.sSuspended.user._id)).student.isActive).toBe(false);
        expect(byId.get(String(students.sSuspended.user._id)).assignments[aId]).toMatchObject({ status: "submitted", score: null });
        expect(byId.get(String(students.sZero.user._id)).assignments[aId]).toMatchObject({ status: "resubmit_requested", score: null });
        expect(byId.get(String(students.sGradedZero.user._id)).quizzes[q1Id]).toMatchObject({ status: "not_attempted", earnedPoints: null });
        expect(byId.get(String(students.sGradedZero.user._id)).assignments[aId]).toMatchObject({ status: "graded", score: 0 });
        expect(byId.get(String(students.sOverdue.user._id)).assignments[aId]).toMatchObject({ status: "not_submitted", score: null });

        const zeroCtx = await setupZeroAssessmentFixture();
        const zeroRes = await getCourseGradebookViaApi(zeroCtx.inst.token, zeroCtx.course._id);
        expect(zeroRes.body.data.students[0].progressPercentage).toBe(50);
        expect(zeroRes.body.data.students[0].overallGradePercentage).toBeNull();
    });
});

describe("PR #4b: Streaming UTF-8 BOM CSV Export", () => {
    it("streams BOM + canonical headers and 0 data rows for empty courses with security headers", async () => {
        const inst = await createUserWithToken({ role: "instructor", name: "Empty CSV Inst" });
        const { course } = await createCourseWithCurriculum({ instructorId: inst.user._id, title: "Empty Course" });
        const res = await exportCourseGradebookViaApi(inst.token, course._id);

        expect(res.statusCode).toBe(200);
        expect(res.headers["content-type"]).toContain("text/csv; charset=utf-8");
        expect(res.headers["cache-control"]).toBe("no-store");
        expect(res.headers["x-content-type-options"]).toBe("nosniff");
        expect(res.text.endsWith("\r\n")).toBe(true);

        const parsed = parseRfc4180Csv(res.text);
        expect(parsed.hasBom).toBe(true);
        expect(parsed.headers).toEqual([
            "Student Name", "Email", "Account Status", "Enrolled At",
            "Progress (%)", "Earned Points", "Total Possible Points", "Overall Grade (%)",
        ]);
        expect(parsed.dataRows).toEqual([]);
    });

    it("exports full matrix with formula neutralization, disambiguated titles, blank vs 0, and Arabic filenames", async () => {
        const { inst, course, overdueAttempt } = await setupScoringAndMatrixFixture();
        const res = await exportCourseGradebookViaApi(inst.token, course._id);
        const parsed = parseRfc4180Csv(res.text);

        expect(res.statusCode).toBe(200);
        expect(res.headers["content-disposition"]).toContain('filename="101-gradebook.csv"');
        expect(parsed.hasBom).toBe(true);
        expect(parsed.headers).toEqual([
            "Student Name", "Email", "Account Status", "Enrolled At", "Progress (%)",
            "Quiz: '=SUM(A1:A2) (/20)", "Quiz: Midterm (/10)", "Quiz: Midterm (#2) (/10)",
            'Assignment: Lab "1" (/80)', "Earned Points", "Total Possible Points", "Overall Grade (%)",
        ]);
        expect(parsed.dataRows).toHaveLength(5);
        const byEmail = new Map(parsed.dataRows.map((row) => [row[1], row]));
        expect(byEmail.get("alpha@test.com").slice(4)).toEqual(["33", "0", "", "", "", "0", "120", "0"]);
        expect(byEmail.get("beta@test.com").slice(4)).toEqual(["0", "0", "", "", "", "0", "120", "0"]);
        expect(byEmail.get("gamma@test.com")[2]).toBe("Suspended");
        expect(byEmail.get("gamma@test.com").slice(4)).toEqual(["17", "", "", "", "", "0", "120", "0"]);
        expect(byEmail.get("delta@test.com")[0]).toBe('\'=HYPERLINK("http://evil","Click")');
        expect(byEmail.get("delta@test.com").slice(4)).toEqual(["17", "", "", "", "0", "0", "120", "0"]);
        expect(byEmail.get("epsilon@test.com")[0]).toBe("'+cmd|'/C calc'!A0");
        expect(byEmail.get("epsilon@test.com").slice(4)).toEqual(["100", "16", "10", "8", "70", "104", "120", "87"]);
        expect((await QuizAttempt.findById(overdueAttempt._id)).status).toBe("in_progress");
    });

    it("emits blank Overall Grade (%) and pure-Arabic fallback filename gradebook.csv for zero-assessment courses", async () => {
        const { inst, course } = await setupZeroAssessmentFixture();
        const res = await exportCourseGradebookViaApi(inst.token, course._id);
        const parsed = parseRfc4180Csv(res.text);

        expect(res.statusCode).toBe(200);
        expect(res.headers["content-disposition"]).toContain('filename="gradebook.csv"');
        expect(res.headers["content-disposition"]).not.toContain('filename="-gradebook.csv"');
        expect(parsed.dataRows[0].slice(4)).toEqual(["50", "0", "0", ""]);
    });

    it("rejects >5000 enrollments upfront with 413 JSON before writing CSV headers", async () => {
        const inst = await createUserWithToken({ role: "instructor", name: "Cap Inst" });
        const { course } = await createCourseWithCurriculum({ instructorId: inst.user._id, title: "Huge Course" });
        jest.spyOn(Enrollment, "countDocuments").mockResolvedValueOnce(5001);

        const res = await exportCourseGradebookViaApi(inst.token, course._id);
        expect(res.statusCode).toBe(413);
        expect(res.headers["content-type"]).toContain("application/json");
        expect(res.headers["content-disposition"]).toBeUndefined();
        expect(res.body).toEqual({
            status: "fail",
            message: "Course exceeds the 5,000-student CSV export limit",
        });
    });

    it("caps in-stream CSV export at 5,000 enrollments even if concurrent enrollments arrive mid-stream", async () => {
        const inst = await createUserWithToken({ role: "instructor", name: "Ceiling Inst" });
        const stu = await createUserWithToken({ role: "student", name: "Ceiling Stu" });
        const { course } = await createCourseWithCurriculum({ instructorId: inst.user._id, title: "Ceiling Course" });
        const findSpy = mockMidStreamEnrollmentOverflow(stu.user._id);

        const { res } = await invokeExportWithMockRes(gradebookController, course._id, inst.user, {});
        const parsed = parseRfc4180Csv(res.getBodyText());
        expect(findSpy).toHaveBeenCalledTimes(20);
        expect(parsed.dataRows).toHaveLength(5000);
        expect(res.writableFinished).toBe(true);
        expect(res.listenerCount("close")).toBe(0);
    });

    it("streams >250 enrollments across Phase 1 dated + Phase 2 null-createdAt batches with zero duplicates", async () => {
        const inst = await createUserWithToken({ role: "instructor", name: "Batch Inst" });
        const { course, expectedCount } = await setupTwoBatchCsvCourse(inst.user._id);
        const res = await exportCourseGradebookViaApi(inst.token, course._id);
        const parsed = parseRfc4180Csv(res.text);

        expect(res.statusCode).toBe(200);
        expect(parsed.dataRows).toHaveLength(expectedCount);
        const uniqueEmails = new Set(parsed.dataRows.map((row) => row[1]));
        expect(uniqueEmails.size).toBe(expectedCount);
    });

    it("handles drain backpressure, res.on('close') aborts, post-header res.destroy(err), and listener cleanup", async () => {
        const inst = await createUserWithToken({ role: "instructor", name: "Stream Inst" });
        const { course } = await createCourseWithCurriculum({ instructorId: inst.user._id, title: "Stream Course" });
        await Enrollment.create({ user: (await createUserWithToken({ role: "student" })).user._id, course: course._id });

        const { res: drainRes } = await invokeExportWithMockRes(gradebookController, course._id, inst.user, { backpressureAtWrite: 1 });
        expect(drainRes.writableFinished).toBe(true);
        expect(drainRes.listenerCount("drain")).toBe(0);
        expect(drainRes.listenerCount("close")).toBe(0);

        const { res: abortRes } = await invokeExportWithMockRes(gradebookController, course._id, inst.user, { closeAtWrite: 1 });
        expect(abortRes.listenerCount("drain")).toBe(0);
        expect(abortRes.listenerCount("close")).toBe(0);

        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const { res: failRes } = await invokeExportWithMockRes(gradebookController, course._id, inst.user, { throwAtWrite: 2 });
        expect(failRes.destroyed).toBe(true);
        expect(failRes.destroyError).toBeInstanceOf(Error);
        expect(errSpy).toHaveBeenCalled();
    });

    it("logs non-PII telemetry without student names, emails, or scores", async () => {
        const { inst, course } = await setupScoringAndMatrixFixture();
        const infoSpy = jest.spyOn(logger, "info").mockImplementation(() => {});

        await getCourseGradebookViaApi(inst.token, course._id);
        await exportCourseGradebookViaApi(inst.token, course._id);

        expect(infoSpy).toHaveBeenCalled();
        assertNoPiiInLoggerCalls(infoSpy, [
            "Alpha Zero", "alpha@test.com", "beta@test.com", "gamma@test.com",
            "delta@test.com", "epsilon@test.com", "HYPERLINK", "cmd|",
        ]);
    });

    it("enforces gradebookExportLimiter 429 on the 11th request for a dedicated instructor", async () => {
        const inst = await createUserWithToken({ role: "instructor", name: "Rate Limit Inst" });
        const { course } = await createCourseWithCurriculum({ instructorId: inst.user._id, title: "Limit Course" });

        for (let i = 0; i < 10; i += 1) {
            const okRes = await exportCourseGradebookViaApi(inst.token, course._id);
            expect(okRes.statusCode).toBe(200);
        }
        const blockedRes = await exportCourseGradebookViaApi(inst.token, course._id);
        expect(blockedRes.statusCode).toBe(429);
        expect(blockedRes.body).toEqual({
            status: "fail",
            message: "Too many gradebook export requests. Please try again later.",
        });
    });
});

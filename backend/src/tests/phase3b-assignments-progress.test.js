const fs = require("fs/promises");
const path = require("path");
const request = require("supertest");
const mongoose = require("mongoose");
const app = require("../../app");
const User = require("../models/User");
const Course = require("../models/Course");
const Module = require("../models/Module");
const Enrollment = require("../models/Enrollment");
const PlatformSettings = require("../models/PlatformSettings");
const FileAsset = require("../models/FileAsset");
const PendingDeletion = require("../models/PendingDeletion");
const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const fileValidationService = require("../services/fileValidationService");
const assessmentCleanupService = require("../services/assessmentCleanupService");
const {
    PNG_BYTES,
    JPEG_BYTES,
    WEBP_BYTES,
    PDF_BYTES,
    MP4_BYTES,
    ZIP_BYTES,
    uploadStaffFile,
    uploadSubmissionFile,
    uploadSubmissionChunked,
    uploadSubmissionChunkedOversized,
    readDirSafe,
    registerAssignmentTestLifecycle,
    setupAssignmentCourseFixture,
    createAssignmentViaApi,
    upsertSubmissionViaApi,
    gradeSubmissionViaApi,
    uploadFiveSubmissionFiles,
    assertDeleteVsPutRaceResult,
    createPrivacySessionCookies,
    setupUnifiedProgressCourse,
    setupDeadlineSubmissionScenario,
    assertStandaloneDeniedRestore,
    assertNonClobberAndPartialRevert,
    assertCourseLessonDeletingRecovery,
    assertStandaloneUploadRace,
    assertAssignmentRollbackPreservation,
    assertLatePromptAssetSweep,
    assertReaperDeletingRecovery,
    assertSubmissionThrownIntegrityRecovery,
    assertFencedSubmissionRemoval,
    assertSubmissionMediaValidationGuards,
} = require("./helpers/phase3AssignmentTestHelpers");

const { getTempUploadRoot } = registerAssignmentTestLifecycle();

describe("PR #3b: Private Submission Media, Visibility Firewall & Pending Delete", () => {
    it("allows student submission uploads for PDF/JPEG/PNG/WebP and rejects MP4/ZIP/draft/unenrolled", async () => {
        const { stuAuth, outsiderAuth, course } = await setupAssignmentCourseFixture();
        const pdf = await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "hw.pdf" });
        const jpg = await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: JPEG_BYTES, filename: "pic.jpg" });
        const png = await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PNG_BYTES, filename: "pic.png" });
        const webp = await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: WEBP_BYTES, filename: "pic.webp" });

        expect([pdf.statusCode, jpg.statusCode, png.statusCode, webp.statusCode]).toEqual([201, 201, 201, 201]);
        expect(pdf.body.data.visibility).toBe("submission");
        expect(pdf.body.data.status).toBe("pending");

        const mp4 = await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: MP4_BYTES, filename: "vid.mp4" });
        const zip = await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: ZIP_BYTES, filename: "arc.zip" });
        const outsider = await uploadSubmissionFile({ token: outsiderAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "o.pdf" });
        expect(mp4.statusCode).toBe(415);
        expect(zip.statusCode).toBe(415);
        expect(outsider.statusCode).toBe(403);

        await Course.updateOne({ _id: course._id }, { $set: { status: "draft" } });
        const draftUp = await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "d.pdf" });
        expect(draftUp.statusCode).toBe(403);
    });

    it("enforces studentCeilingBytes both via Content-Length and chunked transfer without Content-Length", async () => {
        const { stuAuth, course } = await setupAssignmentCourseFixture();
        await PlatformSettings.findOneAndUpdate(
            { singletonKey: "default" },
            { $set: { maxVideoSizeMB: 250, maxDocumentSizeMB: 1, maxImageSizeMB: 1 } },
            { upsert: true }
        );
        const oversizedPdf = Buffer.concat([PDF_BYTES, Buffer.alloc(1.5 * 1024 * 1024, 0x20)]);
        const valSpy = jest.spyOn(fileValidationService, "validateUploadedFile");

        const normalRes = await uploadSubmissionFile({
            token: stuAuth.token,
            courseId: course._id,
            buffer: oversizedPdf,
            filename: "big.pdf",
        });
        expect(normalRes.statusCode).toBe(413);
        expect(valSpy).not.toHaveBeenCalled();

        const chunkedRes = await uploadSubmissionChunked({
            token: stuAuth.token,
            courseId: course._id,
            buffer: oversizedPdf,
            filename: "chunked.pdf",
        });
        expect(chunkedRes.statusCode).toBe(413);
        expect(valSpy).not.toHaveBeenCalled();
    });

    it("handles student pending DELETE check order, unlinks disk, and resolves DELETE vs PUT race cleanly", async () => {
        const { instAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const up1 = await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "del.pdf" });
        const asset1 = await FileAsset.findById(up1.body.data._id);
        expect((await request(app).delete(`/api/files/${asset1._id}`).set("Authorization", `Bearer ${stuAuth.token}`)).statusCode).toBe(200);
        await expect(fs.stat(path.join(getTempUploadRoot(), "files", asset1.storageKey))).rejects.toMatchObject({ code: "ENOENT" });

        const asgn = await createAssignmentViaApi(instAuth.token, course._id);
        const attId = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "att.pdf" })).body.data._id;
        await upsertSubmissionViaApi(stuAuth.token, asgn.body.data._id, { files: [attId] });

        expect((await request(app).delete(`/api/files/${attId}`).set("Authorization", `Bearer ${stuAuth.token}`)).statusCode).toBe(409);
        await Enrollment.deleteOne({ user: stuAuth.user._id, course: course._id });
        expect((await request(app).delete(`/api/files/${attId}`).set("Authorization", `Bearer ${stuAuth.token}`)).statusCode).toBe(403);

        await Enrollment.create({ user: stuAuth.user._id, course: course._id });
        const raceId = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "race.pdf" })).body.data._id;
        const [rDel, rSub] = await Promise.all([
            request(app).delete(`/api/files/${raceId}`).set("Authorization", `Bearer ${stuAuth.token}`),
            upsertSubmissionViaApi(stuAuth.token, asgn.body.data._id, { files: [attId, raceId] }),
        ]);
        await assertDeleteVsPutRaceResult({ rDel, rSub, assignmentId: asgn.body.data._id, studentId: stuAuth.user._id, attId, raceId });
    });

    it("enforces zero-window submission file privacy across students, instructors, unenroll, suspension, and role change", async () => {
        const { adminAuth, instAuth, otherInstAuth, stuAuth, stu2Auth, course } = await setupAssignmentCourseFixture();
        const otherCourse = await Course.create({ title: "Other", description: "d", instructor: otherInstAuth.user._id, status: "published" });
        const asgn = await createAssignmentViaApi(instAuth.token, course._id);
        const pId = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "pend.pdf" })).body.data._id;
        const aId = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "sub.pdf" })).body.data._id;
        await upsertSubmissionViaApi(stuAuth.token, asgn.body.data._id, { files: [aId] });

        const { s1Cookie, s2Cookie, i1Cookie, i2Cookie, admCookie } = await createPrivacySessionCookies({ stuAuth, stu2Auth, instAuth, otherInstAuth, adminAuth, course, otherCourse });
        expect((await request(app).get(`/api/files/${aId}`).set("Cookie", s2Cookie)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${aId}`).set("Cookie", i2Cookie)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${pId}`).set("Cookie", i1Cookie)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${aId}`).set("Cookie", i1Cookie)).statusCode).toBe(200);
        expect((await request(app).get(`/api/files/${pId}`).set("Cookie", admCookie)).statusCode).toBe(200);
        expect((await request(app).get(`/api/files/${pId}`).set("Cookie", s1Cookie)).statusCode).toBe(200);

        await request(app).delete(`/api/admin/courses/${course._id}/enrollments/${stuAuth.user._id}`).set("Authorization", `Bearer ${adminAuth.token}`);
        expect((await request(app).get(`/api/files/${pId}`).set("Cookie", s1Cookie)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${aId}`).set("Cookie", s1Cookie)).statusCode).toBe(403);
        expect(await Submission.exists({ assignment: asgn.body.data._id, student: stuAuth.user._id })).toBeTruthy();

        await Enrollment.create({ user: stuAuth.user._id, course: course._id });
        await User.updateOne({ _id: stuAuth.user._id }, { $set: { isActive: false } });
        expect((await request(app).get(`/api/files/${aId}`).set("Cookie", s1Cookie)).statusCode).toBe(403);

        await User.updateOne({ _id: stuAuth.user._id }, { $set: { isActive: true, role: "instructor" } });
        expect((await request(app).get(`/api/files/${aId}`).set("Cookie", s1Cookie)).statusCode).toBe(403);
    });

    it("blocks admins from attaching visibility:submission files to course thumbnails, lessons, or assignment prompts", async () => {
        const { adminAuth, stuAuth, course, les } = await setupAssignmentCourseFixture();
        const imgId = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PNG_BYTES, filename: "hw.png" })).body.data._id;
        const pdfId = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "hw.pdf" })).body.data._id;

        expect((await request(app).put(`/api/courses/${course._id}`).set("Authorization", `Bearer ${adminAuth.token}`).send({ thumbnail: imgId })).statusCode).toBe(403);
        expect((await request(app).put(`/api/lessons/${les._id}`).set("Authorization", `Bearer ${adminAuth.token}`).send({ attachments: [pdfId] })).statusCode).toBe(403);
        expect((await createAssignmentViaApi(adminAuth.token, course._id, { attachments: [pdfId] })).statusCode).toBe(403);
    });

    it("serializes concurrent submission-upload against manualUnenrollUser via Enrollment write fence", async () => {
        const { adminAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const [upRes, unenrollRes] = await Promise.all([
            uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "fence.pdf" }),
            request(app).delete(`/api/admin/courses/${course._id}/enrollments/${stuAuth.user._id}`).set("Authorization", `Bearer ${adminAuth.token}`),
        ]);
        expect(unenrollRes.statusCode).toBe(200);
        expect([201, 403]).toContain(upRes.statusCode);
        if (upRes.statusCode === 201) {
            expect(await FileAsset.exists({ _id: upRes.body.data._id })).toBeTruthy();
        } else {
            expect(await FileAsset.countDocuments({ course: course._id })).toBe(0);
            expect(await readDirSafe(path.join(getTempUploadRoot(), "files"))).toHaveLength(0);
        }
    });

    it("enforces raw multipart request byte budget on chunked uploads and verifies standalone upload races", async () => {
        const { stuAuth, course } = await setupAssignmentCourseFixture();
        await PlatformSettings.findOneAndUpdate(
            { singletonKey: "default" },
            { $set: { maxDocumentSizeMB: 1, maxImageSizeMB: 1 } },
            { upsert: true }
        );
        const oversizedRes = await uploadSubmissionChunkedOversized({
            token: stuAuth.token,
            courseId: course._id,
            buffer: PDF_BYTES,
            filename: "tiny.pdf",
            preambleBytes: 2.2 * 1024 * 1024,
        });
        expect(oversizedRes.statusCode).toBe(413);
        expect(await readDirSafe(path.join(getTempUploadRoot(), "tmp"))).toHaveLength(0);

        await assertStandaloneUploadRace({ stuToken: stuAuth.token, courseId: course._id, tempUploadRoot: getTempUploadRoot() });
    });
});

describe("PR #3b: Assignments, Submissions & Grading Loop", () => {
    it("enforces assignment validation, prompt swaps, admin 404 on course list, and maxPoints 409 lock", async () => {
        const { adminAuth, instAuth, stuAuth, course, mod } = await setupAssignmentCourseFixture();
        const fakeId = new mongoose.Types.ObjectId().toString();
        expect((await request(app).get(`/api/courses/${fakeId}/assignments`).set("Authorization", `Bearer ${adminAuth.token}`)).statusCode).toBe(404);

        const p1 = (await uploadStaffFile({ token: instAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "p1.pdf" })).body.data._id;
        const p2 = (await uploadStaffFile({ token: instAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "p2.pdf" })).body.data._id;
        const created = await createAssignmentViaApi(instAuth.token, course._id, { module: String(mod._id), attachments: [p1], maxPoints: 100 });
        expect(created.statusCode).toBe(201);
        const aid = created.body.data._id;

        const otherCourse = await Course.create({ title: "Other", description: "d", instructor: instAuth.user._id });
        const otherMod = await Module.create({ title: "OM", description: "d", content: "c", course: otherCourse._id });
        expect((await request(app).put(`/api/assignments/${aid}`).set("Authorization", `Bearer ${instAuth.token}`).send({ course: String(otherCourse._id) })).statusCode).toBe(400);
        expect((await request(app).put(`/api/assignments/${aid}`).set("Authorization", `Bearer ${instAuth.token}`).send({ module: String(otherMod._id) })).statusCode).toBe(400);

        const swap = await request(app).put(`/api/assignments/${aid}`).set("Authorization", `Bearer ${instAuth.token}`).send({ attachments: [p2] });
        expect(swap.statusCode).toBe(200);
        expect(await FileAsset.findById(p1)).toBeNull();

        const sub = await upsertSubmissionViaApi(stuAuth.token, aid, { text: "Answer" });
        await gradeSubmissionViaApi(instAuth.token, sub.body.data._id, { status: "graded", score: 85, feedback: "Good" });
        expect((await request(app).put(`/api/assignments/${aid}`).set("Authorization", `Bearer ${instAuth.token}`).send({ maxPoints: 80 })).statusCode).toBe(409);
    });

    it("deduplicates repeated file IDs before capping at 5, validates inputs, and checks expectedSubmissionCount", async () => {
        const { instAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const aid = (await createAssignmentViaApi(instAuth.token, course._id)).body.data._id;

        expect((await upsertSubmissionViaApi(stuAuth.token, aid, { text: "", externalUrl: "", files: [] })).statusCode).toBe(400);
        expect((await upsertSubmissionViaApi(stuAuth.token, aid, { externalUrl: "javascript:alert(1)" })).statusCode).toBe(400);

        const fiveIds = await uploadFiveSubmissionFiles(stuAuth.token, course._id);
        const dupRes = await upsertSubmissionViaApi(stuAuth.token, aid, { files: [fiveIds[0], ...fiveIds] });
        expect(dupRes.statusCode).toBe(201);
        expect(dupRes.body.data.files).toHaveLength(5);
        expect(dupRes.body.data.submissionCount).toBe(1);

        const sixthId = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "6.pdf" })).body.data._id;
        expect((await upsertSubmissionViaApi(stuAuth.token, aid, { files: [...fiveIds, sixthId] })).statusCode).toBe(400);

        const editRes = await upsertSubmissionViaApi(stuAuth.token, aid, { text: "Updated", files: [fiveIds[0]] });
        expect(editRes.statusCode).toBe(200);
        expect(editRes.body.data.submissionCount).toBe(2);
        expect(await FileAsset.findById(fiveIds[1])).toBeNull();

        const staleGrade = await gradeSubmissionViaApi(instAuth.token, editRes.body.data._id, { status: "graded", score: 90, expectedSubmissionCount: 1 });
        expect(staleGrade.statusCode).toBe(409);
    });

    it("enforces deadline on pre-grading edit, bypasses deadline on resubmit_requested, and preserves feedback/isLate", async () => {
        const { instAuth, stuAuth, course, aid, sub1 } = await setupDeadlineSubmissionScenario();
        expect(sub1.isLate).toBe(false);

        await Assignment.updateOne({ _id: aid }, { $set: { dueDate: new Date(Date.now() - 60_000) } });
        expect((await upsertSubmissionViaApi(stuAuth.token, aid, { text: "Late edit" })).statusCode).toBe(403);

        await Course.updateOne({ _id: course._id }, { $set: { status: "archived" } });
        expect((await gradeSubmissionViaApi(instAuth.token, sub1._id, { status: "resubmit_requested", feedback: "" })).statusCode).toBe(400);
        const reqRes = await gradeSubmissionViaApi(instAuth.token, sub1._id, { status: "resubmit_requested", feedback: "Please add diagram" });
        expect(reqRes.statusCode).toBe(200);
        expect(reqRes.body.data.score).toBeNull();

        await Course.updateOne({ _id: course._id }, { $set: { status: "published" } });
        const resub = await upsertSubmissionViaApi(stuAuth.token, aid, { text: "Fixed with diagram" });
        expect(resub.statusCode).toBe(200);
        expect(resub.body.data.isLate).toBe(false);
        expect(resub.body.data.originalSubmittedAt).toBe(sub1.originalSubmittedAt);
        expect(resub.body.data.feedback).toBe("Please add diagram");
        expect(resub.body.data.submissionCount).toBe(2);

        const graded = await gradeSubmissionViaApi(instAuth.token, resub.body.data._id, { status: "graded", score: 95, feedback: "Great" });
        expect(graded.statusCode).toBe(200);
        expect((await upsertSubmissionViaApi(stuAuth.token, aid, { text: "Try edit after grade" })).statusCode).toBe(403);

        const list = await request(app).get(`/api/assignments/${aid}/submissions?status=graded`).set("Authorization", `Bearer ${instAuth.token}`);
        expect(list.statusCode).toBe(200);
        expect(list.body.data).toHaveLength(1);
    });

    it("preserves existing feedback on score-only grading updates and clears feedback only when explicitly empty", async () => {
        const { instAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const aid = (await createAssignmentViaApi(instAuth.token, course._id)).body.data._id;
        const sub = (await upsertSubmissionViaApi(stuAuth.token, aid, { text: "Work" })).body.data;

        const g1 = await gradeSubmissionViaApi(instAuth.token, sub._id, { status: "graded", score: 80, feedback: "Solid draft" });
        expect(g1.statusCode).toBe(200);
        expect(g1.body.data.feedback).toBe("Solid draft");

        const g2 = await gradeSubmissionViaApi(instAuth.token, sub._id, { status: "graded", score: 92 });
        expect(g2.statusCode).toBe(200);
        expect(g2.body.data.score).toBe(92);
        expect(g2.body.data.feedback).toBe("Solid draft");

        const g3 = await gradeSubmissionViaApi(instAuth.token, sub._id, { status: "graded", score: 95, feedback: "" });
        expect(g3.statusCode).toBe(200);
        expect(g3.body.data.feedback).toBe("");
    });

    it("preserves attachments on standalone post-write populate failures and returns 404 on null assignment update", async () => {
        const { instAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const p1 = (await uploadStaffFile({ token: instAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "p1.pdf" })).body.data._id;
        const p2 = (await uploadStaffFile({ token: instAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "p2.pdf" })).body.data._id;
        const s1 = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "s1.pdf" })).body.data._id;
        const standaloneErr = new Error("Transaction numbers are only allowed on a replica set member or mongos");

        jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(standaloneErr);
        jest.spyOn(Assignment.prototype, "populate").mockRejectedValueOnce(new Error("hydrate boom"));
        expect((await createAssignmentViaApi(instAuth.token, course._id, { attachments: [p1] })).statusCode).toBe(500);
        expect((await FileAsset.findById(p1)).status).toBe("attached");

        const created = await Assignment.findOne({ attachments: p1 });
        jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(standaloneErr);
        jest.spyOn(Submission.prototype, "populate").mockRejectedValueOnce(new Error("sub hydrate boom"));
        expect((await upsertSubmissionViaApi(stuAuth.token, created._id, { files: [s1] })).statusCode).toBe(500);
        expect((await FileAsset.findById(s1)).status).toBe("attached");

        jest.spyOn(Assignment, "findByIdAndUpdate").mockResolvedValueOnce(null);
        const nullUpd = await request(app).put(`/api/assignments/${created._id}`).set("Authorization", `Bearer ${instAuth.token}`).send({ attachments: [p2] });
        expect(nullUpd.statusCode).toBe(404);
        expect((await FileAsset.findById(p2)).status).toBe("pending");
    });

    it("restores denied standalone submission edits without clobbering newer revisions and reverts partial updateMany errors", async () => {
        const { instAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const aid = (await createAssignmentViaApi(instAuth.token, course._id)).body.data._id;
        const f1 = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "f1.pdf" })).body.data._id;
        const f2 = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "f2.pdf" })).body.data._id;
        const sub = (await upsertSubmissionViaApi(stuAuth.token, aid, { text: "v1", files: [f1] })).body.data;

        await assertStandaloneDeniedRestore({ stuToken: stuAuth.token, aid, subId: sub._id, f1, f2 });
        await assertNonClobberAndPartialRevert({ stuToken: stuAuth.token, stuId: stuAuth.user._id, courseId: course._id, aid, subId: sub._id, f1, f2 });
    });

    it("recovers thrown submission integrity errors, fences concurrent removal, and coordinates grading vs edits", async () => {
        const { instAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const aid = (await createAssignmentViaApi(instAuth.token, course._id)).body.data._id;
        const f1 = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "f1.pdf" })).body.data._id;
        const f2 = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "f2.pdf" })).body.data._id;
        const sub = (await upsertSubmissionViaApi(stuAuth.token, aid, { text: "v1", files: [f1] })).body.data;

        await assertSubmissionThrownIntegrityRecovery({ stuToken: stuAuth.token, aid, subId: sub._id, f1, f2 });
        await assertFencedSubmissionRemoval({ subId: sub._id, f1, f2 });

        const [gradeRes, editRes] = await Promise.all([
            gradeSubmissionViaApi(instAuth.token, sub._id, { status: "graded", score: 91 }),
            upsertSubmissionViaApi(stuAuth.token, aid, { text: "race-edit", files: [f1] }),
        ]);
        expect(gradeRes.statusCode).toBe(200);
        expect([200, 403]).toContain(editRes.statusCode);
        expect((await Submission.findById(sub._id)).status).toBe("graded");
    });

    it("covers manager assignment list/detail, auth/validation guards, and submission media validation rules", async () => {
        const { instAuth, otherInstAuth, stuAuth, stu2Auth, outsiderAuth, course } = await setupAssignmentCourseFixture();
        const aid = (await createAssignmentViaApi(instAuth.token, course._id)).body.data._id;
        const draftAid = (await createAssignmentViaApi(instAuth.token, course._id, { isPublished: false })).body.data._id;
        const sub = (await upsertSubmissionViaApi(stuAuth.token, aid, { text: "work" })).body.data;

        expect((await request(app).get(`/api/courses/${course._id}/assignments`).set("Authorization", `Bearer ${instAuth.token}`)).body.data[0].submissionCount).toBe(1);
        expect((await request(app).get(`/api/assignments/${aid}`).set("Authorization", `Bearer ${instAuth.token}`)).body.data.pendingGradingCount).toBe(1);
        expect((await request(app).get(`/api/courses/${course._id}/assignments`).set("Authorization", `Bearer ${otherInstAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/assignments/${aid}`).set("Authorization", `Bearer ${otherInstAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/assignments/${draftAid}`).set("Authorization", `Bearer ${stuAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/assignments/${aid}/submissions?status=bad`).set("Authorization", `Bearer ${instAuth.token}`)).statusCode).toBe(400);
        expect((await request(app).get(`/api/assignments/${aid}/submissions?status=late`).set("Authorization", `Bearer ${instAuth.token}`)).statusCode).toBe(200);
        expect((await request(app).get(`/api/assignments/${aid}/submissions`).set("Authorization", `Bearer ${otherInstAuth.token}`)).statusCode).toBe(403);
        expect((await gradeSubmissionViaApi(otherInstAuth.token, sub._id, { status: "graded", score: 50 })).statusCode).toBe(403);
        expect((await gradeSubmissionViaApi(instAuth.token, sub._id, { status: "graded", score: 150 })).statusCode).toBe(400);
        expect((await upsertSubmissionViaApi(outsiderAuth.token, aid, { text: "nope" })).statusCode).toBe(403);
        expect((await upsertSubmissionViaApi(stuAuth.token, draftAid, { text: "nope" })).statusCode).toBe(403);
        await assertSubmissionMediaValidationGuards({ stuAuth, stu2Auth, instAuth, course });
    });
});

describe("PR #3b: Additive Unified Progress & Deletion Cascades", () => {
    it("preserves legacy lesson-scoped keys while computing published-only unified progress, gradebook, and lazy expiry", async () => {
        const { stuAuth, course, pubQuiz, pubAsgn, sub } = await setupUnifiedProgressCourse();

        const prog1 = await request(app).get(`/api/courses/${course._id}/progress`).set("Authorization", `Bearer ${stuAuth.token}`);
        expect(prog1.statusCode).toBe(200);
        expect(prog1.body).toMatchObject({
            percentage: 100,
            completedCount: 1,
            totalLessons: 1,
            overall: { completed: 3, total: 3, percentage: 100 },
            lessons: { completed: 1, total: 1 },
            quizzes: { passed: 1, total: 1 },
            assignments: { completed: 1, total: 1, resubmitRequestedIds: [] },
            gradebook: { earnedPoints: 90, totalPoints: 100 },
        });
        expect((await QuizAttempt.findOne({ quiz: pubQuiz._id, attemptNumber: 2 })).status).toBe("expired");

        const { instAuth } = await User.findById(course.instructor).then((u) => ({ instAuth: u }));
        const instRes = await request(app).post(`/api/courses/${course._id}/progress`).set("Authorization", `Bearer ${stuAuth.token}`);
        expect(instRes.statusCode).toBe(404);
        await Submission.updateOne({ _id: sub._id }, { $set: { status: "resubmit_requested", score: null } });

        const prog2 = await request(app).get(`/api/courses/${course._id}/progress`).set("Authorization", `Bearer ${stuAuth.token}`);
        expect(prog2.body.overall).toEqual({ completed: 2, total: 3, percentage: 67 });
        expect(prog2.body.assignments.resubmitRequestedIds).toEqual([String(pubAsgn._id)]);
        expect(prog2.body.gradebook).toEqual({ earnedPoints: 20, totalPoints: 100 });
        expect(instAuth).toBeTruthy();
    });

    it("blocks detaching/moving modules with assignments and cascades assignment/module/course deletion", async () => {
        const { adminAuth, instAuth, stuAuth, course, mod } = await setupAssignmentCourseFixture();
        const promptId = (await uploadStaffFile({ token: instAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "p.pdf" })).body.data._id;
        const asgn = (await createAssignmentViaApi(instAuth.token, course._id, { module: String(mod._id), attachments: [promptId] })).body.data;
        const subFileId = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "s.pdf" })).body.data._id;
        await upsertSubmissionViaApi(stuAuth.token, asgn._id, { files: [subFileId] });

        expect((await request(app).put(`/api/courses/${course._id}`).set("Authorization", `Bearer ${instAuth.token}`).send({ modules: [] })).statusCode).toBe(409);
        const otherCourse = await Course.create({ title: "Target", description: "d", instructor: adminAuth.user._id });
        expect((await request(app).put(`/api/courses/${otherCourse._id}`).set("Authorization", `Bearer ${adminAuth.token}`).send({ modules: [String(mod._id)] })).statusCode).toBe(409);

        expect((await request(app).delete(`/api/modules/${mod._id}`).set("Authorization", `Bearer ${instAuth.token}`)).statusCode).toBe(200);
        expect(await Assignment.countDocuments({ course: course._id })).toBe(0);
        expect(await Submission.countDocuments({ course: course._id })).toBe(0);
        expect(await FileAsset.findById(promptId)).toBeNull();
        expect(await FileAsset.findById(subFileId)).toBeNull();
    });

    it("cascades executeUserDeletion for submissions/pending files, nulls gradedBy, and preserves transferred-course enrolled assets", async () => {
        const { adminAuth, instAuth, otherInstAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const promptId = (await uploadStaffFile({ token: instAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "keep.pdf" })).body.data._id;
        const asgn = (await createAssignmentViaApi(instAuth.token, course._id, { attachments: [promptId] })).body.data;

        const pendingStuFile = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "pending.pdf" })).body.data._id;
        const attachedStuFile = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "attached.pdf" })).body.data._id;
        const sub = (await upsertSubmissionViaApi(stuAuth.token, asgn._id, { files: [attachedStuFile] })).body.data;
        await gradeSubmissionViaApi(instAuth.token, sub._id, { status: "graded", score: 88 });

        await request(app).patch(`/api/admin/courses/${course._id}/transfer`).set("Authorization", `Bearer ${adminAuth.token}`).send({ newInstructorId: String(otherInstAuth.user._id) });
        expect((await request(app).delete(`/api/admin/users/${instAuth.user._id}`).set("Authorization", `Bearer ${adminAuth.token}`)).statusCode).toBe(200);
        expect((await Submission.findById(sub._id)).gradedBy).toBeNull();
        expect((await FileAsset.findById(promptId)).status).toBe("attached");

        expect((await request(app).delete(`/api/admin/users/${stuAuth.user._id}`).set("Authorization", `Bearer ${adminAuth.token}`)).statusCode).toBe(200);
        expect(await Submission.findById(sub._id)).toBeNull();
        expect(await FileAsset.findById(pendingStuFile)).toBeNull();
        expect(await FileAsset.findById(attachedStuFile)).toBeNull();
        expect(await PendingDeletion.countDocuments()).toBe(0);
    });

    it("cascades DELETE /api/assignments/:id and DELETE /api/courses/:id and lists/gets assignments safely", async () => {
        const { instAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const p1 = (await uploadStaffFile({ token: instAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "a1.pdf" })).body.data._id;
        const p2 = (await uploadStaffFile({ token: instAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "a2.pdf" })).body.data._id;
        const a1 = (await createAssignmentViaApi(instAuth.token, course._id, { attachments: [p1] })).body.data;
        const a2 = (await createAssignmentViaApi(instAuth.token, course._id, { attachments: [p2] })).body.data;

        const sf1 = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "s1.pdf" })).body.data._id;
        const sf2 = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "s2.pdf" })).body.data._id;
        await upsertSubmissionViaApi(stuAuth.token, a1._id, { files: [sf1] });
        await upsertSubmissionViaApi(stuAuth.token, a2._id, { files: [sf2] });

        expect((await request(app).get(`/api/courses/${course._id}/assignments`).set("Authorization", `Bearer ${stuAuth.token}`)).body.data[0].mySubmission.status).toBe("submitted");
        expect((await request(app).get(`/api/assignments/${a1._id}`).set("Authorization", `Bearer ${stuAuth.token}`)).body.data.submission.gradedBy).toBeNull();

        expect((await request(app).delete(`/api/assignments/${a1._id}`).set("Authorization", `Bearer ${instAuth.token}`)).statusCode).toBe(200);
        expect(await FileAsset.findById(p1)).toBeNull();
        expect(await FileAsset.findById(sf1)).toBeNull();

        expect((await request(app).delete(`/api/courses/${course._id}`).set("Authorization", `Bearer ${instAuth.token}`)).statusCode).toBe(200);
        expect(await Assignment.countDocuments({ course: course._id })).toBe(0);
        expect(await Submission.countDocuments({ course: course._id })).toBe(0);
        expect(await FileAsset.findById(p2)).toBeNull();
        expect(await FileAsset.findById(sf2)).toBeNull();
    });

    it("serializes maxPoints lowering against concurrent grading under the assignment lock", async () => {
        const { instAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const asgn = (await createAssignmentViaApi(instAuth.token, course._id, { maxPoints: 100 })).body.data;
        const sub = (await upsertSubmissionViaApi(stuAuth.token, asgn._id, { text: "Work" })).body.data;

        const [lowerRes, gradeRes] = await Promise.all([
            request(app).put(`/api/assignments/${asgn._id}`).set("Authorization", `Bearer ${instAuth.token}`).send({ maxPoints: 80 }),
            gradeSubmissionViaApi(instAuth.token, sub._id, { status: "graded", score: 90 }),
        ]);

        const finalAsgn = await Assignment.findById(asgn._id);
        const finalSub = await Submission.findById(sub._id);
        expect(finalSub.score ?? 0).toBeLessThanOrEqual(finalAsgn.maxPoints);
        expect([lowerRes.statusCode, gradeRes.statusCode]).toContain(200);
        if (lowerRes.statusCode === 200) {
            expect(gradeRes.statusCode).toBe(400);
        } else {
            expect(lowerRes.statusCode).toBe(409);
        }
    });

    it("normalizes uppercase assignmentId locks across update/grade and concurrent student PUT edits", async () => {
        const { instAuth, stuAuth, course } = await setupAssignmentCourseFixture();
        const asgn = (await createAssignmentViaApi(instAuth.token, course._id, { maxPoints: 100 })).body.data;
        const upperAid = String(asgn._id).toUpperCase();
        const f1 = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "f1.pdf" })).body.data._id;
        const f2 = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "f2.pdf" })).body.data._id;

        const sub = (await upsertSubmissionViaApi(stuAuth.token, asgn._id, { text: "v1" })).body.data;
        await Promise.all([
            upsertSubmissionViaApi(stuAuth.token, upperAid, { text: "v2", files: [f1] }),
            upsertSubmissionViaApi(stuAuth.token, asgn._id, { text: "v3", files: [f2] }),
        ]);
        const savedSub = await Submission.findById(sub._id);
        expect(savedSub.submissionCount).toBe(3);
        expect(savedSub.files).toHaveLength(1);
        expect(await FileAsset.findById(String(savedSub.files[0]) === f1 ? f2 : f1)).toBeNull();

        const [lowerRes, gradeRes] = await Promise.all([
            request(app).put(`/api/assignments/${upperAid}`).set("Authorization", `Bearer ${instAuth.token}`).send({ maxPoints: 80 }),
            gradeSubmissionViaApi(instAuth.token, sub._id, { status: "graded", score: 90 }),
        ]);
        expect((await Submission.findById(sub._id)).score ?? 0).toBeLessThanOrEqual((await Assignment.findById(asgn._id)).maxPoints);
        expect([lowerRes.statusCode, gradeRes.statusCode]).toContain(200);
    });

    it("prevents orphan submissions on concurrent DELETE /assignments/:id vs first PUT and cross-course module moves", async () => {
        const { adminAuth, instAuth, stuAuth, course, mod } = await setupAssignmentCourseFixture();
        const asgn = (await createAssignmentViaApi(instAuth.token, course._id, { module: null })).body.data;
        const subFile = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "race-sub.pdf" })).body.data._id;

        const [delRes, putRes] = await Promise.all([
            request(app).delete(`/api/assignments/${asgn._id}`).set("Authorization", `Bearer ${instAuth.token}`),
            upsertSubmissionViaApi(stuAuth.token, asgn._id, { files: [subFile] }),
        ]);
        expect(delRes.statusCode).toBe(200);
        expect([201, 403, 404, 409]).toContain(putRes.statusCode);
        expect(await Submission.countDocuments({ assignment: asgn._id })).toBe(0);
        const finalSubFile = await FileAsset.findById(subFile);
        if (putRes.statusCode === 201) expect(finalSubFile).toBeNull();
        else expect(finalSubFile?.submission).toBeNull();

        const a2 = (await createAssignmentViaApi(instAuth.token, course._id, { module: null })).body.data;
        const otherCourse = await Course.create({ title: "Target C", description: "d", instructor: adminAuth.user._id });
        await Promise.all([
            request(app).put(`/api/assignments/${a2._id}`).set("Authorization", `Bearer ${adminAuth.token}`).send({ module: String(mod._id) }),
            request(app).put(`/api/courses/${otherCourse._id}`).set("Authorization", `Bearer ${adminAuth.token}`).send({ modules: [String(mod._id)] }),
        ]);
        const finalA2 = await Assignment.findById(a2._id);
        if (finalA2.module) expect(String((await Module.findById(finalA2.module)).course)).toBe(String(finalA2.course));
    });

    it("checks module assessments sequentially, deletes exact staged submission IDs, and recovers unqueued deleting assets", async () => {
        const { instAuth, stuAuth, course, mod, les } = await setupAssignmentCourseFixture();
        await Quiz.create({
            course: course._id,
            module: mod._id,
            title: "Q",
            questions: [{ type: "true_false", prompt: "P", points: 1, options: [{ text: "T", isCorrect: true }, { text: "F", isCorrect: false }] }],
            totalPoints: 1,
            createdBy: instAuth.user._id,
        });
        const asgnSpy = jest.spyOn(Assignment, "exists");
        await expect(assessmentCleanupService.assertModulesHaveNoAssessments([mod._id])).rejects.toThrow(/quizzes or assignments/);
        expect(asgnSpy).not.toHaveBeenCalled();

        const asgn = (await createAssignmentViaApi(instAuth.token, course._id)).body.data;
        const sf = (await uploadSubmissionFile({ token: stuAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "rec.pdf" })).body.data._id;
        const sub = (await upsertSubmissionViaApi(stuAuth.token, asgn._id, { files: [sf] })).body.data;
        await FileAsset.updateOne({ _id: sf }, { $set: { status: "deleting" } });

        const delSpy = jest.spyOn(Submission, "deleteMany");
        await assessmentCleanupService.deleteAssignmentWithSubmissions(asgn._id);
        expect(delSpy).toHaveBeenCalledWith({ _id: { $in: [expect.anything()] } });
        expect(String(delSpy.mock.calls[0][0]._id.$in[0])).toBe(String(sub._id));
        expect(await FileAsset.findById(sf)).toBeNull();
        await assertCourseLessonDeletingRecovery({ stuToken: stuAuth.token, courseId: course._id, mod, les });
    });

    it("clamps standalone progress scores, sweeps late prompt assets, preserves failed rollbacks, and reaps deleting assets", async () => {
        const { stuAuth, course, sub } = await setupUnifiedProgressCourse();
        await Submission.collection.updateOne({ _id: new mongoose.Types.ObjectId(sub._id) }, { $set: { score: 120 } });
        const standaloneErr = new Error("Transaction numbers are only allowed on a replica set member or mongos");
        jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(standaloneErr);
        const clamped = await request(app).get(`/api/courses/${course._id}/progress`).set("Authorization", `Bearer ${stuAuth.token}`);
        expect(clamped.statusCode).toBe(200);
        expect(clamped.body.gradebook).toEqual({ earnedPoints: 100, totalPoints: 100 });

        const fix = await setupAssignmentCourseFixture();
        const p1 = (await uploadStaffFile({ token: fix.instAuth.token, courseId: fix.course._id, buffer: PDF_BYTES, filename: "rb1.pdf" })).body.data._id;
        const p2 = (await uploadStaffFile({ token: fix.instAuth.token, courseId: fix.course._id, buffer: PDF_BYTES, filename: "rb2.pdf" })).body.data._id;
        const aid = (await createAssignmentViaApi(fix.instAuth.token, fix.course._id)).body.data._id;
        await assertAssignmentRollbackPreservation({ instToken: fix.instAuth.token, modId: fix.mod._id, aid, p1, p2 });
        await assertLatePromptAssetSweep({ instToken: fix.instAuth.token, courseId: fix.course._id, aid });
        await assertReaperDeletingRecovery({ stuToken: fix.stuAuth.token, courseId: fix.course._id });
    });
});

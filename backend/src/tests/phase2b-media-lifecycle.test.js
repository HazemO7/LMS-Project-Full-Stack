const fs = require("fs/promises");
const path = require("path");
const request = require("supertest");
const mongoose = require("mongoose");
const {
    PNG_BYTES,
    JPEG_BYTES,
    PDF_BYTES,
    MP4_BYTES,
    createUserWithToken,
    uploadFileForCourse,
    createBackdatedFileAsset,
    registerMediaTestLifecycle,
} = require("./helpers/phase2bTestHelpers");
const app = require("../../app");
const User = require("../models/User");
const Course = require("../models/Course");
const Module = require("../models/Module");
const Lesson = require("../models/Lesson");
const FileAsset = require("../models/FileAsset");
const PendingDeletion = require("../models/PendingDeletion");
const GovernanceLock = require("../models/GovernanceLock");
const storageService = require("../services/storageService");
const mediaReaperService = require("../services/mediaReaperService");
const { unlinkAndClearPending } = require("../services/mediaCleanupService");
const fileValidationService = require("../services/fileValidationService");
const mediaTokenService = require("../services/mediaTokenService");
const { buildContentDisposition } = require("../utils/rangePrevalidation");
const logger = require("../utils/logger");

const { getTempUploadRoot } = registerMediaTestLifecycle();

describe("PR #2b: Lifecycle, ValidationError, Cross-Course Moves, Reaper & Main Compatibility", () => {
    it("validates Course schemas and handles thumbnail attach, replace, and null removal post-commit", async () => {
        const { token: instToken } = await createUserWithToken({ role: "instructor" });
        const courseRes = await request(app)
            .post("/api/courses")
            .set("Authorization", `Bearer ${instToken}`)
            .send({ title: "Compat Course", description: "d" });
        expect(courseRes.statusCode).toBe(201);
        expect(courseRes.body.data.status).toBe("published");
        expect(courseRes.body.data.thumbnail).toBeNull();
        const courseId = courseRes.body.data._id;

        expect((await request(app).put(`/api/courses/${courseId}`).set("Authorization", `Bearer ${instToken}`).send({ status: "invalid_status" })).statusCode).toBe(400);

        const t1 = (await uploadFileForCourse({ token: instToken, courseId, buffer: PNG_BYTES, filename: "t1.png" })).body.data._id;
        const t2 = (await uploadFileForCourse({ token: instToken, courseId, buffer: JPEG_BYTES, filename: "t2.jpg" })).body.data._id;
        expect((await request(app).put(`/api/courses/${courseId}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: t1 })).statusCode).toBe(200);
        expect((await request(app).put(`/api/courses/${courseId}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: t2 })).statusCode).toBe(200);
        expect(await FileAsset.findById(t1)).toBeNull();
        expect(await PendingDeletion.countDocuments({})).toBe(0);
        expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(1);

        const clearedRes = await request(app).put(`/api/courses/${courseId}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: null });
        expect(clearedRes.statusCode).toBe(200);
        expect(clearedRes.body.data.thumbnail).toBeNull();
        expect(await FileAsset.findById(t2)).toBeNull();
        expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);
    });

    it("preserves legacy Lesson behavior, validates links/detached media, and guards attached media lifecycle", async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const { token: admToken } = await createUserWithToken({ role: "admin" });
        const course = await Course.create({ title: "Lesson Media", description: "d", instructor: inst._id });
        const mod = await Module.create({ title: "M1", description: "d", content: "c", course: course._id });
        await Course.updateOne({ _id: course._id }, { $set: { modules: [mod._id] } });

        const legacyLessonRes = await request(app).post("/api/lessons").set("Authorization", `Bearer ${instToken}`).send({
            module: mod._id.toString(), title: "Legacy YouTube", description: "d",
            content: "<script>alert(1)</script> raw notes", videoUrl: "https://youtube.com/watch?v=123",
        });
        expect(legacyLessonRes.statusCode).toBe(201);
        expect(legacyLessonRes.body.content).toBe("<script>alert(1)</script> raw notes");
        expect(legacyLessonRes.body.videoSourceType).toBe("external_url");
        expect((await request(app).put(`/api/lessons/${legacyLessonRes.body._id}`).set("Authorization", `Bearer ${instToken}`).send({ externalLinks: [{ title: "XSS", url: "javascript:alert(1)" }] })).statusCode).toBe(400);

        const vidAsset = (await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: MP4_BYTES, filename: "v.mp4" })).body.data._id;
        const docAsset = (await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: PDF_BYTES, filename: "notes.pdf" })).body.data._id;
        expect((await request(app).post("/api/lessons").set("Authorization", `Bearer ${admToken}`).send({ title: "Detached", description: "d", content: "c", videoSourceType: "uploaded_video", videoFile: vidAsset })).statusCode).toBe(400);

        const upLesson = await request(app).put(`/api/lessons/${legacyLessonRes.body._id}`).set("Authorization", `Bearer ${instToken}`).send({ videoSourceType: "uploaded_video", videoFile: vidAsset, attachments: [docAsset] });
        expect(upLesson.statusCode).toBe(200);
        expect(upLesson.body.videoFile._id).toBe(vidAsset);
        expect(upLesson.body.attachments[0]._id).toBe(docAsset);

        const renamedLesson = await request(app).put(`/api/lessons/${legacyLessonRes.body._id}`).set("Authorization", `Bearer ${instToken}`).send({ title: "Renamed Uploaded Lesson" });
        expect(renamedLesson.statusCode).toBe(200);
        expect(renamedLesson.body.videoSourceType).toBe("uploaded_video");
        expect(renamedLesson.body.videoFile._id).toBe(vidAsset);
        expect((await FileAsset.findById(vidAsset)).status).toBe("attached");
        expect((await FileAsset.findById(docAsset)).status).toBe("attached");

        expect((await request(app).put(`/api/courses/${course._id}`).set("Authorization", `Bearer ${instToken}`).send({ modules: [] })).statusCode).toBe(409);
        expect((await request(app).put(`/api/modules/${mod._id}`).set("Authorization", `Bearer ${instToken}`).send({ lesson: [] })).statusCode).toBe(409);
        expect((await request(app).delete(`/api/files/${docAsset}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(409);
        expect((await request(app).post("/api/lessons").set("Authorization", `Bearer ${instToken}`).send({ module: mod._id.toString(), title: "Dup", description: "d", content: "c", attachments: [docAsset] })).statusCode).toBe(409);

        const switched = await request(app).put(`/api/lessons/${legacyLessonRes.body._id}`).set("Authorization", `Bearer ${instToken}`).send({ videoSourceType: "external_url", videoUrl: "https://youtube.com/watch?v=999" });
        expect(switched.statusCode).toBe(200);
        expect(switched.body.videoFile).toBeNull();
        expect(await FileAsset.findById(vidAsset)).toBeNull();

        expect((await request(app).delete(`/api/lessons/${legacyLessonRes.body._id}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(200);
        expect(await FileAsset.findById(docAsset)).toBeNull();
        expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);
    });

    it("enforces pending DELETE /api/files/:id ownership and stages remaining pending files on course delete", async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const { token: admToken } = await createUserWithToken({ role: "admin" });
        const course = await Course.create({ title: "Pending Delete Course", description: "d", instructor: inst._id });

        const p1 = (await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: PNG_BYTES, filename: "p1.png" })).body.data._id;
        const pAdmin = (await uploadFileForCourse({ token: admToken, courseId: course._id, buffer: PNG_BYTES, filename: "p-admin.png" })).body.data._id;
        const p2 = (await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: PNG_BYTES, filename: "p2.png" })).body.data._id;

        expect((await request(app).delete(`/api/files/${pAdmin}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(403);
        expect((await request(app).delete(`/api/files/${pAdmin}`).set("Authorization", `Bearer ${admToken}`)).statusCode).toBe(200);
        expect((await request(app).delete(`/api/files/${p1}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(200);
        expect(await FileAsset.findById(p1)).toBeNull();
        expect(await FileAsset.findById(pAdmin)).toBeNull();

        expect((await request(app).delete(`/api/courses/${course._id}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(200);
        expect(await FileAsset.findById(p2)).toBeNull();
        expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);
    });

    it("updates FileAsset.course on admin cross-course module/lesson moves and rejects 409 into course-less modules", async () => {
        const { user: admin, token: adminToken } = await createUserWithToken({ role: "admin" });
        const c1 = await Course.create({ title: "C1", description: "d", instructor: admin._id });
        const c2 = await Course.create({ title: "C2", description: "d", instructor: admin._id });
        const m1 = await Module.create({ title: "M1", description: "d", content: "c", course: c1._id });
        const m2 = await Module.create({ title: "M2", description: "d", content: "c", course: c2._id });
        const orphanMod = await Module.create({ title: "OrphanM", description: "d", content: "c", course: null });
        await Course.updateOne({ _id: c1._id }, { $set: { modules: [m1._id] } });
        await Course.updateOne({ _id: c2._id }, { $set: { modules: [m2._id] } });

        const pdfId = (await uploadFileForCourse({ token: adminToken, courseId: c1._id, buffer: PDF_BYTES, filename: "m.pdf" })).body.data._id;
        const lesRes = await request(app)
            .post("/api/lessons")
            .set("Authorization", `Bearer ${adminToken}`)
            .send({ module: m1._id.toString(), title: "Movable", description: "d", content: "c", attachments: [pdfId] });
        expect(lesRes.statusCode).toBe(201);
        const lessonId = lesRes.body._id;

        expect((await request(app).put(`/api/modules/${orphanMod._id}`).set("Authorization", `Bearer ${adminToken}`).send({ lesson: [lessonId] })).statusCode).toBe(409);
        expect((await request(app).put(`/api/modules/${m2._id}`).set("Authorization", `Bearer ${adminToken}`).send({ lesson: [lessonId] })).statusCode).toBe(200);
        expect(String((await FileAsset.findById(pdfId)).course)).toBe(String(c2._id));

        expect((await request(app).put(`/api/courses/${c1._id}`).set("Authorization", `Bearer ${adminToken}`).send({ modules: [m1._id.toString(), m2._id.toString()] })).statusCode).toBe(200);
        expect(String((await FileAsset.findById(pdfId)).course)).toBe(String(c1._id));
    });

    it("sweeps stale 2h tmp files, 24h pending assets sparing attached covers, and 1h disk orphans", async () => {
        const { user: inst } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Reaper Course", description: "d", instructor: inst._id });
        await storageService.ensureUploadDirs();

        const oldTmp = path.join(storageService.getTmpDir(), "old.tmp");
        const freshTmp = path.join(storageService.getTmpDir(), "fresh.tmp");
        await fs.writeFile(oldTmp, "old");
        await fs.writeFile(freshTmp, "fresh");
        const threeHoursAgo = new Date(Date.now() - 3 * 3600_000);
        await fs.utimes(oldTmp, threeHoursAgo, threeHoursAgo);

        const stalePendingKey = "stale-pending.png";
        const attachedCoverKey = "attached-cover.png";
        await fs.writeFile(path.join(storageService.getFilesDir(), stalePendingKey), PNG_BYTES);
        await fs.writeFile(path.join(storageService.getFilesDir(), attachedCoverKey), PNG_BYTES);

        const twoDaysAgo = new Date(Date.now() - 48 * 3600_000);
        const staleAsset = await createBackdatedFileAsset({
            courseId: course._id, uploadedBy: inst._id, status: "pending", visibility: "enrolled",
            key: stalePendingKey, name: "stale.png", time: twoDaysAgo,
        });
        const coverAsset = await createBackdatedFileAsset({
            courseId: course._id, uploadedBy: inst._id, status: "attached", visibility: "public",
            key: attachedCoverKey, name: "cover.png", time: twoDaysAgo,
        });

        const orphanPath = path.join(storageService.getFilesDir(), "orphan.pdf");
        await fs.writeFile(orphanPath, PDF_BYTES);
        await fs.utimes(orphanPath, threeHoursAgo, threeHoursAgo);

        const summary = await mediaReaperService.runReaperCycle();
        expect(summary).toMatchObject({ skipped: false, tmpSwept: 1, pendingSwept: 1, orphanSwept: 1 });
        expect(await FileAsset.findById(staleAsset._id)).toBeNull();
        expect(await FileAsset.findById(coverAsset._id)).not.toBeNull();
        expect((await storageService.listDirEntries(storageService.getTmpDir())).map((e) => e.name)).toEqual(["fresh.tmp"]);
        expect((await storageService.listDirEntries(storageService.getFilesDir())).map((e) => e.name)).toEqual([attachedCoverKey]);
    });

    it("applies PendingDeletion backoff before terminal failure and isolates claim failures", async () => {
        const { user: inst } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Reaper Retry Course", description: "d", instructor: inst._id });
        const twoDaysAgo = new Date(Date.now() - 48 * 3600_000);

        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const unlinkSpy = jest.spyOn(storageService, "safeUnlink")
            .mockRejectedValueOnce(new Error("BUSY"))
            .mockRejectedValueOnce(new Error("EPERM"));
        try {
            const pdEarly = await PendingDeletion.create({
                fileAssetId: null, storageKey: "busy-file.mp4", status: "pending", attempts: 0, nextRetryAt: new Date(Date.now() - 1000),
            });
            expect(await unlinkAndClearPending(pdEarly)).toBe(false);
            const afterEarly = await PendingDeletion.findById(pdEarly._id);
            expect(afterEarly.attempts).toBe(1);
            expect(afterEarly.status).toBe("pending");
            expect(afterEarly.nextRetryAt.getTime()).toBeGreaterThan(Date.now());
            expect(await mediaReaperService.runReaperCycle()).toMatchObject({ skipped: false, pendingRetried: 0 });

            const pdFinal = await PendingDeletion.create({
                fileAssetId: null, storageKey: "locked-file.mp4", status: "pending", attempts: 9, nextRetryAt: new Date(Date.now() - 1000),
            });
            expect(await unlinkAndClearPending(pdFinal)).toBe(false);
            const updatedFinal = await PendingDeletion.findById(pdFinal._id);
            expect(updatedFinal.attempts).toBe(10);
            expect(updatedFinal.status).toBe("failed");
            expect(updatedFinal.lastError).toContain("EPERM");

            await storageService.ensureUploadDirs();
            await fs.writeFile(path.join(storageService.getFilesDir(), "healthy.png"), PNG_BYTES);
            const failPending = await createBackdatedFileAsset({ courseId: course._id, uploadedBy: inst._id, status: "pending", visibility: "enrolled", key: "reclaim.png", name: "reclaim.png", time: twoDaysAgo });
            const healthyPending = await createBackdatedFileAsset({ courseId: course._id, uploadedBy: inst._id, status: "pending", visibility: "enrolled", key: "healthy.png", name: "healthy.png", time: twoDaysAgo });
            const origPdCreate = PendingDeletion.create.bind(PendingDeletion);
            const pdCreateSpy = jest.spyOn(PendingDeletion, "create").mockImplementation(async (docs, ...rest) => {
                if (Array.isArray(docs) && docs[0]?.fileAssetId?.equals(failPending._id)) throw new Error("PD create failed");
                return origPdCreate(docs, ...rest);
            });
            try {
                expect(await mediaReaperService.runReaperCycle()).toMatchObject({ skipped: false, pendingSwept: 1, failures: 1 });
                expect((await FileAsset.findById(failPending._id)).status).toBe("pending");
                expect(await FileAsset.findById(healthyPending._id)).toBeNull();
            } finally {
                pdCreateSpy.mockRestore();
            }
        } finally {
            unlinkSpy.mockRestore();
            errSpy.mockRestore();
        }
    });

    it("enforces Course status ValidationError, student includeManageable scoping, and thumbnail attachment guards", async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const { token: admToken } = await createUserWithToken({ role: "admin" });
        const { token: stuToken } = await createUserWithToken({ role: "student" });

        expect((await request(app).post("/api/courses").set("Authorization", `Bearer ${instToken}`).send({ title: "Bad", description: "d", status: "invalid" })).statusCode).toBe(400);
        const c1 = await Course.create({ title: "C1", description: "d", instructor: inst._id, status: "draft" });
        const c2 = await Course.create({ title: "C2", description: "d", instructor: inst._id, status: "published" });
        expect((await request(app).get("/api/courses?includeManageable=true").set("Authorization", `Bearer ${stuToken}`)).body.data.map((c) => c.title)).toEqual(["C2"]);

        const c2Pdf = (await uploadFileForCourse({ token: instToken, courseId: c2._id, buffer: PDF_BYTES, filename: "d.pdf" })).body.data._id;
        const c1Pdf = (await uploadFileForCourse({ token: instToken, courseId: c1._id, buffer: PDF_BYTES, filename: "c1.pdf" })).body.data._id;
        const c1Img = (await uploadFileForCourse({ token: instToken, courseId: c1._id, buffer: PNG_BYTES, filename: "c1.png" })).body.data._id;
        const c2Img = (await uploadFileForCourse({ token: instToken, courseId: c2._id, buffer: PNG_BYTES, filename: "c2.png" })).body.data._id;
        const admImg = (await uploadFileForCourse({ token: admToken, courseId: c2._id, buffer: PNG_BYTES, filename: "adm.png" })).body.data._id;
        await FileAsset.updateOne({ _id: c2Img }, { $set: { status: "attached" } });

        const missingId = new mongoose.Types.ObjectId().toString();
        expect((await request(app).put(`/api/courses/${c2._id}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: "bad" })).statusCode).toBe(400);
        expect((await request(app).put(`/api/courses/${c2._id}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: missingId })).statusCode).toBe(404);
        expect((await request(app).put(`/api/courses/${c2._id}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: c2Pdf })).statusCode).toBe(400);
        expect((await request(app).put(`/api/courses/${c2._id}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: c1Img })).statusCode).toBe(403);
        expect((await request(app).put(`/api/courses/${c2._id}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: admImg })).statusCode).toBe(403);
        expect((await request(app).put(`/api/courses/${c2._id}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: c2Img })).statusCode).toBe(409);
        expect(c1Pdf).toBeTruthy();
    });

    it("enforces Lesson media attachment validation guards and malformed externalLinks rejection", async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const { token: admToken } = await createUserWithToken({ role: "admin" });
        const c1 = await Course.create({ title: "L1", description: "d", instructor: inst._id });
        const c2 = await Course.create({ title: "L2", description: "d", instructor: inst._id });
        const mod = await Module.create({ title: "M", description: "d", content: "c", course: c1._id });
        const les = await Lesson.create({ title: "L", description: "d", content: "c", module: mod._id });
        await Module.updateOne({ _id: mod._id }, { $set: { lesson: [les._id] } });
        await Course.updateOne({ _id: c1._id }, { $set: { modules: [mod._id] } });

        const vidId = (await uploadFileForCourse({ token: instToken, courseId: c1._id, buffer: MP4_BYTES, filename: "v.mp4" })).body.data._id;
        const pdfId = (await uploadFileForCourse({ token: instToken, courseId: c1._id, buffer: PDF_BYTES, filename: "p.pdf" })).body.data._id;
        const delId = (await uploadFileForCourse({ token: instToken, courseId: c1._id, buffer: PNG_BYTES, filename: "del.png" })).body.data._id;
        const otherId = (await uploadFileForCourse({ token: instToken, courseId: c2._id, buffer: PDF_BYTES, filename: "o.pdf" })).body.data._id;
        await FileAsset.updateOne({ _id: delId }, { $set: { status: "deleting" } });

        const putLes = (body) => request(app).put(`/api/lessons/${les._id}`).set("Authorization", `Bearer ${instToken}`).send(body);
        expect((await putLes({ externalLinks: [{ title: "Bad", url: "not-a-valid-url" }] })).statusCode).toBe(400);
        expect((await putLes({ attachments: "not-array" })).statusCode).toBe(400);
        expect((await putLes({ attachments: ["bad"] })).statusCode).toBe(400);
        expect((await putLes({ videoFile: "bad" })).statusCode).toBe(400);
        expect((await putLes({ attachments: [new mongoose.Types.ObjectId().toString()] })).statusCode).toBe(404);
        expect((await putLes({ attachments: [delId] })).statusCode).toBe(404);
        expect((await putLes({ attachments: [otherId] })).statusCode).toBe(403);
        expect((await putLes({ videoSourceType: "uploaded_video", videoFile: pdfId })).statusCode).toBe(400);
        expect((await putLes({ videoSourceType: "uploaded_video", videoFile: null })).statusCode).toBe(400);
        expect((await putLes({ videoSourceType: "uploaded_video", videoFile: vidId, attachments: [vidId] })).statusCode).toBe(400);
        expect((await request(app).post("/api/lessons").set("Authorization", `Bearer ${admToken}`).send({ title: "Detached", description: "d", content: "c", videoSourceType: "uploaded_video" })).statusCode).toBe(400);
    });

    it("retries due PendingDeletion, skips when locked, ignores stat ENOENT, and manages reaper timer", async () => {
        await storageService.ensureUploadDirs();
        const dueKey = "due-retry.png";
        await fs.writeFile(path.join(storageService.getFilesDir(), dueKey), PNG_BYTES);
        const pd = await PendingDeletion.create({
            fileAssetId: null, storageKey: dueKey, status: "pending", attempts: 1, nextRetryAt: new Date(Date.now() - 1000),
        });
        expect(await mediaReaperService.runReaperCycle()).toMatchObject({ skipped: false, pendingRetried: 1 });
        expect(await PendingDeletion.findById(pd._id)).toBeNull();
        expect((await storageService.listDirEntries(storageService.getFilesDir())).map((e) => e.name)).not.toContain(dueKey);

        await GovernanceLock.findByIdAndUpdate("media_reaper", { ownerToken: "other", expiresAt: new Date(Date.now() + 60_000) }, { upsert: true });
        expect(await mediaReaperService.runReaperCycle()).toEqual({ skipped: true });
        await GovernanceLock.deleteMany({ _id: "media_reaper" });

        await fs.writeFile(path.join(storageService.getTmpDir(), "race.tmp"), "x");
        const statSpy = jest.spyOn(storageService, "statFile").mockRejectedValueOnce(Object.assign(new Error("gone"), { code: "ENOENT" }));
        try {
            expect(await mediaReaperService.runReaperCycle()).toMatchObject({ skipped: false, tmpSwept: 0 });
        } finally {
            statSpy.mockRestore();
        }
        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const statErrSpy = jest.spyOn(storageService, "statFile").mockRejectedValueOnce(Object.assign(new Error("perm"), { code: "EACCES" }));
        try {
            expect(await mediaReaperService.runReaperCycle()).toMatchObject({ skipped: false, tmpSwept: 0, failures: 1 });
        } finally {
            statErrSpy.mockRestore();
            errSpy.mockRestore();
        }

        const t1 = mediaReaperService.startMediaReaper();
        expect(mediaReaperService.startMediaReaper()).toBe(t1);
        mediaReaperService.stopMediaReaper();
        mediaReaperService.stopMediaReaper();
    });

    it("covers storageService errors, filename truncation, RFC 5987 specials, and mediaTokenService edges", async () => {
        const tempUploadRoot = getTempUploadRoot();
        for (const badKey of ["", ".", "..", "../x.png", "a/b.png"]) {
            expect(() => storageService.resolveSafeFilePath(badKey)).toThrow("Invalid storage key");
        }
        expect(await storageService.listDirEntries(path.join(tempUploadRoot, "missing-dir"))).toEqual([]);

        const readdirSpy = jest.spyOn(fs, "readdir").mockRejectedValueOnce(Object.assign(new Error("EIO"), { code: "EIO" }));
        const unlinkSpy = jest.spyOn(fs, "unlink").mockRejectedValueOnce(Object.assign(new Error("EPERM"), { code: "EPERM" }));
        try {
            await expect(storageService.listDirEntries(storageService.getFilesDir())).rejects.toThrow("EIO");
            await expect(storageService.safeUnlink(path.join(tempUploadRoot, "any"))).rejects.toThrow("EPERM");
        } finally {
            readdirSpy.mockRestore();
            unlinkSpy.mockRestore();
        }

        const truncated = fileValidationService.sanitizeOriginalName(`${"a".repeat(200)}.pdf`);
        expect(truncated.length).toBe(180);
        expect(truncated.endsWith(".pdf")).toBe(true);
        expect(fileValidationService.sanitizeOriginalName(`.${"a".repeat(200)}`).length).toBe(180);

        const disp = buildContentDisposition("notes (v1)!.pdf", true);
        expect(disp).toContain("%28");
        expect(disp).toContain("%29");
        expect(disp).toContain("%21");

        expect(mediaTokenService.verifyMediaToken("not-a-jwt")).toBeNull();
        const savedSecret = process.env.JWT_SECRET;
        delete process.env.JWT_SECRET;
        try {
            expect(() => mediaTokenService.issueMediaSessionCookie({ cookies: {} }, { cookie: jest.fn() }, { _id: "u1", role: "student" }, "c1"))
                .toThrow("JWT_SECRET is not configured on the server");
        } finally {
            process.env.JWT_SECRET = savedSecret;
        }
    });

    it("rejects null Course.status, surrogate-safe truncation, high-bit magic bytes, non-thumbnail public access, and legacy videoUrl override", async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        expect((await request(app).post("/api/courses").set("Authorization", `Bearer ${instToken}`).send({ title: "NullStatus", description: "d", status: null })).statusCode).toBe(400);

        const emojiName = `${"a".repeat(175)}😀.pdf`;
        const sanitized = fileValidationService.sanitizeOriginalName(emojiName);
        expect(sanitized.endsWith(".pdf")).toBe(true);
        const stemEnd = sanitized.slice(0, -4).slice(-1).charCodeAt(0);
        expect(stemEnd < 0xd800 || stemEnd > 0xdbff).toBe(true);

        const course = await Course.create({ title: "Hardening", description: "d", instructor: inst._id, status: "published" });
        const highBitWebp = Buffer.concat([Buffer.from([0xd2, 0xc9, 0xc6, 0xc6, 0x10, 0, 0, 0, 0xd7, 0xc5, 0xc2, 0xd0]), Buffer.from("VP8 ")]);
        const highBitMp4 = Buffer.concat([Buffer.from([0, 0, 0, 16, 0xe6, 0xf4, 0xf9, 0xf0]), Buffer.from("isom"), Buffer.alloc(4)]);
        expect((await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: highBitWebp, filename: "fake.webp" })).statusCode).toBe(415);
        expect((await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: highBitMp4, filename: "fake.mp4" })).statusCode).toBe(415);

        const leakedImg = await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: PNG_BYTES, filename: "other.png" });
        await FileAsset.updateOne({ _id: leakedImg.body.data._id }, { $set: { status: "attached", visibility: "public" } });
        expect((await request(app).get(`/api/files/${leakedImg.body.data._id}`)).statusCode).toBe(401);

        const mod = await Module.create({ title: "M", description: "d", content: "c", course: course._id });
        const vidId = (await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: MP4_BYTES, filename: "clip.mp4" })).body.data._id;
        const les = await request(app).post("/api/lessons").set("Authorization", `Bearer ${instToken}`).send({
            module: mod._id.toString(), title: "L", description: "d", content: "c", videoSourceType: "uploaded_video", videoFile: vidId,
        });
        expect(les.statusCode).toBe(201);

        const legacyEdit = await request(app).put(`/api/lessons/${les.body._id}`).set("Authorization", `Bearer ${instToken}`)
            .send({ videoUrl: "https://youtube.com/watch?v=legacy" });
        expect(legacyEdit.statusCode).toBe(200);
        expect(legacyEdit.body.videoSourceType).toBe("external_url");
        expect(legacyEdit.body.videoFile).toBeNull();
        expect(await FileAsset.findById(vidId)).toBeNull();
    });

    it("blocks mid-upload deleted courses and prevents attaching reaper-claimed deleting assets", async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Race Course", description: "d", instructor: inst._id });
        const mod = await Module.create({ title: "M", description: "d", content: "c", course: course._id });
        await Course.updateOne({ _id: course._id }, { $set: { modules: [mod._id] } });

        const deletingThumb = (await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: PNG_BYTES, filename: "t.png" })).body.data._id;
        const deletingVid = (await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: MP4_BYTES, filename: "v.mp4" })).body.data._id;
        const thumbDoc = await FileAsset.findByIdAndUpdate(deletingThumb, { $set: { status: "deleting" } }, { returnDocument: "after" });
        const vidDoc = await FileAsset.findByIdAndUpdate(deletingVid, { $set: { status: "deleting" } }, { returnDocument: "after" });

        const findOneSpy = jest.spyOn(FileAsset, "findById").mockResolvedValueOnce(Object.assign(thumbDoc.toObject(), { status: "pending" }));
        try {
            expect((await request(app).put(`/api/courses/${course._id}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: deletingThumb })).statusCode).toBe(409);
            expect((await Course.findById(course._id)).thumbnail).toBeNull();
        } finally {
            findOneSpy.mockRestore();
        }

        const findManySpy = jest.spyOn(FileAsset, "find").mockResolvedValueOnce([Object.assign(vidDoc.toObject(), { status: "pending" })]);
        try {
            const createLes = await request(app).post("/api/lessons").set("Authorization", `Bearer ${instToken}`)
                .send({ module: mod._id.toString(), title: "Race", description: "d", content: "c", videoSourceType: "uploaded_video", videoFile: deletingVid });
            expect(createLes.statusCode).toBe(409);
            expect(await Lesson.countDocuments({ module: mod._id })).toBe(0);
        } finally {
            findManySpy.mockRestore();
        }

        const origValidate = fileValidationService.validateUploadedFile;
        const valSpy = jest.spyOn(fileValidationService, "validateUploadedFile").mockImplementationOnce(async (args) => {
            const validated = await origValidate(args);
            await Course.deleteOne({ _id: course._id });
            return validated;
        });
        try {
            expect((await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: PNG_BYTES, filename: "late.png" })).statusCode).toBe(404);
            expect(await FileAsset.countDocuments({ course: course._id })).toBe(2);
            expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(2);
        } finally {
            valSpy.mockRestore();
        }
    });

    it("isolates tmp and orphan reaper failures per item while continuing independent sweeps", async () => {
        await storageService.ensureUploadDirs();
        const fourHoursAgo = new Date(Date.now() - 4 * 3600_000);
        const tmp1 = path.join(storageService.getTmpDir(), "bad.tmp");
        const tmp2 = path.join(storageService.getTmpDir(), "good.tmp");
        const orph1 = path.join(storageService.getFilesDir(), "orph-bad.pdf");
        const orph2 = path.join(storageService.getFilesDir(), "orph-good.pdf");
        await Promise.all([fs.writeFile(tmp1, "1"), fs.writeFile(tmp2, "2"), fs.writeFile(orph1, PDF_BYTES), fs.writeFile(orph2, PDF_BYTES)]);
        await Promise.all([fs.utimes(tmp1, fourHoursAgo, fourHoursAgo), fs.utimes(tmp2, fourHoursAgo, fourHoursAgo), fs.utimes(orph1, fourHoursAgo, fourHoursAgo), fs.utimes(orph2, fourHoursAgo, fourHoursAgo)]);

        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const origUnlink = storageService.safeUnlink;
        const unlinkSpy = jest.spyOn(storageService, "safeUnlink").mockImplementation(async (p) => {
            if (p.endsWith("bad.tmp") || p.endsWith("orph-bad.pdf")) throw Object.assign(new Error("EPERM"), { code: "EPERM" });
            return origUnlink(p);
        });
        try {
            expect(await mediaReaperService.runReaperCycle()).toMatchObject({ skipped: false, tmpSwept: 1, orphanSwept: 1, failures: 2 });
        } finally {
            unlinkSpy.mockRestore();
            errSpy.mockRestore();
        }
    });

    it("rejects mid-upload transferred courses and file/course controller DB failures", async () => {
        const { user: inst1, token: inst1Token } = await createUserWithToken({ role: "instructor" });
        const { user: inst2, token: inst2Token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Transfer Upload", description: "d", instructor: inst1._id });

        const origValidate = fileValidationService.validateUploadedFile;
        const valSpy = jest.spyOn(fileValidationService, "validateUploadedFile").mockImplementationOnce(async (args) => {
            const validated = await origValidate(args);
            await Course.updateOne({ _id: course._id }, { $set: { instructor: inst2._id } });
            return validated;
        });
        try {
            expect((await uploadFileForCourse({ token: inst1Token, courseId: course._id, buffer: PNG_BYTES, filename: "xfer.png" })).statusCode).toBe(403);
            expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);
        } finally {
            valSpy.mockRestore();
        }

        const missingId = new mongoose.Types.ObjectId().toString();
        expect((await request(app).put(`/api/courses/${missingId}`).set("Authorization", `Bearer ${inst1Token}`).send({ title: "X" })).statusCode).toBe(404);
        expect((await request(app).put(`/api/courses/${course._id}`).set("Authorization", `Bearer ${inst1Token}`).send({ title: "X" })).statusCode).toBe(403);

        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const courseSpy = jest.spyOn(Course, "findById").mockReturnValueOnce({ select: jest.fn().mockRejectedValueOnce(new Error("db fail")) });
        const assetSpy = jest.spyOn(FileAsset, "findById").mockRejectedValueOnce(new Error("db fail"));
        try {
            expect((await request(app).post("/api/files/session").set("Authorization", `Bearer ${inst2Token}`).send({ courseId: course._id.toString() })).statusCode).toBe(500);
            expect((await request(app).delete(`/api/files/${missingId}`).set("Authorization", `Bearer ${inst2Token}`)).statusCode).toBe(500);
        } finally {
            assetSpy.mockRestore();
            courseSpy.mockRestore();
            errSpy.mockRestore();
        }
    });

    it("records reaper orphan-stat EACCES and interval cycle error logs", async () => {
        await storageService.ensureUploadDirs();
        await fs.writeFile(path.join(storageService.getFilesDir(), "stat-err.pdf"), PDF_BYTES);
        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const statSpy = jest.spyOn(storageService, "statFile").mockRejectedValueOnce(Object.assign(new Error("EACCES"), { code: "EACCES" }));
        try {
            expect(await mediaReaperService.runReaperCycle()).toMatchObject({ skipped: false, orphanSwept: 0, failures: 1 });
        } finally {
            statSpy.mockRestore();
        }

        let capturedCb;
        const intervalSpy = jest.spyOn(global, "setInterval").mockImplementationOnce((cb) => { capturedCb = cb; return { unref: jest.fn() }; });
        const clearSpy = jest.spyOn(global, "clearInterval").mockImplementationOnce(() => {});
        const lockSpy = jest.spyOn(GovernanceLock, "findOneAndUpdate").mockRejectedValueOnce(new Error("interval lock boom"));
        try {
            mediaReaperService.startMediaReaper();
            await capturedCb();
            await new Promise((resolve) => setImmediate(resolve));
            expect(errSpy).toHaveBeenCalledWith("Media reaper cycle failed", expect.objectContaining({ error: "interval lock boom" }));
            mediaReaperService.stopMediaReaper();
        } finally {
            lockSpy.mockRestore();
            clearSpy.mockRestore();
            intervalSpy.mockRestore();
            errSpy.mockRestore();
        }
    });

    it("rechecks suspended uploader, preserves files on ambiguous commit, allows embedded .. names, and counts failed reaper retries", async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Commit Guard", description: "d", instructor: inst._id });
        const origValidate = fileValidationService.validateUploadedFile;
        const valSpy = jest.spyOn(fileValidationService, "validateUploadedFile").mockImplementationOnce(async (args) => {
            const out = await origValidate(args);
            await User.updateOne({ _id: inst._id }, { $set: { isActive: false } });
            return out;
        });
        try {
            expect((await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: PNG_BYTES, filename: "susp.png" })).statusCode).toBe(403);
            expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);
        } finally {
            valSpy.mockRestore();
        }

        await User.updateOne({ _id: inst._id }, { $set: { isActive: true } });
        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const createSpy = jest.spyOn(FileAsset, "create").mockImplementationOnce(async (doc) => {
            await new FileAsset(doc).save({ session: null });
            throw new Error("Commit outcome unknown");
        });
        try {
            expect((await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: PNG_BYTES, filename: "ambig.png" })).statusCode).toBe(500);
            expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(1);
        } finally {
            createSpy.mockRestore();
        }

        const twoHoursAgo = new Date(Date.now() - 2 * 3600_000);
        const dotDotPath = storageService.resolveSafeFilePath("notes..bak.pdf");
        await fs.writeFile(dotDotPath, PDF_BYTES);
        await fs.utimes(dotDotPath, twoHoursAgo, twoHoursAgo);
        await PendingDeletion.create({ fileAssetId: null, storageKey: "locked.mp4", status: "pending", attempts: 0, nextRetryAt: new Date(Date.now() - 1000) });
        const unlinkSpy = jest.spyOn(storageService, "safeUnlink").mockRejectedValueOnce(new Error("EPERM"));
        try {
            expect(await mediaReaperService.runReaperCycle()).toMatchObject({ skipped: false, orphanSwept: 1, pendingRetried: 0, failures: 1 });
        } finally {
            unlinkSpy.mockRestore();
            errSpy.mockRestore();
        }
    });
});

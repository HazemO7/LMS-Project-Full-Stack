const fs = require("fs/promises");
const path = require("path");
const http = require("http");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const {
    PNG_BYTES,
    JPEG_BYTES,
    WEBP_BYTES,
    PDF_BYTES,
    MP4_BYTES,
    createUserWithToken,
    extractCookiePair,
    createSessionCookie,
    uploadFileForCourse,
    setupVisibilityCourseFixture,
    setupRangeMediaFixture,
    registerMediaTestLifecycle,
} = require("./helpers/phase2bTestHelpers");
const app = require("../../app");
const Course = require("../models/Course");
const Module = require("../models/Module");
const Lesson = require("../models/Lesson");
const Enrollment = require("../models/Enrollment");
const PlatformSettings = require("../models/PlatformSettings");
const FileAsset = require("../models/FileAsset");
const storageService = require("../services/storageService");
const uploadPrecheckMiddleware = require("../middleware/uploadPrecheckMiddleware");
const logger = require("../utils/logger");

const { getTempUploadRoot } = registerMediaTestLifecycle();

describe("PR #2b: Upload Precheck, Magic-Byte Validation & Cleanup", () => {
    it("creates missing UPLOAD_ROOT dirs before statfs and rejects < 256 MB free disk with 503", async () => {
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Upload Course", description: "Desc", instructor: inst._id });

        const freshRoot = path.join(getTempUploadRoot(), "nested-fresh");
        process.env.UPLOAD_ROOT = freshRoot;
        const okRes = await uploadFileForCourse({
            token,
            courseId: course._id,
            buffer: PNG_BYTES,
            filename: "cover.png",
        });
        expect(okRes.statusCode).toBe(201);
        expect(okRes.body.data.storageKey).toBeUndefined();
        expect(okRes.body.data).toMatchObject({
            kind: "image",
            mimeType: "image/png",
            visibility: "enrolled",
            status: "pending",
        });

        const freeSpy = jest.spyOn(storageService, "getFreeBytes").mockResolvedValueOnce(100 * 1024 * 1024);
        try {
            const lowDiskRes = await uploadFileForCourse({
                token,
                courseId: course._id,
                buffer: PNG_BYTES,
                filename: "lowdisk.png",
            });
            expect(lowDiskRes.statusCode).toBe(503);
        } finally {
            freeSpy.mockRestore();
        }
    });

    it("enforces per-kind PlatformSettings size limits (413) and cleans up .tmp", async () => {
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Limit Course", description: "Desc", instructor: inst._id });
        await PlatformSettings.create({
            singletonKey: "default",
            maxVideoSizeMB: 10,
            maxDocumentSizeMB: 1,
            maxImageSizeMB: 1,
        });

        const oversizedPng = Buffer.concat([PNG_BYTES, Buffer.alloc(1024 * 1024 + 64, 0x01)]);
        const res = await uploadFileForCourse({
            token,
            courseId: course._id,
            buffer: oversizedPng,
            filename: "huge.png",
        });
        expect(res.statusCode).toBe(413);
        expect(await storageService.listDirEntries(storageService.getTmpDir())).toHaveLength(0);
        expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);
    });

    it("rejects 0-byte, spoofed MIME, BOM-SVG, m4a, heic, PK (DOCM/XLSM), and ext-mismatch uploads with 415 and cleans .tmp", async () => {
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Security Course", description: "Desc", instructor: inst._id });

        const payloads = [
            { name: "empty.pdf", buf: Buffer.alloc(0) },
            { name: "xss.png", buf: Buffer.from("\uFEFF  <svg onload=alert(1)></svg>", "utf8") },
            { name: "xml.pdf", buf: Buffer.from("<?xml version='1.0'?><svg/>", "utf8") },
            { name: "macro.pdf", buf: Buffer.from("PK\x03\x04macro-payload") },
            { name: "audio.mp4", buf: Buffer.concat([Buffer.from([0, 0, 0, 16]), Buffer.from("ftypM4A "), Buffer.alloc(8)]) },
            { name: "photo.mp4", buf: Buffer.concat([Buffer.from([0, 0, 0, 16]), Buffer.from("ftypheic"), Buffer.alloc(8)]) },
            { name: "mismatch.jpg", buf: PNG_BYTES },
        ];

        for (const item of payloads) {
            const res = await uploadFileForCourse({
                token,
                courseId: course._id,
                buffer: item.buf,
                filename: item.name,
            });
            expect(res.statusCode).toBe(415);
        }

        expect(await storageService.listDirEntries(storageService.getTmpDir())).toHaveLength(0);
        expect(await FileAsset.countDocuments({})).toBe(0);
    });

    it("cleans up promoted file on FileAsset.create DB error and maps ENOSPC to 503", async () => {
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Error Cleanup", description: "Desc", instructor: inst._id });

        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const createSpy = jest.spyOn(FileAsset, "create").mockRejectedValueOnce(new Error("DB insert boom"));
        try {
            const dbFailRes = await uploadFileForCourse({
                token,
                courseId: course._id,
                buffer: JPEG_BYTES,
                filename: "cover.jpeg",
            });
            expect(dbFailRes.statusCode).toBe(500);
            expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);
            expect(await storageService.listDirEntries(storageService.getTmpDir())).toHaveLength(0);
        } finally {
            createSpy.mockRestore();
            errSpy.mockRestore();
        }

        const promoteSpy = jest.spyOn(storageService, "promoteTempFile").mockRejectedValueOnce(
            Object.assign(new Error("No space left on device"), { code: "ENOSPC" })
        );
        try {
            const enospcRes = await uploadFileForCourse({
                token,
                courseId: course._id,
                buffer: WEBP_BYTES,
                filename: "cover.webp",
            });
            expect(enospcRes.statusCode).toBe(503);
            expect(await storageService.listDirEntries(storageService.getTmpDir())).toHaveLength(0);
        } finally {
            promoteSpy.mockRestore();
        }
    });

    it("rejects extra multipart text fields with 400 and unlinks req.uploadTmpPath when client aborts mid-stream", async () => {
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Abort Course", description: "Desc", instructor: inst._id });

        const extraFieldRes = await request(app)
            .post(`/api/files/upload?courseId=${course._id}`)
            .set("Authorization", `Bearer ${token}`)
            .field("extraText", "unexpected")
            .attach("file", PNG_BYTES, { filename: "extra.png" });
        expect(extraFieldRes.statusCode).toBe(400);

        const waitUntil = async (fn, timeoutMs = 2000) => {
            const deadline = Date.now() + timeoutMs;
            while (Date.now() < deadline) {
                const value = await fn();
                if (value) return value;
                await new Promise((resolve) => setTimeout(resolve, 20));
            }
            return null;
        };

        const server = app.listen(0);
        let clientReq = null;
        try {
            const { port } = server.address();
            const boundary = "----AbortBoundary123";
            const header = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="abort.mp4"\r\nContent-Type: video/mp4\r\n\r\n`;
            const partialBody = Buffer.concat([Buffer.from(header), MP4_BYTES]);

            clientReq = http.request({
                host: "127.0.0.1",
                port,
                path: `/api/files/upload?courseId=${course._id}`,
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": `multipart/form-data; boundary=${boundary}`,
                    "Content-Length": partialBody.length + 512,
                },
            });
            const reqClosed = new Promise((resolve) => clientReq.on("error", resolve));
            clientReq.write(partialBody);

            const createdTmp = await waitUntil(async () => {
                const entries = await storageService.listDirEntries(storageService.getTmpDir());
                return entries.find((entry) => entry.isFile())?.name || null;
            });
            expect(createdTmp).toBeTruthy();

            clientReq.destroy();
            await reqClosed;

            const removed = await waitUntil(async () => {
                const entries = await storageService.listDirEntries(storageService.getTmpDir());
                return !entries.some((entry) => entry.name === createdTmp);
            });
            expect(removed).toBe(true);
            expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);
        } finally {
            if (clientReq && !clientReq.destroyed) clientReq.destroy();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it("rejects invalid/missing/unauthorized courseId, oversized Content-Length, empty uploads, and precheck errors", async () => {
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const { token: otherInstToken } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Precheck Course", description: "Desc", instructor: inst._id });
        const fakeId = new mongoose.Types.ObjectId().toString();

        expect((await request(app).post("/api/files/upload?courseId=bad-id").set("Authorization", `Bearer ${token}`)).statusCode).toBe(400);
        expect((await request(app).post(`/api/files/upload?courseId=${fakeId}`).set("Authorization", `Bearer ${token}`)).statusCode).toBe(404);
        expect((await request(app).post(`/api/files/upload?courseId=${course._id}`).set("Authorization", `Bearer ${otherInstToken}`)).statusCode).toBe(403);
        expect((await request(app).post(`/api/files/upload?courseId=${course._id}`).set("Authorization", `Bearer ${token}`)).statusCode).toBe(400);
        expect((await request(app).post(`/api/files/upload?courseId=${course._id}`).set("Authorization", `Bearer ${token}`).attach("file", PNG_BYTES, { filename: "p.png" }).field("extra", "1")).statusCode).toBe(400);

        const mkRes = () => ({ statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
        const ceilingRes = mkRes();
        await uploadPrecheckMiddleware(
            { query: { courseId: course._id.toString() }, user: { _id: inst._id, role: "instructor" }, headers: { "content-length": String(500 * 1024 * 1024) } },
            ceilingRes,
            jest.fn()
        );
        expect(ceilingRes.statusCode).toBe(413);

        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const freeSpy = jest.spyOn(storageService, "getFreeBytes").mockRejectedValueOnce(new Error("statfs boom"));
        try {
            const precheckFail = await uploadFileForCourse({ token, courseId: course._id, buffer: PNG_BYTES, filename: "err.png" });
            expect(precheckFail.statusCode).toBe(500);
        } finally {
            freeSpy.mockRestore();
            errSpy.mockRestore();
        }
    });
});

describe("PR #2b: Media Sessions, Authorization, Visibility & Ownership Transfers", () => {
    it("enforces purpose isolation, account-switch grant reset, and 9th-course earliest-expiry eviction", async () => {
        const { user: student1, token: s1Token } = await createUserWithToken({ email: "s1@example.com", role: "student" });
        const { user: student2, token: s2Token } = await createUserWithToken({ email: "s2@example.com", role: "student" });
        const { user: inst, token: instToken } = await createUserWithToken({ email: "inst@example.com", role: "instructor" });

        const courses = [];
        const files = [];
        for (let i = 0; i < 9; i += 1) {
            const c = await Course.create({ title: `Course ${i}`, description: "d", instructor: inst._id, status: "published" });
            await Enrollment.create({ user: student1._id, course: c._id });
            const upRes = await uploadFileForCourse({
                token: instToken,
                courseId: c._id,
                buffer: PDF_BYTES,
                filename: `deck-${i}.pdf`,
            });
            const f = await FileAsset.findByIdAndUpdate(upRes.body.data._id, { status: "attached" }, { returnDocument: "after" });
            courses.push(c);
            files.push(f);
        }

        let cookie = null;
        for (let i = 0; i < 9; i += 1) {
            const reqBuilder = request(app)
                .post("/api/files/session")
                .set("Authorization", `Bearer ${s1Token}`)
                .send({ courseId: courses[i]._id.toString() });
            if (cookie) reqBuilder.set("Cookie", cookie);
            const sessRes = await reqBuilder;
            expect(sessRes.statusCode).toBe(200);
            cookie = extractCookiePair(sessRes);
            expect(cookie).toBeTruthy();
        }

        const rawMediaJwt = cookie.replace(/^lms_media=/, "");
        expect((await request(app).get("/api/users/me").set("Authorization", `Bearer ${rawMediaJwt}`)).statusCode).toBe(401);
        expect((await request(app).get(`/api/files/${files[8]._id}`).set("Cookie", `lms_media=${s1Token}`)).statusCode).toBe(401);

        expect((await request(app).get(`/api/files/${files[0]._id}`).set("Cookie", cookie)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${files[1]._id}`).set("Cookie", cookie)).statusCode).toBe(200);
        expect((await request(app).get(`/api/files/${files[8]._id}`).set("Cookie", cookie)).statusCode).toBe(200);

        await Enrollment.create({ user: student2._id, course: courses[0]._id });
        await Enrollment.create({ user: student2._id, course: courses[8]._id });
        const switchRes = await request(app)
            .post("/api/files/session")
            .set("Authorization", `Bearer ${s2Token}`)
            .set("Cookie", cookie)
            .send({ courseId: courses[0]._id.toString() });
        expect(switchRes.statusCode).toBe(200);
        const s2Cookie = extractCookiePair(switchRes);
        expect((await request(app).get(`/api/files/${files[0]._id}`).set("Cookie", s2Cookie)).statusCode).toBe(200);
        expect((await request(app).get(`/api/files/${files[8]._id}`).set("Cookie", s2Cookie)).statusCode).toBe(403);
    });

    it("enforces pending isolation and serves attached published thumbnails publicly", async () => {
        const fx = await setupVisibilityCourseFixture();
        const stuSess = await createSessionCookie(fx.stuAuth.token, fx.course._id);
        const inst1Sess = await createSessionCookie(fx.inst1Auth.token, fx.course._id);
        const admSess = await createSessionCookie(fx.adminAuth.token, fx.course._id);

        expect((await request(app).get(`/api/files/${fx.pendingThumbId}`)).statusCode).toBe(401);
        expect((await request(app).get(`/api/files/${fx.pendingThumbId}`).set("Cookie", stuSess)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${fx.pendingThumbId}`).set("Cookie", inst1Sess)).statusCode).toBe(200);
        expect((await request(app).get(`/api/files/${fx.pendingThumbId}`).set("Cookie", admSess)).statusCode).toBe(200);

        const putCourse = await request(app)
            .put(`/api/courses/${fx.course._id}`)
            .set("Authorization", `Bearer ${fx.inst1Auth.token}`)
            .send({ thumbnail: fx.pendingThumbId });
        expect(putCourse.statusCode).toBe(200);
        expect(putCourse.body.data.thumbnail).toMatchObject({ _id: fx.pendingThumbId, visibility: "public", kind: "image" });
        expect(putCourse.body.data.thumbnail.storageKey).toBeUndefined();

        const putLesson = await request(app)
            .put(`/api/lessons/${fx.les._id}`)
            .set("Authorization", `Bearer ${fx.inst1Auth.token}`)
            .send({ videoSourceType: "uploaded_video", videoFile: fx.videoId });
        expect(putLesson.statusCode).toBe(200);
        expect(putLesson.body.videoFile._id).toBe(fx.videoId);
        expect(putLesson.body.videoFile.storageKey).toBeUndefined();

        const publicThumbRes = await request(app).get(`/api/files/${fx.pendingThumbId}`);
        expect(publicThumbRes.statusCode).toBe(200);
        expect(publicThumbRes.headers["cache-control"]).toBe("public, max-age=300");
    });

    it("blocks draft/archived courses everywhere, scopes includeManageable, and revokes transferred instructor access", async () => {
        const fx = await setupVisibilityCourseFixture();
        await request(app).put(`/api/courses/${fx.course._id}`).set("Authorization", `Bearer ${fx.inst1Auth.token}`).send({ thumbnail: fx.pendingThumbId });
        await request(app).put(`/api/lessons/${fx.les._id}`).set("Authorization", `Bearer ${fx.inst1Auth.token}`).send({ videoSourceType: "uploaded_video", videoFile: fx.videoId });
        const stuSess = await createSessionCookie(fx.stuAuth.token, fx.course._id);
        const inst1Sess = await createSessionCookie(fx.inst1Auth.token, fx.course._id);
        const admSess = await createSessionCookie(fx.adminAuth.token, fx.course._id);

        expect((await request(app).put(`/api/courses/${fx.course._id}`).set("Authorization", `Bearer ${fx.inst1Auth.token}`).send({ status: "draft" })).statusCode).toBe(200);
        expect((await request(app).get(`/api/files/${fx.pendingThumbId}`)).statusCode).toBe(401);
        expect((await request(app).get(`/api/files/${fx.pendingThumbId}`).set("Cookie", stuSess)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${fx.videoId}`).set("Cookie", stuSess)).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${fx.course._id}`).set("Authorization", `Bearer ${fx.stuAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${fx.course._id}`).set("Authorization", `Bearer ${fx.inst2Auth.token}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${fx.course._id}/full`).set("Authorization", `Bearer ${fx.stuAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${fx.course._id}/progress`).set("Authorization", `Bearer ${fx.stuAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).post(`/api/lessons/${fx.les._id}/complete`).set("Authorization", `Bearer ${fx.stuAuth.token}`).send({ courseId: fx.course._id })).statusCode).toBe(403);
        expect((await request(app).get(`/api/modules/${fx.mod._id}`).set("Authorization", `Bearer ${fx.stuAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/lessons/${fx.les._id}`).set("Authorization", `Bearer ${fx.stuAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).post(`/api/courses/${fx.course._id}/enroll`).set("Authorization", `Bearer ${fx.nonEnrolledAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).get("/api/my-courses").set("Authorization", `Bearer ${fx.stuAuth.token}`)).body.data).toHaveLength(0);

        expect((await request(app).get("/api/courses")).body.data).toHaveLength(0);
        expect((await request(app).get("/api/courses?includeManageable=true").set("Authorization", `Bearer ${fx.inst2Auth.token}`)).body.data).toHaveLength(0);
        expect((await request(app).get("/api/courses?includeManageable=true").set("Authorization", `Bearer ${fx.inst1Auth.token}`)).body.data).toHaveLength(1);
        expect((await request(app).get("/api/courses?includeManageable=true").set("Authorization", `Bearer ${fx.adminAuth.token}`)).body.data).toHaveLength(1);

        expect((await request(app).patch(`/api/admin/courses/${fx.course._id}/transfer`).set("Authorization", `Bearer ${fx.adminAuth.token}`).send({ newInstructorId: fx.inst2Auth.user._id.toString() })).statusCode).toBe(200);
        expect((await request(app).get(`/api/files/${fx.videoId}`).set("Cookie", inst1Sess)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${fx.videoId}`).set("Cookie", admSess)).statusCode).toBe(200);
        const newOwnerResave = await request(app).put(`/api/courses/${fx.course._id}`).set("Authorization", `Bearer ${fx.inst2Auth.token}`).send({ title: "Transferred Title", thumbnail: fx.pendingThumbId });
        expect(newOwnerResave.statusCode).toBe(200);
        expect(newOwnerResave.body.data.thumbnail._id).toBe(fx.pendingThumbId);
    });

    it("returns 400/403/404/500 for invalid media sessions, missing/tampered files, unknown token role, and missing deletes", async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const { token: otherInstToken } = await createUserWithToken({ role: "instructor" });
        const { user: stu, token: stuToken } = await createUserWithToken({ role: "student" });
        const course = await Course.create({ title: "Sess Course", description: "d", instructor: inst._id, status: "published" });
        const draftCourse = await Course.create({ title: "Draft Sess", description: "d", instructor: inst._id, status: "draft" });
        await Enrollment.create({ user: stu._id, course: draftCourse._id });
        const missingId = new mongoose.Types.ObjectId().toString();

        expect((await request(app).post("/api/files/session").set("Authorization", `Bearer ${instToken}`).send({ courseId: "bad" })).statusCode).toBe(400);
        expect((await request(app).post("/api/files/session").set("Authorization", `Bearer ${instToken}`).send({ courseId: missingId })).statusCode).toBe(404);
        expect((await request(app).post("/api/files/session").set("Authorization", `Bearer ${stuToken}`).send({ courseId: course._id })).statusCode).toBe(403);
        expect((await request(app).post("/api/files/session").set("Authorization", `Bearer ${otherInstToken}`).send({ courseId: course._id })).statusCode).toBe(403);
        expect((await request(app).post("/api/files/session").set("Authorization", `Bearer ${stuToken}`).send({ courseId: draftCourse._id })).statusCode).toBe(403);

        expect((await request(app).get("/api/files/bad-id")).statusCode).toBe(400);
        expect((await request(app).get(`/api/files/${missingId}`)).statusCode).toBe(404);

        const asset = await FileAsset.create({
            course: course._id, uploadedBy: inst._id, status: "attached", visibility: "enrolled",
            kind: "image", originalName: "bad.png", storageKey: "../escape.png", mimeType: "image/png", size: 10,
        });
        const guestMedia = jwt.sign(
            { userId: stu._id.toString(), role: "guest", purpose: "media", grants: [{ courseId: course._id.toString(), exp: Math.floor(Date.now() / 1000) + 300 }] },
            process.env.JWT_SECRET,
            { algorithm: "HS256", expiresIn: 300 }
        );
        expect((await request(app).get(`/api/files/${asset._id}`).set("Cookie", `lms_media=${guestMedia}`)).statusCode).toBe(403);

        const admSess = await createSessionCookie((await createUserWithToken({ role: "admin" })).token, course._id);
        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        try {
            expect((await request(app).get(`/api/files/${asset._id}`).set("Cookie", admSess)).statusCode).toBe(500);
        } finally {
            errSpy.mockRestore();
        }
        expect((await request(app).delete("/api/files/bad-id").set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(400);
        expect((await request(app).delete(`/api/files/${missingId}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(404);
    });

    it("blocks unenrolled students and missing courses on progress endpoints", async () => {
        const { user: inst } = await createUserWithToken({ role: "instructor" });
        const { token: stuToken } = await createUserWithToken({ role: "student" });
        const course = await Course.create({ title: "Pub Progress", description: "d", instructor: inst._id, status: "published" });
        const mod = await Module.create({ title: "M", description: "d", content: "c", course: course._id });
        const les = await Lesson.create({ title: "L", description: "d", content: "c", module: mod._id });
        const missingId = new mongoose.Types.ObjectId().toString();

        expect((await request(app).post(`/api/lessons/${les._id}/complete`).set("Authorization", `Bearer ${stuToken}`).send({ courseId: missingId })).statusCode).toBe(404);
        expect((await request(app).post(`/api/lessons/${les._id}/complete`).set("Authorization", `Bearer ${stuToken}`).send({ courseId: course._id })).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${course._id}/progress`).set("Authorization", `Bearer ${stuToken}`)).statusCode).toBe(403);
    });
});

describe("PR #2b: HTTP 206 Range Streaming, Isolation Headers & Error Mapping", () => {
    it("handles 200, 206, BYTES= case, clamped suffix, huge end, unknown units, and 416 range validation", async () => {
        const { inst, course, vidId, stuSess } = await setupRangeMediaFixture();
        const vidLen = MP4_BYTES.length;

        const fullRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess);
        expect(fullRes.statusCode).toBe(200);
        expect(fullRes.headers["cache-control"]).toBe("private, no-store");
        expect(fullRes.headers["x-content-type-options"]).toBe("nosniff");
        expect(fullRes.headers["accept-ranges"]).toBe("bytes");

        for (const [hdr, expected] of [
            ["bytes=0-9", `bytes 0-9/${vidLen}`],
            ["BYTES=0-9", `bytes 0-9/${vidLen}`],
            ["bytes=-500", `bytes 0-${vidLen - 1}/${vidLen}`],
            ["bytes=-9007199254740992", `bytes 0-${vidLen - 1}/${vidLen}`],
            ["bytes=5-9007199254740992", `bytes 5-${vidLen - 1}/${vidLen}`],
        ]) {
            const res = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", hdr);
            expect(res.statusCode).toBe(206);
            expect(res.headers["content-range"]).toBe(expected);
        }

        expect((await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "items=0-5")).statusCode).toBe(200);
        expect((await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "example.v1=0-5")).statusCode).toBe(200);

        for (const badRange of ["", "bytes", "bytes=0-1, 2-3", "bytes=abc", "bytes=-0", "bytes=5-2", "bytes=999-"]) {
            const badRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", badRange);
            expect(badRes.statusCode).toBe(416);
            expect(badRes.headers["content-range"]).toBe(`bytes */${vidLen}`);
            expect(badRes.headers["cache-control"]).toBe("private, no-store");
        }

        await fs.writeFile(path.join(storageService.getFilesDir(), "zero-empty.mp4"), Buffer.alloc(0));
        const zeroAsset = await FileAsset.create({
            course: course._id, uploadedBy: inst._id, status: "attached", visibility: "enrolled",
            kind: "video", originalName: "zero.mp4", storageKey: "zero-empty.mp4", mimeType: "video/mp4", size: 0,
        });
        const zeroRes = await request(app).get(`/api/files/${zeroAsset._id}`).set("Cookie", stuSess).set("Range", "bytes=0-0");
        expect(zeroRes.statusCode).toBe(416);
        expect(zeroRes.headers["content-range"]).toBe("bytes */0");
    });

    it("serves inline PDF with strict CSP and Arabic ?download=1 with RFC 5987 Content-Disposition", async () => {
        const { pdfId, stuSess } = await setupRangeMediaFixture();

        const inlinePdf = await request(app).get(`/api/files/${pdfId}`).set("Cookie", stuSess);
        expect(inlinePdf.statusCode).toBe(200);
        expect(inlinePdf.headers["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'self'; object-src 'self'");
        expect(inlinePdf.headers["content-disposition"]).toBe("inline");

        const dlPdf = await request(app).get(`/api/files/${pdfId}?download=1`).set("Cookie", stuSess);
        expect(dlPdf.statusCode).toBe(200);
        expect(dlPdf.headers["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'self'; object-src 'self'");
        expect(dlPdf.headers["content-disposition"]).toContain('attachment; filename="download.pdf"');
        expect(dlPdf.headers["content-disposition"]).toContain(`filename*=UTF-8''${encodeURIComponent("محاضرة_الأولى.pdf")}`);
    });

    it("handles ECONNABORTED, post-header stream errors, fallback 416 Cache-Control, and path-safe 500 errors", async () => {
        const tempUploadRoot = getTempUploadRoot();
        const { vidId, stuSess } = await setupRangeMediaFixture();
        const vidLen = MP4_BYTES.length;
        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        let abortCbFinished = false;
        let resolveAbort;
        const abortDone = new Promise((resolve) => { resolveAbort = resolve; });
        const sendFileSpy = jest.spyOn(app.response, "sendFile")
            .mockImplementationOnce((_p, _o, cb) => {
                cb(Object.assign(new Error("aborted"), { code: "ECONNABORTED" }));
                abortCbFinished = true;
                resolveAbort();
            })
            .mockImplementationOnce(function (_p, _o, cb) {
                this.status(200);
                this.write(Buffer.from("partial"));
                cb(Object.assign(new Error("disk read failed"), { code: "EIO" }));
            })
            .mockImplementationOnce((_p, _o, cb) => cb(Object.assign(new Error("Range error"), { statusCode: 416 })))
            .mockImplementationOnce((_p, _o, cb) => cb(Object.assign(new Error(`EACCES ${tempUploadRoot}`), { code: "EACCES" })));
        try {
            let abortErr = null;
            await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).timeout({ response: 150 }).catch((err) => { abortErr = err; });
            await abortDone;
            expect(abortCbFinished).toBe(true);
            expect(abortErr).toBeTruthy();
            expect(abortErr.status).toBeUndefined();
            expect(errSpy).not.toHaveBeenCalled();

            let postHeaderErr = null;
            await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).catch((err) => { postHeaderErr = err; });
            expect(postHeaderErr).toBeTruthy();
            expect(errSpy).toHaveBeenCalledWith("Post-header file stream error", expect.objectContaining({ code: "EIO" }));

            const fallback416Res = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess);
            expect(fallback416Res.statusCode).toBe(416);
            expect(fallback416Res.headers["cache-control"]).toBe("private, no-store");
            expect(fallback416Res.headers["content-range"]).toBe(`bytes */${vidLen}`);
            const fsErrRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess);
            expect(fsErrRes.statusCode).toBe(500);
            expect(JSON.stringify(fsErrRes.body)).not.toContain(tempUploadRoot);
        } finally {
            sendFileSpy.mockRestore();
            errSpy.mockRestore();
        }
    });
});

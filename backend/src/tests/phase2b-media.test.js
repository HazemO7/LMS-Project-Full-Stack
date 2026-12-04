process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key";

const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const http = require("http");
const request = require("supertest");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const app = require("../../app");
const User = require("../models/User");
const Course = require("../models/Course");
const Module = require("../models/Module");
const Lesson = require("../models/Lesson");
const Enrollment = require("../models/Enrollment");
const Progress = require("../models/Progress");
const PlatformSettings = require("../models/PlatformSettings");
const FileAsset = require("../models/FileAsset");
const PendingDeletion = require("../models/PendingDeletion");
const GovernanceLock = require("../models/GovernanceLock");
const storageService = require("../services/storageService");
const mediaReaperService = require("../services/mediaReaperService");
const { unlinkAndClearPending } = require("../services/mediaCleanupService");
const uploadPrecheckMiddleware = require("../middleware/uploadPrecheckMiddleware");
const fileValidationService = require("../services/fileValidationService");
const mediaTokenService = require("../services/mediaTokenService");
const { buildContentDisposition } = require("../utils/rangePrevalidation");
const logger = require("../utils/logger");

let mongoServer;
let tempUploadRoot;
const originalUploadRoot = process.env.UPLOAD_ROOT;

const PNG_BYTES = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const WEBP_BYTES = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x10, 0, 0, 0]), Buffer.from("WEBP"), Buffer.from("VP8 ")]);
const PDF_BYTES = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");
const MP4_BYTES = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from("ftypisom"),
    Buffer.from([0x00, 0x00, 0x02, 0x00]),
    Buffer.from("isomiso2mp41"),
]);

const createUserWithToken = async (overrides = {}) => {
    const hashedPassword = await bcrypt.hash(overrides.password || "Password123!", 10);
    const user = await User.create({
        name: overrides.name || "Test User",
        email: overrides.email || `user-${Date.now()}-${Math.random()}@example.com`,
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

const extractCookiePair = (res) => {
    const cookies = res.headers["set-cookie"] || [];
    const mediaCookie = cookies.find((c) => c.startsWith("lms_media="));
    return mediaCookie ? mediaCookie.split(";")[0] : null;
};

const uploadFileForCourse = ({ token, courseId, buffer, filename, contentType = "application/octet-stream" }) =>
    request(app)
        .post(`/api/files/upload?courseId=${courseId}`)
        .set("Authorization", `Bearer ${token}`)
        .attach("file", buffer, { filename, contentType });

const cleanUploadDir = async () => {
    if (!tempUploadRoot) return;
    await fs.rm(tempUploadRoot, { recursive: true, force: true });
};

const createSessionCookie = async (token, courseId) =>
    extractCookiePair(
        await request(app).post("/api/files/session").set("Authorization", `Bearer ${token}`).send({ courseId })
    );

const setupVisibilityCourseFixture = async () => {
    const adminAuth = await createUserWithToken({ email: "adm@example.com", role: "super_admin" });
    const inst1Auth = await createUserWithToken({ email: "i1@example.com", role: "instructor" });
    const inst2Auth = await createUserWithToken({ email: "i2@example.com", role: "instructor" });
    const stuAuth = await createUserWithToken({ email: "stu@example.com", role: "student" });
    const nonEnrolledAuth = await createUserWithToken({ email: "ne@example.com", role: "student" });

    const course = await Course.create({ title: "Main Course", description: "d", instructor: inst1Auth.user._id, status: "published" });
    const mod = await Module.create({ title: "Mod", description: "d", content: "c", course: course._id });
    const les = await Lesson.create({ title: "Les", description: "d", content: "c", module: mod._id });
    await Module.updateOne({ _id: mod._id }, { $set: { lesson: [les._id] } });
    await Course.updateOne({ _id: course._id }, { $set: { modules: [mod._id] } });
    await Enrollment.create({ user: stuAuth.user._id, course: course._id });

    const thumbUp = await uploadFileForCourse({ token: inst1Auth.token, courseId: course._id, buffer: PNG_BYTES, filename: "cover.png" });
    const videoUp = await uploadFileForCourse({ token: inst1Auth.token, courseId: course._id, buffer: MP4_BYTES, filename: "clip.mp4" });
    return {
        adminAuth,
        inst1Auth,
        inst2Auth,
        stuAuth,
        nonEnrolledAuth,
        course,
        mod,
        les,
        pendingThumbId: thumbUp.body.data._id,
        videoId: videoUp.body.data._id,
    };
};

const setupRangeMediaFixture = async () => {
    const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
    const { user: stu, token: stuToken } = await createUserWithToken({ role: "student" });
    const course = await Course.create({ title: "Range Course", description: "d", instructor: inst._id, status: "published" });
    await Enrollment.create({ user: stu._id, course: course._id });

    const upVideo = await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: MP4_BYTES, filename: "video.mp4" });
    const upPdf = await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: PDF_BYTES, filename: "محاضرة_الأولى.pdf" });
    const vidId = upVideo.body.data._id;
    const pdfId = upPdf.body.data._id;
    await FileAsset.updateMany({ _id: { $in: [vidId, pdfId] } }, { status: "attached" });
    const stuSess = await createSessionCookie(stuToken, course._id);
    return { inst, course, vidId, pdfId, stuSess };
};

const createBackdatedFileAsset = async ({ courseId, uploadedBy, status, visibility, key, name, time }) => {
    const asset = await FileAsset.create({
        course: courseId,
        uploadedBy,
        status,
        visibility,
        kind: "image",
        originalName: name,
        storageKey: key,
        mimeType: "image/png",
        size: PNG_BYTES.length,
    });
    await FileAsset.collection.updateOne({ _id: asset._id }, { $set: { createdAt: time } });
    return asset;
};

beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(mongoServer.getUri());
}, 60_000);

afterAll(async () => {
    mediaReaperService.stopMediaReaper();
    await cleanUploadDir();
    if (originalUploadRoot === undefined) {
        delete process.env.UPLOAD_ROOT;
    } else {
        process.env.UPLOAD_ROOT = originalUploadRoot;
    }
    await mongoose.disconnect();
    if (mongoServer) {
        await mongoServer.stop();
    }
});

beforeEach(async () => {
    await cleanUploadDir();
    tempUploadRoot = await fs.mkdtemp(path.join(os.tmpdir(), "lms-media-test-"));
    process.env.UPLOAD_ROOT = tempUploadRoot;

    await Promise.all([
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
    ]);
});

describe("PR #2b: Upload Precheck, Magic-Byte Validation & Cleanup", () => {
    it("creates missing UPLOAD_ROOT dirs before statfs and rejects < 256 MB free disk with 503", async () => {
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Upload Course", description: "Desc", instructor: inst._id });

        const freshRoot = path.join(tempUploadRoot, "nested-fresh");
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

        // Purpose isolation: media cookie token cannot access Bearer routes, and Bearer token cannot act as media cookie
        const rawMediaJwt = cookie.replace(/^lms_media=/, "");
        expect((await request(app).get("/api/users/me").set("Authorization", `Bearer ${rawMediaJwt}`)).statusCode).toBe(401);
        expect((await request(app).get(`/api/files/${files[8]._id}`).set("Cookie", `lms_media=${s1Token}`)).statusCode).toBe(401);

        // 1st course was evicted when 9th was added; 2nd..9th remain accessible
        expect((await request(app).get(`/api/files/${files[0]._id}`).set("Cookie", cookie)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${files[1]._id}`).set("Cookie", cookie)).statusCode).toBe(200);
        expect((await request(app).get(`/api/files/${files[8]._id}`).set("Cookie", cookie)).statusCode).toBe(200);

        // Account switch resets prior user's grants (even when student2 IS enrolled in courses[8])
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

        // Moving attached lesson into course-less module -> 409
        expect(
            (await request(app).put(`/api/modules/${orphanMod._id}`).set("Authorization", `Bearer ${adminToken}`).send({ lesson: [lessonId] })).statusCode
        ).toBe(409);

        // Admin moves lesson to m2 (course c2) -> FileAsset.course updates to c2
        expect(
            (await request(app).put(`/api/modules/${m2._id}`).set("Authorization", `Bearer ${adminToken}`).send({ lesson: [lessonId] })).statusCode
        ).toBe(200);
        expect(String((await FileAsset.findById(pdfId)).course)).toBe(String(c2._id));

        // Admin moves m2 back into c1 -> FileAsset.course updates to c1
        expect(
            (await request(app).put(`/api/courses/${c1._id}`).set("Authorization", `Bearer ${adminToken}`).send({ modules: [m1._id.toString(), m2._id.toString()] })).statusCode
        ).toBe(200);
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
        const duePath = path.join(storageService.getFilesDir(), dueKey);
        await fs.writeFile(duePath, PNG_BYTES);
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

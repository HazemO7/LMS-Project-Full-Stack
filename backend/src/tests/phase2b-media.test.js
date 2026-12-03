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
        try {
            const { port } = server.address();
            const boundary = "----AbortBoundary123";
            const header = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="abort.mp4"\r\nContent-Type: video/mp4\r\n\r\n`;
            const partialBody = Buffer.concat([Buffer.from(header), MP4_BYTES]);

            const req = http.request({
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
            const reqClosed = new Promise((resolve) => req.on("error", resolve));
            req.write(partialBody);

            const createdTmp = await waitUntil(async () => {
                const entries = await storageService.listDirEntries(storageService.getTmpDir());
                return entries.find((entry) => entry.isFile())?.name || null;
            });
            expect(createdTmp).toBeTruthy();

            req.destroy();
            await reqClosed;

            const removed = await waitUntil(async () => {
                const entries = await storageService.listDirEntries(storageService.getTmpDir());
                return !entries.some((entry) => entry.name === createdTmp);
            });
            expect(removed).toBe(true);
            expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);
        } finally {
            await new Promise((resolve) => server.close(resolve));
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

    it("enforces pending isolation, public published thumbnails, draft/archived blocking, and immediate transfer revocation", async () => {
        const { user: admin, token: adminToken } = await createUserWithToken({ email: "adm@example.com", role: "super_admin" });
        const { user: inst1, token: inst1Token } = await createUserWithToken({ email: "i1@example.com", role: "instructor" });
        const { user: inst2, token: inst2Token } = await createUserWithToken({ email: "i2@example.com", role: "instructor" });
        const { user: stu, token: stuToken } = await createUserWithToken({ email: "stu@example.com", role: "student" });
        const { token: nonEnrolledToken } = await createUserWithToken({ email: "ne@example.com", role: "student" });

        const course = await Course.create({ title: "Main Course", description: "d", instructor: inst1._id, status: "published" });
        const mod = await Module.create({ title: "Mod", description: "d", content: "c", course: course._id });
        const les = await Lesson.create({ title: "Les", description: "d", content: "c", module: mod._id });
        await Module.updateOne({ _id: mod._id }, { $set: { lesson: [les._id] } });
        await Course.updateOne({ _id: course._id }, { $set: { modules: [mod._id] } });
        await Enrollment.create({ user: stu._id, course: course._id });

        // Upload pending image + pending video
        const thumbUpload = await uploadFileForCourse({ token: inst1Token, courseId: course._id, buffer: PNG_BYTES, filename: "cover.png" });
        const videoUpload = await uploadFileForCourse({ token: inst1Token, courseId: course._id, buffer: MP4_BYTES, filename: "clip.mp4" });
        const pendingThumbId = thumbUpload.body.data._id;
        const videoId = videoUpload.body.data._id;

        // Pending isolation: student with session cookie & other instructor cannot view pending file; uploader & admin can
        const stuSess = extractCookiePair(
            await request(app).post("/api/files/session").set("Authorization", `Bearer ${stuToken}`).send({ courseId: course._id })
        );
        const inst1Sess = extractCookiePair(
            await request(app).post("/api/files/session").set("Authorization", `Bearer ${inst1Token}`).send({ courseId: course._id })
        );
        const admSess = extractCookiePair(
            await request(app).post("/api/files/session").set("Authorization", `Bearer ${adminToken}`).send({ courseId: course._id })
        );

        expect((await request(app).get(`/api/files/${pendingThumbId}`)).statusCode).toBe(401);
        expect((await request(app).get(`/api/files/${pendingThumbId}`).set("Cookie", stuSess)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${pendingThumbId}`).set("Cookie", inst1Sess)).statusCode).toBe(200);
        expect((await request(app).get(`/api/files/${pendingThumbId}`).set("Cookie", admSess)).statusCode).toBe(200);

        // Attach thumbnail & lesson video
        const putCourse = await request(app)
            .put(`/api/courses/${course._id}`)
            .set("Authorization", `Bearer ${inst1Token}`)
            .send({ thumbnail: pendingThumbId });
        expect(putCourse.statusCode).toBe(200);
        expect(putCourse.body.data.thumbnail).toMatchObject({
            _id: pendingThumbId,
            visibility: "public",
            kind: "image",
        });
        expect(putCourse.body.data.thumbnail.storageKey).toBeUndefined();

        const putLesson = await request(app)
            .put(`/api/lessons/${les._id}`)
            .set("Authorization", `Bearer ${inst1Token}`)
            .send({ videoSourceType: "uploaded_video", videoFile: videoId });
        expect(putLesson.statusCode).toBe(200);
        expect(putLesson.body.videoFile._id).toBe(videoId);
        expect(putLesson.body.videoFile.storageKey).toBeUndefined();

        // Public published thumbnail works with zero auth
        const publicThumbRes = await request(app).get(`/api/files/${pendingThumbId}`);
        expect(publicThumbRes.statusCode).toBe(200);
        expect(publicThumbRes.headers["cache-control"]).toBe("public, max-age=300");

        // Switch course to draft -> immediately blocks student everywhere + blocks unauth thumbnail + blocks non-owner instructor
        expect(
            (await request(app).put(`/api/courses/${course._id}`).set("Authorization", `Bearer ${inst1Token}`).send({ status: "draft" })).statusCode
        ).toBe(200);

        expect((await request(app).get(`/api/files/${pendingThumbId}`)).statusCode).toBe(401);
        expect((await request(app).get(`/api/files/${pendingThumbId}`).set("Cookie", stuSess)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${videoId}`).set("Cookie", stuSess)).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${course._id}`).set("Authorization", `Bearer ${stuToken}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${course._id}`).set("Authorization", `Bearer ${inst2Token}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${course._id}/full`).set("Authorization", `Bearer ${stuToken}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${course._id}/progress`).set("Authorization", `Bearer ${stuToken}`)).statusCode).toBe(403);
        expect(
            (await request(app).post(`/api/lessons/${les._id}/complete`).set("Authorization", `Bearer ${stuToken}`).send({ courseId: course._id })).statusCode
        ).toBe(403);
        expect((await request(app).get(`/api/modules/${mod._id}`).set("Authorization", `Bearer ${stuToken}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/lessons/${les._id}`).set("Authorization", `Bearer ${stuToken}`)).statusCode).toBe(403);
        expect((await request(app).post(`/api/courses/${course._id}/enroll`).set("Authorization", `Bearer ${nonEnrolledToken}`)).statusCode).toBe(403);

        const myCoursesRes = await request(app).get("/api/my-courses").set("Authorization", `Bearer ${stuToken}`);
        expect(myCoursesRes.statusCode).toBe(200);
        expect(myCoursesRes.body.data).toHaveLength(0);

        // Catalog ?includeManageable=true scoping
        expect((await request(app).get("/api/courses")).body.data).toHaveLength(0);
        expect((await request(app).get("/api/courses?includeManageable=true").set("Authorization", `Bearer ${inst2Token}`)).body.data).toHaveLength(0);
        expect((await request(app).get("/api/courses?includeManageable=true").set("Authorization", `Bearer ${inst1Token}`)).body.data).toHaveLength(1);
        expect((await request(app).get("/api/courses?includeManageable=true").set("Authorization", `Bearer ${adminToken}`)).body.data).toHaveLength(1);

        // Course ownership transfer immediately revokes former instructor's active media cookie,
        // while allowing the new owner to update the course and re-send the existing cover thumbnail
        expect(
            (await request(app)
                .patch(`/api/admin/courses/${course._id}/transfer`)
                .set("Authorization", `Bearer ${adminToken}`)
                .send({ newInstructorId: inst2._id.toString() })).statusCode
        ).toBe(200);
        expect((await request(app).get(`/api/files/${videoId}`).set("Cookie", inst1Sess)).statusCode).toBe(403);
        expect((await request(app).get(`/api/files/${videoId}`).set("Cookie", admSess)).statusCode).toBe(200);

        const newOwnerResave = await request(app)
            .put(`/api/courses/${course._id}`)
            .set("Authorization", `Bearer ${inst2Token}`)
            .send({ title: "Transferred Title", thumbnail: pendingThumbId });
        expect(newOwnerResave.statusCode).toBe(200);
        expect(newOwnerResave.body.data.thumbnail._id).toBe(pendingThumbId);
        expect(admin._id).toBeTruthy();
    });
});

describe("PR #2b: HTTP 206 Range Streaming, Isolation Headers & Error Mapping", () => {
    it("handles 200, 206, BYTES= case, clamped suffix, unknown unit, 416 cases, PDF CSP, Arabic download, and 500 path safety", async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const { user: stu, token: stuToken } = await createUserWithToken({ role: "student" });
        const course = await Course.create({ title: "Range Course", description: "d", instructor: inst._id, status: "published" });
        await Enrollment.create({ user: stu._id, course: course._id });

        const upVideo = await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: MP4_BYTES, filename: "video.mp4" });
        const upPdf = await uploadFileForCourse({ token: instToken, courseId: course._id, buffer: PDF_BYTES, filename: "محاضرة_الأولى.pdf" });
        await FileAsset.updateMany({ _id: { $in: [upVideo.body.data._id, upPdf.body.data._id] } }, { status: "attached" });

        const stuSess = extractCookiePair(
            await request(app).post("/api/files/session").set("Authorization", `Bearer ${stuToken}`).send({ courseId: course._id })
        );

        const vidId = upVideo.body.data._id;
        const vidLen = MP4_BYTES.length;

        const fullRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess);
        expect(fullRes.statusCode).toBe(200);
        expect(fullRes.headers["cache-control"]).toBe("private, no-store");
        expect(fullRes.headers["x-content-type-options"]).toBe("nosniff");
        expect(fullRes.headers["accept-ranges"]).toBe("bytes");

        const partialRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "bytes=0-9");
        expect(partialRes.statusCode).toBe(206);
        expect(partialRes.headers["content-range"]).toBe(`bytes 0-9/${vidLen}`);

        const upperRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "BYTES=0-9");
        expect(upperRes.statusCode).toBe(206);
        expect(upperRes.headers["content-range"]).toBe(`bytes 0-9/${vidLen}`);

        const clampedRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "bytes=-500");
        expect(clampedRes.statusCode).toBe(206);
        expect(clampedRes.headers["content-range"]).toBe(`bytes 0-${vidLen - 1}/${vidLen}`);

        const hugeSuffixRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "bytes=-9007199254740992");
        expect(hugeSuffixRes.statusCode).toBe(206);
        expect(hugeSuffixRes.headers["content-range"]).toBe(`bytes 0-${vidLen - 1}/${vidLen}`);

        const hugeEndRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "bytes=5-9007199254740992");
        expect(hugeEndRes.statusCode).toBe(206);
        expect(hugeEndRes.headers["content-range"]).toBe(`bytes 5-${vidLen - 1}/${vidLen}`);

        const unknownUnitRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "items=0-5");
        expect(unknownUnitRes.statusCode).toBe(200);

        const dotUnitRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "example.v1=0-5");
        expect(dotUnitRes.statusCode).toBe(200);

        for (const badRange of ["", "bytes", "bytes=0-1, 2-3", "bytes=abc", "bytes=-0", "bytes=5-2", "bytes=999-"]) {
            const badRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", badRange);
            expect(badRes.statusCode).toBe(416);
            expect(badRes.headers["content-range"]).toBe(`bytes */${vidLen}`);
            expect(badRes.headers["cache-control"]).toBe("private, no-store");
        }

        // 0-byte asset Range -> 416
        const zeroKey = "zero-empty.mp4";
        await fs.writeFile(path.join(storageService.getFilesDir(), zeroKey), Buffer.alloc(0));
        const zeroAsset = await FileAsset.create({
            course: course._id,
            uploadedBy: inst._id,
            status: "attached",
            visibility: "enrolled",
            kind: "video",
            originalName: "zero.mp4",
            storageKey: zeroKey,
            mimeType: "video/mp4",
            size: 0,
        });
        const zeroRes = await request(app).get(`/api/files/${zeroAsset._id}`).set("Cookie", stuSess).set("Range", "bytes=0-0");
        expect(zeroRes.statusCode).toBe(416);
        expect(zeroRes.headers["content-range"]).toBe("bytes */0");

        // Inline PDF isolation headers + Arabic ?download=1 RFC 5987
        const pdfId = upPdf.body.data._id;
        const inlinePdf = await request(app).get(`/api/files/${pdfId}`).set("Cookie", stuSess);
        expect(inlinePdf.statusCode).toBe(200);
        expect(inlinePdf.headers["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'self'; object-src 'self'");
        expect(inlinePdf.headers["content-disposition"]).toBe("inline");

        const dlPdf = await request(app).get(`/api/files/${pdfId}?download=1`).set("Cookie", stuSess);
        expect(dlPdf.statusCode).toBe(200);
        expect(dlPdf.headers["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'self'; object-src 'self'");
        expect(dlPdf.headers["content-disposition"]).toContain('attachment; filename="download.pdf"');
        expect(dlPdf.headers["content-disposition"]).toContain(`filename*=UTF-8''${encodeURIComponent("محاضرة_الأولى.pdf")}`);

        // ECONNABORTED ignored cleanly, post-header errors destroy stream, fallback 416 preserves Cache-Control, and 500 hides paths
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
            await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).timeout({ response: 150 })
                .catch((err) => { abortErr = err; });
            await abortDone;
            expect(abortCbFinished).toBe(true);
            expect(abortErr).toBeTruthy();
            expect(abortErr.status).toBeUndefined();
            expect(errSpy).not.toHaveBeenCalled();

            let postHeaderErr = null;
            await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess)
                .catch((err) => { postHeaderErr = err; });
            expect(postHeaderErr).toBeTruthy();
            expect(errSpy).toHaveBeenCalledWith(
                "Post-header file stream error",
                expect.objectContaining({ code: "EIO" })
            );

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
    it("validates Course/Lesson schemas, supports thumbnail replace/null removal, and deletes files post-commit", async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const courseRes = await request(app)
            .post("/api/courses")
            .set("Authorization", `Bearer ${instToken}`)
            .send({ title: "Compat Course", description: "d" });
        expect(courseRes.statusCode).toBe(201);
        expect(courseRes.body.data.status).toBe("published");
        expect(courseRes.body.data.thumbnail).toBeNull();
        const courseId = courseRes.body.data._id;

        // ValidationError -> 400
        expect(
            (await request(app).put(`/api/courses/${courseId}`).set("Authorization", `Bearer ${instToken}`).send({ status: "invalid_status" })).statusCode
        ).toBe(400);

        // Thumbnail attach -> replace -> null removal
        const t1 = (await uploadFileForCourse({ token: instToken, courseId, buffer: PNG_BYTES, filename: "t1.png" })).body.data._id;
        const t2 = (await uploadFileForCourse({ token: instToken, courseId, buffer: JPEG_BYTES, filename: "t2.jpg" })).body.data._id;

        expect((await request(app).put(`/api/courses/${courseId}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: t1 })).statusCode).toBe(200);
        expect((await request(app).put(`/api/courses/${courseId}`).set("Authorization", `Bearer ${instToken}`).send({ thumbnail: t2 })).statusCode).toBe(200);

        expect(await FileAsset.findById(t1)).toBeNull();
        expect(await PendingDeletion.countDocuments({})).toBe(0);
        expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(1);

        const clearedRes = await request(app)
            .put(`/api/courses/${courseId}`)
            .set("Authorization", `Bearer ${instToken}`)
            .send({ thumbnail: null });
        expect(clearedRes.statusCode).toBe(200);
        expect(clearedRes.body.data.thumbnail).toBeNull();
        expect(await FileAsset.findById(t2)).toBeNull();
        expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);

        // Lesson backward compatibility + media source switching + ValidationError
        const mod = await Module.create({ title: "M1", description: "d", content: "c", course: courseId });
        await Course.updateOne({ _id: courseId }, { $set: { modules: [mod._id] } });

        const legacyLessonRes = await request(app)
            .post("/api/lessons")
            .set("Authorization", `Bearer ${instToken}`)
            .send({
                module: mod._id.toString(),
                title: "Legacy YouTube",
                description: "d",
                content: "<script>alert(1)</script> raw notes",
                videoUrl: "https://youtube.com/watch?v=123",
            });
        expect(legacyLessonRes.statusCode).toBe(201);
        expect(legacyLessonRes.body.content).toBe("<script>alert(1)</script> raw notes");
        expect(legacyLessonRes.body.videoSourceType).toBe("external_url");

        // Bad externalLinks -> 400
        expect(
            (await request(app)
                .put(`/api/lessons/${legacyLessonRes.body._id}`)
                .set("Authorization", `Bearer ${instToken}`)
                .send({ externalLinks: [{ title: "XSS", url: "javascript:alert(1)" }] })).statusCode
        ).toBe(400);

        // Detached lesson rejects media -> 400
        const { token: admToken } = await createUserWithToken({ role: "admin" });
        const vidAsset = (await uploadFileForCourse({ token: instToken, courseId, buffer: MP4_BYTES, filename: "v.mp4" })).body.data._id;
        expect(
            (await request(app)
                .post("/api/lessons")
                .set("Authorization", `Bearer ${admToken}`)
                .send({ title: "Detached", description: "d", content: "c", videoSourceType: "uploaded_video", videoFile: vidAsset })).statusCode
        ).toBe(400);

        // Attach video + PDF to lesson, reject duplicate attach (409), delete attached file (409), then switch to external_url
        const docAsset = (await uploadFileForCourse({ token: instToken, courseId, buffer: PDF_BYTES, filename: "notes.pdf" })).body.data._id;
        const upLesson = await request(app)
            .put(`/api/lessons/${legacyLessonRes.body._id}`)
            .set("Authorization", `Bearer ${instToken}`)
            .send({ videoSourceType: "uploaded_video", videoFile: vidAsset, attachments: [docAsset] });
        expect(upLesson.statusCode).toBe(200);
        expect(upLesson.body.videoFile._id).toBe(vidAsset);
        expect(upLesson.body.attachments[0]._id).toBe(docAsset);

        // Title-only partial update preserves existing videoFile & attachments without staging deletions
        const renamedLesson = await request(app)
            .put(`/api/lessons/${legacyLessonRes.body._id}`)
            .set("Authorization", `Bearer ${instToken}`)
            .send({ title: "Renamed Uploaded Lesson" });
        expect(renamedLesson.statusCode).toBe(200);
        expect(renamedLesson.body.videoSourceType).toBe("uploaded_video");
        expect(renamedLesson.body.videoFile._id).toBe(vidAsset);
        expect(renamedLesson.body.attachments[0]._id).toBe(docAsset);
        expect((await FileAsset.findById(vidAsset)).status).toBe("attached");
        expect((await FileAsset.findById(docAsset)).status).toBe("attached");

        // Detaching a module or lesson that holds attached media rejects 409
        expect(
            (await request(app).put(`/api/courses/${courseId}`).set("Authorization", `Bearer ${instToken}`).send({ modules: [] })).statusCode
        ).toBe(409);
        expect(
            (await request(app).put(`/api/modules/${mod._id}`).set("Authorization", `Bearer ${instToken}`).send({ lesson: [] })).statusCode
        ).toBe(409);

        expect(
            (await request(app).delete(`/api/files/${docAsset}`).set("Authorization", `Bearer ${instToken}`)).statusCode
        ).toBe(409);

        expect(
            (await request(app)
                .post("/api/lessons")
                .set("Authorization", `Bearer ${instToken}`)
                .send({ module: mod._id.toString(), title: "Dup", description: "d", content: "c", attachments: [docAsset] })).statusCode
        ).toBe(409);

        // Switch back to external_url -> auto-clears and deletes vidAsset
        const switched = await request(app)
            .put(`/api/lessons/${legacyLessonRes.body._id}`)
            .set("Authorization", `Bearer ${instToken}`)
            .send({ videoSourceType: "external_url", videoUrl: "https://youtube.com/watch?v=999" });
        expect(switched.statusCode).toBe(200);
        expect(switched.body.videoFile).toBeNull();
        expect(await FileAsset.findById(vidAsset)).toBeNull();

        // Delete lesson -> deletes docAsset post-commit
        expect((await request(app).delete(`/api/lessons/${legacyLessonRes.body._id}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(200);
        expect(await FileAsset.findById(docAsset)).toBeNull();
        expect(await storageService.listDirEntries(storageService.getFilesDir())).toHaveLength(0);

        // Pending DELETE /api/files/:id (uploader vs non-uploader) + course delete staging remaining pending files
        const p1 = (await uploadFileForCourse({ token: instToken, courseId, buffer: PNG_BYTES, filename: "p1.png" })).body.data._id;
        const pAdmin = (await uploadFileForCourse({ token: admToken, courseId, buffer: PNG_BYTES, filename: "p-admin.png" })).body.data._id;
        const p2 = (await uploadFileForCourse({ token: instToken, courseId, buffer: PNG_BYTES, filename: "p2.png" })).body.data._id;
        expect((await request(app).delete(`/api/files/${pAdmin}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(403);
        expect((await request(app).delete(`/api/files/${pAdmin}`).set("Authorization", `Bearer ${admToken}`)).statusCode).toBe(200);
        expect((await request(app).delete(`/api/files/${p1}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(200);
        expect(await FileAsset.findById(p1)).toBeNull();
        expect(await FileAsset.findById(pAdmin)).toBeNull();
        expect((await request(app).delete(`/api/courses/${courseId}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(200);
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

    it("runs mediaReaperService sweeps (2h tmp, 24h pending sparing attached covers, 1h orphans, backoff & failed)", async () => {
        const { user: inst } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Reaper Course", description: "d", instructor: inst._id });
        await storageService.ensureUploadDirs();

        // 1) Old tmp file (>2h) & fresh tmp file
        const oldTmp = path.join(storageService.getTmpDir(), "old.tmp");
        const freshTmp = path.join(storageService.getTmpDir(), "fresh.tmp");
        await fs.writeFile(oldTmp, "old");
        await fs.writeFile(freshTmp, "fresh");
        const threeHoursAgo = new Date(Date.now() - 3 * 3600_000);
        await fs.utimes(oldTmp, threeHoursAgo, threeHoursAgo);

        // 2) Stale pending FileAsset (>24h) + attached cover (spared even if >24h)
        const stalePendingKey = "stale-pending.png";
        const attachedCoverKey = "attached-cover.png";
        await fs.writeFile(path.join(storageService.getFilesDir(), stalePendingKey), PNG_BYTES);
        await fs.writeFile(path.join(storageService.getFilesDir(), attachedCoverKey), PNG_BYTES);

        const twoDaysAgo = new Date(Date.now() - 48 * 3600_000);
        const staleAsset = await FileAsset.create({
            course: course._id,
            uploadedBy: inst._id,
            status: "pending",
            visibility: "enrolled",
            kind: "image",
            originalName: "stale.png",
            storageKey: stalePendingKey,
            mimeType: "image/png",
            size: PNG_BYTES.length,
        });
        await FileAsset.collection.updateOne({ _id: staleAsset._id }, { $set: { createdAt: twoDaysAgo } });

        const coverAsset = await FileAsset.create({
            course: course._id,
            uploadedBy: inst._id,
            status: "attached",
            visibility: "public",
            kind: "image",
            originalName: "cover.png",
            storageKey: attachedCoverKey,
            mimeType: "image/png",
            size: PNG_BYTES.length,
        });
        await FileAsset.collection.updateOne({ _id: coverAsset._id }, { $set: { createdAt: twoDaysAgo } });

        // 3) Disk orphan in files/ (>1h) not in FileAsset or PendingDeletion
        const orphanPath = path.join(storageService.getFilesDir(), "orphan.pdf");
        await fs.writeFile(orphanPath, PDF_BYTES);
        await fs.utimes(orphanPath, threeHoursAgo, threeHoursAgo);

        const summary = await mediaReaperService.runReaperCycle();
        expect(summary).toMatchObject({ skipped: false, tmpSwept: 1, pendingSwept: 1, orphanSwept: 1 });
        expect(await FileAsset.findById(staleAsset._id)).toBeNull();
        expect(await FileAsset.findById(coverAsset._id)).not.toBeNull();

        const remainingTmp = await storageService.listDirEntries(storageService.getTmpDir());
        expect(remainingTmp.map((e) => e.name)).toEqual(["fresh.tmp"]);
        const remainingFiles = await storageService.listDirEntries(storageService.getFilesDir());
        expect(remainingFiles.map((e) => e.name)).toEqual([attachedCoverKey]);

        // 4) PendingDeletion exponential backoff & attempts >= 10 -> "failed"
        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const unlinkSpy = jest.spyOn(storageService, "safeUnlink").mockRejectedValueOnce(new Error("EPERM"));
        try {
            const pd = await PendingDeletion.create({
                fileAssetId: null,
                storageKey: "locked-file.mp4",
                status: "pending",
                attempts: 9,
                nextRetryAt: new Date(Date.now() - 1000),
            });
            const ok = await unlinkAndClearPending(pd);
            expect(ok).toBe(false);
            const updatedPd = await PendingDeletion.findById(pd._id);
            expect(updatedPd.attempts).toBe(10);
            expect(updatedPd.status).toBe("failed");
            expect(updatedPd.lastError).toContain("EPERM");
        } finally {
            unlinkSpy.mockRestore();
            errSpy.mockRestore();
        }

        // 5) PendingDeletion.create failure after reaper claim restores FileAsset.status to "pending"
        const orphanPending = await FileAsset.create({
            course: course._id,
            uploadedBy: inst._id,
            status: "pending",
            visibility: "enrolled",
            kind: "image",
            originalName: "reclaim.png",
            storageKey: "reclaim.png",
            mimeType: "image/png",
            size: PNG_BYTES.length,
        });
        await FileAsset.collection.updateOne({ _id: orphanPending._id }, { $set: { createdAt: twoDaysAgo } });
        const pdCreateSpy = jest.spyOn(PendingDeletion, "create").mockRejectedValueOnce(new Error("PD create failed"));
        try {
            await expect(mediaReaperService.runReaperCycle()).rejects.toThrow("PD create failed");
            expect((await FileAsset.findById(orphanPending._id)).status).toBe("pending");
        } finally {
            pdCreateSpy.mockRestore();
        }
    });
});

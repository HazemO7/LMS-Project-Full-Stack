process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key";

const fs = require("fs/promises");
const os = require("os");
const path = require("path");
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
const mediaReaperService = require("../../services/mediaReaperService");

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

const createSessionCookie = async (token, courseId) =>
    extractCookiePair(
        await request(app).post("/api/files/session").set("Authorization", `Bearer ${token}`).send({ courseId })
    );

const uploadFileForCourse = ({ token, courseId, buffer, filename, contentType = "application/octet-stream" }) =>
    request(app)
        .post(`/api/files/upload?courseId=${courseId}`)
        .set("Authorization", `Bearer ${token}`)
        .attach("file", buffer, { filename, contentType });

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
    ]);

const restoreUploadRoot = (originalUploadRoot) => {
    if (originalUploadRoot === undefined) {
        delete process.env.UPLOAD_ROOT;
        return;
    }
    process.env.UPLOAD_ROOT = originalUploadRoot;
};

const registerMediaTestLifecycle = () => {
    let mongoServer;
    let tempUploadRoot;
    const originalUploadRoot = process.env.UPLOAD_ROOT;

    const cleanUploadDir = async () => {
        if (tempUploadRoot) await fs.rm(tempUploadRoot, { recursive: true, force: true });
    };

    beforeAll(async () => {
        mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
        await mongoose.connect(mongoServer.getUri());
    }, 60_000);

    afterAll(async () => {
        mediaReaperService.stopMediaReaper();
        await cleanUploadDir();
        restoreUploadRoot(originalUploadRoot);
        await mongoose.disconnect();
        if (mongoServer) await mongoServer.stop();
    });

    beforeEach(async () => {
        await cleanUploadDir();
        tempUploadRoot = await fs.mkdtemp(path.join(os.tmpdir(), "lms-media-test-"));
        process.env.UPLOAD_ROOT = tempUploadRoot;
        await clearAllCollections();
    });

    return { getTempUploadRoot: () => tempUploadRoot };
};

module.exports = {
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
    createBackdatedFileAsset,
    registerMediaTestLifecycle,
};

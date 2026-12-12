process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key";

const fs = require("fs/promises");
const http = require("http");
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
const Quiz = require("../../models/Quiz");
const QuizAttempt = require("../../models/QuizAttempt");
const Assignment = require("../../models/Assignment");
const Submission = require("../../models/Submission");
const { runOptionalTransaction } = require("../../services/governanceLockService");
const mediaCleanupService = require("../../services/mediaCleanupService");
const mediaReaperService = require("../../services/mediaReaperService");
const submissionMediaService = require("../../services/submissionMediaService");

const STANDALONE_TX_ERR = new Error("Transaction numbers are only allowed on a replica set member or mongos");

const PNG_BYTES = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
    "base64"
);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const WEBP_BYTES = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x10, 0, 0, 0]), Buffer.from("WEBP"), Buffer.from("VP8 ")]);
const PDF_BYTES = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");
const MP4_BYTES = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from("ftypisom"),
    Buffer.from([0x00, 0x00, 0x02, 0x00]),
    Buffer.from("isomiso2mp41"),
]);
const ZIP_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);

const buildTestEmail = () => `atest-${Date.now()}-${Math.random()}@example.com`;

const createUserWithToken = async ({
    password = "Password123!",
    name = "Test User",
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

const extractCookiePair = (res) => {
    const cookies = res.headers["set-cookie"] || [];
    const mediaCookie = cookies.find((c) => c.startsWith("lms_media="));
    return mediaCookie ? mediaCookie.split(";")[0] : null;
};

const createSessionCookie = async (token, courseId) =>
    extractCookiePair(
        await request(app).post("/api/files/session").set("Authorization", `Bearer ${token}`).send({ courseId })
    );

const uploadStaffFile = ({ token, courseId, buffer, filename, contentType = "application/octet-stream" }) =>
    request(app)
        .post(`/api/files/upload?courseId=${courseId}`)
        .set("Authorization", `Bearer ${token}`)
        .attach("file", buffer, { filename, contentType });

const uploadSubmissionFile = ({ token, courseId, buffer, filename, contentType = "application/octet-stream" }) =>
    request(app)
        .post(`/api/files/submission-upload?courseId=${courseId}`)
        .set("Authorization", `Bearer ${token}`)
        .attach("file", buffer, { filename, contentType });

const buildMultipartPayload = (filename, buffer) => {
    const boundary = `----FormBoundary${Date.now()}`;
    const header = Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/pdf\r\n\r\n`
    );
    const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
    return { boundary, payload: Buffer.concat([header, buffer, footer]) };
};

const sendChunkedPost = ({ port, pathUrl, token, boundary, payload }) =>
    new Promise((resolve, reject) => {
        const req = http.request(
            {
                hostname: "127.0.0.1",
                port,
                path: pathUrl,
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": `multipart/form-data; boundary=${boundary}`,
                    "Transfer-Encoding": "chunked",
                },
            },
            (res) => {
                const chunks = [];
                res.once("error", reject);
                res.on("data", (chunk) => chunks.push(chunk));
                res.on("end", () => resolve({ statusCode: res.statusCode, text: Buffer.concat(chunks).toString("utf8") }));
            }
        );
        req.on("error", reject);
        const mid = Math.floor(payload.length / 2);
        req.write(payload.subarray(0, mid));
        req.write(payload.subarray(mid));
        req.end();
    });

const uploadSubmissionChunked = async ({ token, courseId, buffer, filename }) => {
    const server = await new Promise((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
        const { boundary, payload } = buildMultipartPayload(filename, buffer);
        const { port } = server.address();
        return await sendChunkedPost({
            port,
            pathUrl: `/api/files/submission-upload?courseId=${courseId}`,
            token,
            boundary,
            payload,
        });
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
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

const restoreUploadRoot = (originalUploadRoot) => {
    if (originalUploadRoot === undefined) {
        delete process.env.UPLOAD_ROOT;
        return;
    }
    process.env.UPLOAD_ROOT = originalUploadRoot;
};

const registerAssignmentTestLifecycle = () => {
    let mongoServer;
    let tempUploadRoot;
    const originalUploadRoot = process.env.UPLOAD_ROOT;

    const cleanUploadDir = async () => {
        if (tempUploadRoot) await fs.rm(tempUploadRoot, { recursive: true, force: true });
    };

    beforeAll(async () => {
        mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
        await mongoose.connect(mongoServer.getUri());
        await GovernanceLock.syncIndexes();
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
        tempUploadRoot = await fs.mkdtemp(path.join(os.tmpdir(), "lms-assign-test-"));
        process.env.UPLOAD_ROOT = tempUploadRoot;
        await clearAllCollections();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    return { getTempUploadRoot: () => tempUploadRoot };
};

const setupAssignmentCourseFixture = async () => {
    const adminAuth = await createUserWithToken({ role: "super_admin", name: "Super Admin" });
    const instAuth = await createUserWithToken({ role: "instructor", name: "Owner Instructor" });
    const otherInstAuth = await createUserWithToken({ role: "instructor", name: "Other Instructor" });
    const stuAuth = await createUserWithToken({ role: "student", name: "Student One" });
    const stu2Auth = await createUserWithToken({ role: "student", name: "Student Two" });
    const outsiderAuth = await createUserWithToken({ role: "student", name: "Outsider Student" });

    const course = await Course.create({
        title: "Assignment Course",
        description: "Course description",
        instructor: instAuth.user._id,
        status: "published",
    });
    const mod = await Module.create({
        title: "Module 1",
        description: "Desc",
        content: "Content",
        course: course._id,
    });
    const les = await Lesson.create({
        title: "Lesson 1",
        description: "Desc",
        content: "Content",
        module: mod._id,
    });
    await Module.updateOne({ _id: mod._id }, { $set: { lesson: [les._id] } });
    await Course.updateOne({ _id: course._id }, { $set: { modules: [mod._id] } });
    await Enrollment.create([
        { user: stuAuth.user._id, course: course._id },
        { user: stu2Auth.user._id, course: course._id },
    ]);

    return { adminAuth, instAuth, otherInstAuth, stuAuth, stu2Auth, outsiderAuth, course, mod, les };
};

const createAssignmentViaApi = (token, courseId, overrides = {}) =>
    request(app)
        .post("/api/assignments")
        .set("Authorization", `Bearer ${token}`)
        .send({
            course: String(courseId),
            title: "Sample Assignment",
            instructions: "Complete all tasks cleanly.",
            maxPoints: 100,
            isPublished: true,
            ...overrides,
        });

const upsertSubmissionViaApi = (token, assignmentId, body) =>
    request(app)
        .put(`/api/assignments/${assignmentId}/submission`)
        .set("Authorization", `Bearer ${token}`)
        .send(body);

const gradeSubmissionViaApi = (token, submissionId, body) =>
    request(app)
        .patch(`/api/assignments/submissions/${submissionId}/grade`)
        .set("Authorization", `Bearer ${token}`)
        .send(body);

const uploadFiveSubmissionFiles = async (token, courseId) => {
    const uploads = [];
    for (let i = 0; i < 5; i += 1) {
        const res = await uploadSubmissionFile({
            token,
            courseId,
            buffer: PDF_BYTES,
            filename: `doc-${i}.pdf`,
        });
        uploads.push(res.body.data._id);
    }
    return uploads;
};

const assertDeleteVsPutRaceResult = async ({ rDel, rSub, assignmentId, studentId, attId, raceId }) => {
    expect([rDel.statusCode, rSub.statusCode]).toContain(200);
    expect([404, 409]).toContain(Math.max(rDel.statusCode, rSub.statusCode));

    const latestSub = await Submission.findOne({ assignment: assignmentId, student: studentId });
    const raceAsset = await FileAsset.findById(raceId);
    if (rDel.statusCode === 200) {
        expect(latestSub.files.map(String)).toEqual([attId]);
        expect(latestSub.submissionCount).toBe(1);
        expect(raceAsset).toBeNull();
        return;
    }
    expect(rDel.statusCode).toBe(409);
    expect(latestSub.files.map(String)).toEqual([attId, raceId]);
    expect(latestSub.submissionCount).toBe(2);
    expect(raceAsset.status).toBe("attached");
    expect(String(raceAsset.submission)).toBe(String(latestSub._id));
};

const createPrivacySessionCookies = async ({ stuAuth, stu2Auth, instAuth, otherInstAuth, adminAuth, course, otherCourse }) => {
    const [s1Cookie, s2Cookie, i1Cookie, i2Cookie, admCookie] = await Promise.all([
        createSessionCookie(stuAuth.token, course._id),
        createSessionCookie(stu2Auth.token, course._id),
        createSessionCookie(instAuth.token, course._id),
        createSessionCookie(otherInstAuth.token, otherCourse._id),
        createSessionCookie(adminAuth.token, course._id),
    ]);
    return { s1Cookie, s2Cookie, i1Cookie, i2Cookie, admCookie };
};

const setupUnifiedProgressCourse = async () => {
    const { instAuth, stuAuth, course, les } = await setupAssignmentCourseFixture();
    await request(app).post(`/api/lessons/${les._id}/complete`).set("Authorization", `Bearer ${stuAuth.token}`).send({ courseId: String(course._id) });

    const pubQuiz = await Quiz.create({
        course: course._id,
        title: "Pub Quiz",
        questions: [{ type: "true_false", prompt: "Q", points: 20, options: [{ text: "T", isCorrect: true }, { text: "F", isCorrect: false }] }],
        totalPoints: 20,
        timeLimitMinutes: 5,
        isPublished: true,
        createdBy: instAuth.user._id,
    });
    await Quiz.create({
        course: course._id,
        title: "Draft Quiz",
        questions: [{ type: "true_false", prompt: "D", points: 50, options: [{ text: "T", isCorrect: true }, { text: "F", isCorrect: false }] }],
        totalPoints: 50,
        isPublished: false,
        createdBy: instAuth.user._id,
    });
    await QuizAttempt.create([
        { quiz: pubQuiz._id, course: course._id, student: stuAuth.user._id, attemptNumber: 1, status: "submitted", startedAt: new Date(), earnedPoints: 20, totalPoints: 20, percentage: 100, passed: true, passingScoreSnapshot: 70 },
        { quiz: pubQuiz._id, course: course._id, student: stuAuth.user._id, attemptNumber: 2, status: "in_progress", startedAt: new Date(Date.now() - 600_000), expiresAt: new Date(Date.now() - 60_000), totalPoints: 20, passingScoreSnapshot: 70 },
    ]);

    const pubAsgn = (await createAssignmentViaApi(instAuth.token, course._id, { maxPoints: 80 })).body.data;
    await createAssignmentViaApi(instAuth.token, course._id, { maxPoints: 50, isPublished: false });
    const sub = (await upsertSubmissionViaApi(stuAuth.token, pubAsgn._id, { text: "Done" })).body.data;
    await gradeSubmissionViaApi(instAuth.token, sub._id, { status: "graded", score: 70 });

    return { instAuth, stuAuth, course, pubQuiz, pubAsgn, sub };
};

const assertStandaloneDeniedRestore = async ({ stuToken, aid, subId, f1, f2 }) => {
    jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(STANDALONE_TX_ERR);
    jest.spyOn(Enrollment, "exists").mockResolvedValueOnce(true).mockResolvedValueOnce(null);
    const denied = await upsertSubmissionViaApi(stuToken, aid, { text: "v2-denied", files: [f2] });
    expect(denied.statusCode).toBe(403);
    const restored = await Submission.findById(subId);
    expect(restored.text).toBe("v1");
    expect(restored.files.map(String)).toEqual([f1]);
    expect(restored.submissionCount).toBe(1);
    expect((await FileAsset.findById(f2)).status).toBe("pending");
};

const assertNonClobberAndPartialRevert = async ({ stuToken, stuId, courseId, aid, subId, f1, f2 }) => {
    jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(STANDALONE_TX_ERR);
    jest.spyOn(Enrollment, "exists").mockResolvedValueOnce(true).mockImplementationOnce(async () => {
        await Submission.updateOne({ _id: subId }, { $set: { text: "v3-concurrent", submissionCount: 3 } });
        return null;
    });
    expect((await upsertSubmissionViaApi(stuToken, aid, { text: "v2-stale", files: [f2] })).statusCode).toBe(403);
    const kept = await Submission.findById(subId);
    expect(kept.text).toBe("v3-concurrent");
    expect(kept.submissionCount).toBe(3);

    const origUpdateMany = FileAsset.updateMany.bind(FileAsset);
    jest.spyOn(FileAsset, "updateMany").mockImplementationOnce(async () => {
        await origUpdateMany({ _id: f2 }, { $set: { status: "attached", submission: subId } });
        throw new Error("bulk fail");
    });
    await expect(
        submissionMediaService.attachSubmissionFiles({ submissionId: subId, studentId: stuId, courseId, previousFileIds: [f1], targetIds: [f1, f2] })
    ).rejects.toThrow("bulk fail");
    expect((await FileAsset.findById(f1)).status).toBe("attached");
    const reverted = await FileAsset.findById(f2);
    expect(reverted.status).toBe("pending");
    expect(reverted.submission).toBeNull();
};

const assertCourseLessonDeletingRecovery = async ({ stuToken, courseId, mod, les }) => {
    const lesAsset = (await uploadSubmissionFile({ token: stuToken, courseId, buffer: PDF_BYTES, filename: "ldel.pdf" })).body.data._id;
    await Lesson.updateOne({ _id: les._id }, { $set: { attachments: [lesAsset] } });
    await FileAsset.updateOne({ _id: lesAsset }, { $set: { status: "deleting", lesson: null } });
    await runOptionalTransaction(() => mediaCleanupService.stageLessonAssetsForDeletion([les._id]));
    expect(await FileAsset.findById(lesAsset)).toBeNull();

    const crsAsset = (await uploadSubmissionFile({ token: stuToken, courseId, buffer: PDF_BYTES, filename: "cdel.pdf" })).body.data._id;
    await FileAsset.updateOne({ _id: crsAsset }, { $set: { status: "deleting" } });
    const dupAsset = await FileAsset.findById((await uploadSubmissionFile({ token: stuToken, courseId, buffer: PDF_BYTES, filename: "dup.pdf" })).body.data._id);
    await PendingDeletion.create({ fileAssetId: dupAsset._id, storageKey: dupAsset.storageKey, status: "pending", attempts: 0, nextRetryAt: new Date(Date.now() + 60_000) });

    await runOptionalTransaction(() => mediaCleanupService.stageCourseAssetsForDeletion(courseId));
    expect(await FileAsset.findById(crsAsset)).toBeNull();
    expect(await PendingDeletion.countDocuments({ fileAssetId: dupAsset._id })).toBe(1);
    expect(mod._id).toBeTruthy();
};

const readDirSafe = async (dirPath) => {
    try {
        return await fs.readdir(dirPath);
    } catch (err) {
        if (err?.code === "ENOENT") return [];
        throw err;
    }
};

const buildOversizedPreambleMultipart = (filename, buffer, preambleBytes) => {
    const boundary = `----FormBoundary${Date.now()}`;
    const preamble = Buffer.alloc(preambleBytes, 0x20);
    const header = Buffer.from(
        `\r\n--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/pdf\r\n\r\n`
    );
    const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
    return { boundary, payload: Buffer.concat([preamble, header, buffer, footer]) };
};

const uploadSubmissionChunkedOversized = async ({ token, courseId, buffer, filename, preambleBytes }) => {
    const server = await new Promise((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
        const { boundary, payload } = buildOversizedPreambleMultipart(filename, buffer, preambleBytes);
        const { port } = server.address();
        return await sendChunkedPost({
            port,
            pathUrl: `/api/files/submission-upload?courseId=${courseId}`,
            token,
            boundary,
            payload,
        });
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
};

const assertStandaloneUploadRace = async ({ stuToken, courseId, tempUploadRoot }) => {
    jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(STANDALONE_TX_ERR);
    jest.spyOn(Enrollment, "exists").mockResolvedValueOnce(true).mockResolvedValueOnce(null);
    const res = await uploadSubmissionFile({ token: stuToken, courseId, buffer: PDF_BYTES, filename: "race-standalone.pdf" });
    expect(res.statusCode).toBe(403);
    expect(await FileAsset.countDocuments({ course: courseId })).toBe(0);
    expect(await readDirSafe(path.join(tempUploadRoot, "files"))).toHaveLength(0);
};

const assertAssignmentRollbackPreservation = async ({ instToken, modId, aid, p1, p2 }) => {
    const origFindById = Module.findById.bind(Module);
    jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(STANDALONE_TX_ERR);
    jest.spyOn(Module, "findById").mockImplementationOnce((id) => origFindById(id)).mockReturnValueOnce({
        select: () => Promise.resolve(null),
    });
    jest.spyOn(Assignment, "updateOne").mockRejectedValueOnce(new Error("restore failed"));
    const failRes = await request(app)
        .put(`/api/assignments/${aid}`)
        .set("Authorization", `Bearer ${instToken}`)
        .send({ module: String(modId), attachments: [p1] });
    expect(failRes.statusCode).toBe(409);
    expect((await FileAsset.findById(p1)).status).toBe("attached");

    jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(STANDALONE_TX_ERR);
    jest.spyOn(Module, "findById").mockImplementationOnce((id) => origFindById(id)).mockReturnValueOnce({
        select: () => Promise.resolve(null),
    });
    const okRestore = await request(app)
        .put(`/api/assignments/${aid}`)
        .set("Authorization", `Bearer ${instToken}`)
        .send({ module: String(modId), attachments: [p2] });
    expect(okRestore.statusCode).toBe(409);
    expect((await FileAsset.findById(p2)).status).toBe("pending");
};

const assertLatePromptAssetSweep = async ({ instToken, courseId, aid }) => {
    const latePrompt = (await uploadStaffFile({ token: instToken, courseId, buffer: PDF_BYTES, filename: "late.pdf" })).body.data._id;
    const origDel = Assignment.findByIdAndDelete.bind(Assignment);
    jest.spyOn(Assignment, "findByIdAndDelete").mockImplementationOnce(async (id) => {
        await FileAsset.updateOne({ _id: latePrompt }, { $set: { status: "attached", assignment: aid } });
        return origDel(id);
    });
    const delRes = await request(app).delete(`/api/assignments/${aid}`).set("Authorization", `Bearer ${instToken}`);
    expect(delRes.statusCode).toBe(200);
    expect(await FileAsset.findById(latePrompt)).toBeNull();
};

const assertReaperDeletingRecovery = async ({ stuToken, courseId }) => {
    const id = (await uploadSubmissionFile({ token: stuToken, courseId, buffer: PDF_BYTES, filename: "aged.pdf" })).body.data._id;
    const oldDate = new Date(Date.now() - 120_000);
    await FileAsset.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { status: "deleting", updatedAt: oldDate } });
    const cycle = await mediaReaperService.runReaperCycle({ deletingMaxAgeMs: 1000 });
    expect(cycle.skipped).toBe(false);
    expect(cycle.pendingRetried).toBeGreaterThanOrEqual(1);
    expect(await FileAsset.findById(id)).toBeNull();
};

const assertSubmissionThrownIntegrityRecovery = async ({ stuToken, aid, subId, f1, f2 }) => {
    jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(STANDALONE_TX_ERR);
    jest.spyOn(Enrollment, "exists").mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("integrity db err"));
    const res = await upsertSubmissionViaApi(stuToken, aid, { text: "v2-throw", files: [f2] });
    expect(res.statusCode).toBe(500);
    expect((await Submission.findById(subId)).text).toBe("v1");
    expect((await FileAsset.findById(f2)).status).toBe("pending");

    jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(STANDALONE_TX_ERR);
    jest.spyOn(Enrollment, "exists").mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("integrity db err 2"));
    jest.spyOn(Submission, "updateOne").mockRejectedValueOnce(new Error("restore db err"));
    const res2 = await upsertSubmissionViaApi(stuToken, aid, { text: "v2-preserve", files: [f2] });
    expect(res2.statusCode).toBe(500);
    expect((await FileAsset.findById(f2)).status).toBe("attached");
    await Submission.updateOne({ _id: subId }, { $set: { text: "v1", files: [f1], submissionCount: 1 } });
    await FileAsset.updateOne({ _id: f2 }, { $set: { status: "pending", submission: null } });
};

const assertFencedSubmissionRemoval = async ({ subId, f1, f2 }) => {
    await FileAsset.updateOne({ _id: f2 }, { $set: { status: "attached", submission: subId } });
    const origFindById = Submission.findById.bind(Submission);
    jest.spyOn(Submission, "findById").mockImplementationOnce((id) => ({
        select: async () => {
            await Submission.updateOne({ _id: id }, { $set: { files: [f1, f2] } });
            return { _id: id, files: [f1, f2] };
        },
    }));
    await submissionMediaService.stageRemovedSubmissionFiles({
        previousFileIds: [f1, f2],
        targetIds: [f1],
        submissionId: subId,
        expectedSubmissionCount: 1,
    });
    expect((await FileAsset.findById(f2)).status).toBe("attached");
    jest.restoreAllMocks();
    await Submission.updateOne({ _id: subId }, { $set: { files: [f1] } });
    await runOptionalTransaction(() => submissionMediaService.stageRemovedSubmissionFiles([f1, f2], [f1]));
    expect(await FileAsset.findById(f2)).toBeNull();
    expect(origFindById).toBeTruthy();
};

const assertSubmissionMediaValidationGuards = async ({ stuAuth, stu2Auth, instAuth, course }) => {
    const staffPdf = (await uploadStaffFile({ token: instAuth.token, courseId: course._id, buffer: PDF_BYTES, filename: "s.pdf" })).body.data._id;
    const stu2Pdf = (await uploadSubmissionFile({ token: stu2Auth.token, courseId: course._id, buffer: PDF_BYTES, filename: "s2.pdf" })).body.data._id;
    const otherCourse = await Course.create({ title: "OtherC", description: "d", instructor: instAuth.user._id, status: "published" });
    await Enrollment.create({ user: stuAuth.user._id, course: otherCourse._id });
    const otherPdf = (await uploadSubmissionFile({ token: stuAuth.token, courseId: otherCourse._id, buffer: PDF_BYTES, filename: "o.pdf" })).body.data._id;
    const vidAsset = await FileAsset.create({
        course: course._id, uploadedBy: stuAuth.user._id, status: "pending", visibility: "submission",
        kind: "video", originalName: "v.mp4", storageKey: `fake-${Date.now()}.mp4`, mimeType: "video/mp4", size: 12,
    });
    const delAsset = await FileAsset.create({
        course: course._id, uploadedBy: stuAuth.user._id, status: "deleting", visibility: "submission",
        kind: "document", originalName: "d.pdf", storageKey: `del-${Date.now()}.pdf`, mimeType: "application/pdf", size: 12,
    });

    await expect(submissionMediaService.validateSubmissionFiles({ rawFiles: "bad", courseId: course._id, studentId: stuAuth.user._id })).rejects.toMatchObject({ statusCode: 400 });
    await expect(submissionMediaService.validateSubmissionFiles({ rawFiles: ["bad-id"], courseId: course._id, studentId: stuAuth.user._id })).rejects.toMatchObject({ statusCode: 400 });
    await expect(submissionMediaService.validateSubmissionFiles({ rawFiles: [staffPdf], courseId: course._id, studentId: stuAuth.user._id })).rejects.toMatchObject({ statusCode: 403 });
    await expect(submissionMediaService.validateSubmissionFiles({ rawFiles: [stu2Pdf], courseId: course._id, studentId: stuAuth.user._id })).rejects.toMatchObject({ statusCode: 403 });
    await expect(submissionMediaService.validateSubmissionFiles({ rawFiles: [otherPdf], courseId: course._id, studentId: stuAuth.user._id })).rejects.toMatchObject({ statusCode: 403 });
    await expect(submissionMediaService.validateSubmissionFiles({ rawFiles: [String(vidAsset._id)], courseId: course._id, studentId: stuAuth.user._id })).rejects.toMatchObject({ statusCode: 415 });
    await expect(submissionMediaService.validateSubmissionFiles({ rawFiles: [String(delAsset._id)], courseId: course._id, studentId: stuAuth.user._id })).rejects.toMatchObject({ statusCode: 404 });
};

const setupDeadlineSubmissionScenario = async () => {
    const { instAuth, stuAuth, course } = await setupAssignmentCourseFixture();
    const futureDue = new Date(Date.now() + 3600_000).toISOString();
    const aid = (await createAssignmentViaApi(instAuth.token, course._id, { dueDate: futureDue, allowLateSubmission: false })).body.data._id;
    const sub1 = await upsertSubmissionViaApi(stuAuth.token, aid, { text: "Initial", externalUrl: "https://example.com" });
    return { instAuth, stuAuth, course, aid, sub1: sub1.body.data };
};

module.exports = {
    PNG_BYTES,
    JPEG_BYTES,
    WEBP_BYTES,
    PDF_BYTES,
    MP4_BYTES,
    ZIP_BYTES,
    createUserWithToken,
    createSessionCookie,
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
};

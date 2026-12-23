const { Readable } = require("stream");

const mockStore = new Map();
const mockClientOptions = [];
const mockSentCommands = [];
const mockSignedCommands = [];
let mockListPageSize = null;

const mockMakeCommand = (name) =>
    class {
        constructor(input) {
            this.commandName = name;
            this.input = input;
        }
    };

const mockNotFoundError = () => {
    const err = new Error("NotFound");
    err.name = "NotFound";
    err.$metadata = { httpStatusCode: 404 };
    return err;
};

const mockInvalidRangeError = () => {
    const err = new Error("InvalidRange");
    err.name = "InvalidRange";
    err.$metadata = { httpStatusCode: 416 };
    return err;
};

const mockPreconditionFailedError = () => {
    const err = new Error("PreconditionFailed");
    err.name = "PreconditionFailed";
    err.$metadata = { httpStatusCode: 412 };
    return err;
};

const isInvalidMockRange = (start, end, totalLength) => {
    if (totalLength === 0) return true;
    return start >= totalLength || end < start;
};

const resolveMockRangeEnd = (rawEnd, totalLength) =>
    rawEnd ? Math.min(Number(rawEnd), totalLength - 1) : totalLength - 1;

const mockParseByteRange = (rangeHeader, totalLength) => {
    if (!rangeHeader) return { start: 0, end: totalLength - 1, isRange: false };
    const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
    if (!match) return null;
    const start = Number(match[1]);
    const end = resolveMockRangeEnd(match[2], totalLength);
    if (isInvalidMockRange(start, end, totalLength)) return null;
    return { start, end, isRange: true };
};

const mockHandleHeadObject = (input) => {
    const item = mockStore.get(input.Key);
    if (!item) throw mockNotFoundError();
    return { ContentLength: item.body.length, ContentType: item.contentType, ETag: item.etag };
};

const assertMockGetEtag = (item, input) => {
    if (input.IfMatch && input.IfMatch !== item.etag) throw mockPreconditionFailedError();
    if (input.IfUnmodifiedSince && item.lastModified.getTime() > input.IfUnmodifiedSince.getTime()) {
        throw mockPreconditionFailedError();
    }
};

const resolveMockGetRange = (item, input) => {
    const parsed = mockParseByteRange(input.Range, item.body.length);
    if (!parsed) throw mockInvalidRangeError();
    return parsed;
};

const sliceMockBody = (body, parsed) =>
    body.length === 0 ? Buffer.alloc(0) : body.subarray(parsed.start, parsed.end + 1);

const mockHandleGetObject = (input) => {
    const item = mockStore.get(input.Key);
    if (!item) throw mockNotFoundError();
    assertMockGetEtag(item, input);
    const parsed = resolveMockGetRange(item, input);
    const slice = sliceMockBody(item.body, parsed);
    const contentRange = parsed.isRange ? `bytes ${parsed.start}-${parsed.end}/${item.body.length}` : undefined;
    return { Body: Readable.from([slice]), ContentLength: slice.length, ContentRange: contentRange, ETag: item.etag, LastModified: item.lastModified };
};

const mockHandleCopyObject = (input) => {
    const sourceKey = decodeURIComponent(input.CopySource.slice(input.Bucket.length + 1));
    const source = mockStore.get(sourceKey);
    if (!source) throw mockNotFoundError();
    if (input.CopySourceIfMatch && input.CopySourceIfMatch !== source.etag) throw mockPreconditionFailedError();
    mockStore.set(input.Key, {
        body: Buffer.from(source.body),
        contentType: input.MetadataDirective === "REPLACE" ? input.ContentType : source.contentType,
        lastModified: new Date(),
        etag: `"copied-${source.body.length}"`,
    });
    return { CopyObjectResult: { ETag: `"copied-${source.body.length}"` } };
};

const mockHandleListObjects = (input) => {
    const prefix = input.Prefix || "";
    const keys = [...mockStore.keys()].filter((key) => key.startsWith(prefix)).sort();
    const startIndex = input.ContinuationToken ? Number(input.ContinuationToken) : 0;
    const limit = mockListPageSize || input.MaxKeys || 1000;
    const pageKeys = keys.slice(startIndex, startIndex + limit);
    const nextIndex = startIndex + pageKeys.length;
    const isTruncated = nextIndex < keys.length;
    return {
        Contents: pageKeys.map((Key) => ({ Key, LastModified: mockStore.get(Key).lastModified })),
        IsTruncated: isTruncated,
        NextContinuationToken: isTruncated ? String(nextIndex) : undefined,
    };
};

const mockSend = jest.fn(async (command) => {
    mockSentCommands.push(command);
    switch (command.commandName) {
        case "HeadObjectCommand":
            return mockHandleHeadObject(command.input);
        case "GetObjectCommand":
            return mockHandleGetObject(command.input);
        case "CopyObjectCommand":
            return mockHandleCopyObject(command.input);
        case "DeleteObjectCommand":
            mockStore.delete(command.input.Key);
            return {};
        case "ListObjectsV2Command":
            return mockHandleListObjects(command.input);
        default:
            throw new Error(`Unexpected mock S3 command: ${command.commandName}`);
    }
});

const mockGetSignedUrl = jest.fn(async (_client, command, options) => {
    mockSignedCommands.push({ command, expiresIn: options?.expiresIn });
    const key = encodeURIComponent(command.input.Key);
    return `https://mock-s3.local/${key}?sig=mock&exp=${options?.expiresIn}`;
});

jest.mock("@aws-sdk/client-s3", () => ({
    S3Client: jest.fn().mockImplementation((options) => {
        mockClientOptions.push(options);
        return { send: mockSend };
    }),
    PutObjectCommand: mockMakeCommand("PutObjectCommand"),
    HeadObjectCommand: mockMakeCommand("HeadObjectCommand"),
    GetObjectCommand: mockMakeCommand("GetObjectCommand"),
    CopyObjectCommand: mockMakeCommand("CopyObjectCommand"),
    DeleteObjectCommand: mockMakeCommand("DeleteObjectCommand"),
    ListObjectsV2Command: mockMakeCommand("ListObjectsV2Command"),
}));

jest.mock("@aws-sdk/s3-request-presigner", () => ({
    getSignedUrl: mockGetSignedUrl,
}));

const request = require("supertest");
const jwt = require("jsonwebtoken");
const {
    PNG_BYTES,
    PDF_BYTES,
    MP4_BYTES,
    createUserWithToken,
    createSessionCookie,
    uploadFileForCourse,
    createBackdatedFileAsset,
    registerMediaTestLifecycle,
} = require("./helpers/phase2bTestHelpers");
const app = require("../../app");
const Course = require("../models/Course");
const ConsumedUploadTicket = require("../models/ConsumedUploadTicket");
const Enrollment = require("../models/Enrollment");
const FileAsset = require("../models/FileAsset");
const GovernanceLock = require("../models/GovernanceLock");
const PendingDeletion = require("../models/PendingDeletion");
const PlatformSettings = require("../models/PlatformSettings");
const fileDeliveryService = require("../services/fileDeliveryService");
const storageService = require("../services/storageService");
const mediaReaperService = require("../services/mediaReaperService");

registerMediaTestLifecycle();

const S3_ENV_KEYS = [
    "STORAGE_DRIVER",
    "AWS_REGION",
    "AWS_S3_BUCKET",
    "S3_KEY_PREFIX",
    "S3_DELIVERY_MODE",
    "S3_PRESIGN_UPLOAD_TTL_SECONDS",
    "S3_PRESIGN_READ_TTL_SECONDS",
];

const snapshotEnv = () =>
    Object.fromEntries(S3_ENV_KEYS.map((key) => [key, process.env[key]]));

const restoreEnv = (snap) => {
    for (const key of S3_ENV_KEYS) {
        if (snap[key] === undefined) delete process.env[key];
        else process.env[key] = snap[key];
    }
};

const enableS3Env = (overrides = {}) => {
    process.env.STORAGE_DRIVER = "s3";
    process.env.AWS_REGION = "eu-central-1";
    process.env.AWS_S3_BUCKET = "test-lms-media-bucket";
    process.env.S3_KEY_PREFIX = "lms";
    process.env.S3_DELIVERY_MODE = "hybrid";
    Object.assign(process.env, overrides);
    storageService.resetClientCache();
};

const putMockStagingObject = (presignData, body, contentType) => {
    const urlPath = new URL(presignData.uploadUrl).pathname.slice(1);
    const key = decodeURIComponent(urlPath);
    mockStore.set(key, {
        body,
        contentType: contentType || presignData.headers["Content-Type"],
        lastModified: new Date(),
        etag: `"etag-${body.length}"`,
    });
    return key;
};

const completeDirectUpload = async ({ token, courseId, buffer, filename, submission = false }) => {
    const presignPath = submission ? "/api/files/submission-presign" : "/api/files/presign";
    const completePath = submission ? "/api/files/submission-complete" : "/api/files/complete";
    const presignRes = await request(app)
        .post(presignPath)
        .set("Authorization", `Bearer ${token}`)
        .send({ courseId: String(courseId), originalName: filename, size: buffer.length });
    expect(presignRes.statusCode).toBe(200);
    putMockStagingObject(presignRes.body.data, buffer);
    const completeRes = await request(app)
        .post(completePath)
        .set("Authorization", `Bearer ${token}`)
        .send({ uploadTicket: presignRes.body.data.uploadTicket });
    return { presignRes, completeRes };
};

let savedEnv;

beforeEach(async () => {
    savedEnv = snapshotEnv();
    mockStore.clear();
    mockClientOptions.length = 0;
    mockSentCommands.length = 0;
    mockSignedCommands.length = 0;
    mockListPageSize = null;
    mockSend.mockClear();
    mockGetSignedUrl.mockClear();
    storageService.resetClientCache();
    await ConsumedUploadTicket.deleteMany({});
});

afterEach(() => {
    restoreEnv(savedEnv);
    storageService.resetClientCache();
});

describe("S3 Direct Upload: Config & Mode Isolation", () => {
    it("reports local driver config by default and rejects S3 presign/complete with 400", async () => {
        delete process.env.STORAGE_DRIVER;
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Local Course", description: "d", instructor: inst._id });

        const cfgRes = await request(app).get("/api/files/config").set("Authorization", `Bearer ${token}`);
        expect(cfgRes.statusCode).toBe(200);
        expect(cfgRes.body.data).toEqual({ storageDriver: "local", directUpload: false });

        const presignRes = await request(app)
            .post("/api/files/presign")
            .set("Authorization", `Bearer ${token}`)
            .send({ courseId: String(course._id), originalName: "a.png", size: PNG_BYTES.length });
        expect(presignRes.statusCode).toBe(400);

        const completeRes = await request(app)
            .post("/api/files/complete")
            .set("Authorization", `Bearer ${token}`)
            .send({ uploadTicket: "placeholder.ticket.value" });
        expect(completeRes.statusCode).toBe(400);
    });

    it("reports s3 driver config and rejects legacy multipart upload endpoints with 400", async () => {
        enableS3Env();
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const { user: stu, token: stuToken } = await createUserWithToken({ role: "student" });
        const course = await Course.create({ title: "S3 Course", description: "d", instructor: inst._id, status: "published" });
        await Enrollment.create({ user: stu._id, course: course._id });

        const cfgRes = await request(app).get("/api/files/config").set("Authorization", `Bearer ${token}`);
        expect(cfgRes.statusCode).toBe(200);
        expect(cfgRes.body.data).toEqual({ storageDriver: "s3", directUpload: true });

        const staffRes = await uploadFileForCourse({ token, courseId: course._id, buffer: PNG_BYTES, filename: "c.png" });
        expect(staffRes.statusCode).toBe(400);

        const subRes = await request(app)
            .post(`/api/files/submission-upload?courseId=${course._id}`)
            .set("Authorization", `Bearer ${stuToken}`)
            .attach("file", PDF_BYTES, { filename: "sub.pdf", contentType: "application/pdf" });
        expect(subRes.statusCode).toBe(400);
    });
});

describe("S3 Direct Upload: Staff Presign & Complete", () => {
    it("enforces RBAC, missing course (404), unsupported extension (415), and size caps (413) at presign", async () => {
        enableS3Env();
        const { user: inst1, token: inst1Token } = await createUserWithToken({ role: "instructor" });
        const { token: inst2Token } = await createUserWithToken({ role: "instructor" });
        const { token: stuToken } = await createUserWithToken({ role: "student" });
        const course = await Course.create({ title: "C", description: "d", instructor: inst1._id });
        await PlatformSettings.create({ singletonKey: "default", maxImageSizeMB: 1 });

        const payload = { courseId: String(course._id), originalName: "cover.png", size: PNG_BYTES.length };
        expect((await request(app).post("/api/files/presign").set("Authorization", `Bearer ${inst2Token}`).send(payload)).statusCode).toBe(403);
        expect((await request(app).post("/api/files/presign").set("Authorization", `Bearer ${stuToken}`).send(payload)).statusCode).toBe(403);
        expect((await request(app).post("/api/files/presign").set("Authorization", `Bearer ${inst1Token}`).send({ ...payload, courseId: "000000000000000000000000" })).statusCode).toBe(404);
        expect((await request(app).post("/api/files/presign").set("Authorization", `Bearer ${inst1Token}`).send({ ...payload, originalName: "evil.svg" })).statusCode).toBe(415);
        expect((await request(app).post("/api/files/presign").set("Authorization", `Bearer ${inst1Token}`).send({ ...payload, size: 2 * 1024 * 1024 })).statusCode).toBe(413);
    });

    it("signs PutObject with WHEN_REQUIRED checksum, AES256, ContentLength, and canonical ContentType", async () => {
        enableS3Env();
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Sign Course", description: "d", instructor: inst._id });

        const { presignRes, completeRes } = await completeDirectUpload({
            token, courseId: course._id, buffer: MP4_BYTES, filename: "lecture.mp4",
        });
        expect(mockClientOptions[0]).toMatchObject({ region: "eu-central-1", requestChecksumCalculation: "WHEN_REQUIRED" });
        expect(mockSignedCommands[0].command.input).toMatchObject({
            Bucket: "test-lms-media-bucket",
            ContentType: "video/mp4",
            ContentLength: MP4_BYTES.length,
            ServerSideEncryption: "AES256",
        });
        expect(presignRes.body.data.headers).toEqual({
            "Content-Type": "video/mp4",
            "x-amz-server-side-encryption": "AES256",
        });
        expect(completeRes.statusCode).toBe(201);
        expect(completeRes.body.data.storageKey).toBeUndefined();
        expect(completeRes.body.data).toMatchObject({ kind: "video", mimeType: "video/mp4", status: "pending", visibility: "enrolled" });

        const copyCmd = mockSentCommands.find((cmd) => cmd.commandName === "CopyObjectCommand");
        expect(copyCmd.input).toMatchObject({ MetadataDirective: "REPLACE", ContentType: "video/mp4", ServerSideEncryption: "AES256", CopySourceIfMatch: `"etag-${MP4_BYTES.length}"` });
        expect([...mockStore.keys()].every((key) => key.startsWith("lms/files/"))).toBe(true);
    });

    it("signs x-amz-server-side-encryption with the real AWS SDK presigner matching API headers", async () => {
        const realS3 = jest.requireActual("@aws-sdk/client-s3");
        const realPresigner = jest.requireActual("@aws-sdk/s3-request-presigner");
        const client = new realS3.S3Client({
            region: "eu-central-1",
            requestChecksumCalculation: "WHEN_REQUIRED",
            credentials: { accessKeyId: "AKIAEXAMPLE", secretAccessKey: "SECRETEXAMPLE" },
        });
        const cmd = new realS3.PutObjectCommand({
            Bucket: "test-lms-media-bucket",
            Key: "lms/staging/check.mp4",
            ContentType: "video/mp4",
            ContentLength: 64,
            ServerSideEncryption: "AES256",
        });
        const signed = new URL(await realPresigner.getSignedUrl(client, cmd, { expiresIn: 300 }));
        const signedHeaders = signed.searchParams.get("X-Amz-SignedHeaders").split(";");
        expect(signedHeaders).toContain("x-amz-server-side-encryption");
        expect(signedHeaders).toContain("content-length");
    });

    it("rejects staging replacement during promotion via CopySourceIfMatch (409) and preserves newer staging object", async () => {
        enableS3Env();
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "ETag Course", description: "d", instructor: inst._id });
        const presignRes = await request(app).post("/api/files/presign").set("Authorization", `Bearer ${token}`)
            .send({ courseId: String(course._id), originalName: "cover.png", size: PNG_BYTES.length });
        const stagingKey = putMockStagingObject(presignRes.body.data, PNG_BYTES);

        const origImpl = mockSend.getMockImplementation();
        mockSend.mockImplementationOnce(async (cmd) => origImpl(cmd));
        mockSend.mockImplementationOnce(async (cmd) => {
            const res = await origImpl(cmd);
            mockStore.set(stagingKey, { body: Buffer.from("malicious-bytes!"), contentType: "image/png", lastModified: new Date(), etag: '"replaced-etag"' });
            return res;
        });

        const res = await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`)
            .send({ uploadTicket: presignRes.body.data.uploadTicket });
        expect(res.statusCode).toBe(409);
        expect(mockStore.has(stagingKey)).toBe(true);
        expect([...mockStore.keys()].some((k) => k.startsWith("lms/files/"))).toBe(false);
        expect(await FileAsset.countDocuments({})).toBe(0);
    });

    it("serializes concurrent complete requests per ticket UUID so contenders fail with 409 safely", async () => {
        enableS3Env();
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Lock Course", description: "d", instructor: inst._id });
        const presignRes = await request(app).post("/api/files/presign").set("Authorization", `Bearer ${token}`)
            .send({ courseId: String(course._id), originalName: "img.png", size: PNG_BYTES.length });
        const ticket = presignRes.body.data.uploadTicket;
        putMockStagingObject(presignRes.body.data, PNG_BYTES);
        const decoded = jwt.decode(ticket);
        await GovernanceLock.create({ _id: `upload_complete:${decoded.fileUuid}`, ownerToken: "winner", expiresAt: new Date(Date.now() + 30_000) });

        const res = await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: ticket });
        expect(res.statusCode).toBe(409);
        expect(mockStore.size).toBe(1);
    });

    it("skips deleting promoted S3 object during failure cleanup when the completion lease expired", async () => {
        enableS3Env();
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const { user: otherInst } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Lease Course", description: "d", instructor: inst._id });
        const presignRes = await request(app).post("/api/files/presign").set("Authorization", `Bearer ${token}`)
            .send({ courseId: String(course._id), originalName: "lease.png", size: PNG_BYTES.length });
        const ticket = presignRes.body.data.uploadTicket;
        putMockStagingObject(presignRes.body.data, PNG_BYTES);
        const decoded = jwt.decode(ticket);
        await Course.updateOne({ _id: course._id }, { $set: { instructor: otherInst._id } });
        const origPromote = storageService.promoteStagedObject;
        jest.spyOn(storageService, "promoteStagedObject").mockImplementationOnce(async (args) => {
            const dest = await origPromote(args);
            await GovernanceLock.updateOne({ _id: `upload_complete:${decoded.fileUuid}` }, { $set: { ownerToken: "newer-retry", expiresAt: new Date(Date.now() + 30_000) } });
            return dest;
        });

        const res = await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: ticket });
        expect(res.statusCode).toBe(403);
        expect([...mockStore.keys()].some((k) => k.startsWith("lms/files/"))).toBe(true);
    });

    it("rejects invalid/expired (400), mismatched user/mode (403), missing staging (404), and replay (409) tickets", async () => {
        enableS3Env();
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const { token: otherToken } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Ticket Course", description: "d", instructor: inst._id });

        const forged = jwt.sign({ purpose: "other" }, process.env.JWT_SECRET, { expiresIn: "5m" });
        expect((await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: forged })).statusCode).toBe(400);

        const presignRes = await request(app)
            .post("/api/files/presign")
            .set("Authorization", `Bearer ${token}`)
            .send({ courseId: String(course._id), originalName: "img.png", size: PNG_BYTES.length });
        const ticket = presignRes.body.data.uploadTicket;
        expect((await request(app).post("/api/files/complete").set("Authorization", `Bearer ${otherToken}`).send({ uploadTicket: ticket })).statusCode).toBe(403);
        expect((await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: ticket })).statusCode).toBe(404);

        putMockStagingObject(presignRes.body.data, PNG_BYTES);
        expect((await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: ticket })).statusCode).toBe(201);
        expect((await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: ticket })).statusCode).toBe(409);

        const created = await FileAsset.findOne({ course: course._id });
        expect((await request(app).delete(`/api/files/${created._id}`).set("Authorization", `Bearer ${token}`)).statusCode).toBe(200);
        putMockStagingObject(presignRes.body.data, PNG_BYTES);
        expect((await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: ticket })).statusCode).toBe(409);
        expect(await ConsumedUploadTicket.countDocuments({})).toBe(1);
    });

    it("deletes spoofed (415) or oversized actual HeadObject (413) staging uploads and rolls back promoted objects on DB auth failure", async () => {
        enableS3Env();
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const { user: otherInst } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Val Course", description: "d", instructor: inst._id });
        await PlatformSettings.create({ singletonKey: "default", maxImageSizeMB: 1 });

        const spoofPresign = await request(app).post("/api/files/presign").set("Authorization", `Bearer ${token}`)
            .send({ courseId: String(course._id), originalName: "fake.png", size: 64 });
        putMockStagingObject(spoofPresign.body.data, Buffer.from("<svg onload=alert(1)></svg>"));
        expect((await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: spoofPresign.body.data.uploadTicket })).statusCode).toBe(415);
        expect(mockStore.size).toBe(0);

        const bigPresign = await request(app).post("/api/files/presign").set("Authorization", `Bearer ${token}`)
            .send({ courseId: String(course._id), originalName: "big.png", size: PNG_BYTES.length });
        putMockStagingObject(bigPresign.body.data, Buffer.concat([PNG_BYTES, Buffer.alloc(1024 * 1024 + 32)]));
        expect((await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: bigPresign.body.data.uploadTicket })).statusCode).toBe(413);
        expect(mockStore.size).toBe(0);

        const revPresign = await request(app).post("/api/files/presign").set("Authorization", `Bearer ${token}`)
            .send({ courseId: String(course._id), originalName: "rev.png", size: PNG_BYTES.length });
        putMockStagingObject(revPresign.body.data, PNG_BYTES);
        await Course.updateOne({ _id: course._id }, { $set: { instructor: otherInst._id } });
        expect((await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: revPresign.body.data.uploadTicket })).statusCode).toBe(403);
        expect(mockStore.size).toBe(0);
        expect(await FileAsset.countDocuments({})).toBe(0);
    });

    it("rejects valid content whose staged size differs from presigned size (400) and deletes staging object", async () => {
        enableS3Env();
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "SizeMismatch", description: "d", instructor: inst._id });
        const presignRes = await request(app).post("/api/files/presign").set("Authorization", `Bearer ${token}`)
            .send({ courseId: String(course._id), originalName: "cover.png", size: PNG_BYTES.length });
        putMockStagingObject(presignRes.body.data, Buffer.concat([PNG_BYTES, Buffer.from([1, 2, 3, 4])]));

        const completeRes = await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`)
            .send({ uploadTicket: presignRes.body.data.uploadTicket });
        expect(completeRes.statusCode).toBe(400);
        expect(mockStore.size).toBe(0);
        expect(await FileAsset.countDocuments({})).toBe(0);
    });
});

describe("S3 Direct Upload: Student Submissions", () => {
    it("enforces enrollment, rejects videos, creates submission asset, and cleans S3 on unenroll before complete", async () => {
        enableS3Env();
        const { user: inst } = await createUserWithToken({ role: "instructor" });
        const { user: stu, token: stuToken } = await createUserWithToken({ role: "student" });
        const course = await Course.create({ title: "Sub Course", description: "d", instructor: inst._id, status: "published" });

        expect((await request(app).post("/api/files/submission-presign").set("Authorization", `Bearer ${stuToken}`)
            .send({ courseId: String(course._id), originalName: "hw.pdf", size: PDF_BYTES.length })).statusCode).toBe(403);

        await Enrollment.create({ user: stu._id, course: course._id });
        expect((await request(app).post("/api/files/submission-presign").set("Authorization", `Bearer ${stuToken}`)
            .send({ courseId: String(course._id), originalName: "clip.mp4", size: MP4_BYTES.length })).statusCode).toBe(415);

        const { completeRes } = await completeDirectUpload({
            token: stuToken, courseId: course._id, buffer: PDF_BYTES, filename: "hw.pdf", submission: true,
        });
        expect(completeRes.statusCode).toBe(201);
        expect(completeRes.body.data.visibility).toBe("submission");

        const presign2 = await request(app).post("/api/files/submission-presign").set("Authorization", `Bearer ${stuToken}`)
            .send({ courseId: String(course._id), originalName: "late.pdf", size: PDF_BYTES.length });
        putMockStagingObject(presign2.body.data, PDF_BYTES);
        await Enrollment.deleteOne({ user: stu._id, course: course._id });
        expect((await request(app).post("/api/files/submission-complete").set("Authorization", `Bearer ${stuToken}`)
            .send({ uploadTicket: presign2.body.data.uploadTicket })).statusCode).toBe(403);
        expect(await FileAsset.countDocuments({ visibility: "submission" })).toBe(1);
        expect(mockStore.size).toBe(1);
    });
});

describe("S3 Delivery Modes, Deletion & Reaper", () => {
    const setupDeliveryAssets = async () => {
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const { user: stu, token: stuToken } = await createUserWithToken({ role: "student" });
        const course = await Course.create({ title: "Deliv", description: "d", instructor: inst._id, status: "published" });
        await Enrollment.create({ user: stu._id, course: course._id });
        const thumbId = (await completeDirectUpload({ token: instToken, courseId: course._id, buffer: PNG_BYTES, filename: "t.png" })).completeRes.body.data._id;
        const vidId = (await completeDirectUpload({ token: instToken, courseId: course._id, buffer: MP4_BYTES, filename: "v.mp4" })).completeRes.body.data._id;
        const pdfId = (await completeDirectUpload({ token: instToken, courseId: course._id, buffer: PDF_BYTES, filename: "d.pdf" })).completeRes.body.data._id;
        await Course.updateOne({ _id: course._id }, { $set: { thumbnail: thumbId } });
        await FileAsset.updateOne({ _id: thumbId }, { $set: { status: "attached", visibility: "public" } });
        await FileAsset.updateMany({ _id: { $in: [vidId, pdfId] } }, { $set: { status: "attached" } });
        const stuSess = await createSessionCookie(stuToken, course._id);
        return { instToken, thumbId, vidId, pdfId, stuSess };
    };

    it("hybrid redirects videos/thumbnails with 302 and proxies PDFs with CSP and Range support", async () => {
        enableS3Env({ S3_DELIVERY_MODE: "hybrid" });
        const { thumbId, vidId, pdfId, stuSess } = await setupDeliveryAssets();

        const thumbRes = await request(app).get(`/api/files/${thumbId}`);
        expect(thumbRes.statusCode).toBe(302);
        expect(thumbRes.headers["cache-control"]).toBe("public, max-age=300");

        const vidRes = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess);
        expect(vidRes.statusCode).toBe(302);
        expect(vidRes.headers["cache-control"]).toBe("private, no-store");
        expect(vidRes.headers.location).toContain("https://mock-s3.local/");

        const pdfRes = await request(app).get(`/api/files/${pdfId}`).set("Cookie", stuSess).set("Range", "bytes=0-7");
        expect(pdfRes.statusCode).toBe(206);
        expect(pdfRes.headers["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'self'; object-src 'self'");
        expect(pdfRes.headers["x-content-type-options"]).toBe("nosniff");
        expect(pdfRes.headers["content-range"]).toBe(`bytes 0-7/${PDF_BYTES.length}`);
    });

    it("hybrid proxies non-public draft course cover images while redirecting public thumbnails", async () => {
        enableS3Env({ S3_DELIVERY_MODE: "hybrid" });
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const draftCourse = await Course.create({ title: "DraftCover", description: "d", instructor: inst._id, status: "draft" });
        const draftThumbId = (await completeDirectUpload({ token: instToken, courseId: draftCourse._id, buffer: PNG_BYTES, filename: "draft.png" })).completeRes.body.data._id;
        await Course.updateOne({ _id: draftCourse._id }, { $set: { thumbnail: draftThumbId } });
        await FileAsset.updateOne({ _id: draftThumbId }, { $set: { status: "attached", visibility: "enrolled" } });
        const instSess = await createSessionCookie(instToken, draftCourse._id);

        const draftRes = await request(app).get(`/api/files/${draftThumbId}`).set("Cookie", instSess);
        expect(draftRes.statusCode).toBe(200);
        expect(draftRes.headers["cache-control"]).toBe("private, no-store");
        expect(draftRes.headers["content-type"]).toBe("image/png");

        const { thumbId } = await setupDeliveryAssets();
        const pubRes = await request(app).get(`/api/files/${thumbId}`);
        expect(pubRes.statusCode).toBe(302);
    });

    it("supports redirect mode for PDFs (?download=1) and proxy mode with 206/416 for videos", async () => {
        enableS3Env({ S3_DELIVERY_MODE: "redirect" });
        const { vidId, pdfId, stuSess } = await setupDeliveryAssets();

        const pdfRedir = await request(app).get(`/api/files/${pdfId}?download=1`).set("Cookie", stuSess);
        expect(pdfRedir.statusCode).toBe(302);
        const signedGet = mockSignedCommands.at(-1).command.input;
        expect(signedGet.ResponseContentDisposition).toContain("attachment;");

        process.env.S3_DELIVERY_MODE = "proxy";
        mockSentCommands.length = 0;
        const badRange = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "bytes=999999-");
        expect(badRange.statusCode).toBe(416);
        expect(mockSentCommands.filter((c) => c.commandName === "GetObjectCommand")).toHaveLength(0);

        const goodRange = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "bytes=0-11");
        expect(goodRange.statusCode).toBe(206);
        expect(goodRange.headers["content-range"]).toBe(`bytes 0-11/${MP4_BYTES.length}`);

        const staleIfRange = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "bytes=0-11").set("If-Range", '"stale-etag"');
        expect(staleIfRange.statusCode).toBe(200);
        expect(staleIfRange.headers["content-range"]).toBeUndefined();

        const weakIfRange = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "bytes=0-11").set("If-Range", 'W/"weak"');
        expect(weakIfRange.statusCode).toBe(200);
        expect(weakIfRange.headers["content-range"]).toBeUndefined();

        const oldDateIfRange = await request(app).get(`/api/files/${vidId}`).set("Cookie", stuSess).set("Range", "bytes=0-11").set("If-Range", "Wed, 01 Jan 2020 00:00:00 GMT");
        expect(oldDateIfRange.statusCode).toBe(200);
        expect(oldDateIfRange.headers["content-range"]).toBeUndefined();
    });

    it("caps public 302 redirect Cache-Control below the signed URL TTL", async () => {
        enableS3Env({ S3_DELIVERY_MODE: "hybrid", S3_PRESIGN_READ_TTL_SECONDS: "60" });
        const { thumbId } = await setupDeliveryAssets();

        const thumbRes = await request(app).get(`/api/files/${thumbId}`);
        expect(thumbRes.statusCode).toBe(302);
        expect(thumbRes.headers["cache-control"]).toBe("public, max-age=45");
    });

    it("always proxies visibility=submission images even when S3_DELIVERY_MODE is redirect or hybrid", async () => {
        enableS3Env({ S3_DELIVERY_MODE: "redirect" });
        const { user: inst } = await createUserWithToken({ role: "instructor" });
        const { user: stu, token: stuToken } = await createUserWithToken({ role: "student" });
        const course = await Course.create({ title: "SubProxy", description: "d", instructor: inst._id, status: "published" });
        await Enrollment.create({ user: stu._id, course: course._id });
        const subId = (await completeDirectUpload({ token: stuToken, courseId: course._id, buffer: PNG_BYTES, filename: "ans.png", submission: true })).completeRes.body.data._id;
        await FileAsset.updateOne({ _id: subId }, { $set: { status: "attached" } });
        const stuSess = await createSessionCookie(stuToken, course._id);

        const redirectModeRes = await request(app).get(`/api/files/${subId}`).set("Cookie", stuSess);
        expect(redirectModeRes.statusCode).toBe(200);
        expect(redirectModeRes.headers["cache-control"]).toBe("private, no-store");

        process.env.S3_DELIVERY_MODE = "hybrid";
        const hybridModeRes = await request(app).get(`/api/files/${subId}`).set("Cookie", stuSess);
        expect(hybridModeRes.statusCode).toBe(200);
    });

    it("destroys response on upstream ECONNRESET and destroys S3 body if client disconnects mid-await", async () => {
        enableS3Env({ S3_DELIVERY_MODE: "proxy" });
        const EventEmitter = require("events");
        const body = new EventEmitter();
        body.destroy = jest.fn();
        body.pipe = jest.fn();
        jest.spyOn(storageService, "getObjectStream").mockResolvedValueOnce({ body, contentLength: 10 });

        const req = { params: { id: "abc" }, headers: {}, query: {}, id: "r1" };
        const res = new EventEmitter();
        res.destroyed = false;
        res.writableEnded = false;
        res.writableFinished = false;
        res.headersSent = true;
        res.set = jest.fn();
        res.status = jest.fn().mockReturnValue(res);
        res.destroy = jest.fn();
        await fileDeliveryService.streamValidatedFile({
            req, res, asset: { storageKey: "a.pdf", mimeType: "application/pdf", originalName: "a.pdf", size: 10 }, isPublic: false,
        });
        body.emit("error", Object.assign(new Error("reset"), { code: "ECONNRESET" }));
        expect(res.destroy).toHaveBeenCalledTimes(1);

        const lateBody = { destroy: jest.fn(), pipe: jest.fn(), on: jest.fn() };
        jest.spyOn(storageService, "getObjectStream").mockResolvedValueOnce({ body: lateBody, contentLength: 10 });
        res.destroyed = true;
        await fileDeliveryService.streamValidatedFile({
            req, res, asset: { storageKey: "a.pdf", mimeType: "application/pdf", originalName: "a.pdf", size: 10 }, isPublic: false,
        });
        expect(lateBody.destroy).toHaveBeenCalledTimes(1);
        expect(lateBody.pipe).not.toHaveBeenCalled();
    });

    it("deletes pending S3 assets and runs paginated reaper sweeping orphans while sparing live/pending keys", async () => {
        enableS3Env();
        const { user: inst, token: instToken } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Reap Course", description: "d", instructor: inst._id });
        const uploadedId = (await completeDirectUpload({ token: instToken, courseId: course._id, buffer: PNG_BYTES, filename: "del.png" })).completeRes.body.data._id;

        expect((await request(app).delete(`/api/files/${uploadedId}`).set("Authorization", `Bearer ${instToken}`)).statusCode).toBe(200);
        expect(mockStore.size).toBe(0);
        expect(await PendingDeletion.countDocuments({})).toBe(0);

        const oldDate = new Date(Date.now() - 2 * 3600_000);
        mockStore.set("lms/files/live-key.png", { body: PNG_BYTES, contentType: "image/png", lastModified: oldDate, etag: '"1"' });
        mockStore.set("lms/files/pending-key.png", { body: PNG_BYTES, contentType: "image/png", lastModified: oldDate, etag: '"2"' });
        mockStore.set("lms/files/orphan-a.png", { body: PNG_BYTES, contentType: "image/png", lastModified: oldDate, etag: '"3"' });
        mockStore.set("lms/files/orphan-b.png", { body: PNG_BYTES, contentType: "image/png", lastModified: oldDate, etag: '"4"' });
        mockStore.set("lms/files/fresh-orphan.png", { body: PNG_BYTES, contentType: "image/png", lastModified: new Date(), etag: '"5"' });
        await createBackdatedFileAsset({ courseId: course._id, uploadedBy: inst._id, status: "attached", visibility: "enrolled", key: "live-key.png", name: "live.png", time: oldDate });
        await PendingDeletion.create({ storageKey: "pending-key.png", status: "pending", nextRetryAt: new Date(Date.now() + 60_000) });

        mockListPageSize = 2;
        const result = await mediaReaperService.runReaperCycle();
        expect(result).toMatchObject({ skipped: false, tmpSwept: 0, orphanSwept: 2, failures: 0 });
        expect(mockStore.has("lms/files/live-key.png")).toBe(true);
        expect(mockStore.has("lms/files/pending-key.png")).toBe(true);
        expect(mockStore.has("lms/files/fresh-orphan.png")).toBe(true);
        expect(mockStore.has("lms/files/orphan-a.png")).toBe(false);
        expect(mockStore.has("lms/files/orphan-b.png")).toBe(false);
    });

    it("covers validator 400, missing S3 config, 0-byte staging, S3 delivery 404/416, and staging cleanup warning", async () => {
        enableS3Env();
        const { user: inst, token } = await createUserWithToken({ role: "instructor" });
        const course = await Course.create({ title: "Cov Course", description: "d", instructor: inst._id });
        const badBody = await request(app).post("/api/files/presign").set("Authorization", `Bearer ${token}`).send({ courseId: "bad" });
        expect(badBody.statusCode).toBe(400);

        delete process.env.AWS_S3_BUCKET;
        expect(() => storageService.assertS3Config()).toThrow(/S3 storage is not properly configured/);
        enableS3Env({ S3_PRESIGN_UPLOAD_TTL_SECONDS: "99999", S3_PRESIGN_READ_TTL_SECONDS: "10" });

        const zeroPresign = await request(app).post("/api/files/presign").set("Authorization", `Bearer ${token}`)
            .send({ courseId: String(course._id), originalName: "zero.pdf", size: 10 });
        putMockStagingObject(zeroPresign.body.data, Buffer.alloc(0));
        expect((await request(app).post("/api/files/complete").set("Authorization", `Bearer ${token}`).send({ uploadTicket: zeroPresign.body.data.uploadTicket })).statusCode).toBe(415);

        const origSend = mockSend.getMockImplementation();
        mockSend.mockImplementationOnce(async () => ({})).mockImplementationOnce(async () => { throw new Error("del-err"); });
        mockStore.set("lms/staging/s.png", { body: PNG_BYTES, contentType: "image/png", lastModified: new Date(), etag: '"e1"' });
        await expect(storageService.promoteStagedObject({ stagingKey: "s.png", storageKey: "f.png", contentType: "image/png" })).resolves.toBe("lms/files/f.png");
        mockSend.mockImplementation(origSend);

        const asset = await FileAsset.create({ course: course._id, uploadedBy: inst._id, status: "attached", visibility: "enrolled", kind: "document", originalName: "m.pdf", storageKey: "missing.pdf", mimeType: "application/pdf", size: 100 });
        const sess = await createSessionCookie(token, course._id);
        expect((await request(app).get(`/api/files/${asset._id}`).set("Cookie", sess)).statusCode).toBe(404);

        mockStore.set("lms/files/missing.pdf", { body: PDF_BYTES, contentType: "application/pdf", lastModified: new Date(), etag: '"p"' });
        mockSend.mockImplementationOnce(async () => { throw mockInvalidRangeError(); });
        expect((await request(app).get(`/api/files/${asset._id}`).set("Cookie", sess).set("Range", "bytes=0-1")).statusCode).toBe(416);
    });

    it("lists local stored objects, ignores missing directories, and tallies S3 reaper delete failures", async () => {
        const fsPromises = require("fs/promises");
        const path = require("path");
        delete process.env.STORAGE_DRIVER;
        await storageService.ensureUploadDirs();
        await fsPromises.writeFile(path.join(storageService.getFilesDir(), "local-obj.png"), PNG_BYTES);
        await fsPromises.mkdir(path.join(storageService.getFilesDir(), "subdir"), { recursive: true });
        const listed = await storageService.listStoredObjects();
        expect(listed.some((item) => item.key === "local-obj.png")).toBe(true);
        expect(listed.some((item) => item.key === "subdir")).toBe(false);

        enableS3Env();
        const oldDate = new Date(Date.now() - 2 * 3600_000);
        mockStore.set("lms/files/fail-del.png", { body: PNG_BYTES, contentType: "image/png", lastModified: oldDate, etag: '"f"' });
        jest.spyOn(storageService, "deleteObject").mockRejectedValueOnce(new Error("boom"));
        const res = await mediaReaperService.runReaperCycle();
        expect(res).toMatchObject({ skipped: false, tmpSwept: 0, failures: 1 });
        await expect(storageService.deleteObject("nonexistent-key.png")).resolves.toBeUndefined();
    });
});

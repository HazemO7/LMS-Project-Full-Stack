process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { Readable: mockReadable } = require('stream');

const mockStore = new Map();
const mockSendEmailChangeVerificationEmail = jest.fn();
const mockSendEmailChangedNoticeEmail = jest.fn();

const mockNotFoundError = () => {
    const err = new Error('NotFound');
    err.name = 'NotFound';
    err.$metadata = { httpStatusCode: 404 };
    return err;
};

jest.mock('@aws-sdk/client-s3', () => {
    const makeCommand = (name) =>
        class {
            constructor(input) {
                this.commandName = name;
                this.input = input;
            }
        };
    return {
        S3Client: jest.fn().mockImplementation(() => ({
            send: async (cmd) => {
                const { commandName, input } = cmd;
                if (commandName === 'HeadObjectCommand') {
                    const item = mockStore.get(input.Key);
                    if (!item) throw mockNotFoundError();
                    return { ContentLength: item.body.length, ContentType: item.contentType, ETag: item.etag };
                }
                if (commandName === 'GetObjectCommand') {
                    const item = mockStore.get(input.Key);
                    if (!item) throw mockNotFoundError();
                    const slice = input.Range
                        ? item.body.subarray(0, 512)
                        : item.body;
                    return {
                        Body: mockReadable.from([slice]),
                        ContentLength: slice.length,
                        ETag: item.etag,
                        LastModified: item.lastModified,
                    };
                }
                if (commandName === 'CopyObjectCommand') {
                    const sourceKey = decodeURIComponent(input.CopySource.slice(input.Bucket.length + 1));
                    const source = mockStore.get(sourceKey);
                    if (!source) throw mockNotFoundError();
                    mockStore.set(input.Key, { ...source, contentType: input.ContentType });
                    return { CopyObjectResult: { ETag: source.etag } };
                }
                if (commandName === 'DeleteObjectCommand') {
                    mockStore.delete(input.Key);
                    return {};
                }
                if (commandName === 'ListObjectsV2Command') {
                    const contents = [...mockStore.entries()]
                        .filter(([key]) => key.startsWith(input.Prefix || ''))
                        .map(([Key, val]) => ({ Key, LastModified: val.lastModified }));
                    return { Contents: contents, IsTruncated: false };
                }
                return {};
            },
        })),
        PutObjectCommand: makeCommand('PutObjectCommand'),
        HeadObjectCommand: makeCommand('HeadObjectCommand'),
        GetObjectCommand: makeCommand('GetObjectCommand'),
        CopyObjectCommand: makeCommand('CopyObjectCommand'),
        DeleteObjectCommand: makeCommand('DeleteObjectCommand'),
        ListObjectsV2Command: makeCommand('ListObjectsV2Command'),
    };
});

jest.mock('@aws-sdk/s3-request-presigner', () => ({
    getSignedUrl: jest.fn(async (_client, cmd) => `https://mock-s3.example.com/${cmd.input.Key}?sig=test`),
}));

jest.mock('../services/emailService', () => ({
    escapeHtml: (value) => String(value ?? ''),
    sendPasswordResetEmail: jest.fn(),
    sendStaffOnboardingEmail: jest.fn(),
    sendEmailChangeVerificationEmail: mockSendEmailChangeVerificationEmail,
    sendEmailChangedNoticeEmail: mockSendEmailChangedNoticeEmail,
}));

jest.mock('../middleware/rateLimiter', () => {
    const pass = (_req, _res, next) => next();
    return {
        forgotPasswordLimiter: pass,
        resetPasswordLimiter: pass,
        changePasswordLimiter: pass,
        loginLimiter: pass,
        uploadLimiter: pass,
        uploadCompleteLimiter: pass,
        mediaSessionLimiter: pass,
        submissionUploadLimiter: pass,
        submissionCompleteLimiter: pass,
        gradebookExportLimiter: pass,
        emailChangeLimiter: pass,
    };
});

const request = require('supertest');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../../app');
const User = require('../models/User');
const FileAsset = require('../models/FileAsset');
const PendingDeletion = require('../models/PendingDeletion');
const ConsumedUploadTicket = require('../models/ConsumedUploadTicket');
const PlatformSettings = require('../models/PlatformSettings');
const storageService = require('../services/storageService');
const mediaReaperService = require('../services/mediaReaperService');
const { executeUserDeletion } = require('../services/adminGovernanceHelper');
const sanitizeUrlForLog = require('../utils/sanitizeUrlForLog');
const AppError = require('../utils/AppError');

const VALID_PNG = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]);

let mongoServer;
let tempUploadRoot;

const createAndLoginUser = async (overrides = {}) => {
    const rawPassword = overrides.rawPassword || 'Password123!';
    const user = await User.create({
        name: 'Profile Learner',
        email: 'learner@example.com',
        password: overrides.password === null ? null : await bcrypt.hash(rawPassword, 10),
        role: 'student',
        authProviders: overrides.password === null ? ['google'] : ['local'],
        ...overrides,
    });
    if (overrides.password === null) return { user, token: null, rawPassword };
    const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: user.email, password: rawPassword });
    expect(loginRes.statusCode).toBe(200);
    return { user, token: loginRes.body.token, rawPassword };
};

const flushImmediate = () => new Promise((resolve) => setTimeout(resolve, 40));

beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await User.syncIndexes();
    tempUploadRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lms-avatar-test-'));
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
    if (tempUploadRoot) {
        await fs.rm(tempUploadRoot, { recursive: true, force: true });
    }
});

beforeEach(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';
    process.env.STORAGE_DRIVER = 'local';
    process.env.UPLOAD_ROOT = tempUploadRoot;
    delete process.env.AWS_REGION;
    delete process.env.AWS_S3_BUCKET;
    storageService.resetClientCache();
    mockStore.clear();
    mockSendEmailChangeVerificationEmail.mockReset().mockResolvedValue({ mocked: false });
    mockSendEmailChangedNoticeEmail.mockReset().mockResolvedValue({ mocked: false });
    await User.deleteMany({});
    await FileAsset.deleteMany({});
    await PendingDeletion.deleteMany({});
    await ConsumedUploadTicket.deleteMany({});
    await PlatformSettings.deleteMany({});
    await storageService.ensureUploadDirs();
});

describe('Profile Refinement: Identity Fields, Verified Email Change & Avatars', () => {
    describe('PATCH /api/users/me enhanced fields & email guard', () => {
        it('allows students to save headline, bio, location, and valid socialLinks', async () => {
            const { token } = await createAndLoginUser({ email: 'rich-student@example.com' });
            const res = await request(app)
                .patch('/api/users/me')
                .set('Authorization', `Bearer ${token}`)
                .send({
                    name: 'Sara Ahmed',
                    email: 'rich-student@example.com',
                    specialty: 'CS Undergraduate',
                    location: 'Cairo, Egypt',
                    bio: 'Learning systems engineering and distributed databases.',
                    socialLinks: {
                        website: 'https://sara.dev',
                        github: 'https://github.com/sara',
                        linkedin: 'https://linkedin.com/in/sara',
                    },
                });

            expect(res.statusCode).toBe(200);
            expect(res.body.data.name).toBe('Sara Ahmed');
            expect(res.body.data.specialty).toBe('CS Undergraduate');
            expect(res.body.data.location).toBe('Cairo, Egypt');
            expect(res.body.data.bio).toBe('Learning systems engineering and distributed databases.');
            expect(res.body.data.socialLinks).toEqual({
                website: 'https://sara.dev',
                github: 'https://github.com/sara',
                linkedin: 'https://linkedin.com/in/sara',
            });
        });

        it('rejects invalid name lengths, oversized fields, XSS social URLs, and direct email swaps', async () => {
            const { token } = await createAndLoginUser({ email: 'validate@example.com' });

            expect(
                (await request(app).patch('/api/users/me').set('Authorization', `Bearer ${token}`).send({ name: 'A' })).statusCode
            ).toBe(400);

            expect(
                (await request(app).patch('/api/users/me').set('Authorization', `Bearer ${token}`).send({ bio: 'x'.repeat(501) })).statusCode
            ).toBe(400);

            expect(
                (await request(app).patch('/api/users/me').set('Authorization', `Bearer ${token}`).send({ specialty: 'x'.repeat(101) })).statusCode
            ).toBe(400);

            expect(
                (await request(app).patch('/api/users/me').set('Authorization', `Bearer ${token}`).send({ location: 'x'.repeat(101) })).statusCode
            ).toBe(400);

            const xssRes = await request(app)
                .patch('/api/users/me')
                .set('Authorization', `Bearer ${token}`)
                .send({ socialLinks: { website: 'javascript:alert(1)' } });
            expect(xssRes.statusCode).toBe(400);
            expect(xssRes.body.message).toBe('Social links must use valid http or https URLs.');

            const badEmailRes = await request(app)
                .patch('/api/users/me')
                .set('Authorization', `Bearer ${token}`)
                .send({ email: 'not-an-email' });
            expect(badEmailRes.statusCode).toBe(400);
            expect(badEmailRes.body.message).toBe('Please enter a valid email address.');

            const swapEmailRes = await request(app)
                .patch('/api/users/me')
                .set('Authorization', `Bearer ${token}`)
                .send({ email: 'other@example.com' });
            expect(swapEmailRes.statusCode).toBe(400);
            expect(swapEmailRes.body.message).toBe('Use the verified email change flow to update your email address.');
        });
    });

    describe('Verified Email Change Lifecycle', () => {
        it('completes request -> resend cooldown -> cancel -> re-request -> verify -> replay rejected', async () => {
            const { user, token, rawPassword } = await createAndLoginUser({ email: 'old@example.com' });

            // Wrong password rejected
            const wrongPw = await request(app)
                .post('/api/users/me/email-change')
                .set('Authorization', `Bearer ${token}`)
                .send({ newEmail: 'new@example.com', currentPassword: 'WrongPassword!' });
            expect(wrongPw.statusCode).toBe(401);

            // Missing password rejected
            const missingPw = await request(app)
                .post('/api/users/me/email-change')
                .set('Authorization', `Bearer ${token}`)
                .send({ newEmail: 'new@example.com' });
            expect(missingPw.statusCode).toBe(400);

            // Valid request sets pendingEmail and redacts token
            const reqRes = await request(app)
                .post('/api/users/me/email-change')
                .set('Authorization', `Bearer ${token}`)
                .send({ newEmail: 'NEW@Example.com', currentPassword: rawPassword });
            expect(reqRes.statusCode).toBe(200);
            expect(reqRes.body.data.pendingEmail).toBe('new@example.com');
            expect(reqRes.body.data.pendingEmailToken).toBeUndefined();
            expect(reqRes.body.data.email).toBe('old@example.com');
            expect(mockSendEmailChangeVerificationEmail).toHaveBeenCalledTimes(1);

            // Resend inside 60s cooldown returns 429
            const fastResend = await request(app)
                .post('/api/users/me/email-change/resend')
                .set('Authorization', `Bearer ${token}`);
            expect(fastResend.statusCode).toBe(429);

            // After cooldown, resend rotates token
            await User.updateOne(
                { _id: user._id },
                { $set: { pendingEmailRequestedAt: new Date(Date.now() - 61_000) } }
            );
            const firstToken = mockSendEmailChangeVerificationEmail.mock.calls[0][0].verifyUrl.split('/verify-email/')[1];
            const resendRes = await request(app)
                .post('/api/users/me/email-change/resend')
                .set('Authorization', `Bearer ${token}`);
            expect(resendRes.statusCode).toBe(200);
            const rotatedToken = mockSendEmailChangeVerificationEmail.mock.calls[1][0].verifyUrl.split('/verify-email/')[1];
            expect(rotatedToken).not.toBe(firstToken);

            // Old token is rejected
            const oldVerify = await request(app).put(`/api/users/verify-email/${firstToken}`);
            expect(oldVerify.statusCode).toBe(400);

            // Cancel clears pending fields
            const cancelRes = await request(app)
                .delete('/api/users/me/email-change')
                .set('Authorization', `Bearer ${token}`);
            expect(cancelRes.statusCode).toBe(200);
            expect(cancelRes.body.data.pendingEmail).toBeNull();

            // Re-request & verify unauthenticated
            await request(app)
                .post('/api/users/me/email-change')
                .set('Authorization', `Bearer ${token}`)
                .send({ newEmail: 'final@example.com', currentPassword: rawPassword });
            const finalToken = mockSendEmailChangeVerificationEmail.mock.calls[2][0].verifyUrl.split('/verify-email/')[1];

            const verifyRes = await request(app).put(`/api/users/verify-email/${finalToken}`);
            expect(verifyRes.statusCode).toBe(200);
            expect(verifyRes.body.email).toBe('final@example.com');
            await flushImmediate();
            expect(mockSendEmailChangedNoticeEmail).toHaveBeenCalledTimes(1);

            // Replay fails
            const replayRes = await request(app).put(`/api/users/verify-email/${finalToken}`);
            expect(replayRes.statusCode).toBe(400);

            const refreshed = await User.findById(user._id);
            expect(refreshed.email).toBe('final@example.com');
            expect(refreshed.pendingEmail).toBeNull();
            expect(refreshed.pendingEmailToken).toBeUndefined();
        });

        it('blocks email changes on Google-linked accounts and rolls back on SMTP 503', async () => {
            const { user: dualUser, token: dualToken, rawPassword } = await createAndLoginUser({
                email: 'dual@example.com',
                googleId: 'google-sub-dual',
                authProviders: ['local', 'google'],
            });
            const dualRes = await request(app)
                .post('/api/users/me/email-change')
                .set('Authorization', `Bearer ${dualToken}`)
                .send({ newEmail: 'other@example.com', currentPassword: rawPassword });
            expect(dualRes.statusCode).toBe(400);
            expect(dualRes.body.message).toBe('Unlink Google Sign-In before changing your email address.');
            expect(dualUser.email).toBe('dual@example.com');

            // Passwordless Google-only account guard
            const { user: pwlessUser } = await createAndLoginUser({
                email: 'pwless-google@example.com',
                password: null,
                googleId: 'google-sub-pwless',
                authProviders: ['google'],
            });
            const jwt = require('jsonwebtoken');
            const pwlessToken = jwt.sign(
                { id: pwlessUser._id, role: pwlessUser.role, tokenVersion: 0 },
                process.env.JWT_SECRET,
                { expiresIn: '1h' }
            );
            const pwlessRes = await request(app)
                .post('/api/users/me/email-change')
                .set('Authorization', `Bearer ${pwlessToken}`)
                .send({ newEmail: 'other2@example.com' });
            expect(pwlessRes.statusCode).toBe(400);
            expect(pwlessRes.body.message).toBe(
                'Set a local password and unlink Google Sign-In before changing your email address.'
            );

            // URL redaction masks /verify-email/<token>
            expect(sanitizeUrlForLog('/api/users/verify-email/secret-token?x=1')).toBe(
                '/api/users/verify-email/[REDACTED]'
            );

            // SMTP failure rolls back pending email fields cleanly
            const { user: localUser, token: localToken, rawPassword: localPw } = await createAndLoginUser({
                email: 'rollback@example.com',
            });
            mockSendEmailChangeVerificationEmail.mockRejectedValueOnce(
                new AppError('Email service temporarily unavailable', 503)
            );
            const smtpFail = await request(app)
                .post('/api/users/me/email-change')
                .set('Authorization', `Bearer ${localToken}`)
                .send({ newEmail: 'target@example.com', currentPassword: localPw });
            expect(smtpFail.statusCode).toBe(503);

            const reloaded = await User.findById(localUser._id);
            expect(reloaded.pendingEmail).toBeNull();
            expect(reloaded.pendingEmailToken).toBeUndefined();

            // SMTP failure rollback preserves a newer request installed concurrently
            mockSendEmailChangeVerificationEmail.mockImplementationOnce(async () => {
                await User.updateOne(
                    { _id: localUser._id },
                    { $set: { pendingEmail: 'newer@example.com', pendingEmailToken: 'newer-hash' } }
                );
                throw new AppError('Email service temporarily unavailable', 503);
            });
            const racedFail = await request(app)
                .post('/api/users/me/email-change')
                .set('Authorization', `Bearer ${localToken}`)
                .send({ newEmail: 'stale@example.com', currentPassword: localPw });
            expect(racedFail.statusCode).toBe(503);
            const preserved = await User.findById(localUser._id);
            expect(preserved.pendingEmail).toBe('newer@example.com');
            expect(preserved.pendingEmailToken).toBe('newer-hash');

            // Resend fails with 409 without emailing when request changed concurrently
            await User.updateOne(
                { _id: localUser._id },
                { $set: { pendingEmailRequestedAt: new Date(Date.now() - 61_000), pendingEmailExpire: new Date(Date.now() + 60_000) } }
            );
            const origFindOne = User.findOne;
            const sentCountBefore = mockSendEmailChangeVerificationEmail.mock.calls.length;
            const resendRaceSpy = jest.spyOn(User, 'findOne').mockImplementation(function (filter, ...args) {
                const query = origFindOne.call(this, filter, ...args);
                if (filter && filter.email === 'newer@example.com') {
                    resendRaceSpy.mockRestore();
                    return query.then(async (doc) => {
                        await User.updateOne(
                            { _id: localUser._id },
                            { $set: { pendingEmail: 'switched@example.com', pendingEmailToken: 'switched-hash' } }
                        );
                        return doc;
                    });
                }
                return query;
            });
            try {
                const resendConflict = await request(app)
                    .post('/api/users/me/email-change/resend')
                    .set('Authorization', `Bearer ${localToken}`);
                expect(resendConflict.statusCode).toBe(409);
                expect(mockSendEmailChangeVerificationEmail.mock.calls.length).toBe(sentCountBefore);
            } finally {
                resendRaceSpy.mockRestore();
            }
        });

        it('returns 409 when pending email was claimed before verification', async () => {
            const { token, rawPassword } = await createAndLoginUser({ email: 'first@example.com' });
            await request(app)
                .post('/api/users/me/email-change')
                .set('Authorization', `Bearer ${token}`)
                .send({ newEmail: 'race@example.com', currentPassword: rawPassword });
            const verifyToken = mockSendEmailChangeVerificationEmail.mock.calls[0][0].verifyUrl.split('/verify-email/')[1];

            await createAndLoginUser({ email: 'race@example.com' });
            const verifyRes = await request(app).put(`/api/users/verify-email/${verifyToken}`);
            expect(verifyRes.statusCode).toBe(409);
            expect(verifyRes.body.message).toBe('Account Already Exist');
        });
    });

    describe('Avatar Upload, Delivery, Replacement, Reaper Safety & Deletion Cleanup', () => {
        it('uploads, serves publicly, rejects spoofed/oversized files, replaces, and deletes avatars locally', async () => {
            const { user, token } = await createAndLoginUser({ email: 'avatar@example.com' });

            // Upload valid PNG
            const upload1 = await request(app)
                .post('/api/users/me/avatar')
                .set('Authorization', `Bearer ${token}`)
                .attach('file', VALID_PNG, { filename: 'me.png', contentType: 'image/png' });
            expect(upload1.statusCode).toBe(200);
            const avatarId1 = upload1.body.data.avatar;
            expect(avatarId1).toBeTruthy();

            // Served publicly without auth cookie
            const fetch1 = await request(app).get(`/api/files/${avatarId1}`);
            expect(fetch1.statusCode).toBe(200);
            expect(fetch1.headers['content-type']).toMatch(/image\/png/);

            // Non-attached avatar with course: null returns 404 safely without reading asset.course
            const pendingAvatar = await FileAsset.create({
                course: null,
                uploadedBy: user._id,
                status: 'pending',
                visibility: 'avatar',
                kind: 'image',
                originalName: 'pending.png',
                storageKey: 'pending-avatar.png',
                mimeType: 'image/png',
                size: VALID_PNG.length,
            });
            expect((await request(app).get(`/api/files/${pendingAvatar._id}`)).statusCode).toBe(404);
            await FileAsset.deleteOne({ _id: pendingAvatar._id });

            // Reaper keeps attached avatar
            const reaperRes = await mediaReaperService.runReaperCycle({ orphanMaxAgeMs: 0 });
            expect(reaperRes.skipped).toBe(false);
            expect(await FileAsset.findById(avatarId1)).toBeTruthy();

            // Reject spoofed SVG masquerading as PNG
            const spoofed = await request(app)
                .post('/api/users/me/avatar')
                .set('Authorization', `Bearer ${token}`)
                .attach('file', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), {
                    filename: 'evil.png',
                    contentType: 'image/png',
                });
            expect(spoofed.statusCode).toBe(415);

            // Reject > 5 MB file
            const oversized = Buffer.alloc(5 * 1024 * 1024 + 100);
            VALID_PNG.copy(oversized);
            const tooBig = await request(app)
                .post('/api/users/me/avatar')
                .set('Authorization', `Bearer ${token}`)
                .attach('file', oversized, { filename: 'big.png', contentType: 'image/png' });
            expect(tooBig.statusCode).toBe(413);

            // Replace avatar and confirm old asset is removed
            const upload2 = await request(app)
                .post('/api/users/me/avatar')
                .set('Authorization', `Bearer ${token}`)
                .attach('file', VALID_PNG, { filename: 'me2.png', contentType: 'image/png' });
            expect(upload2.statusCode).toBe(200);
            const avatarId2 = upload2.body.data.avatar;
            expect(avatarId2).not.toBe(avatarId1);
            await flushImmediate();
            expect((await request(app).get(`/api/files/${avatarId1}`)).statusCode).toBe(404);

            // Remove avatar
            const delRes = await request(app)
                .delete('/api/users/me/avatar')
                .set('Authorization', `Bearer ${token}`);
            expect(delRes.statusCode).toBe(200);
            expect(delRes.body.data.avatar).toBeNull();
            await flushImmediate();
            expect((await request(app).get(`/api/files/${avatarId2}`)).statusCode).toBe(404);
            expect((await User.findById(user._id)).avatar).toBeNull();
        });

        it('supports direct-to-S3 avatar presign/complete and cleans up avatar on user deletion', async () => {
            process.env.STORAGE_DRIVER = 's3';
            process.env.AWS_REGION = 'eu-central-1';
            process.env.AWS_S3_BUCKET = 'mock-bucket';
            storageService.resetClientCache();

            const { user } = await createAndLoginUser({ email: 's3-avatar@example.com' });
            const loginRes = await request(app)
                .post('/api/auth/login')
                .send({ email: 's3-avatar@example.com', password: 'Password123!' });
            const token = loginRes.body.token;

            const presignRes = await request(app)
                .post('/api/users/me/avatar/presign')
                .set('Authorization', `Bearer ${token}`)
                .send({ originalName: 'pic.png', size: VALID_PNG.length, mimeType: 'image/png' });
            expect(presignRes.statusCode).toBe(200);
            const { uploadUrl, uploadTicket } = presignRes.body.data;
            const stagingKey = uploadUrl.split('.example.com/')[1].split('?')[0];
            mockStore.set(stagingKey, {
                body: VALID_PNG,
                contentType: 'image/png',
                etag: '"etag-avatar"',
                lastModified: new Date(),
            });

            const completeRes = await request(app)
                .post('/api/users/me/avatar/complete')
                .set('Authorization', `Bearer ${token}`)
                .send({ uploadTicket });
            expect(completeRes.statusCode).toBe(200);
            const avatarId = completeRes.body.data.avatar;
            expect(avatarId).toBeTruthy();

            const { user: superAdmin } = await createAndLoginUser({
                email: 'super@example.com',
                role: 'super_admin',
            });
            const delOutcome = await executeUserDeletion({
                user: { _id: superAdmin._id },
                params: { id: String(user._id) },
                ip: '127.0.0.1',
                id: 'req-del',
            });
            expect(delOutcome.status).toBe(200);
            await flushImmediate();
            expect(await FileAsset.findById(avatarId)).toBeNull();
        });
    });
});

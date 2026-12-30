process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const mockVerifyIdToken = jest.fn();
const mockSendPasswordResetEmail = jest.fn();

jest.mock('google-auth-library', () => ({
    OAuth2Client: jest.fn().mockImplementation(() => ({
        verifyIdToken: mockVerifyIdToken,
    })),
}));

jest.mock('../services/emailService', () => ({
    escapeHtml: (value) => String(value ?? ''),
    sendPasswordResetEmail: mockSendPasswordResetEmail,
    sendStaffOnboardingEmail: jest.fn(),
    sendEmailChangeVerificationEmail: jest.fn(),
    sendEmailChangedNoticeEmail: jest.fn(),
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
const PlatformSettings = require('../models/PlatformSettings');

const TEST_CLIENT_ID = '1234567890-test.apps.googleusercontent.com';
const VALID_CREDENTIAL = 'header.payload.signature-token-value';

let mongoServer;

const mockGoogleTicket = (overrides = {}) => {
    const payload = {
        iss: 'https://accounts.google.com',
        aud: TEST_CLIENT_ID,
        sub: 'google-sub-12345',
        email: 'learner@example.com',
        email_verified: true,
        name: 'Google Learner',
        ...overrides,
    };
    mockVerifyIdToken.mockResolvedValueOnce({
        getPayload: () => payload,
    });
};

const createLocalUser = async (overrides = {}) => {
    const password = overrides.rawPassword || 'Password123!';
    const user = await User.create({
        name: 'Local Student',
        email: 'local@example.com',
        password: await bcrypt.hash(password, 10),
        role: 'student',
        authProviders: ['local'],
        ...overrides,
    });
    return { user, password };
};

const loginWithPassword = async (email, password) => {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    expect(res.statusCode).toBe(200);
    return res.body.token;
};

beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await User.syncIndexes();
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
});

beforeEach(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';
    process.env.GOOGLE_CLIENT_ID = TEST_CLIENT_ID;
    mockVerifyIdToken.mockReset();
    mockSendPasswordResetEmail.mockReset();
    mockSendPasswordResetEmail.mockResolvedValue(undefined);
    await User.deleteMany({});
    await PlatformSettings.deleteMany({});
});

afterEach(() => {
    delete process.env.GOOGLE_CLIENT_ID;
});

describe('Google OAuth 2.0 Authentication & Explicit Account Linking', () => {
    describe('GET /api/auth/providers', () => {
        it('returns disabled when GOOGLE_CLIENT_ID is unset', async () => {
            delete process.env.GOOGLE_CLIENT_ID;
            const res = await request(app).get('/api/auth/providers');
            expect(res.statusCode).toBe(200);
            expect(res.body).toEqual({
                google: { enabled: false, clientId: null },
            });
        });

        it('returns enabled and clientId when GOOGLE_CLIENT_ID is configured', async () => {
            const res = await request(app).get('/api/auth/providers');
            expect(res.statusCode).toBe(200);
            expect(res.body).toEqual({
                google: { enabled: true, clientId: TEST_CLIENT_ID },
            });
        });
    });

    describe('POST /api/auth/google validation & token checks', () => {
        it('returns 503 when GOOGLE_CLIENT_ID is not configured', async () => {
            delete process.env.GOOGLE_CLIENT_ID;
            const res = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(res.statusCode).toBe(503);
            expect(res.body.message).toBe('Google Sign-In is not configured on the server.');
        });

        it('rejects missing or blank JWT_SECRET before provisioning a Google account', async () => {
            const originalSecret = process.env.JWT_SECRET;
            try {
                process.env.JWT_SECRET = '   ';
                mockGoogleTicket({ sub: 'google-no-secret', email: 'nosecret@example.com' });
                const res = await request(app)
                    .post('/api/auth/google')
                    .send({ credential: VALID_CREDENTIAL });
                expect(res.statusCode).toBe(500);
                expect(mockVerifyIdToken).not.toHaveBeenCalled();
                expect(await User.countDocuments({})).toBe(0);
            } finally {
                process.env.JWT_SECRET = originalSecret;
            }
        });

        it('rejects missing or too-short credentials with 400', async () => {
            const missingRes = await request(app).post('/api/auth/google').send({});
            expect(missingRes.statusCode).toBe(400);

            const shortRes = await request(app).post('/api/auth/google').send({ credential: 'abc' });
            expect(shortRes.statusCode).toBe(400);
        });

        it('rejects invalid or expired Google tokens with 401', async () => {
            mockVerifyIdToken.mockRejectedValueOnce(new Error('Token used too late'));
            const res = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(res.statusCode).toBe(401);
            expect(res.body.message).toBe('Invalid or expired Google credential.');
        });

        it('rejects wrong issuer, wrong audience, and unverified email with 401', async () => {
            mockGoogleTicket({ iss: 'https://evil.example.com' });
            const badIss = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(badIss.statusCode).toBe(401);

            mockGoogleTicket({ aud: 'other-client.apps.googleusercontent.com' });
            const badAud = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(badAud.statusCode).toBe(401);

            mockGoogleTicket({ email_verified: false });
            const unverified = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(unverified.statusCode).toBe(401);
            expect(unverified.body.message).toBe('Google account email is not verified.');
        });
    });

    describe('Provisioning, returning login, and account eligibility', () => {
        it('provisions a new passwordless student and exposes safe flags without leaking googleId', async () => {
            mockGoogleTicket({
                sub: 'google-new-1',
                email: 'NewStudent@Example.COM',
                name: 'New Student',
            });

            const res = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(res.statusCode).toBe(200);
            expect(res.body.isNewUser).toBe(true);
            expect(res.body.role).toBe('student');
            expect(res.body.token).toBeTruthy();

            const dbUser = await User.findOne({ email: 'newstudent@example.com' });
            expect(dbUser).toBeTruthy();
            expect(dbUser.password).toBeNull();
            expect(dbUser.googleId).toBe('google-new-1');
            expect(dbUser.authProviders).toEqual(['google']);

            const meRes = await request(app)
                .get('/api/users/me')
                .set('Authorization', `Bearer ${res.body.token}`);
            expect(meRes.statusCode).toBe(200);
            expect(meRes.body.data.hasPassword).toBe(false);
            expect(meRes.body.data.hasGoogleLinked).toBe(true);
            expect(meRes.body.data.authProviders).toEqual(['google']);
            expect(meRes.body.data.googleId).toBeUndefined();
            expect(meRes.body.data.password).toBeUndefined();
        });

        it('allows returning Google users to sign in with isNewUser=false without duplicating', async () => {
            mockGoogleTicket({ sub: 'google-repeat', email: 'repeat@example.com' });
            const first = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(first.statusCode).toBe(200);
            expect(first.body.isNewUser).toBe(true);

            // Logout increments tokenVersion; the next Google login must embed the bumped version.
            const logoutRes = await request(app)
                .post('/api/auth/logout')
                .set('Authorization', `Bearer ${first.body.token}`);
            expect(logoutRes.statusCode).toBe(200);

            const staleMe = await request(app)
                .get('/api/users/me')
                .set('Authorization', `Bearer ${first.body.token}`);
            expect(staleMe.statusCode).toBe(401);

            mockGoogleTicket({ sub: 'google-repeat', email: 'repeat@example.com' });
            const second = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(second.statusCode).toBe(200);
            expect(second.body.isNewUser).toBe(false);
            expect(await User.countDocuments({ email: 'repeat@example.com' })).toBe(1);

            const freshMe = await request(app)
                .get('/api/users/me')
                .set('Authorization', `Bearer ${second.body.token}`);
            expect(freshMe.statusCode).toBe(200);
        });

        it('enforces allowPublicRegistration=false for new Google users while allowing existing linked users', async () => {
            await User.create({
                name: 'Existing Google User',
                email: 'existing-g@example.com',
                googleId: 'google-existing',
                password: null,
                authProviders: ['google'],
                role: 'student',
            });
            const settings = await PlatformSettings.getSingleton();
            settings.allowPublicRegistration = false;
            await settings.save();

            mockGoogleTicket({ sub: 'google-brand-new', email: 'blocked@example.com' });
            const blockedRes = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(blockedRes.statusCode).toBe(403);
            expect(blockedRes.body.message).toBe('Public registration is currently closed by the administrator.');

            mockGoogleTicket({ sub: 'google-existing', email: 'existing-g@example.com' });
            const allowedRes = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(allowedRes.statusCode).toBe(200);
            expect(allowedRes.body.isNewUser).toBe(false);
        });

        it('allows multiple local users without googleId to coexist cleanly', async () => {
            await createLocalUser({ email: 'local1@example.com' });
            await createLocalUser({ email: 'local2@example.com' });
            expect(await User.countDocuments({})).toBe(2);
        });

        it('rejects suspended (403) and locked (423) Google users', async () => {
            await User.create({
                name: 'Suspended User',
                email: 'suspended@example.com',
                googleId: 'google-suspended',
                password: null,
                authProviders: ['google'],
                isActive: false,
            });
            mockGoogleTicket({ sub: 'google-suspended', email: 'suspended@example.com' });
            const suspendedRes = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(suspendedRes.statusCode).toBe(403);
            expect(suspendedRes.body.code).toBe('ACCOUNT_SUSPENDED');

            const lockUntil = new Date(Date.now() + 5 * 60 * 1000);
            await User.create({
                name: 'Locked User',
                email: 'locked@example.com',
                googleId: 'google-locked',
                password: null,
                authProviders: ['google'],
                lockUntil,
            });
            mockGoogleTicket({ sub: 'google-locked', email: 'locked@example.com' });
            const lockedRes = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(lockedRes.statusCode).toBe(423);
            expect(lockedRes.body.lockedUntil).toBeTruthy();
        });
    });

    describe('Pre-hijacking prevention & explicit link/unlink', () => {
        it('returns 409 EMAIL_EXISTS_USE_PASSWORD for unlinked existing local accounts', async () => {
            await createLocalUser({ email: 'victim@example.com' });
            mockGoogleTicket({ sub: 'google-attacker-check', email: 'victim@example.com' });

            const res = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(res.statusCode).toBe(409);
            expect(res.body.code).toBe('EMAIL_EXISTS_USE_PASSWORD');

            const unchanged = await User.findOne({ email: 'victim@example.com' });
            expect(unchanged.googleId).toBeUndefined();

            // Also catches legacy mixed-case local records.
            await createLocalUser({ email: 'LegacyCase@Example.com' });
            mockGoogleTicket({ sub: 'google-legacy-case', email: 'legacycase@example.com' });
            const legacyRes = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(legacyRes.statusCode).toBe(409);
            expect(legacyRes.body.code).toBe('EMAIL_EXISTS_USE_PASSWORD');
        });

        it('links a matching Google account, enables Google login, and allows unlinking when password exists', async () => {
            const { user, password } = await createLocalUser({ email: 'dual@example.com' });
            const token = await loginWithPassword(user.email, password);

            mockGoogleTicket({ sub: 'google-dual', email: 'dual@example.com' });
            const linkRes = await request(app)
                .post('/api/auth/google/link')
                .set('Authorization', `Bearer ${token}`)
                .send({ credential: VALID_CREDENTIAL });
            expect(linkRes.statusCode).toBe(200);
            expect(linkRes.body.data.hasPassword).toBe(true);
            expect(linkRes.body.data.hasGoogleLinked).toBe(true);
            expect(linkRes.body.data.authProviders).toEqual(expect.arrayContaining(['local', 'google']));
            expect(linkRes.body.data.googleId).toBeUndefined();

            mockGoogleTicket({ sub: 'google-dual', email: 'dual@example.com' });
            const googleLoginRes = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(googleLoginRes.statusCode).toBe(200);
            expect(googleLoginRes.body.isNewUser).toBe(false);

            const unlinkRes = await request(app)
                .delete('/api/auth/google/link')
                .set('Authorization', `Bearer ${token}`);
            expect(unlinkRes.statusCode).toBe(200);
            expect(unlinkRes.body.data.hasPassword).toBe(true);
            expect(unlinkRes.body.data.hasGoogleLinked).toBe(false);
            expect(unlinkRes.body.data.authProviders).toEqual(['local']);

            const afterUnlink = await User.findById(user._id);
            expect(afterUnlink.googleId).toBeUndefined();
        });

        it('rejects linking with mismatched email (400) or already-linked googleId (409)', async () => {
            const { user, password } = await createLocalUser({ email: 'owner@example.com' });
            const token = await loginWithPassword(user.email, password);

            mockGoogleTicket({ sub: 'google-mismatch', email: 'other@example.com' });
            const mismatchRes = await request(app)
                .post('/api/auth/google/link')
                .set('Authorization', `Bearer ${token}`)
                .send({ credential: VALID_CREDENTIAL });
            expect(mismatchRes.statusCode).toBe(400);
            expect(mismatchRes.body.message).toBe('Google account email must match your profile email.');

            await User.create({
                name: 'Other Google Owner',
                email: 'taken@example.com',
                googleId: 'google-taken',
                password: null,
                authProviders: ['google'],
            });
            mockGoogleTicket({ sub: 'google-taken', email: 'owner@example.com' });
            const takenRes = await request(app)
                .post('/api/auth/google/link')
                .set('Authorization', `Bearer ${token}`)
                .send({ credential: VALID_CREDENTIAL });
            expect(takenRes.statusCode).toBe(409);
            expect(takenRes.body.message).toBe('This Google account is already linked to another user.');
        });

        it('prevents unlinking Google when no local password is set', async () => {
            mockGoogleTicket({ sub: 'google-only-unlink', email: 'only@example.com' });
            const loginRes = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            expect(loginRes.statusCode).toBe(200);

            const unlinkRes = await request(app)
                .delete('/api/auth/google/link')
                .set('Authorization', `Bearer ${loginRes.body.token}`);
            expect(unlinkRes.statusCode).toBe(400);
            expect(unlinkRes.body.message).toBe('Set a local password before unlinking Google Sign-In.');
        });
    });

    describe('Passwordless user safety on password endpoints', () => {
        it('handles login, change-password, PATCH /users/me, and reset-password safely', async () => {
            mockGoogleTicket({ sub: 'google-pwless', email: 'pwless@example.com' });
            const googleRes = await request(app)
                .post('/api/auth/google')
                .send({ credential: VALID_CREDENTIAL });
            const token = googleRes.body.token;

            const badLogin = await request(app)
                .post('/api/auth/login')
                .send({ email: 'pwless@example.com', password: 'Password123!' });
            expect(badLogin.statusCode).toBe(401);
            expect(badLogin.body.message).toBe('Invalid email or password');

            const changePwRes = await request(app)
                .put('/api/auth/change-password')
                .set('Authorization', `Bearer ${token}`)
                .send({ currentPassword: 'Password123!', newPassword: 'NewPassword123!' });
            expect(changePwRes.statusCode).toBe(400);
            expect(changePwRes.body.message).toBe(
                'This account does not have a local password. Use Forgot Password to set one.'
            );

            const patchMeRes = await request(app)
                .patch('/api/users/me')
                .set('Authorization', `Bearer ${token}`)
                .send({ currentPassword: 'Password123!', password: 'NewPassword123!' });
            expect(patchMeRes.statusCode).toBe(400);
            expect(patchMeRes.body.message).toBe(
                'This account does not have a local password. Use Forgot Password to set one.'
            );

            const forgotRes = await request(app)
                .post('/api/auth/forgot-password')
                .send({ email: 'pwless@example.com' });
            expect(forgotRes.statusCode).toBe(200);
            expect(mockSendPasswordResetEmail).toHaveBeenCalledTimes(1);
            const [, resetUrl] = mockSendPasswordResetEmail.mock.calls[0];
            const resetTokenPlain = resetUrl.split('/reset-password/')[1];
            expect(resetTokenPlain).toBeTruthy();

            const resetRes = await request(app)
                .put(`/api/auth/reset-password/${resetTokenPlain}`)
                .send({ password: 'NewPassword123!' });
            expect(resetRes.statusCode).toBe(200);

            const localToken = await loginWithPassword('pwless@example.com', 'NewPassword123!');
            const meRes = await request(app)
                .get('/api/users/me')
                .set('Authorization', `Bearer ${localToken}`);
            expect(meRes.statusCode).toBe(200);
            expect(meRes.body.data.hasPassword).toBe(true);
            expect(meRes.body.data.hasGoogleLinked).toBe(true);
            expect(meRes.body.data.authProviders).toEqual(expect.arrayContaining(['local', 'google']));

            const unlinkAfterReset = await request(app)
                .delete('/api/auth/google/link')
                .set('Authorization', `Bearer ${localToken}`);
            expect(unlinkAfterReset.statusCode).toBe(200);
            expect(unlinkAfterReset.body.data.hasGoogleLinked).toBe(false);
        });

        it('supports legacy mixed-case accounts in login, forgot-password, and duplicate register guard', async () => {
            const { password } = await createLocalUser({ email: 'Alice@Example.com' });

            const dupRegister = await request(app)
                .post('/api/auth/register')
                .send({ name: 'Duplicate Alice', email: 'alice@example.com', password: 'Password123!' });
            expect(dupRegister.statusCode).toBe(400);

            const loginRes = await request(app)
                .post('/api/auth/login')
                .send({ email: 'alice@example.com', password });
            expect(loginRes.statusCode).toBe(200);
            expect(loginRes.body.token).toBeTruthy();

            const forgotRes = await request(app)
                .post('/api/auth/forgot-password')
                .send({ email: 'alice@example.com' });
            expect(forgotRes.statusCode).toBe(200);
            expect(mockSendPasswordResetEmail).toHaveBeenCalledTimes(1);
            expect(mockSendPasswordResetEmail.mock.calls[0][0]).toBe('Alice@Example.com');
        });
    });
});

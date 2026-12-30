process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const request = require('supertest');
const bcrypt = require('bcrypt');
const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const nodemailer = require('nodemailer');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../../app');
const User = require('../models/User');
const logger = require('../utils/logger');
const {
    sendPasswordResetEmail,
    sendStaffOnboardingEmail,
    sendEmailChangeVerificationEmail,
    sendEmailChangedNoticeEmail,
} = require('../services/emailService');

const ENV_KEYS = [
    'NODE_ENV',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASS',
    'SMTP_FROM',
    'CLIENT_URL',
];

const SAMPLE_TOKEN = 'b'.repeat(64);
const SAMPLE_RESET_URL = `https://lms.example.com/reset-password/${SAMPLE_TOKEN}?src=email`;
const SAMPLE_TEMP_PASSWORD = 'Temp!Password99';
const SAMPLE_SMTP_PASS = 'smtp-super-secret-value';

const SERVICE_UNAVAILABLE_ERROR = {
    statusCode: 503,
    isOperational: true,
    message: 'Email service temporarily unavailable',
};

const BASE_FORBIDDEN_SECRETS = [
    SAMPLE_TOKEN,
    SAMPLE_RESET_URL,
    'src=email',
    SAMPLE_TEMP_PASSWORD,
    SAMPLE_SMTP_PASS,
];

const clearSmtpEnv = () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.SMTP_FROM;
};

const setValidSmtpEnv = (port = '587') => {
    process.env.SMTP_HOST = 'email-smtp.eu-central-1.amazonaws.com';
    process.env.SMTP_PORT = String(port);
    process.env.SMTP_USER = 'AKIAEXAMPLEUSER';
    process.env.SMTP_PASS = SAMPLE_SMTP_PASS;
    process.env.SMTP_FROM = '"Foundry LMS" <noreply@example.com>';
};

const captureEnvSnapshot = () =>
    Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

const restoreEnvSnapshot = (savedEnv) => {
    if (!savedEnv) return;
    for (const key of ENV_KEYS) {
        if (savedEnv[key] === undefined) delete process.env[key];
        else process.env[key] = savedEnv[key];
    }
};

const spyOnLogger = () => [
    jest.spyOn(logger, 'info').mockImplementation(() => {}),
    jest.spyOn(logger, 'error').mockImplementation(() => {}),
    jest.spyOn(logger, 'warn').mockImplementation(() => {}),
];

const buildOnboardingPayload = (overrides = {}) => ({
    email: 'staff@example.com',
    name: 'Staff User',
    role: 'instructor',
    temporaryPassword: SAMPLE_TEMP_PASSWORD,
    loginUrl: 'https://lms.example.com/login',
    ...overrides,
});

const assertLogsContainNoSecrets = (spies, forbiddenValues) => {
    const serialized = spies
        .flatMap((spy) => spy.mock.calls)
        .map((args) => JSON.stringify(args))
        .join('\n');

    for (const secret of forbiddenValues) {
        if (!secret) continue;
        expect(serialized).not.toContain(secret);
    }
};

const expectNoLeakedSecrets = (spies, extraForbidden = []) =>
    assertLogsContainNoSecrets(spies, [...BASE_FORBIDDEN_SECRETS, ...extraForbidden]);

const expectFailClosedReset = async (transportSpy, logSpies) => {
    await expect(sendPasswordResetEmail('user@example.com', SAMPLE_RESET_URL)).rejects.toMatchObject(
        SERVICE_UNAVAILABLE_ERROR
    );
    expect(transportSpy).not.toHaveBeenCalled();
    expectNoLeakedSecrets(logSpies);
};

describe('emailService fail-closed SMTP & redacted logging (F-02)', () => {
    let savedEnv;
    let transportSpy;
    let logSpies;

    beforeEach(() => {
        savedEnv = captureEnvSnapshot();
        clearSmtpEnv();
        transportSpy = jest.spyOn(nodemailer, 'createTransport');
        logSpies = spyOnLogger();
    });

    afterEach(() => {
        restoreEnvSnapshot(savedEnv);
        jest.restoreAllMocks();
    });

    it.each(['development', 'test'])('allows redacted mock fallback when NODE_ENV=%s and SMTP is unset', async (env) => {
        process.env.NODE_ENV = env;

        await expect(sendPasswordResetEmail('user@example.com', SAMPLE_RESET_URL)).resolves.toBeUndefined();
        const onboarding = await sendStaffOnboardingEmail(
            buildOnboardingPayload({ loginUrl: 'http://localhost:5173/login' })
        );

        expect(onboarding).toEqual({ mocked: true });
        expect(transportSpy).not.toHaveBeenCalled();
        expectNoLeakedSecrets(logSpies);
    });

    it.each([
        'SMTP_HOST',
        'SMTP_PORT',
        'SMTP_USER',
        'SMTP_PASS',
    ])('fails closed with 503 in production when %s is missing', async (missingKey) => {
        process.env.NODE_ENV = 'production';
        setValidSmtpEnv();
        delete process.env[missingKey];

        await expectFailClosedReset(transportSpy, logSpies);
        await expect(sendStaffOnboardingEmail(buildOnboardingPayload())).rejects.toMatchObject(
            SERVICE_UNAVAILABLE_ERROR
        );
        expectNoLeakedSecrets(logSpies);
    });

    it.each(['staging', ''])('fails closed with 503 when NODE_ENV=%s and SMTP is incomplete', async (env) => {
        if (env) process.env.NODE_ENV = env;
        else delete process.env.NODE_ENV;

        await expectFailClosedReset(transportSpy, logSpies);
    });

    it.each(['abc', '0', '65536', '587.5'])('fails closed with 503 in production when SMTP_PORT=%s is invalid', async (badPort) => {
        process.env.NODE_ENV = 'production';
        setValidSmtpEnv(badPort);

        await expectFailClosedReset(transportSpy, logSpies);
    });

    it.each([
        { port: '587', secure: false, requireTLS: true },
        { port: '465', secure: true, requireTLS: false },
    ])('dispatches email over TLS in production on port $port without logging secrets', async ({ port, secure, requireTLS }) => {
        process.env.NODE_ENV = 'production';
        setValidSmtpEnv(port);
        const sendMail = jest.fn().mockResolvedValue({ messageId: 'msg-1' });
        transportSpy.mockReturnValue({ sendMail });

        await sendPasswordResetEmail('user@example.com', SAMPLE_RESET_URL);
        const onboarding = await sendStaffOnboardingEmail(
            buildOnboardingPayload({ name: 'Staff <User>', role: 'admin' })
        );

        expect(onboarding).toEqual({ mocked: false });
        expect(transportSpy).toHaveBeenCalledWith({
            host: 'email-smtp.eu-central-1.amazonaws.com',
            port: Number(port),
            secure,
            requireTLS,
            auth: { user: 'AKIAEXAMPLEUSER', pass: SAMPLE_SMTP_PASS },
        });
        expect(sendMail).toHaveBeenCalledTimes(2);
        expect(sendMail.mock.calls[0][0].html).toContain(SAMPLE_TOKEN);
        expect(sendMail.mock.calls[1][0].html).toContain('Staff &lt;User&gt;');
        expectNoLeakedSecrets(logSpies);
    });

    it('throws 503 and redacts secrets when SMTP sendMail fails in production', async () => {
        process.env.NODE_ENV = 'production';
        setValidSmtpEnv('587');
        transportSpy.mockReturnValue({
            sendMail: jest.fn().mockRejectedValue(new Error('SMTP connection timed out')),
        });

        await expect(sendPasswordResetEmail('user@example.com', SAMPLE_RESET_URL)).rejects.toMatchObject(
            SERVICE_UNAVAILABLE_ERROR
        );
        expectNoLeakedSecrets(logSpies);
    });

    it('handles email-change verification and notice emails in mock, SMTP, and error modes', async () => {
        const verifyUrl = `https://lms.example.com/verify-email/${SAMPLE_TOKEN}`;
        process.env.NODE_ENV = 'test';

        await expect(
            sendEmailChangeVerificationEmail({ email: 'new@example.com', name: 'Learner', verifyUrl })
        ).resolves.toEqual({ mocked: true });
        await expect(
            sendEmailChangedNoticeEmail({ oldEmail: 'old@example.com', newEmail: 'new@example.com', name: 'Learner' })
        ).resolves.toEqual({ mocked: true });
        expectNoLeakedSecrets(logSpies, [verifyUrl]);

        process.env.NODE_ENV = 'production';
        setValidSmtpEnv('587');
        const sendMail = jest.fn().mockResolvedValue({ messageId: 'msg-email-change' });
        transportSpy.mockReturnValue({ sendMail });

        await expect(
            sendEmailChangeVerificationEmail({ email: 'new@example.com', name: '<b>Learner</b>', verifyUrl })
        ).resolves.toEqual({ mocked: false });
        await expect(
            sendEmailChangedNoticeEmail({ oldEmail: 'old@example.com', newEmail: 'new@example.com', name: '<b>Learner</b>' })
        ).resolves.toEqual({ mocked: false });
        expect(sendMail.mock.calls[0][0].html).toContain('&lt;b&gt;Learner&lt;/b&gt;');
        expect(sendMail.mock.calls[0][0].html).toContain(SAMPLE_TOKEN);
        expect(sendMail.mock.calls[1][0].html).toContain('new@example.com');
        expectNoLeakedSecrets(logSpies, [verifyUrl]);

        transportSpy.mockReturnValue({
            sendMail: jest.fn().mockRejectedValue(new Error('SMTP down')),
        });
        await expect(
            sendEmailChangeVerificationEmail({ email: 'new@example.com', name: '', verifyUrl })
        ).rejects.toMatchObject(SERVICE_UNAVAILABLE_ERROR);
        await expect(
            sendEmailChangedNoticeEmail({ oldEmail: 'old@example.com', newEmail: 'new@example.com', name: '' })
        ).rejects.toMatchObject(SERVICE_UNAVAILABLE_ERROR);
        expectNoLeakedSecrets(logSpies, [verifyUrl]);
    });
});

describe('Password reset HTTP flow with fail-closed SMTP (F-02)', () => {
    let mongoServer;
    let savedEnv;
    let logSpies;

    beforeAll(async () => {
        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());
    });

    afterAll(async () => {
        await mongoose.disconnect();
        if (mongoServer) await mongoServer.stop();
    });

    beforeEach(async () => {
        savedEnv = captureEnvSnapshot();
        clearSmtpEnv();
        process.env.CLIENT_URL = 'https://lms.example.com';
        logSpies = spyOnLogger();
        await User.deleteMany({});
        await User.create({
            name: 'Reset User',
            email: 'reset-f02@example.com',
            password: await bcrypt.hash('OldPassword123!', 10),
            role: 'student',
        });
    });

    afterEach(() => {
        restoreEnvSnapshot(savedEnv);
        jest.restoreAllMocks();
    });

    it.each(['production', 'staging'])('returns 503 and clears reset token in %s when SMTP is unset', async (env) => {
        process.env.NODE_ENV = env;
        const res = await request(app)
            .post('/api/auth/forgot-password')
            .send({ email: 'reset-f02@example.com' });

        expect(res.statusCode).toBe(503);
        expect(res.body).toEqual({
            status: 'error',
            message: SERVICE_UNAVAILABLE_ERROR.message,
        });
        const user = await User.findOne({ email: 'reset-f02@example.com' });
        expect(user.resetPasswordToken).toBeUndefined();
        expect(user.resetPasswordExpire).toBeUndefined();
        expect(user.resetPasswordTokenCreatedAt).toBeUndefined();
        expectNoLeakedSecrets(logSpies, ['/reset-password/']);
    });

    it('completes forgot-password and reset-password in production with valid SMTP and zero leaked tokens', async () => {
        process.env.NODE_ENV = 'production';
        setValidSmtpEnv('587');
        const sendMail = jest.fn().mockResolvedValue({ messageId: 'ok' });
        jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail });

        const forgotRes = await request(app)
            .post('/api/auth/forgot-password')
            .send({ email: 'reset-f02@example.com' });
        expect(forgotRes.statusCode).toBe(200);
        expect(sendMail).toHaveBeenCalledTimes(1);

        const match = sendMail.mock.calls[0][0].html.match(/\/reset-password\/([a-f0-9]{64})/);
        expect(match).not.toBeNull();
        const plainToken = match[1];
        const expectedHash = createHash('sha256').update(plainToken).digest('hex');
        const savedUser = await User.findOne({ email: 'reset-f02@example.com' });
        expect(savedUser.resetPasswordToken).toBe(expectedHash);

        const resetRes = await request(app)
            .put(`/api/auth/reset-password/${plainToken}`)
            .send({ password: 'NewPassword123!' });
        expect(resetRes.statusCode).toBe(200);
        expectNoLeakedSecrets(logSpies, [
            plainToken,
            `https://lms.example.com/reset-password/${plainToken}`,
        ]);
    });
});

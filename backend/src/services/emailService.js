/**
 * @file Transactional SMTP email delivery (password resets and staff onboarding) with dev mock fallback.
 */

const nodemailer = require('nodemailer');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

const HTML_ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

/**
 * Escapes HTML special characters to prevent markup injection inside HTML email templates.
 * @param {*} value - Raw interpolated value.
 * @returns {string} HTML-escaped string.
 */
const escapeHtml = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);

const MOCK_ALLOWED_ENVS = new Set(['development', 'test']);

const isMockFallbackAllowed = () =>
    MOCK_ALLOWED_ENVS.has(String(process.env.NODE_ENV || '').trim().toLowerCase());

/**
 * Parses and validates an SMTP port number (integer in 1..65535).
 * @param {string|undefined} rawPort - Raw `SMTP_PORT` env value.
 * @returns {number|null} Valid port integer, or null if invalid/missing.
 */
const parseSmtpPort = (rawPort) => {
    const normalized = String(rawPort ?? '').trim();
    if (!/^\d+$/.test(normalized)) {
        return null;
    }
    const port = Number(normalized);
    return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
};

/**
 * Reads and validates required SMTP env vars without mutating password whitespace.
 * @returns {{ host: string, port: number, user: string, pass: string }|null}
 */
const readSmtpConfig = () => {
    const host = typeof process.env.SMTP_HOST === 'string' ? process.env.SMTP_HOST.trim() : '';
    const port = parseSmtpPort(process.env.SMTP_PORT);
    const user = typeof process.env.SMTP_USER === 'string' ? process.env.SMTP_USER.trim() : '';
    const pass = typeof process.env.SMTP_PASS === 'string' ? process.env.SMTP_PASS : '';

    if (!host || !port || !user || !pass.trim()) {
        return null;
    }

    return { host, port, user, pass };
};

/**
 * Builds a Nodemailer SMTP transporter enforcing TLS, or returns null when SMTP credentials are absent or invalid.
 * @returns {Object|null} Configured transporter, or null when unconfigured.
 */
const createTransporter = () => {
    const config = readSmtpConfig();
    if (!config) {
        return null;
    }

    return nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.port === 465, // Use implicit TLS on port 465
        requireTLS: config.port !== 465, // Require STARTTLS on non-465 ports
        auth: {
            user: config.user,
            pass: config.pass,
        },
    });
};

/**
 * Returns a configured SMTP transporter, allows mock dispatch strictly in
 * `development`/`test`, or fails closed with HTTP 503 otherwise.
 * @param {'password_reset'|'staff_onboarding'} emailType - Logical email category for safe logging.
 * @returns {{ transporter: Object|null, mocked: boolean }}
 * @throws {AppError} 503 when SMTP config is incomplete outside development/test.
 */
const resolveTransporterOrAllowMock = (emailType) => {
    const transporter = createTransporter();
    if (transporter) {
        return { transporter, mocked: false };
    }

    if (!isMockFallbackAllowed()) {
        logger.error('SMTP configuration is incomplete; refusing mock email fallback outside development/test', {
            emailType,
            env: process.env.NODE_ENV || 'unset',
        });
        throw new AppError('Email service temporarily unavailable', 503);
    }

    return { transporter: null, mocked: true };
};

/**
 * Sends a password reset email via SMTP, or logs a redacted mock dispatch strictly in development/test.
 * @param {string} email - Recipient email address.
 * @param {string} resetUrl - Full frontend password-reset URL containing the plain token.
 * @returns {Promise<void>}
 * @throws {AppError} 503 when SMTP is unconfigured outside development/test or delivery fails.
 */
const sendPasswordResetEmail = async (email, resetUrl) => {
    const { transporter } = resolveTransporterOrAllowMock('password_reset');

    if (!transporter) {
        logger.info('MOCK EMAIL DISPATCHED (SMTP not configured; reset link redacted)', {
            emailType: 'password_reset',
        });
        return;
    }

    const safeResetUrl = escapeHtml(resetUrl);

    const mailOptions = {
        from: process.env.SMTP_FROM || '"LMS Support" <noreply@example.com>',
        to: email,
        subject: 'Your Password Reset Request',
        html: `
            <h1>Password Reset Request</h1>
            <p>You are receiving this email because you (or someone else) requested a password reset for your account.</p>
            <p>Please click on the following link, or paste it into your browser to complete the process:</p>
            <a href="${safeResetUrl}">${safeResetUrl}</a>
            <p>This reset link will expire in 15 minutes.</p>
            <p>If you did not request this, please ignore this email and your password will remain unchanged.</p>
        `
    };

    try {
        await transporter.sendMail(mailOptions);
        logger.info('Password reset email dispatched via SMTP', { emailType: 'password_reset' });
    } catch (error) {
        logger.error('Failed to send password reset email', {
            emailType: 'password_reset',
            error: error.message,
        });
        throw new AppError("Email service temporarily unavailable", 503);
    }
};

/**
 * Sends a staff onboarding welcome email with temporary credentials, or logs a redacted mock dispatch strictly in development/test.
 * @param {Object} params - Onboarding email payload.
 * @param {string} params.email - Recipient sign-in email address.
 * @param {string} params.name - Staff member display name.
 * @param {string} params.role - Assigned role slug (`super_admin`, `admin`, `instructor`, or `student`).
 * @param {string} params.temporaryPassword - Generated or supplied initial password.
 * @param {string} params.loginUrl - Application login URL.
 * @returns {Promise<{ mocked: boolean }>} `{ mocked: true }` on dev/test fallback, `{ mocked: false }` after SMTP send.
 * @throws {AppError} 503 when SMTP is unconfigured outside development/test or delivery fails.
 */
const sendStaffOnboardingEmail = async ({ email, name, role, temporaryPassword, loginUrl }) => {
    const { transporter } = resolveTransporterOrAllowMock('staff_onboarding');

    if (!transporter) {
        // Return `mocked: true` so callers know credentials were not actually emailed over SMTP.
        logger.info('MOCK STAFF ONBOARDING EMAIL (SMTP not configured)', {
            emailType: 'staff_onboarding',
            role,
        });
        return { mocked: true };
    }

    const roleLabel =
        role === 'super_admin'
            ? 'Super Admin'
            : role === 'admin'
            ? 'Administrator'
            : role === 'instructor'
            ? 'Instructor'
            : 'Student';

    const safeName = escapeHtml(name);
    const safeRoleLabel = escapeHtml(roleLabel);
    const safeEmail = escapeHtml(email);
    const safeTempPassword = escapeHtml(temporaryPassword);
    const safeLoginUrl = escapeHtml(loginUrl);

    const mailOptions = {
        from: process.env.SMTP_FROM || '"Foundry LMS" <noreply@example.com>',
        to: email,
        subject: `Your Foundry LMS ${roleLabel} Account`,
        text: [
            `Welcome to Foundry LMS, ${name}`,
            `Role: ${roleLabel}`,
            `Sign-in Email: ${email}`,
            `Temporary Password: ${temporaryPassword}`,
            `For security, you will be required to change this temporary password immediately after your first sign-in.`,
            `Sign in: ${loginUrl}`,
        ].join('\n'),
        html: `
            <h1>Welcome to Foundry LMS, ${safeName}</h1>
            <p>An account has been created for you with the role: <strong>${safeRoleLabel}</strong>.</p>
            <p><strong>Sign-in Email:</strong> ${safeEmail}</p>
            <p><strong>Temporary Password:</strong></p>
            <pre style="display:inline-block;margin:0;padding:2px 6px;white-space:pre-wrap;font-family:monospace;"><span>${safeTempPassword}</span></pre>
            <p>For security, you will be required to change this temporary password immediately after your first sign-in.</p>
            <p><a href="${safeLoginUrl}">Sign in to Foundry LMS</a></p>
        `
    };

    try {
        await transporter.sendMail(mailOptions);
        logger.info('Staff onboarding email dispatched via SMTP', {
            emailType: 'staff_onboarding',
            role,
        });
        return { mocked: false };
    } catch (error) {
        logger.error('Failed to send staff onboarding email', {
            emailType: 'staff_onboarding',
            error: error.message,
        });
        throw new AppError("Email service temporarily unavailable", 503);
    }
};

/**
 * Sends a verification link to confirm a pending account email address change,
 * or logs a redacted mock dispatch strictly in development/test.
 * @param {Object} params - Verification email payload.
 * @param {string} params.email - Proposed new email address.
 * @param {string} params.name - Account holder display name.
 * @param {string} params.verifyUrl - Full frontend verification URL containing the plain token.
 * @returns {Promise<{ mocked: boolean }>} `{ mocked: true }` on dev/test fallback, `{ mocked: false }` after SMTP send.
 * @throws {AppError} 503 when SMTP is unconfigured outside development/test or delivery fails.
 */
const sendEmailChangeVerificationEmail = async ({ email, name, verifyUrl }) => {
    const { transporter } = resolveTransporterOrAllowMock('email_change');

    if (!transporter) {
        logger.info('MOCK EMAIL DISPATCHED (SMTP not configured; verification link redacted)', {
            emailType: 'email_change',
        });
        return { mocked: true };
    }

    const safeName = escapeHtml(name || 'Learner');
    const safeVerifyUrl = escapeHtml(verifyUrl);

    const mailOptions = {
        from: process.env.SMTP_FROM || '"Foundry LMS" <noreply@example.com>',
        to: email,
        subject: 'Confirm your new Foundry LMS email address',
        text: [
            `Hi ${name || 'Learner'},`,
            'We received a request to change the email address associated with your Foundry LMS account.',
            `Confirm this change by opening the link below within 15 minutes:`,
            verifyUrl,
            'If you did not request this change, you can safely ignore this email.',
        ].join('\n'),
        html: `
            <h1>Confirm your new email address</h1>
            <p>Hi ${safeName},</p>
            <p>We received a request to change the email address associated with your Foundry LMS account.</p>
            <p>Please click the link below, or paste it into your browser, to confirm your new email address:</p>
            <p><a href="${safeVerifyUrl}">${safeVerifyUrl}</a></p>
            <p>This verification link will expire in 15 minutes.</p>
            <p>If you did not request this change, you can safely ignore this email.</p>
        `,
    };

    try {
        await transporter.sendMail(mailOptions);
        logger.info('Email change verification dispatched via SMTP', { emailType: 'email_change' });
        return { mocked: false };
    } catch (error) {
        logger.error('Failed to send email change verification email', {
            emailType: 'email_change',
            error: error.message,
        });
        throw new AppError('Email service temporarily unavailable', 503);
    }
};

/**
 * Sends a security notice to the previous email address after a verified email change completes,
 * or logs a redacted mock dispatch strictly in development/test.
 * @param {Object} params - Notice email payload.
 * @param {string} params.oldEmail - Previous account email address.
 * @param {string} params.newEmail - Newly verified email address.
 * @param {string} params.name - Account holder display name.
 * @returns {Promise<{ mocked: boolean }>}
 * @throws {AppError} 503 when SMTP is unconfigured outside development/test or delivery fails.
 */
const sendEmailChangedNoticeEmail = async ({ oldEmail, newEmail, name }) => {
    const { transporter } = resolveTransporterOrAllowMock('email_changed_notice');

    if (!transporter) {
        logger.info('MOCK EMAIL DISPATCHED (SMTP not configured; email change notice redacted)', {
            emailType: 'email_changed_notice',
        });
        return { mocked: true };
    }

    const safeName = escapeHtml(name || 'Learner');
    const safeNewEmail = escapeHtml(newEmail);

    const mailOptions = {
        from: process.env.SMTP_FROM || '"Foundry LMS" <noreply@example.com>',
        to: oldEmail,
        subject: 'Your Foundry LMS email address was changed',
        text: [
            `Hi ${name || 'Learner'},`,
            `The email address on your Foundry LMS account was changed to ${newEmail}.`,
            'If you did not make this change, please contact an administrator immediately.',
        ].join('\n'),
        html: `
            <h1>Your email address was changed</h1>
            <p>Hi ${safeName},</p>
            <p>The email address on your Foundry LMS account was recently changed to <strong>${safeNewEmail}</strong>.</p>
            <p>If you did not make this change, please contact an administrator immediately.</p>
        `,
    };

    try {
        await transporter.sendMail(mailOptions);
        logger.info('Email changed notice dispatched via SMTP', { emailType: 'email_changed_notice' });
        return { mocked: false };
    } catch (error) {
        logger.error('Failed to send email changed notice', {
            emailType: 'email_changed_notice',
            error: error.message,
        });
        throw new AppError('Email service temporarily unavailable', 503);
    }
};

module.exports = {
    escapeHtml,
    sendPasswordResetEmail,
    sendStaffOnboardingEmail,
    sendEmailChangeVerificationEmail,
    sendEmailChangedNoticeEmail,
};

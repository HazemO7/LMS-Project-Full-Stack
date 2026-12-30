/**
 * @file Verified email change lifecycle: request (with password & Google-link guard),
 * resend (with 60s cooldown), cancel, and unauthenticated token verification.
 */

const bcrypt = require('bcrypt');
const User = require('../models/User');
const { generateResetToken, hashToken, findUserByNormalizedEmail } = require('./authService');
const { sendEmailChangeVerificationEmail, sendEmailChangedNoticeEmail } = require('./emailService');
const { USER_SAFE_PROJECTION, sanitizeUser } = require('./adminGovernanceHelper');
const { EMAIL_REGEX } = require('../validators/userValidator');
const logger = require('../utils/logger');

const EMAIL_CHANGE_TTL_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

const PENDING_EMAIL_UNSET = {
    pendingEmail: 1,
    pendingEmailToken: 1,
    pendingEmailExpire: 1,
    pendingEmailRequestedAt: 1,
};

const fail = (status, message) => ({ error: { status, body: { message } } });

const buildVerifyEmailUrl = (plainToken) => {
    const baseUrl = String(process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
    return `${baseUrl}/verify-email/${encodeURIComponent(plainToken)}`;
};

const snapshotPendingState = (user) => ({
    pendingEmail: user.pendingEmail,
    pendingEmailToken: user.pendingEmailToken,
    pendingEmailExpire: user.pendingEmailExpire,
    pendingEmailRequestedAt: user.pendingEmailRequestedAt,
});

const buildRestoreUpdate = (previousState) => {
    const $set = {};
    const $unset = {};
    for (const [key, value] of Object.entries(previousState)) {
        if (value === undefined) $unset[key] = 1;
        else $set[key] = value;
    }
    const update = {};
    if (Object.keys($set).length > 0) update.$set = $set;
    if (Object.keys($unset).length > 0) update.$unset = $unset;
    return update;
};

const checkGoogleLinkGuard = (user) => {
    if (user.googleId && !user.password) {
        return fail(400, 'Set a local password and unlink Google Sign-In before changing your email address.');
    }
    if (user.googleId) {
        return fail(400, 'Unlink Google Sign-In before changing your email address.');
    }
    return null;
};

const clearPendingEmailFields = (userId) =>
    User.findByIdAndUpdate(
        userId,
        { $unset: PENDING_EMAIL_UNSET },
        { returnDocument: 'after' }
    ).select(USER_SAFE_PROJECTION);

const clearPendingEmailIfTokenMatches = (userId, expectedToken) =>
    User.findOneAndUpdate(
        { _id: userId, pendingEmailToken: expectedToken },
        { $unset: PENDING_EMAIL_UNSET },
        { returnDocument: 'after' }
    ).select(USER_SAFE_PROJECTION);

const restorePendingIfTokenMatches = (userId, expectedToken, previousState) =>
    User.findOneAndUpdate(
        { _id: userId, pendingEmailToken: expectedToken },
        buildRestoreUpdate(previousState)
    );

const hasActivePendingRequest = (user) =>
    Boolean(user.pendingEmail)
    && Boolean(user.pendingEmailExpire)
    && new Date(user.pendingEmailExpire).getTime() > Date.now();

const isWithinResendCooldown = (user) => {
    if (!user.pendingEmailRequestedAt) return false;
    return Date.now() - new Date(user.pendingEmailRequestedAt).getTime() < RESEND_COOLDOWN_MS;
};

const assertEmailAvailable = async (normalizedEmail, userId, conflictStatus = 400) => {
    const existing = await findUserByNormalizedEmail(User, normalizedEmail);
    if (existing && String(existing._id) !== String(userId)) {
        return fail(conflictStatus, 'Account Already Exist');
    }
    return null;
};

const dispatchWithRollback = async ({ user, email, plainToken, hashedToken, previousState }) => {
    try {
        const result = await sendEmailChangeVerificationEmail({
            email,
            name: user.name,
            verifyUrl: buildVerifyEmailUrl(plainToken),
        });
        return Boolean(result?.mocked);
    } catch (error) {
        await restorePendingIfTokenMatches(user._id, hashedToken, previousState).catch(() => {});
        throw error;
    }
};

const verifyCurrentPasswordForEmailChange = async (user, currentPassword) => {
    const googleGuardErr = checkGoogleLinkGuard(user);
    if (googleGuardErr) return googleGuardErr;
    if (!user.password) {
        return fail(400, 'This account does not have a local password. Use Forgot Password to set one.');
    }
    if (!currentPassword || typeof currentPassword !== 'string') {
        return fail(400, 'Current password is required to change your email address.');
    }
    const matches = await bcrypt.compare(currentPassword, user.password);
    return matches ? null : fail(401, 'Incorrect current password.');
};

const normalizeAndCheckNewEmail = async (user, newEmail) => {
    const normalized = String(newEmail || '').trim().toLowerCase();
    if (!normalized || !EMAIL_REGEX.test(normalized)) {
        return fail(400, 'Please enter a valid email address.');
    }
    if (normalized === user.email.trim().toLowerCase()) {
        return fail(400, 'New email must be different from your current email address.');
    }
    const takenErr = await assertEmailAvailable(normalized, user._id, 400);
    return takenErr || { normalizedEmail: normalized };
};

const validateEmailChangeRequest = async (user, newEmail, currentPassword) => {
    const authErr = await verifyCurrentPasswordForEmailChange(user, currentPassword);
    if (authErr) return authErr;
    return normalizeAndCheckNewEmail(user, newEmail);
};

/**
 * Initiates a verified email change after validating Google-link state, current password,
 * email uniqueness, and dispatching a 15-minute verification link.
 *
 * @param {{ userId: string|object, newEmail: string, currentPassword?: string }} params
 * @returns {Promise<{ user?: object, emailDeliveryMocked?: boolean, error?: { status: number, body: object } }>}
 */
const requestEmailChange = async ({ userId, newEmail, currentPassword }) => {
    const user = await User.findById(userId);
    if (!user) return fail(404, 'User not found.');

    const validation = await validateEmailChangeRequest(user, newEmail, currentPassword);
    if (validation.error) return validation;

    const previousState = snapshotPendingState(user);
    const { plainToken, hashedToken } = generateResetToken();
    const updatedUser = await User.findByIdAndUpdate(
        user._id,
        {
            $set: {
                pendingEmail: validation.normalizedEmail,
                pendingEmailToken: hashedToken,
                pendingEmailExpire: new Date(Date.now() + EMAIL_CHANGE_TTL_MS),
                pendingEmailRequestedAt: new Date(),
            },
        },
        { returnDocument: 'after' }
    ).select(USER_SAFE_PROJECTION);

    const emailDeliveryMocked = await dispatchWithRollback({
        user,
        email: validation.normalizedEmail,
        plainToken,
        hashedToken,
        previousState,
    });
    return { user: sanitizeUser(updatedUser), emailDeliveryMocked };
};

const guardResendEligibility = async (user, readPendingEmail, readPendingToken) => {
    const googleGuardErr = checkGoogleLinkGuard(user);
    if (googleGuardErr) {
        await clearPendingEmailIfTokenMatches(user._id, readPendingToken);
        return googleGuardErr;
    }
    if (isWithinResendCooldown(user)) {
        return fail(429, 'Please wait a minute before requesting another verification email.');
    }
    const takenErr = await assertEmailAvailable(readPendingEmail, user._id, 400);
    if (takenErr) {
        await clearPendingEmailIfTokenMatches(user._id, readPendingToken);
        return takenErr;
    }
    return null;
};

const rotatePendingTokenConditionally = (userId, readPendingEmail, readPendingToken, hashedToken) =>
    User.findOneAndUpdate(
        { _id: userId, pendingEmail: readPendingEmail, pendingEmailToken: readPendingToken },
        {
            $set: {
                pendingEmailToken: hashedToken,
                pendingEmailExpire: new Date(Date.now() + EMAIL_CHANGE_TTL_MS),
                pendingEmailRequestedAt: new Date(),
            },
        },
        { returnDocument: 'after' }
    ).select(USER_SAFE_PROJECTION);

/**
 * Rotates and resends the pending email change verification token after enforcing a 60s cooldown.
 *
 * @param {{ userId: string|object }} params
 * @returns {Promise<{ user?: object, emailDeliveryMocked?: boolean, error?: { status: number, body: object } }>}
 */
const resendEmailChange = async ({ userId }) => {
    const user = await User.findById(userId);
    if (!user) return fail(404, 'User not found.');
    if (!hasActivePendingRequest(user)) {
        return fail(400, 'No pending email change request found.');
    }

    const readPendingEmail = user.pendingEmail;
    const readPendingToken = user.pendingEmailToken;
    const guardErr = await guardResendEligibility(user, readPendingEmail, readPendingToken);
    if (guardErr) return guardErr;

    const previousState = snapshotPendingState(user);
    const { plainToken, hashedToken } = generateResetToken();
    const updatedUser = await rotatePendingTokenConditionally(
        user._id,
        readPendingEmail,
        readPendingToken,
        hashedToken
    );
    if (!updatedUser) {
        return fail(409, 'Pending email change request was modified concurrently. Please retry.');
    }

    const emailDeliveryMocked = await dispatchWithRollback({
        user,
        email: readPendingEmail,
        plainToken,
        hashedToken,
        previousState,
    });
    return { user: sanitizeUser(updatedUser), emailDeliveryMocked };
};

/**
 * Clears any pending email change request for the authenticated user.
 *
 * @param {{ userId: string|object }} params
 * @returns {Promise<{ user?: object, error?: { status: number, body: object } }>}
 */
const cancelEmailChange = async ({ userId }) => {
    const updated = await clearPendingEmailFields(userId);
    if (!updated) return fail(404, 'User not found.');
    return { user: sanitizeUser(updated) };
};

const validatePendingTokenUser = async (user, expectedToken) => {
    if (!user) return fail(400, 'Invalid or expired verification link.');
    if (user.isActive === false) {
        return fail(403, 'Your account has been suspended. Please contact administration.');
    }
    if (user.googleId) {
        await clearPendingEmailIfTokenMatches(user._id, expectedToken);
        return fail(409, 'Unlink Google Sign-In before changing your email address.');
    }
    const takenErr = await assertEmailAvailable(user.pendingEmail, user._id, 409);
    if (takenErr) {
        await clearPendingEmailIfTokenMatches(user._id, expectedToken);
        return takenErr;
    }
    return null;
};

const commitVerifiedEmailSwap = async (user, hashedToken) => {
    try {
        const updated = await User.findOneAndUpdate(
            {
                _id: user._id,
                pendingEmailToken: hashedToken,
                pendingEmailExpire: { $gt: new Date() },
            },
            {
                $set: { email: user.pendingEmail },
                $unset: PENDING_EMAIL_UNSET,
            },
            { returnDocument: 'after' }
        );
        if (!updated) return fail(400, 'Invalid or expired verification link.');
        return { updated };
    } catch (err) {
        if (err?.code === 11000) return fail(409, 'Account Already Exist');
        throw err;
    }
};

/**
 * Consumes a verification token to atomically swap `User.email` to `pendingEmail`
 * and sends a best-effort security alert to the previous email address.
 *
 * @param {{ rawToken: string }} params
 * @returns {Promise<{ email?: string, error?: { status: number, body: object } }>}
 */
const verifyEmailChangeToken = async ({ rawToken }) => {
    const trimmed = String(rawToken || '').trim();
    if (trimmed.length < 10 || trimmed.length > 256) {
        return fail(400, 'Invalid or expired verification link.');
    }

    const hashedToken = hashToken(trimmed);
    const user = await User.findOne({
        pendingEmailToken: hashedToken,
        pendingEmailExpire: { $gt: new Date() },
        pendingEmail: { $type: 'string', $ne: '' },
    });

    const validationErr = await validatePendingTokenUser(user, hashedToken);
    if (validationErr) return validationErr;

    const oldEmail = user.email;
    const newEmail = user.pendingEmail;
    const commit = await commitVerifiedEmailSwap(user, hashedToken);
    if (commit.error) return commit;

    sendEmailChangedNoticeEmail({ oldEmail, newEmail, name: commit.updated.name }).catch((err) => {
        logger.warn('Email change succeeded but old-address security notice failed', {
            userId: commit.updated._id,
            error: err?.message,
        });
    });

    return { email: commit.updated.email };
};

module.exports = {
    EMAIL_CHANGE_TTL_MS,
    RESEND_COOLDOWN_MS,
    requestEmailChange,
    resendEmailChange,
    cancelEmailChange,
    verifyEmailChangeToken,
};

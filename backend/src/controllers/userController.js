/**
 * @file Authenticated user profile, verified email-change, and avatar HTTP handlers
 * (`GET /api/users/me`, `PATCH /api/users/me`, `/api/users/me/email-change*`,
 * `PUT /api/users/verify-email/:token`, `/api/users/me/avatar*`) plus admin role updates.
 */

const User = require('../models/User');
const bcrypt = require('bcrypt');
const { validatePasswordPolicy, isPasswordOverByteLimit } = require('../utils/passwordUtils');
const { USER_SAFE_PROJECTION, sanitizeUser } = require('../services/adminGovernanceHelper');
const { buildTokenVersionFilter, findUserByNormalizedEmail } = require('../services/authService');
const { validateProfileFields, EMAIL_REGEX } = require('../validators/userValidator');
const emailChangeService = require('../services/emailChangeService');
const userAvatarService = require('../services/userAvatarService');
const directUploadService = require('../services/directUploadService');
const fileController = require('./fileController');
const { updateUserRole } = require('./adminController');
const logger = require('../utils/logger');

const EMAIL_TAKEN_RESPONSE = { status: 400, body: { message: 'Account Already Exist' } };
const INVALID_EMAIL_RESPONSE = { status: 400, body: { message: 'Please enter a valid email address.' } };
const USE_VERIFIED_EMAIL_FLOW_RESPONSE = {
    status: 400,
    body: { message: 'Use the verified email change flow to update your email address.' },
};
const PASSWORD_MAX_BYTES_RESPONSE = {
    status: 400,
    body: { message: 'Password must not exceed 72 bytes.' },
};
const PASSWORD_POLICY_RESPONSE = {
    status: 400,
    body: {
        message: 'Password must be at least 8 characters long, include uppercase, lowercase, number, and a special character.',
    },
};
const CURRENT_PASSWORD_REQUIRED_RESPONSE = {
    status: 400,
    body: { message: 'Current password is required to set a new password.' },
};
const INCORRECT_CURRENT_PASSWORD_RESPONSE = {
    status: 401,
    body: { message: 'Incorrect current password.' },
};
const NO_LOCAL_PASSWORD_RESPONSE = {
    status: 400,
    body: { message: 'This account does not have a local password. Use Forgot Password to set one.' },
};
const SAME_PASSWORD_RESPONSE = {
    status: 400,
    body: { message: 'New password cannot be the same as the current password.' },
};
const PROFILE_FIELD_REQUIRED_RESPONSE = {
    status: 400,
    body: { message: 'Name and email are required.' },
};
const CONCURRENT_PASSWORD_RESPONSE = {
    status: 409,
    body: { message: 'Password was changed concurrently. Please retry.' },
};

/**
 * Returns the authenticated user's sanitized profile document.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<void>}
 */
const getMe = async (req, res) => {
    try {
        res.status(200).json({ status: 'success', data: sanitizeUser(req.user) });
    } catch (error) {
        logger.error('Failed to fetch profile', { error: error.message, userId: req.user?._id, requestId: req.id });
        res.status(500).json({ message: 'Failed to load profile' });
    }
};

const checkEmailFieldOnPatchMe = async (rawEmail, currentUser) => {
    const normalizedEmail = String(rawEmail).trim().toLowerCase();
    if (!normalizedEmail) return PROFILE_FIELD_REQUIRED_RESPONSE;
    if (!EMAIL_REGEX.test(normalizedEmail)) return INVALID_EMAIL_RESPONSE;

    const existing = await findUserByNormalizedEmail(User, normalizedEmail);
    if (existing && String(existing._id) !== String(currentUser._id)) {
        return EMAIL_TAKEN_RESPONSE;
    }
    if (normalizedEmail !== currentUser.email.trim().toLowerCase()) {
        return USE_VERIFIED_EMAIL_FLOW_RESPONSE;
    }
    return null;
};

const validatePasswordChangeInputs = (body) => {
    if (!body.currentPassword || typeof body.currentPassword !== 'string') {
        return CURRENT_PASSWORD_REQUIRED_RESPONSE;
    }
    if (isPasswordOverByteLimit(body.password)) {
        return PASSWORD_MAX_BYTES_RESPONSE;
    }
    if (typeof body.password !== 'string' || !validatePasswordPolicy(body.password)) {
        return PASSWORD_POLICY_RESPONSE;
    }
    return null;
};

/**
 * Verifies the current password and prepares hashed replacement fields along with
 * `expectedTokenVersion` for optimistic concurrency checking.
 *
 * @param {import("mongoose").Types.ObjectId|string} userId
 * @param {string} currentPassword
 * @param {string} newPassword
 * @returns {Promise<{ expectedTokenVersion?: number, fields?: object, error?: { status: number, body: object } }>}
 */
const verifyAndBuildPasswordFields = async (userId, currentPassword, newPassword) => {
    const userDoc = await User.findById(userId).select('password tokenVersion');
    if (!userDoc) return { error: { status: 404, body: { message: 'User not found' } } };

    if (!userDoc.password) {
        return { error: NO_LOCAL_PASSWORD_RESPONSE };
    }
    if (!(await bcrypt.compare(currentPassword, userDoc.password))) {
        return { error: INCORRECT_CURRENT_PASSWORD_RESPONSE };
    }
    if (await bcrypt.compare(newPassword, userDoc.password)) {
        return { error: SAME_PASSWORD_RESPONSE };
    }
    return {
        expectedTokenVersion: userDoc.tokenVersion ?? 0,
        fields: {
            password: await bcrypt.hash(newPassword, 10),
            mustChangePassword: false,
            passwordChangedAt: new Date(),
        },
    };
};

const resolvePasswordUpdate = async (body, userId) => {
    if (body.password === undefined) return { fields: {} };
    const inputErr = validatePasswordChangeInputs(body);
    if (inputErr) return { error: inputErr };
    return verifyAndBuildPasswordFields(userId, body.currentPassword, body.password);
};

const buildProfileUpdateData = async (body, currentUser) => {
    const fieldsResult = validateProfileFields(body);
    if (fieldsResult.error) return fieldsResult;

    if (body.email !== undefined) {
        const emailErr = await checkEmailFieldOnPatchMe(body.email, currentUser);
        if (emailErr) return { error: emailErr };
    }

    const passwordResult = await resolvePasswordUpdate(body, currentUser._id);
    if (passwordResult.error) return { error: passwordResult.error };

    return {
        expectedTokenVersion: passwordResult.expectedTokenVersion,
        updateData: { ...fieldsResult.updateData, ...passwordResult.fields },
    };
};

/**
 * Persists profile updates; when changing password, conditionally matches `expectedTokenVersion`
 * and atomically increments `tokenVersion` so concurrent password changes fail with 409
 * and existing Bearer JWTs are revoked.
 *
 * @param {import("mongoose").Types.ObjectId|string} userId
 * @param {object} updateData
 * @param {number|undefined} expectedTokenVersion
 * @returns {Promise<import("mongoose").Document|null>}
 */
const persistProfileUpdate = (userId, updateData, expectedTokenVersion) => {
    if (expectedTokenVersion === undefined) {
        return User.findByIdAndUpdate(userId, { $set: updateData }, { returnDocument: 'after' }).select(USER_SAFE_PROJECTION);
    }
    return User.findOneAndUpdate(
        buildTokenVersionFilter(userId, expectedTokenVersion),
        { $set: updateData, $inc: { tokenVersion: 1 } },
        { returnDocument: 'after' }
    ).select(USER_SAFE_PROJECTION);
};

/**
 * PATCH /api/users/me — updates name, specialty, bio, location, socialLinks, and optionally password.
 * Direct email changes are rejected in favor of `/api/users/me/email-change`.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const updateMe = async (req, res) => {
    try {
        const { error, updateData, expectedTokenVersion } = await buildProfileUpdateData(req.body, req.user);
        if (error) {
            return res.status(error.status).json(error.body);
        }

        const updatedUser = await persistProfileUpdate(req.user._id, updateData, expectedTokenVersion);
        if (!updatedUser) {
            return res.status(CONCURRENT_PASSWORD_RESPONSE.status).json(CONCURRENT_PASSWORD_RESPONSE.body);
        }

        return res.status(200).json({ status: 'success', data: sanitizeUser(updatedUser) });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(EMAIL_TAKEN_RESPONSE.status).json(EMAIL_TAKEN_RESPONSE.body);
        }
        logger.error('Failed to update profile', { error: error.message, userId: req.user?._id, requestId: req.id });
        return res.status(500).json({ message: 'Failed to update profile' });
    }
};

/**
 * POST /api/users/me/email-change — requests a verified email address change.
 */
const requestEmailChange = async (req, res, next) => {
    try {
        const result = await emailChangeService.requestEmailChange({
            userId: req.user._id,
            newEmail: req.body.newEmail,
            currentPassword: req.body.currentPassword,
        });
        if (result.error) {
            return res.status(result.error.status).json(result.error.body);
        }
        return res.status(200).json({
            status: 'success',
            data: result.user,
            emailDeliveryMocked: result.emailDeliveryMocked,
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * POST /api/users/me/email-change/resend — resends the pending verification link (60s cooldown).
 */
const resendEmailChange = async (req, res, next) => {
    try {
        const result = await emailChangeService.resendEmailChange({ userId: req.user._id });
        if (result.error) {
            return res.status(result.error.status).json(result.error.body);
        }
        return res.status(200).json({
            status: 'success',
            data: result.user,
            emailDeliveryMocked: result.emailDeliveryMocked,
        });
    } catch (error) {
        return next(error);
    }
};

/**
 * DELETE /api/users/me/email-change — cancels any pending email change request.
 */
const cancelEmailChange = async (req, res, next) => {
    try {
        const result = await emailChangeService.cancelEmailChange({ userId: req.user._id });
        if (result.error) {
            return res.status(result.error.status).json(result.error.body);
        }
        return res.status(200).json({ status: 'success', data: result.user });
    } catch (error) {
        return next(error);
    }
};

/**
 * PUT /api/users/verify-email/:token — public endpoint confirming a pending email change token.
 */
const verifyEmailChange = async (req, res, next) => {
    try {
        const result = await emailChangeService.verifyEmailChangeToken({ rawToken: req.params.token });
        if (result.error) {
            return res.status(result.error.status).json(result.error.body);
        }
        return res.status(200).json({
            status: 'success',
            message: 'Email address updated successfully.',
            email: result.email,
        });
    } catch (error) {
        return next(error);
    }
};

const persistMultipartAvatar = async (req, validated, storageKey) => {
    const result = await userAvatarService.attachNewAvatar({
        userId: req.user._id,
        validated,
        storageKey,
        size: req.file.size,
    });
    return result;
};

/**
 * POST /api/users/me/avatar — local multipart avatar upload reusing `fileController.handleSingleUpload`.
 */
const uploadAvatar = (req, res, next) =>
    fileController.handleSingleUpload({
        req,
        res,
        next,
        persistFn: persistMultipartAvatar,
        formatSuccessResponse: (result) => ({
            status: 200,
            body: { status: 'success', data: result.updatedUser },
        }),
    });

/**
 * POST /api/users/me/avatar/presign — mints a presigned S3 PUT URL for avatar upload.
 */
const presignAvatarUpload = async (req, res, next) => {
    try {
        const data = await directUploadService.createPresignedUpload({ req, mode: 'avatar' });
        return res.status(200).json({ status: 'success', data });
    } catch (error) {
        return next(error);
    }
};

const persistPresignedAvatar = async ({ req, size, validated, storageKey, ticketId, ticketExpiresAt }) => {
    const result = await userAvatarService.attachNewAvatar({
        userId: req.user._id,
        validated,
        storageKey,
        size,
        ticketId,
        ticketExpiresAt,
    });
    return result.updatedUser;
};

/**
 * POST /api/users/me/avatar/complete — validates and attaches a staged S3 avatar object.
 */
const completeAvatarUpload = async (req, res, next) => {
    try {
        const updatedUser = await directUploadService.completePresignedUpload({
            req,
            mode: 'avatar',
            persistFn: persistPresignedAvatar,
        });
        return res.status(200).json({ status: 'success', data: updatedUser });
    } catch (error) {
        return next(error);
    }
};

/**
 * DELETE /api/users/me/avatar — removes the authenticated user's profile photo.
 */
const deleteAvatar = async (req, res, next) => {
    try {
        const updatedUser = await userAvatarService.removeUserAvatar(req.user._id);
        return res.status(200).json({ status: 'success', data: updatedUser });
    } catch (error) {
        return next(error);
    }
};

module.exports = {
    getMe,
    updateMe,
    requestEmailChange,
    resendEmailChange,
    cancelEmailChange,
    verifyEmailChange,
    uploadAvatar,
    presignAvatarUpload,
    completeAvatarUpload,
    deleteAvatar,
    updateRole: updateUserRole,
};

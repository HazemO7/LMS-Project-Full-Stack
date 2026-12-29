/**
 * @file Authenticated user profile HTTP handlers (`GET /api/users/me`, `PATCH /api/users/me`)
 * plus a re-export of admin role updates.
 */

const User = require('../models/User');
const bcrypt = require('bcrypt');
const { validatePasswordPolicy, isPasswordOverByteLimit } = require('../utils/passwordUtils');
const { USER_SAFE_PROJECTION, sanitizeUser } = require('../services/adminGovernanceHelper');
const { buildTokenVersionFilter } = require('../services/authService');
const { updateUserRole } = require('./adminController');
const logger = require('../utils/logger');

const EMAIL_TAKEN_RESPONSE = { status: 400, body: { message: 'Account Already Exist' } };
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
        res.status(200).json({ status: "success", data: sanitizeUser(req.user) });
    } catch (error) {
        logger.error("Failed to fetch profile", { error: error.message, userId: req.user?._id, requestId: req.id });
        res.status(500).json({ message: "Failed to load profile" });
    }
};

const resolveUpdatedEmail = async (rawEmail, currentUser) => {
    const normalizedEmail = String(rawEmail).trim().toLowerCase();
    if (!normalizedEmail) return { error: PROFILE_FIELD_REQUIRED_RESPONSE };
    if (normalizedEmail === currentUser.email) {
        return { email: normalizedEmail };
    }
    const existing = await User.findOne({ email: normalizedEmail, _id: { $ne: currentUser._id } });
    if (existing) {
        return { error: EMAIL_TAKEN_RESPONSE };
    }
    return { email: normalizedEmail };
};

const applyStaffFields = (body, currentUser, updateData) => {
    if (currentUser.role === 'student') return;
    if (body.specialty !== undefined) updateData.specialty = String(body.specialty).trim();
    if (body.bio !== undefined) updateData.bio = String(body.bio).trim();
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

const applyNameUpdate = (rawName, updateData) => {
    if (rawName === undefined) return null;
    const name = String(rawName).trim();
    if (!name) return PROFILE_FIELD_REQUIRED_RESPONSE;
    updateData.name = name;
    return null;
};

const buildProfileUpdateData = async (body, currentUser) => {
    const updateData = {};
    const nameErr = applyNameUpdate(body.name, updateData);
    if (nameErr) return { error: nameErr };
    applyStaffFields(body, currentUser, updateData);

    if (body.email !== undefined) {
        const emailResult = await resolveUpdatedEmail(body.email, currentUser);
        if (emailResult.error) return { error: emailResult.error };
        updateData.email = emailResult.email;
    }

    const passwordResult = await resolvePasswordUpdate(body, currentUser._id);
    if (passwordResult.error) return { error: passwordResult.error };

    return {
        expectedTokenVersion: passwordResult.expectedTokenVersion,
        updateData: { ...updateData, ...passwordResult.fields },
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
        return User.findByIdAndUpdate(userId, updateData, { returnDocument: "after" }).select(USER_SAFE_PROJECTION);
    }
    return User.findOneAndUpdate(
        buildTokenVersionFilter(userId, expectedTokenVersion),
        { $set: updateData, $inc: { tokenVersion: 1 } },
        { returnDocument: "after" }
    ).select(USER_SAFE_PROJECTION);
};

/**
 * PATCH /api/users/me — updates name, email, staff bio/specialty, and optionally password.
 * Unlike `PUT /api/auth/change-password`, password changes here bump `tokenVersion` and
 * `passwordChangedAt` to revoke Bearer JWTs but do NOT call `clearMediaCookie` for `lms_media`.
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

        return res.status(200).json({ status: "success", data: sanitizeUser(updatedUser) });
    } catch (error) {
        logger.error("Failed to update profile", { error: error.message, userId: req.user?._id, requestId: req.id });
        return res.status(500).json({ message: "Failed to update profile" });
    }
};

module.exports = { getMe, updateMe, updateRole: updateUserRole };

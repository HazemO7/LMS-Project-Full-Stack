/**
 * @file Passwordless Google account provisioning and explicit link/unlink helpers
 * preventing pre-account takeover. Re-exports token verification helpers from `googleTokenVerifier.js`.
 */

const User = require("../models/User");
const PlatformSettings = require("../models/PlatformSettings");
const { findUserByNormalizedEmail } = require("./authService");
const {
    buildAuthError,
    getGoogleAuthConfig,
    verifyGoogleIdToken,
} = require("./googleTokenVerifier");
const logger = require("../utils/logger");

const EMAIL_EXISTS_MESSAGE =
    "An account with this email already exists. Please sign in with your password, then link Google from your Profile settings.";
const DIFFERENT_GOOGLE_MESSAGE = "This email is already linked to a different Google account.";
const GOOGLE_TAKEN_MESSAGE = "This Google account is already linked to another user.";
const UNLINK_REQUIRES_PW_MESSAGE = "Set a local password before unlinking Google Sign-In.";

const hasDifferentGoogleId = (user, googleId) =>
    Boolean(user.googleId) && user.googleId !== googleId;

const hasProvider = (user, provider) =>
    Array.isArray(user.authProviders) && user.authProviders.includes(provider);

const isExpiredLock = (user) =>
    Boolean(user.lockUntil) && user.lockUntil <= Date.now();

const hasStaleLockState = (user) =>
    user.loginAttempts > 0 || Boolean(user.lockUntil);

const checkAccountLoginEligibility = async (user, req) => {
    if (user.isActive === false) {
        logger.warn("Suspended user attempted Google login", { userId: user._id, requestId: req.id, ip: req.ip });
        return buildAuthError(403, "Your account has been suspended. Please contact administration.", {
            code: "ACCOUNT_SUSPENDED",
        });
    }
    if (user.isLocked()) {
        logger.warn("Locked account attempted Google login", { userId: user._id, requestId: req.id, ip: req.ip });
        return buildAuthError(423, "Account is temporarily locked. Please try again later.", {
            lockedUntil: user.lockUntil,
        });
    }
    if (isExpiredLock(user)) {
        user.resetLoginAttempts();
        await user.save();
    }
    return null;
};

const ensureGoogleProviderRecorded = async (user) => {
    if (hasProvider(user, "google")) return user;
    const updated = await User.findByIdAndUpdate(
        user._id,
        { $addToSet: { authProviders: "google" } },
        { returnDocument: "after" }
    );
    return updated || user;
};

const handleExistingLinkedLogin = async (linkedUser, req) => {
    const eligibilityError = await checkAccountLoginEligibility(linkedUser, req);
    if (eligibilityError) return { error: eligibilityError };

    if (hasStaleLockState(linkedUser)) {
        linkedUser.resetLoginAttempts();
        await linkedUser.save();
    }
    const user = await ensureGoogleProviderRecorded(linkedUser);
    return { user, isNewUser: false };
};

const resolveDuplicateKeyRace = async (identity, req) => {
    const racedUser = await User.findOne({ googleId: identity.googleId });
    if (racedUser) return handleExistingLinkedLogin(racedUser, req);
    return {
        error: buildAuthError(409, EMAIL_EXISTS_MESSAGE, { code: "EMAIL_EXISTS_USE_PASSWORD" }),
    };
};

const provisionGoogleStudent = async (identity, req) => {
    const settings = await PlatformSettings.getSingleton();
    if (!settings.allowPublicRegistration) {
        return {
            error: buildAuthError(403, "Public registration is currently closed by the administrator."),
        };
    }

    try {
        const user = await User.create({
            name: identity.name,
            email: identity.email,
            googleId: identity.googleId,
            password: null,
            authProviders: ["google"],
            role: "student",
            isActive: true,
            mustChangePassword: false,
        });
        return { user, isNewUser: true };
    } catch (err) {
        if (err?.code === 11000) return resolveDuplicateKeyRace(identity, req);
        throw err;
    }
};

const buildEmailConflictOutcome = (emailUser, googleId) => {
    if (hasDifferentGoogleId(emailUser, googleId)) {
        return {
            error: buildAuthError(409, DIFFERENT_GOOGLE_MESSAGE, { code: "GOOGLE_ACCOUNT_MISMATCH" }),
        };
    }
    return {
        error: buildAuthError(409, EMAIL_EXISTS_MESSAGE, { code: "EMAIL_EXISTS_USE_PASSWORD" }),
    };
};

/**
 * Resolves a verified Google identity to a user account while blocking silent merges
 * into pre-existing local password accounts.
 * @param {{ googleId: string, email: string, name: string }} identity - Verified Google claims.
 * @param {import("express").Request} req - Express request used for security logging.
 * @returns {Promise<{ user?: object, isNewUser?: boolean, error?: object }>}
 */
const resolveGoogleLoginUser = async (identity, req) => {
    const linkedUser = await User.findOne({ googleId: identity.googleId });
    if (linkedUser) return handleExistingLinkedLogin(linkedUser, req);

    const emailUser = await findUserByNormalizedEmail(User, identity.email);
    if (emailUser) return buildEmailConflictOutcome(emailUser, identity.googleId);

    return provisionGoogleStudent(identity, req);
};

const validateLinkTarget = async (user, identity) => {
    if (!user) return buildAuthError(404, "User not found.");
    if (user.email.trim().toLowerCase() !== identity.email) {
        return buildAuthError(400, "Google account email must match your profile email.");
    }
    if (hasDifferentGoogleId(user, identity.googleId)) {
        return buildAuthError(409, DIFFERENT_GOOGLE_MESSAGE);
    }
    const conflict = await User.findOne({ googleId: identity.googleId, _id: { $ne: user._id } });
    if (conflict) return buildAuthError(409, GOOGLE_TAKEN_MESSAGE);
    return null;
};

const persistGoogleLink = async (userId, googleId) => {
    try {
        const updated = await User.findOneAndUpdate(
            {
                _id: userId,
                $or: [{ googleId: { $exists: false } }, { googleId: null }],
            },
            {
                $set: { googleId },
                $addToSet: { authProviders: "google" },
            },
            { returnDocument: "after" }
        );
        if (!updated) return { error: buildAuthError(409, DIFFERENT_GOOGLE_MESSAGE) };
        return { user: updated };
    } catch (err) {
        if (err?.code === 11000) return { error: buildAuthError(409, GOOGLE_TAKEN_MESSAGE) };
        throw err;
    }
};

/**
 * Explicitly links a verified Google identity to an authenticated user's matching email account.
 * @param {string|import("mongoose").Types.ObjectId} userId - Authenticated user ID.
 * @param {{ googleId: string, email: string, name: string }} identity - Verified Google claims.
 * @returns {Promise<{ user?: object, error?: object }>}
 */
const linkGoogleToUser = async (userId, identity) => {
    const user = await User.findById(userId);
    const validationError = await validateLinkTarget(user, identity);
    if (validationError) return { error: validationError };

    if (user.googleId === identity.googleId) {
        return { user: await ensureGoogleProviderRecorded(user) };
    }
    return persistGoogleLink(user._id, identity.googleId);
};

/**
 * Removes Google Sign-In from an authenticated user after atomically confirming a local password exists.
 * @param {string|import("mongoose").Types.ObjectId} userId - Authenticated user ID.
 * @returns {Promise<{ user?: object, error?: object }>}
 */
const unlinkGoogleFromUser = async (userId) => {
    const user = await User.findById(userId);
    if (!user) return { error: buildAuthError(404, "User not found.") };
    if (!user.password) return { error: buildAuthError(400, UNLINK_REQUIRES_PW_MESSAGE) };

    const updated = await User.findOneAndUpdate(
        { _id: user._id, password: { $type: "string", $ne: "" } },
        { $unset: { googleId: 1 }, $pull: { authProviders: "google" } },
        { returnDocument: "after" }
    );
    if (!updated) return { error: buildAuthError(400, UNLINK_REQUIRES_PW_MESSAGE) };
    return { user: updated };
};

module.exports = {
    getGoogleAuthConfig,
    verifyGoogleIdToken,
    resolveGoogleLoginUser,
    linkGoogleToUser,
    unlinkGoogleFromUser,
};

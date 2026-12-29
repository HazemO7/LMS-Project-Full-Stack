/**
 * @file Google Identity Services ID-token verification, passwordless account provisioning,
 * and explicit link/unlink helpers preventing pre-account takeover.
 */

const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const PlatformSettings = require("../models/PlatformSettings");
const logger = require("../utils/logger");

const GOOGLE_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const MAX_DISPLAY_NAME_LENGTH = 100;

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const findUserByNormalizedEmail = async (normalizedEmail) => {
    const exact = await User.findOne({ email: normalizedEmail });
    if (exact) return exact;
    // Fallback catches legacy mixed-case local accounts when email is not schema-lowercased.
    return User.findOne({
        email: { $regex: `^${escapeRegex(normalizedEmail)}$`, $options: "i" },
    });
};

let cachedClient = null;
let cachedClientId = null;

const buildAuthError = (status, message, extra = {}) => ({
    status,
    body: { message, ...extra },
});

const getOAuthClient = (clientId) => {
    if (!cachedClient || cachedClientId !== clientId) {
        cachedClient = new OAuth2Client(clientId);
        cachedClientId = clientId;
    }
    return cachedClient;
};

/**
 * Returns public Google Sign-In configuration derived from `GOOGLE_CLIENT_ID`.
 * @returns {{ enabled: boolean, clientId: string | null }} Public provider status for clients.
 */
const getGoogleAuthConfig = () => {
    const clientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
    return {
        enabled: Boolean(clientId),
        clientId: clientId || null,
    };
};

const deriveDisplayName = (payload, normalizedEmail) => {
    const fullName = typeof payload.name === "string" ? payload.name.trim() : "";
    const partsName = [payload.given_name, payload.family_name]
        .filter((part) => typeof part === "string" && part.trim())
        .map((part) => part.trim())
        .join(" ");
    const fallback = normalizedEmail.split("@")[0] || "Learner";
    return (fullName || partsName || fallback).slice(0, MAX_DISPLAY_NAME_LENGTH);
};

const validateGooglePayload = (payload, clientId) => {
    if (!payload || typeof payload.sub !== "string" || !payload.sub.trim()) {
        return { error: buildAuthError(401, "Invalid or expired Google credential.") };
    }
    if (!GOOGLE_ISSUERS.has(payload.iss) || payload.aud !== clientId) {
        return { error: buildAuthError(401, "Invalid or expired Google credential.") };
    }
    if (typeof payload.email !== "string" || !payload.email.trim()) {
        return { error: buildAuthError(401, "Invalid or expired Google credential.") };
    }
    if (payload.email_verified !== true) {
        return { error: buildAuthError(401, "Google account email is not verified.") };
    }

    const email = payload.email.trim().toLowerCase();
    return {
        identity: {
            googleId: payload.sub.trim(),
            email,
            name: deriveDisplayName(payload, email),
        },
    };
};

/**
 * Verifies a Google ID token signature, issuer, audience, and verified email claim.
 * @param {string} credential - Raw Google Identity Services ID token JWT.
 * @param {string} clientId - Configured Google OAuth 2.0 Web Client ID.
 * @returns {Promise<{ identity?: { googleId: string, email: string, name: string }, error?: object }>}
 */
const verifyGoogleIdToken = async (credential, clientId) => {
    try {
        const ticket = await getOAuthClient(clientId).verifyIdToken({
            idToken: credential,
            audience: clientId,
        });
        return validateGooglePayload(ticket.getPayload(), clientId);
    } catch {
        return { error: buildAuthError(401, "Invalid or expired Google credential.") };
    }
};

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
    if (user.lockUntil && user.lockUntil <= Date.now()) {
        user.resetLoginAttempts();
        await user.save();
    }
    return null;
};

const ensureGoogleProviderRecorded = async (user) => {
    if (Array.isArray(user.authProviders) && user.authProviders.includes("google")) {
        return user;
    }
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

    if (linkedUser.loginAttempts > 0 || linkedUser.lockUntil) {
        linkedUser.resetLoginAttempts();
        await linkedUser.save();
    }
    const user = await ensureGoogleProviderRecorded(linkedUser);
    return { user, isNewUser: false };
};

const resolveDuplicateKeyRace = async (identity, req) => {
    const racedUser = await User.findOne({ googleId: identity.googleId });
    if (racedUser) {
        return handleExistingLinkedLogin(racedUser, req);
    }
    return {
        error: buildAuthError(
            409,
            "An account with this email already exists. Please sign in with your password, then link Google from your Profile settings.",
            { code: "EMAIL_EXISTS_USE_PASSWORD" }
        ),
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
        if (err?.code === 11000) {
            return resolveDuplicateKeyRace(identity, req);
        }
        throw err;
    }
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
    if (linkedUser) {
        return handleExistingLinkedLogin(linkedUser, req);
    }

    const emailUser = await findUserByNormalizedEmail(identity.email);
    if (emailUser) {
        if (emailUser.googleId && emailUser.googleId !== identity.googleId) {
            return {
                error: buildAuthError(409, "This email is already linked to a different Google account.", {
                    code: "GOOGLE_ACCOUNT_MISMATCH",
                }),
            };
        }
        return {
            error: buildAuthError(
                409,
                "An account with this email already exists. Please sign in with your password, then link Google from your Profile settings.",
                { code: "EMAIL_EXISTS_USE_PASSWORD" }
            ),
        };
    }

    return provisionGoogleStudent(identity, req);
};

const validateLinkTarget = async (user, identity) => {
    if (!user) return buildAuthError(404, "User not found.");
    if (user.email.trim().toLowerCase() !== identity.email) {
        return buildAuthError(400, "Google account email must match your profile email.");
    }
    if (user.googleId && user.googleId !== identity.googleId) {
        return buildAuthError(409, "This email is already linked to a different Google account.");
    }
    const conflict = await User.findOne({ googleId: identity.googleId, _id: { $ne: user._id } });
    if (conflict) {
        return buildAuthError(409, "This Google account is already linked to another user.");
    }
    return null;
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
        const syncedUser = await ensureGoogleProviderRecorded(user);
        return { user: syncedUser };
    }

    try {
        const updated = await User.findOneAndUpdate(
            {
                _id: user._id,
                $or: [{ googleId: { $exists: false } }, { googleId: null }],
            },
            {
                $set: { googleId: identity.googleId },
                $addToSet: { authProviders: "google" },
            },
            { returnDocument: "after" }
        );
        if (!updated) {
            return { error: buildAuthError(409, "This email is already linked to a different Google account.") };
        }
        return { user: updated };
    } catch (err) {
        if (err?.code === 11000) {
            return { error: buildAuthError(409, "This Google account is already linked to another user.") };
        }
        throw err;
    }
};

/**
 * Removes Google Sign-In from an authenticated user after atomically confirming a local password exists.
 * @param {string|import("mongoose").Types.ObjectId} userId - Authenticated user ID.
 * @returns {Promise<{ user?: object, error?: object }>}
 */
const unlinkGoogleFromUser = async (userId) => {
    const user = await User.findById(userId);
    if (!user) return { error: buildAuthError(404, "User not found.") };
    if (!user.password) {
        return { error: buildAuthError(400, "Set a local password before unlinking Google Sign-In.") };
    }

    const updated = await User.findOneAndUpdate(
        { _id: user._id, password: { $type: "string", $ne: "" } },
        { $unset: { googleId: 1 }, $pull: { authProviders: "google" } },
        { returnDocument: "after" }
    );
    if (!updated) {
        return { error: buildAuthError(400, "Set a local password before unlinking Google Sign-In.") };
    }
    return { user: updated };
};

module.exports = {
    getGoogleAuthConfig,
    verifyGoogleIdToken,
    resolveGoogleLoginUser,
    linkGoogleToUser,
    unlinkGoogleFromUser,
};

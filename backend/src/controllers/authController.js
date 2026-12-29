/**
 * @file Authentication HTTP handlers covering registration, login lockout,
 * password reset/change flows, and session logout.
 */

const User = require("../models/User");
const PlatformSettings = require("../models/PlatformSettings");
const bcrypt = require("bcrypt");

const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const {
    generateResetToken,
    hashToken,
    replaceUserPassword,
    findUserByNormalizedEmail,
    issueAuthToken,
    clearMediaCookie,
    revokeBearerSessionOnLogout,
} = require("../services/authService");
const {
    getGoogleAuthConfig,
    verifyGoogleIdToken,
    resolveGoogleLoginUser,
    linkGoogleToUser,
    unlinkGoogleFromUser,
} = require("../services/googleAuthService");
const { sendPasswordResetEmail } = require("../services/emailService");
const { sanitizeUser } = require("../services/adminGovernanceHelper");

// Consecutive failed logins before temporarily locking the account (HTTP 423).
const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_TIME = 5 * 60 * 1000; // 5 minutes

// The validation for these is now handled by middleware in authRouters.js
// so we don't need to manually call Joi here for register and login if we update the routes.
// However, to keep existing logic working without breaking things unexpectedly, 
// let's assume validation happens in middleware. But the old code did manual validation.
// I will move validation to routes for the new endpoints, and keep manual for old if necessary,
// OR just update all to use middleware. The plan says "Use Joi validation middleware."

/**
 * POST /api/auth/register — registers a new student when public registration is enabled.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<void>}
 */
const register = catchAsync(async (req, res, next) => {
    const settings = await PlatformSettings.getSingleton();
    if (!settings.allowPublicRegistration) {
        return next(new AppError("Public registration is currently closed by the administrator.", 403));
    }

    // get Data (assuming validation middleware passed and attached req.body)
    const { name, password } = req.body;
    const email = req.body.email.trim().toLowerCase();
    
    const existUser = await findUserByNormalizedEmail(User, email);
    if (existUser) {
        return next(new AppError("Account Already Exist", 400));
    }

    const hashPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
        name,
        email,
        password: hashPassword,
        role: 'student',
    });

    logger.info("New user registered successfully", {
         userId: user._id,
          role: user.role,
           requestId: req.id
         });

    res.status(201).json({
        msg: "Done Created User",
        data: sanitizeUser(user),
    });
});

/**
 * POST /api/auth/login — authenticates credentials, enforces temporary lockout after
 * `MAX_LOGIN_ATTEMPTS` failures, and issues a Bearer JWT carrying `tokenVersion`.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<void>}
 */
const login = catchAsync(async (req, res, next) => {
    const { password } = req.body;
    const email = req.body.email.trim().toLowerCase();

    const user = await findUserByNormalizedEmail(User, email);
    if (!user || !user.password) {
        // Return generic message if user doesn't exist or has no local password set.
        return res.status(401).json({ message: "Invalid email or password" });
    }

    // Step 3: Check if locked
    if (user.isLocked()) {
        logger.warn("Account locked attempt", { userId: user._id, requestId: req.id, ip: req.ip });
        return res.status(423).json({
            message: "Account is temporarily locked. Please try again later.",
            lockedUntil: user.lockUntil
        });
    }

    // Step 4: If lock expired in the past, reset attempts
    if (user.lockUntil && user.lockUntil <= Date.now()) {
        user.resetLoginAttempts();
        await user.save();
    }

    const matchPassword = await bcrypt.compare(password, user.password);
    if (!matchPassword) {
        // Step 5: Password incorrect, increment attempts
        user.loginAttempts += 1;
        
        if (user.loginAttempts >= MAX_LOGIN_ATTEMPTS) {
            user.lockUntil = new Date(Date.now() + LOCK_TIME);
            logger.warn("Account locked due to multiple failed attempts", { userId: user._id, requestId: req.id, ip: req.ip });
        } else {
            logger.warn(`Failed login attempt (${user.loginAttempts}/${MAX_LOGIN_ATTEMPTS})`, { userId: user._id, requestId: req.id, ip: req.ip });
        }
        
        await user.save();

        const remainingAttempts = Math.max(MAX_LOGIN_ATTEMPTS - user.loginAttempts, 0);
        return res.status(401).json({
            message: "Invalid email or password",
            remainingAttempts
        });
    }

    if (user.isActive === false) {
        logger.warn("Suspended user attempted login", { userId: user._id, requestId: req.id, ip: req.ip });
        return res.status(403).json({
            message: "Your account has been suspended. Please contact administration.",
            code: "ACCOUNT_SUSPENDED",
        });
    }

    
    // Step 6: Successful login
    if (user.loginAttempts > 0 || user.lockUntil) {
        user.resetLoginAttempts();
        await user.save();
        logger.info("Successful login after previous failures/lock", { userId: user._id, requestId: req.id, ip: req.ip });
    }

    logger.info("User logged in successfully", { userId: user._id, role: user.role, requestId: req.id });

    const token = issueAuthToken(user);
    if (!token) {
        return next(new AppError("JWT_SECRET is not configured on the server", 500));
    }

    res.status(200).json({
        msg: "Success Login",
        token,
        role: user.role,
        mustChangePassword: Boolean(user.mustChangePassword),
    });
});




/**
 * POST /api/auth/forgot-password — stores a hashed 15-minute reset token and emails the reset link.
 * Always returns the same 200 message to avoid revealing whether an account exists.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<void>}
 */
const forgotPassword = catchAsync(async (req, res, next) => {
    const email = req.body.email.trim().toLowerCase();

    const user = await findUserByNormalizedEmail(User, email);
    
    // Generic response regardless of whether user exists
    const successMessage = "If an account exists, a password reset email has been sent.";

    if (!user) {
        return res.status(200).json({ message: successMessage });
    }

    const { plainToken, hashedToken } = generateResetToken();

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpire = Date.now() + 15 * 60 * 1000; // 15 minutes
    user.resetPasswordTokenCreatedAt = Date.now();
    await user.save();

    // Note: falls back to port 3000 here, whereas adminGovernanceHelper.js falls back to 5173 for onboarding links.
    const resetUrl = `${process.env.CLIENT_URL || "http://localhost:3000"}/reset-password/${plainToken}`;

    try {
        await sendPasswordResetEmail(user.email, resetUrl);
        logger.info("Password reset email sent", { userId: user._id, requestId: req.id });
        res.status(200).json({ message: successMessage });
    } catch (error) {
        // Clear token if email fails
        user.resetPasswordToken = undefined;
        user.resetPasswordExpire = undefined;
        user.resetPasswordTokenCreatedAt = undefined;
        await user.save();

        logger.error("Failed to send password reset email", { error: error.message, userId: user._id, requestId: req.id });
        return next(new AppError("Email service temporarily unavailable", 503));
    }
});



/**
 * PUT /api/auth/reset-password/:token — consumes a valid reset token, bumps `tokenVersion`
 * via `replaceUserPassword`, and clears the `lms_media` cookie.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<void>}
 */
const resetPassword = catchAsync(async (req, res, next) => {
    const { token } = req.params;
    const { password } = req.body;

    const hashedToken = hashToken(token);

    const user = await User.findOne({
        resetPasswordToken: hashedToken,
        resetPasswordExpire: { $gt: Date.now() },
    });

    if (!user) {
        return next(new AppError("Invalid or expired reset token.", 400));
    }

    if (user.password) {
        const samePassword = await bcrypt.compare(password, user.password);
        if (samePassword) {
            return next(new AppError("New password cannot be the same as the current password.", 400));
        }
    }

    const hash = await bcrypt.hash(password, 10);
    const updated = await replaceUserPassword({
        User,
        user,
        newPasswordHash: hash,
        extraFilter: { resetPasswordToken: hashedToken, resetPasswordExpire: { $gt: Date.now() } },
        clearReset: true,
    });
    if (!updated) {
        return next(new AppError("Invalid or expired reset token.", 400));
    }

    // Clear lms_media alongside tokenVersion bump so cookie-authenticated media playback stops too.
    clearMediaCookie(res, req);
    logger.info("Password reset completed successfully", { userId: user._id, requestId: req.id });
    res.status(200).json({ message: "Password reset successfully." });
});


/**
 * PUT /api/auth/change-password — replaces the authenticated user's password atomically
 * (revoking existing JWTs via `tokenVersion`) and clears the `lms_media` cookie.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<void>}
 */
const changePassword = catchAsync(async (req, res, next) => {
    const { currentPassword, newPassword } = req.body;
    
    // User is attached by protect middleware
    const user = await User.findById(req.user.id);
    
    if (!user) {
        return next(new AppError("User not found.", 404));
    }

    if (!user.password) {
        return next(new AppError("This account does not have a local password. Use Forgot Password to set one.", 400));
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
        return next(new AppError("Incorrect current password.", 401));
    }

    const samePassword = await bcrypt.compare(newPassword, user.password);
    if (samePassword) {
        return next(new AppError("New password cannot be the same as the current password.", 400));
    }

    const hash = await bcrypt.hash(newPassword, 10);
    const updated = await replaceUserPassword({ User, user, newPasswordHash: hash });
    if (!updated) {
        return next(new AppError("Password was changed concurrently. Please retry.", 409));
    }

    // Clear lms_media here as well; PATCH /api/users/me bumps tokenVersion without clearing this cookie.
    clearMediaCookie(res, req);
    logger.info("Password changed successfully", { userId: user._id, requestId: req.id });
    res.status(200).json({ message: "Password changed successfully." });
});

/**
 * POST /api/auth/logout — clears the `lms_media` cookie and increments `tokenVersion`
 * when a valid non-media Bearer token is supplied.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<void>}
 */
const logout = catchAsync(async (req, res) => {
    clearMediaCookie(res, req);
    const revokedUserId = await revokeBearerSessionOnLogout(User, req);
    if (revokedUserId) {
        req.user = { id: revokedUserId };
        logger.info("User logged out successfully", { userId: revokedUserId, requestId: req.id });
    }

    res.status(200).json({
        msg: "Success Logout",
    });
});

/**
 * GET /api/auth/providers — returns public sign-in provider configuration.
 *
 * @param {import("express").Request} _req
 * @param {import("express").Response} res
 * @returns {void}
 */
const getAuthProviders = (_req, res) => {
    res.status(200).json({
        google: getGoogleAuthConfig(),
    });
};

const verifyConfiguredGoogleCredential = async (credential) => {
    const config = getGoogleAuthConfig();
    if (!config.enabled) {
        return { error: { status: 503, body: { message: "Google Sign-In is not configured on the server." } } };
    }
    return verifyGoogleIdToken(credential, config.clientId);
};

/**
 * POST /api/auth/google — verifies a Google ID token and issues a Bearer JWT for new
 * or previously linked accounts. Returns 409 for unlinked existing local email accounts.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<void>}
 */
const googleAuth = catchAsync(async (req, res, next) => {
    // Reject missing/blank signing secret before verifying or provisioning any account.
    if (!String(process.env.JWT_SECRET || "").trim()) {
        return next(new AppError("JWT_SECRET is not configured on the server", 500));
    }

    const { identity, error: verifyError } = await verifyConfiguredGoogleCredential(req.body.credential);
    if (verifyError) {
        return res.status(verifyError.status).json(verifyError.body);
    }

    const { user, isNewUser, error: resolveError } = await resolveGoogleLoginUser(identity, req);
    if (resolveError) {
        return res.status(resolveError.status).json(resolveError.body);
    }

    const token = issueAuthToken(user);
    if (!token) {
        return next(new AppError("JWT_SECRET is not configured on the server", 500));
    }

    logger.info("User authenticated via Google", {
        userId: user._id,
        role: user.role,
        isNewUser,
        requestId: req.id,
    });

    res.status(200).json({
        msg: "Success Login",
        token,
        role: user.role,
        mustChangePassword: Boolean(user.mustChangePassword),
        isNewUser,
    });
});

/**
 * POST /api/auth/google/link — explicitly links a verified Google account matching
 * the authenticated user's profile email.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<void>}
 */
const linkGoogleAccount = catchAsync(async (req, res) => {
    const { identity, error: verifyError } = await verifyConfiguredGoogleCredential(req.body.credential);
    if (verifyError) {
        return res.status(verifyError.status).json(verifyError.body);
    }

    const { user, error: linkError } = await linkGoogleToUser(req.user.id, identity);
    if (linkError) {
        return res.status(linkError.status).json(linkError.body);
    }

    logger.info("Google account linked successfully", { userId: user._id, requestId: req.id });
    res.status(200).json({
        status: "success",
        data: sanitizeUser(user),
    });
});

/**
 * DELETE /api/auth/google/link — unlinks Google Sign-In when a local password exists.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<void>}
 */
const unlinkGoogleAccount = catchAsync(async (req, res) => {
    const { user, error: unlinkError } = await unlinkGoogleFromUser(req.user.id);
    if (unlinkError) {
        return res.status(unlinkError.status).json(unlinkError.body);
    }

    logger.info("Google account unlinked successfully", { userId: user._id, requestId: req.id });
    res.status(200).json({
        status: "success",
        data: sanitizeUser(user),
    });
});

module.exports = {
    register,
    login,
    logout,
    forgotPassword,
    resetPassword,
    changePassword,
    getAuthProviders,
    googleAuth,
    linkGoogleAccount,
    unlinkGoogleAccount,
};


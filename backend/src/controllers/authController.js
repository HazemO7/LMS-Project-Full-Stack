const User = require("../models/User");
const PlatformSettings = require("../models/PlatformSettings");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const {
    generateResetToken,
    hashToken,
    replaceUserPassword,
    buildTokenVersionFilter,
    clearMediaCookie,
} = require("../services/authService");
const { sendPasswordResetEmail } = require("../services/emailService");
const { sanitizeUser } = require("../services/adminGovernanceHelper");

const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_TIME = 5 * 60 * 1000; // 5 minutes

// The validation for these is now handled by middleware in authRouters.js
// so we don't need to manually call Joi here for register and login if we update the routes.
// However, to keep existing logic working without breaking things unexpectedly, 
// let's assume validation happens in middleware. But the old code did manual validation.
// I will move validation to routes for the new endpoints, and keep manual for old if necessary,
// OR just update all to use middleware. The plan says "Use Joi validation middleware."

// POST /api/auth/register
const register = catchAsync(async (req, res, next) => {
    const settings = await PlatformSettings.getSingleton();
    if (!settings.allowPublicRegistration) {
        return next(new AppError("Public registration is currently closed by the administrator.", 403));
    }

    // get Data (assuming validation middleware passed and attached req.body)
    const { name, email, password } = req.body;
    
    const existUser = await User.findOne({ email });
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

// POST /api/auth/login 
const login = catchAsync(async (req, res, next) => {
    const { email, password } = req.body;

    const user = await User.findOne({ email });
    if (!user) {
        // Step 2: Return generic message if user doesn't exist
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

    if (!process.env.JWT_SECRET) {
        return next(new AppError("JWT_SECRET is not configured on the server", 500));
    }

    const token = jwt.sign(
        {
            id: user._id,
            role: user.role,
            tokenVersion: user.tokenVersion ?? 0,
        },
        process.env.JWT_SECRET,
        {
            expiresIn: "1d",
        }
    );

    res.status(200).json({
        msg: "Success Login",
        token,
        role: user.role,
        mustChangePassword: Boolean(user.mustChangePassword),
    });
});




// POST /api/auth/forgot-password
const forgotPassword = catchAsync(async (req, res, next) => {
    const { email } = req.body;

    const user = await User.findOne({ email });
    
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



// PUT /api/auth/reset-password/:token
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

    const samePassword = await bcrypt.compare(password, user.password);
    if (samePassword) {
        return next(new AppError("New password cannot be the same as the current password.", 400));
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

    clearMediaCookie(res, req);
    logger.info("Password reset completed successfully", { userId: user._id, requestId: req.id });
    res.status(200).json({ message: "Password reset successfully." });
});


// PUT /api/auth/change-password
const changePassword = catchAsync(async (req, res, next) => {
    const { currentPassword, newPassword } = req.body;
    
    // User is attached by protect middleware
    const user = await User.findById(req.user.id);
    
    if (!user) {
        return next(new AppError("User not found.", 404));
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

    clearMediaCookie(res, req);
    logger.info("Password changed successfully", { userId: user._id, requestId: req.id });
    res.status(200).json({ message: "Password changed successfully." });
});

const extractBearerToken = (req) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    return authHeader.slice(7).trim() || null;
};

const isRevocablePayload = (decoded) =>
    Boolean(decoded?.id) && decoded.purpose !== "media";

const verifyLogoutToken = (req) => {
    const token = extractBearerToken(req);
    if (!token || !process.env.JWT_SECRET) return null;
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        return isRevocablePayload(decoded) ? decoded : null;
    } catch {
        return null;
    }
};

const revokeBearerSessionOnLogout = async (req) => {
    const decoded = verifyLogoutToken(req);
    if (!decoded) return null;
    try {
        const filter = {
            ...buildTokenVersionFilter(decoded.id, decoded.tokenVersion ?? 0),
            isActive: { $ne: false },
        };
        const updated = await User.findOneAndUpdate(filter, { $inc: { tokenVersion: 1 } });
        return updated ? String(decoded.id) : null;
    } catch {
        return null;
    }
};

// POST /api/auth/logout
const logout = catchAsync(async (req, res) => {
    clearMediaCookie(res, req);
    const revokedUserId = await revokeBearerSessionOnLogout(req);
    if (revokedUserId) {
        req.user = { id: revokedUserId };
        logger.info("User logged out successfully", { userId: revokedUserId, requestId: req.id });
    }

    res.status(200).json({
        msg: "Success Logout",
    });
});

module.exports = {
    register,
    login,
    logout,
    forgotPassword,
    resetPassword,
    changePassword,
};


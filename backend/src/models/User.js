/**
 * @file Mongoose model for platform user accounts, RBAC roles, lockout state, and session revocation fields.
 */
const mongoose = require("mongoose");

/**
 * Schema representing a user account across the 4-tier RBAC hierarchy.
 */
const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
        },
        email: {
            type: String,
            required: true,
            unique: true,
        },
        password: {
            type: String,
            required: function () {
                return !this.googleId;
            },
            default: null,
        },
        googleId: {
            type: String,
            default: undefined,
        },
        authProviders: {
            type: [String],
            enum: ["local", "google"],
            default: ["local"],
        },
        role: {
            type: String,
            enum: ["super_admin", "admin", "instructor", "student"],
            default: "student",
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        // When true, authmiddleware blocks all endpoints except profile read, change-password, and logout.
        mustChangePassword: {
            type: Boolean,
            default: false,
        },
        specialty: {
            type: String,
            trim: true,
            default: "",
        },
        bio: {
            type: String,
            trim: true,
            default: "",
        },
        location: {
            type: String,
            trim: true,
            default: "",
        },
        socialLinks: {
            website: {
                type: String,
                trim: true,
                default: "",
            },
            github: {
                type: String,
                trim: true,
                default: "",
            },
            linkedin: {
                type: String,
                trim: true,
                default: "",
            },
        },
        avatar: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "FileAsset",
            default: null,
        },
        pendingEmail: {
            type: String,
            trim: true,
            lowercase: true,
            default: null,
        },
        pendingEmailToken: {
            type: String,
            default: undefined,
        },
        pendingEmailExpire: {
            type: Date,
            default: null,
        },
        pendingEmailRequestedAt: {
            type: Date,
            default: null,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        resetPasswordToken: {
            type: String,
        },
        resetPasswordExpire: {
            type: Date,
        },
        resetPasswordTokenCreatedAt: {
            type: Date,
        },
        passwordChangedAt: {
            type: Date,
        },
        // Monotonic counter embedded in JWTs; incrementing invalidates all previously issued Bearer tokens.
        tokenVersion: {
            type: Number,
            default: 0,
        },
        loginAttempts: {
            type: Number,
            default: 0,
        },
        lockUntil: {
            type: Date,
            default: null,
        },
    },
    { timestamps: true });

// Partial unique index avoids duplicate-key collisions across local users without a googleId.
userSchema.index(
    { googleId: 1 },
    {
        unique: true,
        partialFilterExpression: { googleId: { $type: "string" } },
    }
);

/**
 * Checks whether the account is currently locked due to repeated failed login attempts.
 *
 * @returns {boolean} `true` if `lockUntil` is set in the future.
 */
userSchema.methods.isLocked = function() {
    return !!(this.lockUntil && this.lockUntil > Date.now());
};

/**
 * Clears failed login attempt count and expiration timestamp in memory (caller must persist).
 *
 * @returns {void}
 */
userSchema.methods.resetLoginAttempts = function() {
    this.loginAttempts = 0;
    this.lockUntil = null;
};

/**
 * Mongoose model for `User` documents.
 */
const User = mongoose.model("User", userSchema);

module.exports = User;

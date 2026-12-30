/**
 * @file Shared validation, authorization, query, and mutation helpers for admin governance endpoints.
 */

const bcrypt = require("bcrypt");
const User = require("../models/User");
const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");
const Progress = require("../models/Progress");
const FileAsset = require("../models/FileAsset");
const { generateTemporaryPassword } = require("../utils/passwordUtils");
const { sendStaffOnboardingEmail } = require("./emailService");
const { recordAudit } = require("./auditService");
const { deleteUserAssessments } = require("./assessmentCleanupService");
const { stageAssetsForDeletion } = require("./mediaCleanupService");
const logger = require("../utils/logger");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
// Exclude password hash, provider identifier, session epoch, and reset/email-change token fields from all API projections.
const USER_SAFE_PROJECTION = "-password -googleId -tokenVersion -resetPasswordToken -resetPasswordExpire -resetPasswordTokenCreatedAt -pendingEmailToken";
const PRIVILEGED_ROLES = new Set(["admin", "super_admin"]);
const COURSE_OWNER_ROLES = new Set(["instructor", "admin", "super_admin"]);
const SETTINGS_KEYS = ["allowPublicRegistration", "maxVideoSizeMB", "maxDocumentSizeMB", "maxImageSizeMB"];

/**
 * Checks whether a value is a 24-character hex MongoDB ObjectId string.
 * @param {*} id - Candidate identifier.
 * @returns {boolean} True when `id` is a valid hex ObjectId string.
 */
const isValidObjectId = (id) => {
    if (typeof id !== "string") return false;
    return OBJECT_ID_REGEX.test(id);
};

/**
 * Escapes regex metacharacters so user search input is matched literally in MongoDB `$regex`.
 * @param {string} str - Raw search text.
 * @returns {string} Escaped regex pattern string.
 */
const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Returns whether a role holds administrative privileges (`admin` or `super_admin`).
 * @param {string} role - User role name.
 * @returns {boolean} True for privileged roles.
 */
const isPrivilegedRole = (role) => PRIVILEGED_ROLES.has(role);
const failOutcome = (status, message, extra = {}) => ({ status, body: { status: "fail", message, ...extra } });

/**
 * Parses a positive integer bounded by `max`, falling back when absent or out of range.
 * @param {*} rawValue - Raw query parameter value.
 * @param {number} fallback - Default value used on invalid or out-of-range input.
 * @param {number} [max=Infinity] - Maximum accepted value (inclusive).
 * @returns {number} Validated positive integer.
 */
const parsePositiveInt = (rawValue, fallback, max = Infinity) => {
    const parsed = parseInt(rawValue, 10);
    if (Number.isNaN(parsed)) return fallback;
    if (parsed < 1) return fallback;
    if (parsed > max) return fallback;
    return parsed;
};

/**
 * Extracts validated page/limit/skip pagination parameters (limit capped at 100).
 * @param {Object} query - Express request query object.
 * @param {number} [defaultLimit=10] - Default page size.
 * @returns {{ page: number, limit: number, skip: number }} Pagination parameters.
 */
const parsePagination = (query, defaultLimit = 10) => {
    const page = parsePositiveInt(query.page, 1);
    const limit = parsePositiveInt(query.limit, defaultLimit, 100);
    return { page, limit, skip: (page - 1) * limit };
};

/**
 * Returns a plain user object stripped of authentication and password-reset secrets.
 * @param {Object} userDoc - Mongoose User document or plain user object.
 * @returns {Object} Sanitized shallow copy safe for API responses.
 */
const sanitizeUser = (userDoc) => {
    const obj = userDoc.toObject ? userDoc.toObject() : { ...userDoc };
    const authProviders = Array.isArray(obj.authProviders) && obj.authProviders.length > 0
        ? [...obj.authProviders]
        : ["local"];
    const hasPassword = obj.password !== undefined
        ? Boolean(obj.password)
        : authProviders.includes("local");
    const hasGoogleLinked = obj.googleId !== undefined
        ? Boolean(obj.googleId)
        : authProviders.includes("google");

    delete obj.password;
    delete obj.googleId;
    delete obj.tokenVersion;
    delete obj.resetPasswordToken;
    delete obj.resetPasswordExpire;
    delete obj.resetPasswordTokenCreatedAt;
    delete obj.pendingEmailToken;

    obj.authProviders = authProviders;
    obj.hasPassword = hasPassword;
    obj.hasGoogleLinked = hasGoogleLinked;
    obj.location = obj.location || "";
    obj.socialLinks = {
        website: obj.socialLinks?.website || "",
        github: obj.socialLinks?.github || "",
        linkedin: obj.socialLinks?.linkedin || "",
    };
    obj.avatar = obj.avatar ? String(obj.avatar._id || obj.avatar) : null;

    const pendingExpireMs = obj.pendingEmailExpire
        ? new Date(obj.pendingEmailExpire).getTime()
        : 0;
    const hasActivePendingEmail = Boolean(obj.pendingEmail) && pendingExpireMs > Date.now();
    if (hasActivePendingEmail) {
        obj.pendingEmail = obj.pendingEmail;
        obj.pendingEmailExpire = obj.pendingEmailExpire;
    } else {
        obj.pendingEmail = null;
        obj.pendingEmailExpire = null;
        delete obj.pendingEmailRequestedAt;
    }

    return obj;
};

const applyStatusFilter = (filter, status) => {
    if (status === "active") filter.isActive = { $ne: false };
    if (status === "suspended") filter.isActive = false;
    if (status === "locked") filter.lockUntil = { $gt: new Date() };
};

/**
 * Builds a MongoDB filter query for admin user directory listings.
 * @param {Object} params - Filter parameters.
 * @param {string} [params.role="all"] - Role filter or `"all"`.
 * @param {string} [params.status="all"] - Account status filter (`active`, `suspended`, `locked`, or `"all"`).
 * @param {string} [params.search=""] - Case-insensitive substring matched against name or email.
 * @returns {Object} MongoDB query filter.
 */
const buildUserFilterQuery = ({ role = "all", status = "all", search = "" }) => {
    const filter = {};
    if (role && role !== "all") filter.role = role;
    applyStatusFilter(filter, status);

    const trimmedSearch = search ? String(search).trim() : "";
    if (trimmedSearch) {
        const regex = { $regex: escapeRegex(trimmedSearch), $options: "i" };
        filter.$or = [{ name: regex }, { email: regex }];
    }
    return filter;
};

/**
 * Fetches a descending `_id`-cursor page of users matching `filter`.
 * @param {Object} filter - MongoDB user filter query.
 * @param {number} limit - Maximum number of rows to return.
 * @param {string|null|undefined} cursor - Last seen `_id` string from the previous page.
 * @returns {Promise<{ limit: number, nextCursor: string|null, data: Array<Object> } | { error: Object }>} Page result or validation error outcome.
 */
const fetchUsersByCursor = async (filter, limit, cursor) => {
    const queryFilter = { ...filter };
    if (cursor) {
        if (!isValidObjectId(String(cursor))) {
            return { error: failOutcome(400, "Invalid cursor ID") };
        }
        queryFilter._id = { $lt: String(cursor) };
    }

    // Fetch one extra document as a lookahead so `hasMore` requires no separate count query.
    const rows = await User.find(queryFilter).select(USER_SAFE_PROJECTION).sort({ _id: -1 }).limit(limit + 1);
    const hasMore = rows.length > limit;
    const data = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore && data.length > 0 ? data[data.length - 1]._id.toString() : null;
    return { limit, nextCursor, data };
};

/**
 * Reloads the authenticated actor from MongoDB to verify existence, active status, and role privilege.
 * @param {Object} req - Express request carrying `req.user._id`.
 * @param {boolean} [requireSuperAdmin=false] - When true, restricts access to `super_admin` only.
 * @returns {Promise<{ actor: Object } | { error: Object }>} Verified actor document or HTTP error outcome.
 */
const resolveActiveActor = async (req, requireSuperAdmin = false) => {
    const actor = await User.findById(req.user._id).select("role isActive");
    if (!actor) return { error: failOutcome(401, "User no longer exists") };
    if (actor.isActive === false) {
        return {
            error: failOutcome(403, "Your account has been suspended. Please contact administration.", {
                code: "ACCOUNT_SUSPENDED",
            }),
        };
    }
    const allowed = requireSuperAdmin ? actor.role === "super_admin" : isPrivilegedRole(actor.role);
    if (!allowed) {
        return { error: failOutcome(403, "Forbidden: insufficient role privileges") };
    }
    return { actor };
};

const countActiveSuperAdmins = () =>
    User.countDocuments({ role: "super_admin", isActive: { $ne: false } });

/**
 * Determines whether `target` is the sole remaining active `super_admin`.
 * @param {Object} target - Candidate User document.
 * @returns {Promise<boolean>} True if suspending, demoting, or deleting `target` leaves zero active super admins.
 */
const isLastActiveSuperAdmin = async (target) => {
    if (target.role !== "super_admin") return false;
    if (target.isActive === false) return false;
    return (await countActiveSuperAdmins()) <= 1;
};

/**
 * Applies a non-privileged role update performed by an `admin` actor.
 * @param {Object} target - Target User document.
 * @param {string} role - New non-privileged role.
 * @returns {Promise<{ updated: Object } | { error: Object }>} Updated user or HTTP error outcome.
 */
const applyAdminRoleMutation = async (target, role) => {
    if (isPrivilegedRole(target.role)) {
        return { error: failOutcome(403, "Only a Super Admin can modify administrator roles.") };
    }

    // Re-check role atomically in the update filter to block a race with concurrent promotion to admin.
    const updated = await User.findOneAndUpdate(
        { _id: target._id, role: { $nin: ["admin", "super_admin"] } },
        { $set: { role } },
        { returnDocument: "after" }
    );
    if (updated) return { updated };

    const latest = await User.findById(target._id);
    if (!latest) return { error: failOutcome(404, "User not found") };
    return { error: failOutcome(403, "Only a Super Admin can modify administrator roles.") };
};

/**
 * Executes a validated role change while enforcing admin privilege boundaries and last-super-admin invariants.
 * @param {Object} actor - Authenticated admin/super_admin document.
 * @param {Object} target - Target user document.
 * @param {string} role - Requested replacement role.
 * @returns {Promise<{ updated: Object } | { error: Object }>} Updated user or error outcome.
 */
const commitRoleChange = async (actor, target, role) => {
    if (actor.role === "admin") {
        return applyAdminRoleMutation(target, role);
    }
    if (role !== "super_admin") {
        const isLast = await isLastActiveSuperAdmin(target);
        if (isLast) return { error: failOutcome(400, "Cannot demote the last active Super Admin.") };
    }
    target.role = role;
    const updated = await target.save();
    return { updated };
};

/**
 * Updates a user's role with live actor re-check and audit logging.
 * @param {Object} req - Express request with `params.id` and `body.role`.
 * @returns {Promise<{ status: number, updated?: Object, body?: Object }>} Outcome descriptor for the controller.
 */
const executeUserRoleUpdate = async (req) => {
    const { actor, error: actorError } = await resolveActiveActor(req);
    if (actorError) return actorError;

    const { role } = req.body;
    if (actor.role === "admin" && isPrivilegedRole(role)) {
        return failOutcome(403, "Only a Super Admin can assign administrator roles.");
    }

    const target = await User.findById(req.params.id);
    if (!target) return failOutcome(404, "User not found");

    const previousRole = target.role;
    const result = await commitRoleChange(actor, target, role);
    if (result.error) return result.error;

    await recordAudit({
        req,
        action: "ROLE_UPDATED",
        targetType: "User",
        targetId: result.updated._id,
        metadata: { email: result.updated.email, previousRole, newRole: role },
    });
    return { status: 200, updated: result.updated };
};

/**
 * Validates whether an actor may change a target user's active status.
 * @param {Object} actor - Authenticated admin/super_admin document.
 * @param {Object} target - Target user document.
 * @param {boolean|undefined} isActive - Requested active flag.
 * @param {string|Object} currentUserId - Authenticated actor ID (prevents self-suspension).
 * @returns {Promise<Object|null>} Error outcome when forbidden/invalid, otherwise null.
 */
const validateStatusChange = async (actor, target, isActive, currentUserId) => {
    if (actor.role === "admin" && isPrivilegedRole(target.role)) {
        return failOutcome(403, "Only a Super Admin can change administrator account status.");
    }
    if (typeof isActive !== "boolean") return null;
    if (isActive) return null;

    if (target._id.toString() === currentUserId.toString()) {
        return failOutcome(400, "You cannot suspend your own account.");
    }
    if (await isLastActiveSuperAdmin(target)) {
        return failOutcome(400, "Cannot suspend the last active Super Admin.");
    }
    return null;
};

const buildStatusUpdateFields = ({ isActive, unlock }) => {
    const updateFields = {};
    if (typeof isActive === "boolean") updateFields.isActive = isActive;
    if (unlock === true) {
        updateFields.loginAttempts = 0;
        updateFields.lockUntil = null;
    }
    return updateFields;
};

/**
 * Persists account activation and/or lockout-reset fields while guarding against concurrent promotion.
 * @param {Object} actor - Authenticated admin/super_admin document.
 * @param {Object} target - Target user document.
 * @param {Object} body - Request body containing optional `isActive` and `unlock` flags.
 * @returns {Promise<{ updated: Object } | { error: Object }>} Updated user or error outcome.
 */
const commitStatusUpdate = async (actor, target, body) => {
    // Atomic role filter ensures an admin cannot suspend/unlock a user promoted concurrently.
    const filter = actor.role === "admin"
        ? { _id: target._id, role: { $nin: ["admin", "super_admin"] } }
        : { _id: target._id };

    const updated = await User.findOneAndUpdate(
        filter,
        { $set: buildStatusUpdateFields(body) },
        { returnDocument: "after" }
    );
    if (updated) return { updated };

    const latest = await User.findById(target._id);
    if (!latest) return { error: failOutcome(404, "User not found") };
    return { error: failOutcome(403, "Only a Super Admin can change administrator account status.") };
};

const recordStatusAudits = async (req, updated, { isActive, unlock }) => {
    if (typeof isActive === "boolean") {
        await recordAudit({
            req,
            action: "USER_STATUS_CHANGED",
            targetType: "User",
            targetId: updated._id,
            metadata: { email: updated.email, isActive },
        });
    }
    if (unlock === true) {
        await recordAudit({
            req,
            action: "USER_UNLOCKED",
            targetType: "User",
            targetId: updated._id,
            metadata: { email: updated.email },
        });
    }
};

/**
 * Updates a user's active status and/or clears login lockout, recording corresponding audit entries.
 * @param {Object} req - Express request with `params.id` and `body.{isActive, unlock}`.
 * @returns {Promise<{ status: number, updated?: Object, body?: Object }>} Outcome descriptor for the controller.
 */
const executeUserStatusUpdate = async (req) => {
    const { actor, error: actorError } = await resolveActiveActor(req);
    if (actorError) return actorError;

    const target = await User.findById(req.params.id);
    if (!target) return failOutcome(404, "User not found");

    const validationErr = await validateStatusChange(actor, target, req.body.isActive, req.user._id);
    if (validationErr) return validationErr;

    const result = await commitStatusUpdate(actor, target, req.body);
    if (result.error) return result.error;

    await recordStatusAudits(req, result.updated, req.body);
    return { status: 200, updated: result.updated };
};

const validateSuperAdminDeletion = async (target) => {
    if (target.role !== "super_admin") return null;
    if ((await User.countDocuments({ role: "super_admin" })) <= 1) {
        return failOutcome(400, "Cannot delete the last Super Admin.");
    }
    if (await isLastActiveSuperAdmin(target)) {
        return failOutcome(400, "Cannot delete the last active Super Admin.");
    }
    return null;
};

/**
 * Validates permanent-deletion invariants for a target user (no self-delete, last super admin, or owned courses).
 * @param {Object|null} target - Loaded target user document.
 * @param {string|Object} currentUserId - Authenticated super admin ID.
 * @returns {Promise<Object|null>} Error outcome when deletion must be rejected, otherwise null.
 */
const validateUserDeletion = async (target, currentUserId) => {
    if (!target) return failOutcome(404, "User not found");
    if (target._id.toString() === currentUserId.toString()) {
        return failOutcome(400, "You cannot delete your own account.");
    }
    const superAdminErr = await validateSuperAdminDeletion(target);
    if (superAdminErr) return superAdminErr;

    if ((await Course.countDocuments({ instructor: target._id })) > 0) {
        return failOutcome(
            400,
            "This user owns active courses. Please transfer or delete their courses before permanent deletion."
        );
    }
    return null;
};

/**
 * Permanently deletes a user (super_admin only) after cascading enrollments, progress, and assessments.
 * @param {Object} req - Express request with `params.id`.
 * @returns {Promise<{ status: number, body?: Object }>} Outcome descriptor for the controller.
 */
const executeUserDeletion = async (req) => {
    const { error: actorError } = await resolveActiveActor(req, true);
    if (actorError) return actorError;

    const target = await User.findById(req.params.id);
    const validationErr = await validateUserDeletion(target, req.user._id);
    if (validationErr) return validationErr;

    // Delete dependent records before removing the user document so retries remain recoverable
    await Enrollment.deleteMany({ user: target._id });
    await Progress.deleteMany({ user: target._id });
    await deleteUserAssessments(target._id);
    if (target.avatar) {
        const avatarAsset = await FileAsset.findById(target.avatar).select("_id storageKey");
        if (avatarAsset) {
            await stageAssetsForDeletion([avatarAsset]);
        }
    }
    await User.findByIdAndDelete(target._id);

    await recordAudit({
        req,
        action: "USER_DELETED",
        targetType: "User",
        targetId: target._id,
        metadata: { email: target.email, role: target.role },
    });
    return { status: 200 };
};

const isEligibleCourseOwner = (user) => {
    if (!user) return false;
    if (user.isActive === false) return false;
    return COURSE_OWNER_ROLES.has(user.role);
};

/**
 * Transfers course ownership to another active instructor or administrator (super_admin only).
 * @param {Object} req - Express request with `params.id` and `body.newInstructorId`.
 * @returns {Promise<{ status: number, data?: Object, body?: Object }>} Outcome descriptor containing the populated course.
 */
const executeCourseTransfer = async (req) => {
    const { error: actorError } = await resolveActiveActor(req, true);
    if (actorError) return actorError;

    const course = await Course.findById(req.params.id);
    if (!course) return failOutcome(404, "Course not found");

    const newInstructor = await User.findById(req.body.newInstructorId);
    if (!isEligibleCourseOwner(newInstructor)) {
        return failOutcome(400, "Target user must be an active instructor or administrator.");
    }

    const previousInstructorId = course.instructor ? course.instructor.toString() : null;
    if (previousInstructorId === newInstructor._id.toString()) {
        return failOutcome(400, "This user is already the owner of the course.");
    }

    course.instructor = newInstructor._id;
    await course.save();
    await course.populate("instructor", "name email role specialty");

    await recordAudit({
        req,
        action: "COURSE_TRANSFERRED",
        targetType: "Course",
        targetId: course._id,
        metadata: {
            courseTitle: course.title,
            previousInstructorId,
            newInstructorId: newInstructor._id.toString(),
            newInstructorEmail: newInstructor.email,
        },
    });
    return { status: 200, data: course };
};

/**
 * Sends a staff onboarding email with a temporary password unless explicitly suppressed.
 * @param {Object} newUser - Newly created User document.
 * @param {string} plainTempPassword - Plaintext temporary password generated for first sign-in.
 * @param {boolean} [sendEmail] - Skips email dispatch when strictly `false`.
 * @returns {Promise<boolean>} True only when dispatched over real SMTP (`mocked === false`).
 */
const dispatchOnboardingEmail = async (newUser, plainTempPassword, sendEmail) => {
    if (sendEmail === false) return false;
    try {
        // Default to the local Vite dev origin when CLIENT_URL is unset outside deployed environments.
        const loginUrl = `${process.env.CLIENT_URL || "http://localhost:5173"}/login`;
        const emailResult = await sendStaffOnboardingEmail({
            email: newUser.email,
            name: newUser.name,
            role: newUser.role,
            temporaryPassword: plainTempPassword,
            loginUrl,
        });
        return emailResult?.mocked === false;
    } catch (emailErr) {
        // Account creation already succeeded; log and report non-delivery rather than rolling back.
        logger.warn("User created but onboarding email failed to send", { userId: newUser._id, error: emailErr.message });
        return false;
    }
};

/**
 * Validates password byte length, hashes a supplied or generated temporary password, and inserts a staff User.
 * @param {Object} req - Express request carrying staff profile fields and `req.user._id`.
 * @returns {Promise<{ newUser: Object, plainTempPassword: string } | { error: Object }>} Created account record or validation error.
 */
const createStaffAccountRecord = async (req) => {
    const { name, email, role, temporaryPassword, specialty = "", bio = "" } = req.body;
    // Reject >72 UTF-8 bytes because bcrypt silently truncates inputs beyond 72 bytes.
    if (temporaryPassword && Buffer.byteLength(temporaryPassword, "utf8") > 72) {
        return { error: failOutcome(400, "Password must not exceed 72 bytes.") };
    }
    const normalizedEmail = email.trim().toLowerCase();
    const plainTempPassword = temporaryPassword || generateTemporaryPassword(12);
    const hashedPassword = await bcrypt.hash(plainTempPassword, 10);

    const newUser = await User.create({
        name: name.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        role,
        isActive: true,
        // Forces password rotation immediately after first sign-in with the temporary secret.
        mustChangePassword: true,
        specialty: specialty.trim(),
        bio: bio.trim(),
        createdBy: req.user._id,
    });
    return { newUser, plainTempPassword };
};

/**
 * Picks allowlisted platform settings fields from the request body for MongoDB `$set` and audit metadata.
 * @param {Object} body - Request body with candidate setting overrides.
 * @param {string|Object} actorId - ID of the admin performing the update.
 * @returns {{ updateSet: Object, auditMetadata: Object }} Sanitized update payload and matching audit diff.
 */
const buildSettingsUpdatePayload = (body, actorId) => {
    const updateSet = { updatedBy: actorId };
    const auditMetadata = {};
    for (const key of SETTINGS_KEYS) {
        if (body[key] !== undefined) {
            updateSet[key] = body[key];
            auditMetadata[key] = body[key];
        }
    }
    return { updateSet, auditMetadata };
};

module.exports = {
    USER_SAFE_PROJECTION,
    isValidObjectId,
    escapeRegex,
    parsePagination,
    sanitizeUser,
    isPrivilegedRole,
    buildUserFilterQuery,
    fetchUsersByCursor,
    resolveActiveActor,
    executeUserRoleUpdate,
    executeUserStatusUpdate,
    executeUserDeletion,
    executeCourseTransfer,
    dispatchOnboardingEmail,
    createStaffAccountRecord,
    buildSettingsUpdatePayload,
};

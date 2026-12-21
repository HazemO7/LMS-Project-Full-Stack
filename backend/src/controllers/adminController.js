/**
 * @file Admin governance HTTP handlers for stats, users, courses, enrollments,
 * platform settings, and audit logs.
 */

const User = require("../models/User");
const Course = require("../models/Course");
const Lesson = require("../models/Lesson");
const Enrollment = require("../models/Enrollment");
const Progress = require("../models/Progress");
const PlatformSettings = require("../models/PlatformSettings");
const AuditLog = require("../models/AuditLog");
const { recordAudit } = require("../services/auditService");
const { withSuperAdminLock } = require("../services/governanceLockService");
const logger = require("../utils/logger");
const {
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
} = require("../services/adminGovernanceHelper");

/**
 * Sends an operational error response as-is, or logs and masks unexpected failures.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {string} context - Handler name included in error logs.
 * @param {Error & { isOperational?: boolean, statusCode?: number }} error
 * @returns {import("express").Response}
 */
const handleServerError = (req, res, context, error) => {
    if (error && error.isOperational) {
        return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    logger.error(`Admin controller error (${context})`, {
        error: error?.message,
        stack: error?.stack,
        userId: req.user?._id,
        requestId: req.id,
    });
    return res.status(500).json({
        status: "error",
        message: "An unexpected server error occurred. Please try again later.",
    });
};

/**
 * Validates the route `:id`, serializes a governance mutation under
 * `withSuperAdminLock`, and formats a 200 success payload.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {{ context: string, idErrorMsg: string, executor: Function, formatBody: Function }} options
 * @returns {Promise<import("express").Response>}
 */
const runLockedGovernanceAction = async (req, res, { context, idErrorMsg, executor, formatBody }) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ status: "fail", message: idErrorMsg });
        }
        // Serialize privileged mutations to prevent last-super-admin and actor-demotion races.
        const outcome = await withSuperAdminLock(() => executor(req));
        if (outcome.status !== 200) {
            return res.status(outcome.status).json(outcome.body);
        }
        return res.status(200).json(formatBody(outcome));
    } catch (error) {
        return handleServerError(req, res, context, error);
    }
};

/**
 * Returns aggregate user, role, status, course, enrollment, and lesson counts.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getStats = async (req, res) => {
    try {
        const [
            totalUsers, superAdmins, admins, instructors, students,
            activeUsers, suspendedUsers, totalCourses, totalEnrollments, totalLessons,
        ] = await Promise.all([
            User.countDocuments(),
            User.countDocuments({ role: "super_admin" }),
            User.countDocuments({ role: "admin" }),
            User.countDocuments({ role: "instructor" }),
            User.countDocuments({ role: "student" }),
            User.countDocuments({ isActive: { $ne: false } }),
            User.countDocuments({ isActive: false }),
            Course.countDocuments(),
            Enrollment.countDocuments(),
            Lesson.countDocuments(),
        ]);

        return res.status(200).json({
            status: "success",
            data: {
                users: { total: totalUsers, superAdmins, admins, instructors, students, active: activeUsers, suspended: suspendedUsers },
                courses: { total: totalCourses },
                enrollments: { total: totalEnrollments },
                lessons: { total: totalLessons },
            },
        });
    } catch (error) {
        return handleServerError(req, res, "getStats", error);
    }
};

const isCursorRequest = (query) => Boolean(query.cursor) || query.cursorMode === "true";

/**
 * Lists users with role/search filtering using either offset pagination or cursor pagination.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getUsers = async (req, res) => {
    try {
        const { page, limit, skip } = parsePagination(req.query, 10);
        const filter = buildUserFilterQuery(req.query);

        if (isCursorRequest(req.query)) {
            const cursorRes = await fetchUsersByCursor(filter, limit, req.query.cursor || "");
            if (cursorRes.error) return res.status(cursorRes.error.status).json(cursorRes.error.body);
            return res.status(200).json({ status: "success", ...cursorRes });
        }

        const [totalUsers, users] = await Promise.all([
            User.countDocuments(filter),
            User.find(filter).select(USER_SAFE_PROJECTION).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
        ]);

        return res.status(200).json({
            status: "success",
            page,
            limit,
            totalUsers,
            totalPages: Math.max(1, Math.ceil(totalUsers / limit)),
            data: users,
        });
    } catch (error) {
        return handleServerError(req, res, "getUsers", error);
    }
};

/**
 * Creates a staff account with a generated temporary password and optional onboarding email.
 * Privileged roles (`admin`, `super_admin`) may only be created by a `super_admin`.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const createStaffUser = async (req, res) => {
    try {
        const { email, role, sendEmail = true } = req.body;
        if (req.user.role === "admin" && isPrivilegedRole(role)) {
            return res.status(403).json({ status: "fail", message: "Only a Super Admin can create administrator accounts." });
        }

        // Re-check actor status/privileges and email uniqueness under the governance lock.
        const { error, newUser, plainTempPassword } = await withSuperAdminLock(async () => {
            const { error: actorError } = await resolveActiveActor(req, isPrivilegedRole(role));
            if (actorError) return { error: actorError };

            const existing = await User.findOne({ email: email.trim().toLowerCase() });
            if (existing) {
                return { error: { status: 400, body: { status: "fail", message: "Account Already Exist" } } };
            }
            const created = await createStaffAccountRecord(req);
            if (created.error) return created;
            await recordAudit({
                req,
                action: "USER_CREATED",
                targetType: "User",
                targetId: created.newUser._id,
                metadata: { email: created.newUser.email, role: created.newUser.role },
            });
            return created;
        });
        if (error) return res.status(error.status).json(error.body);
        const emailSent = await dispatchOnboardingEmail(newUser, plainTempPassword, sendEmail);

        return res.status(201).json({
            status: "success",
            data: sanitizeUser(newUser),
            temporaryPassword: plainTempPassword,
            emailSent,
        });
    } catch (error) {
        return handleServerError(req, res, "createStaffUser", error);
    }
};

/**
 * Updates a user's role under the governance lock and returns the sanitized user.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const updateUserRole = (req, res) =>
    runLockedGovernanceAction(req, res, {
        context: "updateUserRole",
        idErrorMsg: "Invalid user ID",
        executor: executeUserRoleUpdate,
        formatBody: (outcome) => ({ status: "success", data: sanitizeUser(outcome.updated) }),
    });

/**
 * Activates or suspends a user account under the governance lock.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const updateUserStatus = (req, res) =>
    runLockedGovernanceAction(req, res, {
        context: "updateUserStatus",
        idErrorMsg: "Invalid user ID",
        executor: executeUserStatusUpdate,
        formatBody: (outcome) => ({ status: "success", data: sanitizeUser(outcome.updated) }),
    });

/**
 * Deletes a user account and associated data under the governance lock.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const deleteUser = (req, res) =>
    runLockedGovernanceAction(req, res, {
        context: "deleteUser",
        idErrorMsg: "Invalid user ID",
        executor: executeUserDeletion,
        formatBody: () => ({ status: "success", message: "User deleted successfully" }),
    });

/**
 * Transfers course ownership to another eligible instructor or admin under the governance lock.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const transferCourseOwnership = (req, res) =>
    runLockedGovernanceAction(req, res, {
        context: "transferCourseOwnership",
        idErrorMsg: "Invalid course ID",
        executor: executeCourseTransfer,
        formatBody: (outcome) => ({ status: "success", data: outcome.data }),
    });

/**
 * Attaches aggregated `enrollmentCount` and `moduleCount` values to each course document.
 *
 * @param {Array<import("mongoose").Document>} courses
 * @returns {Promise<Array<object>>}
 */
const enrichCoursesWithCounts = async (courses) => {
    const courseIds = courses.map((c) => c._id);
    const enrollmentCounts = await Enrollment.aggregate([
        { $match: { course: { $in: courseIds } } },
        { $group: { _id: "$course", count: { $sum: 1 } } },
    ]);
    const countMap = new Map(enrollmentCounts.map((item) => [item._id.toString(), item.count]));
    return courses.map((c) => {
        const obj = c.toObject();
        obj.enrollmentCount = countMap.get(c._id.toString()) || 0;
        obj.moduleCount = Array.isArray(c.modules) ? c.modules.length : 0;
        return obj;
    });
};

/**
 * Builds a Mongo filter for the admin course list from search text and optional instructor ID.
 *
 * @param {{ search?: string, instructorId?: string }} query
 * @returns {{ filter?: object, error?: { status: number, body: object } }}
 */
const buildAdminCourseFilter = ({ search = "", instructorId = "" }) => {
    const filter = {};
    const searchTerm = search ? String(search).trim() : "";
    if (searchTerm) filter.title = { $regex: escapeRegex(searchTerm), $options: "i" };
    if (!instructorId) return { filter };
    if (!isValidObjectId(String(instructorId))) {
        return { error: { status: 400, body: { status: "fail", message: "Invalid instructor ID" } } };
    }
    filter.instructor = instructorId;
    return { filter };
};

/**
 * Lists all courses (including drafts/archived) for admins with enrollment and module counts.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getAdminCourses = async (req, res) => {
    try {
        const { page, limit, skip } = parsePagination(req.query, 10);
        const { filter, error } = buildAdminCourseFilter(req.query);
        if (error) return res.status(error.status).json(error.body);

        const [totalCourses, courses] = await Promise.all([
            Course.countDocuments(filter),
            Course.find(filter).populate("instructor", "name email role specialty isActive").sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
        ]);

        const enriched = await enrichCoursesWithCounts(courses);
        return res.status(200).json({
            status: "success",
            page,
            limit,
            totalCourses,
            totalPages: Math.max(1, Math.ceil(totalCourses / limit)),
            data: enriched,
        });
    } catch (error) {
        return handleServerError(req, res, "getAdminCourses", error);
    }
};

/**
 * Lists enrollments for the specified course ordered newest first.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getCourseEnrollments = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ status: "fail", message: "Invalid course ID" });
        }
        const course = await Course.findById(req.params.id);
        if (!course) return res.status(404).json({ status: "fail", message: "Course not found" });

        const enrollments = await Enrollment.find({ course: course._id })
            .populate("user", "name email role isActive")
            .sort({ createdAt: -1 });
        return res.status(200).json({ status: "success", data: enrollments });
    } catch (error) {
        return handleServerError(req, res, "getCourseEnrollments", error);
    }
};

const createManualEnrollment = async (course, student) => {
    const existing = await Enrollment.findOne({ user: student._id, course: course._id });
    if (existing) return { error: { status: 400, body: { status: "fail", message: "User is already enrolled in this course" } } };

    const enrollment = await Enrollment.create({ user: student._id, course: course._id });
    await enrollment.populate("user", "name email role isActive");
    return { enrollment, course, student };
};

const resolveEnrollmentTargets = async (req) => {
    if (!isValidObjectId(req.params.id)) {
        return { error: { status: 400, body: { status: "fail", message: "Invalid course ID" } } };
    }
    const course = await Course.findById(req.params.id);
    if (!course) return { error: { status: 404, body: { status: "fail", message: "Course not found" } } };

    const query = req.body.userId ? { _id: req.body.userId } : { email: req.body.email.trim().toLowerCase() };
    const student = await User.findOne(query);
    if (!student) return { error: { status: 404, body: { status: "fail", message: "User not found" } } };
    return { course, student };
};

/**
 * Manually enrolls a user (by `userId` or `email`) into a course under the governance lock.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const manualEnrollUser = async (req, res) => {
    try {
        const { error, enrollment } = await withSuperAdminLock(async () => {
            const { error: actorError } = await resolveActiveActor(req);
            if (actorError) return { error: actorError };
            const targets = await resolveEnrollmentTargets(req);
            if (targets.error) return { error: targets.error };
            const created = await createManualEnrollment(targets.course, targets.student);
            if (created.error) return created;
            await recordAudit({
                req,
                action: "ENROLLMENT_ADDED",
                targetType: "Enrollment",
                targetId: created.enrollment._id,
                metadata: {
                    courseId: created.course._id.toString(),
                    courseTitle: created.course.title,
                    studentEmail: created.student.email,
                },
            });
            return created;
        });
        if (error) return res.status(error.status).json(error.body);

        return res.status(201).json({ status: "success", data: enrollment });
    } catch (error) {
        if (error && error.code === 11000) {
            return res.status(400).json({ status: "fail", message: "User is already enrolled in this course" });
        }
        return handleServerError(req, res, "manualEnrollUser", error);
    }
};

/**
 * Removes stale progress rows when no enrollment record exists; returns 404 if nothing matched.
 *
 * @param {import("express").Request} req
 * @param {string} courseId
 * @param {string} userId
 * @returns {Promise<{ status: number, body: object }>}
 */
const handleOrphanProgressCleanup = async (req, courseId, userId) => {
    const progressCleanup = await Progress.deleteMany({ course: courseId, user: userId });
    if (progressCleanup.deletedCount === 0) {
        return { status: 404, body: { status: "fail", message: "Enrollment not found" } };
    }
    await recordAudit({
        req,
        action: "ENROLLMENT_REMOVED",
        targetType: "Enrollment",
        targetId: null,
        metadata: { courseId, userId, progressCleanupOnly: true },
    });
    return { status: 200, body: { status: "success", message: "Enrollment removed successfully" } };
};

const executeManualUnenroll = async (req, courseId, userId) => {
    const { error: actorError } = await resolveActiveActor(req);
    if (actorError) return actorError;

    const existingEnrollment = await Enrollment.findOne({ course: courseId, user: userId });
    if (!existingEnrollment) {
        return handleOrphanProgressCleanup(req, courseId, userId);
    }

    await Progress.deleteMany({ course: courseId, user: userId });
    await Enrollment.deleteOne({ _id: existingEnrollment._id });
    await recordAudit({
        req,
        action: "ENROLLMENT_REMOVED",
        targetType: "Enrollment",
        targetId: existingEnrollment._id,
        metadata: { courseId, userId },
    });
    return { status: 200, body: { status: "success", message: "Enrollment removed successfully" } };
};

/**
 * Removes a user's enrollment and progress records for a course under the governance lock.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const manualUnenrollUser = async (req, res) => {
    try {
        const { id: courseId, userId } = req.params;
        if (!isValidObjectId(courseId) || !isValidObjectId(userId)) {
            return res.status(400).json({ status: "fail", message: "Invalid course or user ID" });
        }

        const outcome = await withSuperAdminLock(() => executeManualUnenroll(req, courseId, userId));
        return res.status(outcome.status).json(outcome.body);
    } catch (error) {
        return handleServerError(req, res, "manualUnenrollUser", error);
    }
};

/**
 * Fetches the singleton platform settings document.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getPlatformSettings = async (req, res) => {
    try {
        const settings = await PlatformSettings.getSingleton();
        return res.status(200).json({ status: "success", data: settings });
    } catch (error) {
        return handleServerError(req, res, "getPlatformSettings", error);
    }
};

/**
 * Upserts the singleton platform settings document and records a `SETTINGS_UPDATED` audit entry.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const updatePlatformSettings = async (req, res) => {
    try {
        const { updateSet, auditMetadata } = buildSettingsUpdatePayload(req.body, req.user._id);
        const settings = await PlatformSettings.findOneAndUpdate(
            { singletonKey: "default" },
            { $set: updateSet, $setOnInsert: { singletonKey: "default" } },
            { returnDocument: "after", upsert: true }
        );
        await recordAudit({ req, action: "SETTINGS_UPDATED", targetType: "PlatformSettings", targetId: settings._id, metadata: auditMetadata });
        return res.status(200).json({ status: "success", data: settings });
    } catch (error) {
        return handleServerError(req, res, "updatePlatformSettings", error);
    }
};

/**
 * Lists paginated audit log entries with optional action-type filtering.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getAuditLogs = async (req, res) => {
    try {
        const { page, limit, skip } = parsePagination(req.query, 15);
        const { action = "all" } = req.query;
        const filter = action && action !== "all" ? { action } : {};

        const [totalLogs, logs] = await Promise.all([
            AuditLog.countDocuments(filter),
            AuditLog.find(filter).populate("actor", "name email role").sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
        ]);

        return res.status(200).json({
            status: "success",
            page,
            limit,
            totalLogs,
            totalPages: Math.max(1, Math.ceil(totalLogs / limit)),
            data: logs,
        });
    } catch (error) {
        return handleServerError(req, res, "getAuditLogs", error);
    }
};

module.exports = {
    getStats,
    getUsers,
    createStaffUser,
    updateUserRole,
    updateUserStatus,
    deleteUser,
    getAdminCourses,
    transferCourseOwnership,
    getCourseEnrollments,
    manualEnrollUser,
    manualUnenrollUser,
    getPlatformSettings,
    updatePlatformSettings,
    getAuditLogs,
};

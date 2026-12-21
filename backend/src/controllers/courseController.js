/**
 * @file Course catalog and management HTTP handlers with visibility filtering
 * and governance-locked mutations.
 */

const Course = require("../models/Course");
const User = require("../models/User");
const { isAdminRole } = require("../middleware/authmiddleware");
const { withSuperAdminLock } = require("../services/governanceLockService");
const {
    PUBLIC_INSTRUCTOR_FIELDS,
    isValidObjectId,
    parseIdList,
    executeCourseUpdate,
    executeCourseDelete,
} = require("../services/curriculumService");
const { PUBLIC_FILE_ASSET_FIELDS } = require("../services/mediaCleanupService");
const logger = require("../utils/logger");

const INSTRUCTOR_ROLES = new Set(["instructor", "admin", "super_admin"]);
const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PUBLISHED_OR_UNSET_FILTER = {
    $or: [{ status: "published" }, { status: { $exists: false } }],
};

const INVALID_INSTRUCTOR_ERROR = {
    status: 400,
    body: { status: "fail", message: "Selected instructor is invalid or inactive" },
};

const buildPublicInstructor = (userDoc) => {
    if (!userDoc) return null;
    return {
        _id: userDoc._id,
        name: userDoc.name,
        specialty: userDoc.specialty || "",
        bio: userDoc.bio || "",
    };
};

const isEligibleInstructor = (userDoc) => {
    if (!userDoc) return false;
    if (userDoc.isActive === false) return false;
    return INSTRUCTOR_ROLES.has(userDoc.role);
};

/**
 * Resolves the target course instructor; only admins may assign a course to another eligible user.
 *
 * @param {import("express").Request} req
 * @returns {Promise<{ instructorDoc?: import("mongoose").Document, error?: { status: number, body: object } }>}
 */
const resolveCourseInstructor = async (req) => {
    const requestedId = req.body.instructor;
    const actor = await User.findById(req.user._id).select(PUBLIC_INSTRUCTOR_FIELDS + " role isActive");
    if (!isEligibleInstructor(actor)) return { error: INVALID_INSTRUCTOR_ERROR };
    if (!requestedId || !isAdminRole(actor.role)) return { instructorDoc: actor };
    if (!isValidObjectId(requestedId)) return { error: INVALID_INSTRUCTOR_ERROR };

    const target = await User.findById(requestedId).select(PUBLIC_INSTRUCTOR_FIELDS + " role isActive");
    if (!isEligibleInstructor(target)) return { error: INVALID_INSTRUCTOR_ERROR };
    return { instructorDoc: target };
};

/**
 * Creates a course under `withSuperAdminLock` so actor/instructor eligibility cannot race with role changes.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const createCourse = async (req, res) => {
    try {
        const { error, instructorDoc, savedCourse } = await withSuperAdminLock(async () => {
            const resolved = await resolveCourseInstructor(req);
            if (resolved.error) return resolved;

            const { title, description, status } = req.body;
            const coursePayload = {
                title,
                description,
                instructor: resolved.instructorDoc._id,
            };
            if (status !== undefined) coursePayload.status = status;

            const savedCourse = await Course.create(coursePayload);
            return { ...resolved, savedCourse };
        });
        if (error) return res.status(error.status).json(error.body);
        const responseData = savedCourse.toObject();
        responseData.instructor = buildPublicInstructor(instructorDoc);
        responseData.thumbnail = null;

        logger.info("Course created successfully", { courseId: savedCourse._id, instructorId: instructorDoc._id, requestId: req.id });
        return res.status(201).json({ status: "success", data: responseData });
    } catch (error) {
        if (error.isOperational) {
            return res.status(error.statusCode).json({ status: "fail", message: error.message });
        }
        if (error.name === "ValidationError") {
            return res.status(400).json({ status: "fail", message: error.message });
        }
        logger.error("Create course error", { error: error.message, requestId: req.id });
        return res.status(500).json({ status: "error", message: "Failed to create course" });
    }
};

const parsePositivePageParam = (raw, fallback, max = Infinity) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed < 1) return fallback;
    return Math.min(parsed, max);
};

/**
 * Computes the Mongo visibility filter based on `includeManageable` and the optional caller role.
 *
 * @param {import("express").Request} req
 * @returns {object}
 */
const buildCourseVisibilityFilter = (req) => {
    if (req.query.includeManageable !== "true" || !req.user) {
        return { ...PUBLISHED_OR_UNSET_FILTER };
    }
    if (isAdminRole(req.user.role)) return {};
    if (req.user.role === "instructor") {
        return {
            $or: [
                { status: "published" },
                { status: { $exists: false } },
                { instructor: req.user._id },
            ],
        };
    }
    return { ...PUBLISHED_OR_UNSET_FILTER };
};

/**
 * Lists paginated courses visible to the caller with optional title search.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getCourses = async (req, res) => {
    try {
        const page = parsePositivePageParam(req.query.page, 1);
        const limit = parsePositivePageParam(req.query.limit, 6, 100);
        const skip = (page - 1) * limit;

        const query = buildCourseVisibilityFilter(req);
        const searchTerm = req.query.search ? String(req.query.search).trim() : "";
        if (searchTerm) {
            query.title = { $regex: escapeRegex(searchTerm), $options: "i" };
        }

        const [totalCourses, courses] = await Promise.all([
            Course.countDocuments(query),
            Course.find(query)
                .populate("instructor", PUBLIC_INSTRUCTOR_FIELDS)
                .populate("thumbnail", PUBLIC_FILE_ASSET_FIELDS)
                .skip(skip)
                .limit(limit),
        ]);

        return res.json({
            status: "success",
            page,
            limit,
            totalCourses,
            totalPages: Math.ceil(totalCourses / limit),
            results: courses.length,
            data: courses,
        });
    } catch (error) {
        logger.error("Get courses error", { error: error.message, requestId: req.id });
        return res.status(500).json({ status: "error", message: "Failed to load courses" });
    }
};

const getCourseInstructorId = (course) => {
    if (!course.instructor) return null;
    return course.instructor._id || course.instructor;
};

const isCourseOwnerInstructor = (course, user) => {
    if (user.role !== "instructor") return false;
    const instructorId = getCourseInstructorId(course);
    if (!instructorId) return false;
    return instructorId.toString() === user._id.toString();
};

const canViewCourseByStatus = (course, user) => {
    if (!course.status || course.status === "published") return true;
    if (!user) return false;
    if (isAdminRole(user.role)) return true;
    return isCourseOwnerInstructor(course, user);
};

/**
 * Loads a single course (optionally populated with modules, lessons, and file assets)
 * and enforces status-based read visibility.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {boolean} includeModules
 * @returns {Promise<import("express").Response>}
 */
const fetchAndSendCourseById = async (req, res, includeModules) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ status: "fail", message: "Invalid course ID" });
        }

        let query = Course.findById(req.params.id)
            .populate("instructor", PUBLIC_INSTRUCTOR_FIELDS)
            .populate("thumbnail", PUBLIC_FILE_ASSET_FIELDS);
        if (includeModules) {
            query = query.populate({
                path: "modules",
                populate: {
                    path: "lesson",
                    model: "Lesson",
                    populate: [
                        { path: "videoFile", select: PUBLIC_FILE_ASSET_FIELDS },
                        { path: "attachments", select: PUBLIC_FILE_ASSET_FIELDS },
                    ],
                },
            });
        }

        const course = await query;
        if (!course) {
            return res.status(404).json({ status: "fail", message: "Course not found" });
        }
        if (!canViewCourseByStatus(course, req.user)) {
            return res.status(403).json({ status: "fail", message: "Course is not currently available" });
        }
        return res.json({ status: "success", data: course });
    } catch (error) {
        logger.error("Get course error", { error: error.message, includeModules, requestId: req.id });
        return res.status(500).json({ status: "error", message: "Failed to load course" });
    }
};

/**
 * Returns course summary metadata without nested modules or lessons.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getCourseById = (req, res) => fetchAndSendCourseById(req, res, false);

/**
 * Returns full course curriculum including populated modules, lessons, video files, and attachments.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getCourseByIdFull = (req, res) => fetchAndSendCourseById(req, res, true);

const buildCourseUpdateFields = (body, uniqueModuleIds) => {
    const updateFields = {};
    if (body.title !== undefined) updateFields.title = body.title;
    if (body.description !== undefined) updateFields.description = body.description;
    if (body.status !== undefined) updateFields.status = body.status;
    if (uniqueModuleIds !== null) updateFields.modules = uniqueModuleIds;
    return updateFields;
};

const handleCourseMutationError = (res, req, actionLabel, error) => {
    if (error && error.name === "ValidationError") {
        return res.status(400).json({ status: "fail", message: error.message });
    }
    if (error && error.isOperational) {
        return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    logger.error(`${actionLabel} error`, { error: error?.message, courseId: req.params.id, requestId: req.id });
    return res.status(500).json({ status: "error", message: `Failed to ${actionLabel.toLowerCase()}` });
};

/**
 * Runs a course update or deletion inside `withSuperAdminLock` after validating `:id`.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {{ actionLabel: string, mutationFn: Function, buildSuccessBody: Function }} options
 * @returns {Promise<import("express").Response>}
 */
const runCourseMutation = async (req, res, { actionLabel, mutationFn, buildSuccessBody }) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ status: "fail", message: "Invalid course ID" });
        }

        // Re-verify ownership and course state under the governance lock against concurrent transfers/deletes.
        const outcome = await withSuperAdminLock(mutationFn);
        if (outcome.status !== 200) {
            return res.status(outcome.status).json(outcome.body);
        }

        logger.info(`Course ${actionLabel} succeeded`, { courseId: req.params.id, userId: req.user._id, requestId: req.id });
        return res.json(buildSuccessBody(outcome));
    } catch (error) {
        return handleCourseMutationError(res, req, actionLabel, error);
    }
};

/**
 * Updates course metadata, status, or ordered module list after deduplicating module IDs.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const updateCourse = (req, res) => {
    const { error, uniqueIds } = parseIdList(
        req.body.modules,
        "Modules must be an array of IDs",
        "Invalid module ID provided",
        true
    );
    if (error) return res.status(error.status).json(error.body);

    const updateFields = buildCourseUpdateFields(req.body, uniqueIds);
    return runCourseMutation(req, res, {
        actionLabel: "Update course",
        mutationFn: () => executeCourseUpdate(req, updateFields, uniqueIds),
        buildSuccessBody: (outcome) => ({ status: "success", data: outcome.data }),
    });
};

/**
 * Deletes a course and its dependent curriculum/media records under the governance lock.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const deleteCourse = (req, res) =>
    runCourseMutation(req, res, {
        actionLabel: "Delete course",
        mutationFn: () => executeCourseDelete(req),
        buildSuccessBody: () => ({ status: "success", message: "Course deleted successfully" }),
    });

module.exports = {
    createCourse,
    getCourses,
    getCourseById,
    getCourseByIdFull,
    updateCourse,
    deleteCourse,
};

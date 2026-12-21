/**
 * @file Instructor dashboard analytics and pending submission queue service.
 */

const mongoose = require("mongoose");
const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");
const Progress = require("../models/Progress");
const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const { resolveCurriculumActor } = require("./curriculumService");
const { runOptionalTransaction } = require("./governanceLockService");
const { isAdminRole } = require("../middleware/authmiddleware");
const { PUBLIC_FILE_ASSET_FIELDS } = require("./mediaCleanupService");
const {
    collectCourseLessonIds,
    computeAverageCourseProgress,
    computePlatformAverageProgress,
} = require("./gradebookCalculationService");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");

// Legacy courses without an explicit status field are treated as published.
const DEFAULT_COURSE_STATUS = "published";

const normalizeCourseStatus = (status) => status || DEFAULT_COURSE_STATUS;

const resolveActor = async (actorId) => {
    const { actor, error } = await resolveCurriculumActor(actorId, true);
    if (error) {
        throw new AppError(error.body?.message || "Not authorized", error.status);
    }
    return actor;
};

const isCourseOwner = (course, actor) =>
    Boolean(course.instructor && String(course.instructor._id || course.instructor) === String(actor._id));

/**
 * Checks whether an actor can manage the given course (admin role or owning instructor).
 *
 * @param {object} course - Course document containing an `instructor` reference.
 * @param {object} actor - Authenticated user document with `_id` and `role`.
 * @returns {boolean}
 */
const isCourseManager = (course, actor) =>
    isAdminRole(actor.role) || (actor.role === "instructor" && isCourseOwner(course, actor));

/**
 * Restricts platform-wide `scope=all` queries to admin roles.
 *
 * @param {string} scope - Requested dashboard/queue scope ("mine" or "all").
 * @param {object} actor - Authenticated actor.
 * @throws {AppError} 403 when a non-admin requests `scope=all`.
 */
const assertScopeAuthorized = (scope, actor) => {
    if (scope === "all" && !isAdminRole(actor.role)) {
        throw new AppError("Not authorized to access platform-wide instructor scope", 403);
    }
};

/**
 * Builds inner-join lookup stages to exclude orphaned records for unenrolled students.
 *
 * @param {string} studentExpr - Aggregation expression resolving the student ObjectId.
 * @param {string} courseExpr - Aggregation expression resolving the course ObjectId.
 * @returns {Array<object>} MongoDB `$lookup` and `$unwind` stages.
 */
const buildEnrollmentLookupStages = (studentExpr, courseExpr) => [
    {
        $lookup: {
            from: "enrollments",
            let: { studentId: studentExpr, courseId: courseExpr },
            pipeline: [
                {
                    $match: {
                        $expr: {
                            $and: [
                                { $eq: ["$user", "$$studentId"] },
                                { $eq: ["$course", "$$courseId"] },
                            ],
                        },
                    },
                },
                { $project: { _id: 1 } },
            ],
            as: "enrollmentDoc",
        },
    },
    { $unwind: "$enrollmentDoc" },
];

/**
 * Builds inner-join lookup stages to filter out records referencing deleted users.
 *
 * @param {string} localField - Local field containing the user ObjectId.
 * @param {object} [projection={ _id: 1 }] - Fields to project from the matched user.
 * @returns {Array<object>} MongoDB `$lookup` and `$unwind` stages.
 */
const buildUserLookupStages = (localField, projection = { _id: 1 }) => [
    {
        $lookup: {
            from: "users",
            localField,
            foreignField: "_id",
            pipeline: [{ $project: projection }],
            as: "userDoc",
        },
    },
    { $unwind: "$userDoc" },
];

const aggregateCountsByCourse = async (Model, pipeline) => {
    const rows = await Model.aggregate(pipeline);
    const counts = new Map();
    for (const row of rows) {
        counts.set(String(row._id), row.count);
    }
    return counts;
};

const aggregateEnrolledCounts = (courseIds) =>
    aggregateCountsByCourse(Enrollment, [
        { $match: { course: { $in: courseIds } } },
        ...buildUserLookupStages("user"),
        { $group: { _id: "$course", count: { $sum: 1 } } },
    ]);

const aggregatePendingGradingCounts = (courseIds, publishedAssignmentIds) => {
    if (publishedAssignmentIds.length === 0) return new Map();
    return aggregateCountsByCourse(Submission, [
        {
            $match: {
                course: { $in: courseIds },
                assignment: { $in: publishedAssignmentIds },
                status: "submitted",
            },
        },
        ...buildEnrollmentLookupStages("$student", "$course"),
        ...buildUserLookupStages("student"),
        { $group: { _id: "$course", count: { $sum: 1 } } },
    ]);
};

const buildCourseLessonFilters = (scopedCourses) => {
    const lessonIdsByCourse = new Map();
    const courseLessonFilters = [];
    for (const course of scopedCourses) {
        const lessonIds = collectCourseLessonIds(course);
        lessonIdsByCourse.set(String(course._id), lessonIds);
        if (lessonIds.length > 0) {
            courseLessonFilters.push({ course: course._id, lesson: { $in: lessonIds } });
        }
    }
    return { lessonIdsByCourse, courseLessonFilters };
};

const aggregateCompletedLessonCounts = (courseLessonFilters) => {
    if (courseLessonFilters.length === 0) return new Map();
    return aggregateCountsByCourse(Progress, [
        { $match: { completed: true, $or: courseLessonFilters } },
        ...buildEnrollmentLookupStages("$user", "$course"),
        ...buildUserLookupStages("user"),
        { $group: { _id: "$course", count: { $sum: 1 } } },
    ]);
};

const aggregatePassedQuizCounts = (courseIds, publishedQuizIds) => {
    if (publishedQuizIds.length === 0) return new Map();
    return aggregateCountsByCourse(QuizAttempt, [
        {
            $match: {
                course: { $in: courseIds },
                quiz: { $in: publishedQuizIds },
                status: "submitted",
                passed: true,
            },
        },
        { $group: { _id: { course: "$course", student: "$student", quiz: "$quiz" } } },
        ...buildEnrollmentLookupStages("$_id.student", "$_id.course"),
        ...buildUserLookupStages("_id.student"),
        { $group: { _id: "$_id.course", count: { $sum: 1 } } },
    ]);
};

const aggregateCompletedAssignmentCounts = (courseIds, publishedAssignmentIds) => {
    if (publishedAssignmentIds.length === 0) return new Map();
    return aggregateCountsByCourse(Submission, [
        {
            $match: {
                course: { $in: courseIds },
                assignment: { $in: publishedAssignmentIds },
                status: { $in: ["submitted", "graded"] },
            },
        },
        ...buildEnrollmentLookupStages("$student", "$course"),
        ...buildUserLookupStages("student"),
        { $group: { _id: "$course", count: { $sum: 1 } } },
    ]);
};

const groupCountsByCourseId = (docs) => {
    const counts = new Map();
    for (const doc of docs) {
        const key = String(doc.course);
        counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
};

/**
 * Aggregates enrollment, grading, lesson, quiz, and assignment metrics across scoped courses.
 *
 * @param {Array<object>} scopedCourses - Courses included in the dashboard snapshot.
 * @param {Array<object>} publishedQuizzes - Published quizzes belonging to scoped courses.
 * @param {Array<object>} publishedAssignments - Published assignments belonging to scoped courses.
 * @returns {Promise<object>} Per-course metric Maps keyed by stringified course ID.
 */
const loadDashboardAggregations = async (scopedCourses, publishedQuizzes, publishedAssignments) => {
    const courseIds = scopedCourses.map((c) => c._id);
    const publishedQuizIds = publishedQuizzes.map((q) => q._id);
    const publishedAssignmentIds = publishedAssignments.map((a) => a._id);
    const { lessonIdsByCourse, courseLessonFilters } = buildCourseLessonFilters(scopedCourses);

    // Run sequentially so all reads share a single replica-set transaction snapshot.
    const enrolledMap = await aggregateEnrolledCounts(courseIds);
    const pendingGradingMap = await aggregatePendingGradingCounts(courseIds, publishedAssignmentIds);
    const completedLessonsMap = await aggregateCompletedLessonCounts(courseLessonFilters);
    const passedQuizzesMap = await aggregatePassedQuizCounts(courseIds, publishedQuizIds);
    const completedAssignmentsMap = await aggregateCompletedAssignmentCounts(courseIds, publishedAssignmentIds);

    return {
        lessonIdsByCourse,
        quizCountMap: groupCountsByCourseId(publishedQuizzes),
        assignmentCountMap: groupCountsByCourseId(publishedAssignments),
        enrolledMap,
        pendingGradingMap,
        completedLessonsMap,
        passedQuizzesMap,
        completedAssignmentsMap,
    };
};

const getCount = (map, key) => map.get(key) || 0;

const formatCourseInstructor = (instructor) =>
    instructor ? { _id: instructor._id, name: instructor.name } : null;

const computeCompletedPairsCount = (idStr, metrics) =>
    getCount(metrics.completedLessonsMap, idStr) +
    getCount(metrics.passedQuizzesMap, idStr) +
    getCount(metrics.completedAssignmentsMap, idStr);

const formatDashboardCourseRow = (course, metrics) => {
    const idStr = String(course._id);
    const enrolledCount = getCount(metrics.enrolledMap, idStr);
    const publishedQuizCount = getCount(metrics.quizCountMap, idStr);
    const publishedAssignmentCount = getCount(metrics.assignmentCountMap, idStr);
    const pendingGradingCount = getCount(metrics.pendingGradingMap, idStr);
    const lessonIds = metrics.lessonIdsByCourse.get(idStr);
    const lessonCount = lessonIds ? lessonIds.length : 0;
    const overallTotal = lessonCount + publishedQuizCount + publishedAssignmentCount;
    const completedPairsCount = computeCompletedPairsCount(idStr, metrics);

    return {
        _id: course._id,
        title: course.title,
        status: normalizeCourseStatus(course.status),
        thumbnail: course.thumbnail || null,
        instructor: formatCourseInstructor(course.instructor),
        enrolledCount,
        publishedQuizCount,
        publishedAssignmentCount,
        pendingGradingCount,
        averageProgressPercentage: computeAverageCourseProgress({
            enrolledCount,
            overallTotal,
            completedPairsCount,
        }),
        updatedAt: course.updatedAt,
    };
};

const computeDashboardKpis = (courseRows) => {
    const statusCounts = { published: 0, draft: 0, archived: 0 };
    let totalEnrolledStudents = 0;
    let pendingGradingCount = 0;

    for (const row of courseRows) {
        if (Object.hasOwn(statusCounts, row.status)) {
            statusCounts[row.status] += 1;
        }
        totalEnrolledStudents += row.enrolledCount;
        pendingGradingCount += row.pendingGradingCount;
    }

    return {
        totalCourses: courseRows.length,
        statusCounts,
        totalEnrolledStudents,
        pendingGradingCount,
        averageProgressPercentage: computePlatformAverageProgress(
            courseRows.map((row) => row.averageProgressPercentage)
        ),
    };
};

const paginateItems = (items, page, limit) => {
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const skip = (page - 1) * limit;
    return {
        items: items.slice(skip, skip + limit),
        pagination: { page, limit, total, totalPages },
    };
};

const buildEmptyDashboardResponse = (query) => ({
    scope: query.scope,
    kpis: {
        totalCourses: 0,
        statusCounts: { published: 0, draft: 0, archived: 0 },
        totalEnrolledStudents: 0,
        pendingGradingCount: 0,
        averageProgressPercentage: null,
    },
    courses: [],
    pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 1 },
});

const logDashboardLoaded = (meta) => {
    logger.info("Instructor dashboard loaded", meta);
};

/**
 * Loads scoped courses, published assessments, and derived metrics within an optional transaction.
 *
 * @param {object} courseFilter - MongoDB filter scoping visible courses.
 * @returns {Promise<{ scopedCourses: Array<object>, metrics: object|null }>}
 */
const loadDashboardSnapshot = (courseFilter) =>
    runOptionalTransaction(async () => {
        const scopedCourses = await Course.find(courseFilter)
            .select("_id title status thumbnail instructor modules updatedAt")
            .populate("modules", "lesson")
            .populate("instructor", "_id name")
            .populate("thumbnail", PUBLIC_FILE_ASSET_FIELDS)
            .sort({ updatedAt: -1, _id: -1 })
            .lean();
        if (scopedCourses.length === 0) {
            return { scopedCourses, metrics: null };
        }

        const courseIds = scopedCourses.map((c) => c._id);
        const publishedQuizzes = await Quiz.find({ course: { $in: courseIds }, isPublished: true })
            .select("_id course")
            .lean();
        const publishedAssignments = await Assignment.find({ course: { $in: courseIds }, isPublished: true })
            .select("_id course")
            .lean();
        const metrics = await loadDashboardAggregations(scopedCourses, publishedQuizzes, publishedAssignments);
        return { scopedCourses, metrics };
    });

/**
 * Computes KPIs and paginated course rows for the instructor/admin dashboard.
 *
 * @param {string|import("mongoose").Types.ObjectId} actorId - Requesting user identifier.
 * @param {{ scope: string, status: string, page: number, limit: number }} query - Validated query params.
 * @param {string|null} requestId - Correlation ID for structured logging.
 * @returns {Promise<{ scope: string, kpis: object, courses: Array<object>, pagination: object }>}
 * @throws {AppError} 401/403 when the actor is unauthorized for the requested scope.
 */
const getInstructorDashboard = async (actorId, query, requestId) => {
    const startedAt = Date.now();
    const actor = await resolveActor(actorId);
    assertScopeAuthorized(query.scope, actor);

    const courseFilter = query.scope === "mine" ? { instructor: actor._id } : {};
    const { scopedCourses, metrics } = await loadDashboardSnapshot(courseFilter);
    if (scopedCourses.length === 0) {
        logDashboardLoaded({
            requestId,
            userId: String(actor._id),
            scope: query.scope,
            page: query.page,
            limit: query.limit,
            durationMs: Date.now() - startedAt,
        });
        return buildEmptyDashboardResponse(query);
    }

    const allRows = scopedCourses.map((course) => formatDashboardCourseRow(course, metrics));
    const kpis = computeDashboardKpis(allRows);
    const filteredRows =
        query.status === "all" ? allRows : allRows.filter((row) => row.status === query.status);
    const { items: courses, pagination } = paginateItems(filteredRows, query.page, query.limit);

    logDashboardLoaded({
        requestId,
        userId: String(actor._id),
        scope: query.scope,
        page: query.page,
        limit: query.limit,
        durationMs: Date.now() - startedAt,
    });

    return { scope: query.scope, kpis, courses, pagination };
};

// Enforce strict ownership when scope=mine even for admins so non-owned courses cannot leak via courseId.
const isAuthorizedForExplicitCourse = (course, actor, scope) =>
    scope === "mine" ? isCourseOwner(course, actor) : isCourseManager(course, actor);

/**
 * Resolves and authorizes the target course ID list for pending submission queries.
 *
 * @param {object} actor - Authenticated actor.
 * @param {{ scope: string, courseId?: string }} query - Scope and optional explicit course filter.
 * @returns {Promise<Array<import("mongoose").Types.ObjectId>|null>} Scoped IDs, or null for unrestricted `scope=all`.
 * @throws {AppError} 403/404 when an explicit `courseId` is missing or unauthorized.
 */
const resolveExplicitCourseScope = async (actor, query) => {
    const course = await Course.findById(query.courseId).select("_id instructor").lean();
    if (!course) {
        throw new AppError("Course not found", 404);
    }
    if (!isAuthorizedForExplicitCourse(course, actor, query.scope)) {
        throw new AppError("Not authorized to view pending submissions for this course", 403);
    }
    return [new mongoose.Types.ObjectId(course._id)];
};

const resolvePendingCourseScope = async (actor, query) => {
    if (query.courseId) {
        return resolveExplicitCourseScope(actor, query);
    }
    if (query.scope === "mine") {
        const ownedCourses = await Course.find({ instructor: actor._id }).select("_id").lean();
        return ownedCourses.map((c) => new mongoose.Types.ObjectId(c._id));
    }
    return null;
};

/**
 * Builds the course lookup stage, re-checking instructor ownership when `ownerInstructorId` is set.
 *
 * @param {import("mongoose").Types.ObjectId|null} ownerInstructorId - Owner guard for `scope=mine`, or null.
 * @returns {Array<object>} MongoDB `$lookup` and `$unwind` stages.
 */
const buildPendingCourseLookupStages = (ownerInstructorId) => [
    {
        $lookup: {
            from: "courses",
            let: { courseId: "$course" },
            pipeline: [
                {
                    $match: {
                        // Re-verify course ownership inside the lookup as defense in depth for scope=mine.
                        $expr: ownerInstructorId
                            ? {
                                  $and: [
                                      { $eq: ["$_id", "$$courseId"] },
                                      { $eq: ["$instructor", ownerInstructorId] },
                                  ],
                              }
                            : { $eq: ["$_id", "$$courseId"] },
                    },
                },
                { $project: { _id: 1, title: 1, status: 1 } },
            ],
            as: "courseDoc",
        },
    },
    { $unwind: "$courseDoc" },
];

/**
 * Builds the aggregation pipeline returning oldest-first pending submissions with facet pagination.
 *
 * @param {Array<import("mongoose").Types.ObjectId>|null} targetCourseIds - Course allowlist or null for all.
 * @param {number} page - 1-based page number.
 * @param {number} limit - Maximum items per page.
 * @param {import("mongoose").Types.ObjectId|null} ownerInstructorId - Owner filter for `scope=mine`.
 * @returns {Array<object>} MongoDB aggregation pipeline.
 */
const buildPendingSubmissionsPipeline = (targetCourseIds, page, limit, ownerInstructorId) => {
    const matchStage = targetCourseIds
        ? { course: { $in: targetCourseIds }, status: "submitted" }
        : { status: "submitted" };
    const skip = (page - 1) * limit;

    return [
        { $match: matchStage },
        {
            $lookup: {
                from: "assignments",
                let: { assignmentId: "$assignment" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $and: [
                                    { $eq: ["$_id", "$$assignmentId"] },
                                    { $eq: ["$isPublished", true] },
                                ],
                            },
                        },
                    },
                    { $project: { _id: 1, title: 1, maxPoints: 1 } },
                ],
                as: "assignmentDoc",
            },
        },
        { $unwind: "$assignmentDoc" },
        ...buildEnrollmentLookupStages("$student", "$course"),
        ...buildPendingCourseLookupStages(ownerInstructorId),
        {
            $lookup: {
                from: "users",
                localField: "student",
                foreignField: "_id",
                pipeline: [{ $project: { _id: 1, name: 1, email: 1, isActive: 1 } }],
                as: "studentDoc",
            },
        },
        { $unwind: "$studentDoc" },
        { $sort: { submittedAt: 1, _id: 1 } },
        {
            $facet: {
                metadata: [{ $count: "total" }],
                data: [
                    { $skip: skip },
                    { $limit: limit },
                    {
                        $project: {
                            _id: 1,
                            submittedAt: 1,
                            isLate: 1,
                            submissionCount: 1,
                            courseDoc: 1,
                            assignmentDoc: 1,
                            studentDoc: 1,
                        },
                    },
                ],
            },
        },
    ];
};

const formatPendingSubmissionItem = (doc) => ({
    submissionId: doc._id,
    course: {
        _id: doc.courseDoc._id,
        title: doc.courseDoc.title,
        status: normalizeCourseStatus(doc.courseDoc.status),
    },
    assignment: {
        _id: doc.assignmentDoc._id,
        title: doc.assignmentDoc.title,
        maxPoints: doc.assignmentDoc.maxPoints,
    },
    student: {
        _id: doc.studentDoc._id,
        name: doc.studentDoc.name,
        email: doc.studentDoc.email,
        isActive: doc.studentDoc.isActive !== false,
    },
    submittedAt: doc.submittedAt,
    isLate: Boolean(doc.isLate),
    submissionCount: doc.submissionCount ?? 1,
});

const buildEmptyPendingResponse = (query) => ({
    scope: query.scope,
    items: [],
    pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 1 },
});

const extractFacetTotal = (facetResult) => {
    const meta = facetResult.metadata[0];
    return meta ? meta.total : 0;
};

const executePendingSubmissionsQuery = async ({ targetCourseIds, page, limit, ownerInstructorId }) => {
    const pipeline = buildPendingSubmissionsPipeline(targetCourseIds, page, limit, ownerInstructorId);
    const rows = await Submission.aggregate(pipeline);
    const facetResult = rows[0] || { metadata: [], data: [] };
    const total = extractFacetTotal(facetResult);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return {
        items: facetResult.data.map(formatPendingSubmissionItem),
        pagination: { page, limit, total, totalPages },
    };
};

const logPendingSubmissionsLoaded = (actorId, query, startedAt, requestId) => {
    logger.info("Instructor pending submissions loaded", {
        requestId,
        userId: String(actorId),
        scope: query.scope,
        courseId: query.courseId || null,
        page: query.page,
        limit: query.limit,
        durationMs: Date.now() - startedAt,
    });
};

/**
 * Lists ungraded submissions for published assignments, ordered oldest-first (FIFO grading queue).
 *
 * @param {string|import("mongoose").Types.ObjectId} actorId - Requesting user identifier.
 * @param {{ scope: string, courseId?: string, page: number, limit: number }} query - Validated filter/paging params.
 * @param {string|null} requestId - Correlation ID for structured logging.
 * @returns {Promise<{ scope: string, items: Array<object>, pagination: object }>}
 * @throws {AppError} 401/403/404 when unauthorized or when an explicit course does not exist.
 */
const listPendingSubmissions = async (actorId, query, requestId) => {
    const startedAt = Date.now();
    const actor = await resolveActor(actorId);
    assertScopeAuthorized(query.scope, actor);

    const ownerInstructorId = query.scope === "mine" ? actor._id : null;
    const result = await runOptionalTransaction(async () => {
        const targetCourseIds = await resolvePendingCourseScope(actor, query);
        if (Array.isArray(targetCourseIds) && targetCourseIds.length === 0) {
            return buildEmptyPendingResponse(query);
        }
        const payload = await executePendingSubmissionsQuery({
            targetCourseIds,
            page: query.page,
            limit: query.limit,
            ownerInstructorId,
        });
        return { scope: query.scope, ...payload };
    });

    logPendingSubmissionsLoaded(actor._id, query, startedAt, requestId);
    return result;
};

module.exports = {
    isCourseManager,
    getInstructorDashboard,
    listPendingSubmissions,
};

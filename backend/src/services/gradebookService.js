/**
 * @file Course gradebook read matrix and streaming CSV export service.
 */

const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");
const Progress = require("../models/Progress");
const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const User = require("../models/User");
const { isValidObjectId, resolveCurriculumActor } = require("./curriculumService");
const { isCourseManager } = require("./instructorService");
const { escapeRegex } = require("./adminGovernanceHelper");
const {
    collectCourseLessonIds,
    isOverdueInProgressAttempt,
    buildStudentGradeRow,
} = require("./gradebookCalculationService");
const {
    UTF8_BOM,
    formatCsvRow,
    disambiguateAssessmentTitles,
    buildGradebookExportFilename,
} = require("../utils/csvExportUtils");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");

const MAX_CSV_EXPORT_STUDENTS = 5000;
const CSV_BATCH_SIZE = 250;

const SORT_PIPELINES = Object.freeze({
    enrolled_desc: { createdAt: -1, _id: -1 },
    enrolled_asc: { createdAt: 1, _id: 1 },
    name_asc: { "user.name": 1, _id: 1 },
    name_desc: { "user.name": -1, _id: -1 },
});

const NAME_SORT_KEYS = new Set(["name_asc", "name_desc"]);

const assertValidCourseId = (courseId) => {
    const normalized = typeof courseId === "string" ? courseId : String(courseId || "");
    if (!isValidObjectId(normalized)) {
        throw new AppError("Invalid course ID", 400);
    }
};

const resolveActor = async (actorId) => {
    const { actor, error } = await resolveCurriculumActor(actorId, true);
    if (error) {
        throw new AppError(error.body?.message || "Not authorized", error.status);
    }
    return actor;
};

/**
 * Validates the course ID, resolves the active actor, and enforces course-manager access.
 *
 * @param {string|import("mongoose").Types.ObjectId} courseId - Target course identifier.
 * @param {string|import("mongoose").Types.ObjectId} actorId - Requesting user identifier.
 * @returns {Promise<{ actor: object, course: object }>} Authorized actor and lean course doc.
 * @throws {AppError} 400 for invalid ID, 401/403 for auth failures, 404 when missing.
 */
const resolveGradebookContext = async (courseId, actorId) => {
    assertValidCourseId(courseId);
    const actor = await resolveActor(actorId);
    const course = await Course.findById(courseId)
        .select("_id title status instructor modules")
        .populate("modules", "lesson")
        .lean();
    if (!course) {
        throw new AppError("Course not found", 404);
    }
    if (!isCourseManager(course, actor)) {
        throw new AppError("Not authorized to view this course gradebook", 403);
    }
    // Legacy courses may omit status; treat unset status as published.
    return { actor, course: { ...course, status: course.status || "published" } };
};

const sumAssessmentPoints = (items, pointsKey) =>
    items.reduce((sum, item) => sum + (Number.isFinite(item[pointsKey]) ? item[pointsKey] : 0), 0);

/**
 * Loads current lesson IDs and published quizzes/assignments with aggregate possible points.
 *
 * @param {object} course - Course document with populated module lesson references.
 * @returns {Promise<{ currentLessonIds: Array, publishedQuizzes: Array, publishedAssignments: Array, totalPossiblePoints: number }>}
 */
const loadCourseAssessmentMeta = async (course) => {
    const currentLessonIds = collectCourseLessonIds(course);
    const [publishedQuizzes, publishedAssignments] = await Promise.all([
        Quiz.find({ course: course._id, isPublished: true })
            .select("_id title module order totalPoints passingScore createdAt")
            .sort({ module: 1, order: 1, createdAt: 1 })
            .lean(),
        Assignment.find({ course: course._id, isPublished: true })
            .select("_id title module order maxPoints dueDate createdAt")
            .sort({ module: 1, order: 1, createdAt: 1 })
            .lean(),
    ]);
    const totalPossiblePoints =
        sumAssessmentPoints(publishedQuizzes, "totalPoints") +
        sumAssessmentPoints(publishedAssignments, "maxPoints");
    return { currentLessonIds, publishedQuizzes, publishedAssignments, totalPossiblePoints };
};

const parseSafePositiveInt = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isInteger(parsed) || parsed < 1) return fallback;
    return parsed;
};

const normalizeGradebookQuery = (query = {}) => ({
    page: parseSafePositiveInt(query.page, 1),
    limit: Math.min(100, parseSafePositiveInt(query.limit, 25)),
    search: typeof query.search === "string" ? query.search.trim() : "",
    sortKey: SORT_PIPELINES[query.sort] ? query.sort : "enrolled_desc",
});

const buildUserLookupStages = () => [
    {
        $lookup: {
            from: "users",
            localField: "user",
            foreignField: "_id",
            pipeline: [{ $project: { _id: 1, name: 1, email: 1, isActive: 1 } }],
            as: "user",
        },
    },
    { $unwind: "$user" },
];

const buildSearchMatchStage = (search) => {
    const regex = { $regex: escapeRegex(search), $options: "i" };
    return { $match: { $or: [{ "user.name": regex }, { "user.email": regex }] } };
};

/**
 * Builds the enrollment aggregation pipeline for paginated gradebook roster queries.
 *
 * @param {import("mongoose").Types.ObjectId} courseId - Course identifier to match.
 * @param {{ page: number, limit: number, search: string, sortKey: string }} normQuery - Normalized query params.
 * @returns {{ stages: Array<object>, isNameSort: boolean }} Aggregation stages and collation flag.
 */
const buildGradebookPipeline = (courseId, normQuery) => {
    const sortSpec = SORT_PIPELINES[normQuery.sortKey];
    const isNameSort = NAME_SORT_KEYS.has(normQuery.sortKey);
    // Defer sorting until after user lookup when filtering or ordering by user name;
    // otherwise sort on Enrollment fields first so MongoDB can leverage the index early.
    const sortAfterLookup = isNameSort || Boolean(normQuery.search);
    const skip = (normQuery.page - 1) * normQuery.limit;

    const stages = [{ $match: { course: courseId } }];
    if (!sortAfterLookup) stages.push({ $sort: sortSpec });
    stages.push(...buildUserLookupStages());
    if (normQuery.search) stages.push(buildSearchMatchStage(normQuery.search));
    if (sortAfterLookup) stages.push({ $sort: sortSpec });
    stages.push({
        $facet: {
            metadata: [{ $count: "total" }],
            data: [
                { $skip: skip },
                { $limit: normQuery.limit },
                { $project: { _id: 1, user: 1, enrolledAt: 1, createdAt: 1 } },
            ],
        },
    });
    return { stages, isNameSort };
};

/**
 * Executes the roster facet aggregation and computes pagination metadata.
 *
 * @param {import("mongoose").Types.ObjectId} courseId - Course identifier to match.
 * @param {{ page: number, limit: number, search: string, sortKey: string }} normQuery - Normalized query params.
 * @returns {Promise<{ entries: Array<object>, pagination: object }>}
 */
const runGradebookRosterAggregation = async (courseId, normQuery) => {
    const { stages, isNameSort } = buildGradebookPipeline(courseId, normQuery);
    const agg = Enrollment.aggregate(stages);
    // Strength 2 yields case-insensitive alphabetical ordering for student names.
    if (isNameSort) agg.collation({ locale: "en", strength: 2 });
    const rows = await agg;
    const facet = rows[0] || { metadata: [], data: [] };
    const total = facet.metadata[0] ? facet.metadata[0].total : 0;
    return {
        entries: facet.data,
        pagination: {
            page: normQuery.page,
            limit: normQuery.limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / normQuery.limit)),
        },
    };
};

const countUniqueLessonsByUser = (progressDocs) => {
    const byUser = new Map();
    for (const doc of progressDocs) {
        const uid = String(doc.user);
        if (!byUser.has(uid)) byUser.set(uid, new Set());
        byUser.get(uid).add(String(doc.lesson));
    }
    return byUser;
};

const groupByStudentId = (docs, field) => {
    const byStudent = new Map();
    for (const doc of docs) {
        const key = String(doc[field]);
        if (!byStudent.has(key)) byStudent.set(key, []);
        byStudent.get(key).push(doc);
    }
    return byStudent;
};

const countLazyExpiredAttempts = (attempts, nowMs) => {
    let count = 0;
    for (const attempt of attempts) {
        if (isOverdueInProgressAttempt(attempt, nowMs)) count += 1;
    }
    return count;
};

const fetchCompletedProgress = (courseId, studentIds, lessonIds) => {
    if (lessonIds.length === 0) return Promise.resolve([]);
    return Progress.find({
        course: courseId,
        completed: true,
        user: { $in: studentIds },
        lesson: { $in: lessonIds },
    })
        .select("user lesson")
        .lean();
};

const fetchQuizAttempts = (courseId, studentIds, publishedQuizzes) => {
    if (publishedQuizzes.length === 0) return Promise.resolve([]);
    const quizIds = publishedQuizzes.map((q) => q._id);
    return QuizAttempt.find({
        course: courseId,
        student: { $in: studentIds },
        quiz: { $in: quizIds },
        status: { $in: ["in_progress", "submitted", "expired"] },
    })
        .select("quiz student status earnedPoints passed expiresAt")
        .lean();
};

const fetchSubmissions = (courseId, studentIds, publishedAssignments) => {
    if (publishedAssignments.length === 0) return Promise.resolve([]);
    const assignmentIds = publishedAssignments.map((a) => a._id);
    return Submission.find({
        course: courseId,
        student: { $in: studentIds },
        assignment: { $in: assignmentIds },
    })
        .select("_id assignment student status isLate score")
        .lean();
};

/**
 * Batch-loads completed progress, quiz attempts, and submissions for a page/batch of students.
 *
 * @param {import("mongoose").Types.ObjectId} courseId - Course identifier.
 * @param {Array<import("mongoose").Types.ObjectId>} studentIds - Student IDs in the current slice.
 * @param {object} meta - Preloaded course assessment metadata.
 * @param {number} nowMs - Consistent reference timestamp for lazy-expiry detection.
 * @returns {Promise<{ lessonsByUser: Map, attemptsByStudent: Map, submissionsByStudent: Map, lazyExpiredCount: number }>}
 */
const hydrateStudentData = async (courseId, studentIds, meta, nowMs) => {
    if (studentIds.length === 0) {
        return {
            lessonsByUser: new Map(),
            attemptsByStudent: new Map(),
            submissionsByStudent: new Map(),
            lazyExpiredCount: 0,
        };
    }
    const [progressDocs, attempts, submissions] = await Promise.all([
        fetchCompletedProgress(courseId, studentIds, meta.currentLessonIds),
        fetchQuizAttempts(courseId, studentIds, meta.publishedQuizzes),
        fetchSubmissions(courseId, studentIds, meta.publishedAssignments),
    ]);
    return {
        lessonsByUser: countUniqueLessonsByUser(progressDocs),
        attemptsByStudent: groupByStudentId(attempts, "student"),
        submissionsByStudent: groupByStudentId(submissions, "student"),
        lazyExpiredCount: countLazyExpiredAttempts(attempts, nowMs),
    };
};

const formatEntryStudent = (user) => ({
    _id: user._id,
    name: user.name,
    email: user.email,
    isActive: user.isActive !== false,
});

const buildGradeRowsForEntries = (entries, meta, hydrated, nowMs) =>
    entries.map((entry) => {
        const uid = String(entry.user._id);
        const lessonSet = hydrated.lessonsByUser.get(uid);
        return buildStudentGradeRow({
            student: formatEntryStudent(entry.user),
            enrolledAt: entry.enrolledAt || entry.createdAt || null,
            totalLessons: meta.currentLessonIds.length,
            lessonsCompleted: lessonSet ? lessonSet.size : 0,
            publishedQuizzes: meta.publishedQuizzes,
            publishedAssignments: meta.publishedAssignments,
            attempts: hydrated.attemptsByStudent.get(uid) || [],
            submissions: hydrated.submissionsByStudent.get(uid) || [],
            nowMs,
        });
    });

const formatQuizAssessmentMeta = (quiz) => ({
    _id: quiz._id,
    title: quiz.title,
    module: quiz.module || null,
    totalPoints: quiz.totalPoints,
    passingScore: quiz.passingScore,
});

const formatAssignmentAssessmentMeta = (assignment) => ({
    _id: assignment._id,
    title: assignment.title,
    module: assignment.module || null,
    maxPoints: assignment.maxPoints,
    dueDate: assignment.dueDate || null,
});

/**
 * Returns a paginated, searchable, bounded-sort course gradebook matrix for course managers.
 *
 * @param {string|import("mongoose").Types.ObjectId} courseId - Target course identifier.
 * @param {string|import("mongoose").Types.ObjectId} actorId - Requesting user identifier.
 * @param {object} [query={}] - Pagination, search, and sort query options.
 * @param {string|null} [requestId=null] - Correlation ID for structured logging.
 * @returns {Promise<object>} Gradebook matrix, assessment metadata, pagination, and export limit.
 * @throws {AppError} When the course ID is invalid, missing, or unauthorized.
 */
const getCourseGradebook = async (courseId, actorId, query = {}, requestId = null) => {
    const startedAt = Date.now();
    const { actor, course } = await resolveGradebookContext(courseId, actorId);
    const normQuery = normalizeGradebookQuery(query);
    const [meta, roster] = await Promise.all([
        loadCourseAssessmentMeta(course),
        runGradebookRosterAggregation(course._id, normQuery),
    ]);

    const nowMs = Date.now();
    const studentIds = roster.entries.map((entry) => entry.user._id);
    const hydrated = await hydrateStudentData(course._id, studentIds, meta, nowMs);
    const students = buildGradeRowsForEntries(roster.entries, meta, hydrated, nowMs);

    logger.info("Course gradebook loaded", {
        requestId,
        userId: String(actor._id),
        courseId: String(course._id),
        page: normQuery.page,
        limit: normQuery.limit,
        studentCount: students.length,
        lazyExpiredCount: hydrated.lazyExpiredCount,
        durationMs: Date.now() - startedAt,
    });

    return {
        course: { _id: course._id, title: course.title, status: course.status },
        assessments: {
            quizzes: meta.publishedQuizzes.map(formatQuizAssessmentMeta),
            assignments: meta.publishedAssignments.map(formatAssignmentAssessmentMeta),
            totalLessons: meta.currentLessonIds.length,
            totalPossiblePoints: meta.totalPossiblePoints,
        },
        students,
        pagination: roster.pagination,
        exportLimit: MAX_CSV_EXPORT_STUDENTS,
    };
};

const assertWithinExportCap = async (courseId, actorId, startedAt, requestId) => {
    const totalEnrollments = await Enrollment.countDocuments({ course: courseId });
    if (totalEnrollments > MAX_CSV_EXPORT_STUDENTS) {
        logger.info("Course gradebook CSV export rejected: cap exceeded", {
            requestId,
            userId: String(actorId),
            courseId: String(courseId),
            studentCount: totalEnrollments,
            capRejected: true,
            durationMs: Date.now() - startedAt,
        });
        throw new AppError("Course exceeds the 5,000-student CSV export limit", 413);
    }
};

const setCsvResponseHeaders = (res, courseTitle) => {
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", buildGradebookExportFilename(courseTitle));
};

const buildCsvHeaders = (meta) => [
    "Student Name",
    "Email",
    "Account Status",
    "Enrolled At",
    "Progress (%)",
    ...disambiguateAssessmentTitles(meta.publishedQuizzes, "Quiz: ", "totalPoints"),
    ...disambiguateAssessmentTitles(meta.publishedAssignments, "Assignment: ", "maxPoints"),
    "Earned Points",
    "Total Possible Points",
    "Overall Grade (%)",
];

const formatQuizCsvValue = (cell) => {
    if (!cell) return "";
    // Omit in-progress attempts so unfinalized quiz scores never appear in exports.
    const isFinalized = cell.status === "submitted" || cell.status === "expired";
    return isFinalized && typeof cell.earnedPoints === "number" ? cell.earnedPoints : "";
};

const formatAssignmentCsvValue = (cell) => {
    if (!cell) return "";
    // Only export numeric scores once an instructor has finalized grading.
    return cell.status === "graded" && typeof cell.score === "number" ? cell.score : "";
};

const formatGradeRowToCsvCells = (row, meta) => [
    row.student.name || "",
    row.student.email || "",
    row.student.isActive ? "Active" : "Suspended",
    row.enrolledAt ? new Date(row.enrolledAt).toISOString() : "",
    row.progressPercentage,
    ...meta.publishedQuizzes.map((q) => formatQuizCsvValue(row.quizzes[String(q._id)])),
    ...meta.publishedAssignments.map((a) => formatAssignmentCsvValue(row.assignments[String(a._id)])),
    row.earnedPoints,
    row.totalPossiblePoints,
    row.overallGradePercentage === null ? "" : row.overallGradePercentage,
];

const isStreamStopped = (res, streamState) => streamState.aborted || res.destroyed;

const waitForDrainOrClose = (res, streamState) =>
    new Promise((resolve) => {
        const cleanup = () => {
            res.off("drain", onDrain);
            res.off("close", onDrainClose);
        };
        const onDrain = () => {
            cleanup();
            resolve(true);
        };
        const onDrainClose = () => {
            if (!res.writableFinished) streamState.aborted = true;
            cleanup();
            resolve(false);
        };
        res.on("drain", onDrain);
        res.on("close", onDrainClose);
    });

/**
 * Writes a chunk to the HTTP response while honoring stream backpressure and client disconnects.
 *
 * @param {import("http").ServerResponse} res - Streaming CSV response.
 * @param {string} chunk - UTF-8 CSV data to emit.
 * @param {{ aborted: boolean }} streamState - Mutable stream lifecycle tracker.
 * @returns {Promise<boolean>} True if streaming may continue; false if aborted/destroyed.
 */
const writeCsvChunk = async (res, chunk, streamState) => {
    if (isStreamStopped(res, streamState)) return false;
    const canContinue = res.write(chunk);
    if (canContinue || isStreamStopped(res, streamState)) {
        return !isStreamStopped(res, streamState);
    }
    // Wait for drain when the kernel buffer is full so large exports stay memory-bounded.
    return waitForDrainOrClose(res, streamState);
};

const resolveBatchEntries = async (rawEnrollments) => {
    const userIds = rawEnrollments.map((e) => e.user).filter(Boolean);
    if (userIds.length === 0) return [];
    const users = await User.find({ _id: { $in: userIds } })
        .select("_id name email isActive")
        .lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const entries = [];
    for (const enrollment of rawEnrollments) {
        const user = enrollment.user ? userMap.get(String(enrollment.user)) : null;
        if (user) {
            entries.push({
                _id: enrollment._id,
                user,
                enrolledAt: enrollment.enrolledAt,
                createdAt: enrollment.createdAt,
            });
        }
    }
    return entries;
};

/**
 * Hydrates a batch of enrollments, formats formula-neutralized CSV rows, and streams the chunk.
 *
 * @param {object} context - Shared CSV streaming state and preloaded assessment metadata.
 * @param {Array<object>} rawEnrollments - Raw enrollment documents for the current batch.
 * @returns {Promise<boolean>} False if the client disconnected or write stopped.
 */
const processEnrollmentBatch = async (context, rawEnrollments) => {
    const { courseId, meta, res, streamState, nowMs } = context;
    if (isStreamStopped(res, streamState)) return false;
    const entries = await resolveBatchEntries(rawEnrollments);
    if (entries.length === 0) return true;

    const studentIds = entries.map((e) => e.user._id);
    const hydrated = await hydrateStudentData(courseId, studentIds, meta, nowMs);
    streamState.lazyExpiredCount += hydrated.lazyExpiredCount;

    const rows = buildGradeRowsForEntries(entries, meta, hydrated, nowMs);
    // formatCsvRow applies formula-injection neutralization and RFC 4180 quoting per cell.
    const chunk = rows.map((row) => formatCsvRow(formatGradeRowToCsvCells(row, meta))).join("");
    const ok = await writeCsvChunk(res, chunk, streamState);
    if (ok) streamState.rowsWritten += rows.length;
    return ok;
};

const buildDatedBatchFilter = (courseId, cursor) => {
    const base = { course: courseId, createdAt: { $type: "date" } };
    if (!cursor) return base;
    return {
        ...base,
        $or: [
            { createdAt: { $lt: cursor.createdAt } },
            { createdAt: cursor.createdAt, _id: { $lt: cursor._id } },
        ],
    };
};

const buildNullDateBatchFilter = (courseId, cursor) => {
    const base = { course: courseId, createdAt: null };
    return cursor ? { ...base, _id: { $lt: cursor._id } } : base;
};

// Two-phase keyset scan avoids offset drift and still emits legacy rows whose createdAt is null.
const PHASE_CONFIGS = [
    {
        buildFilter: buildDatedBatchFilter,
        sort: { createdAt: -1, _id: -1 },
    },
    {
        buildFilter: buildNullDateBatchFilter,
        sort: { _id: -1 },
    },
];

const canContinueStream = (context) =>
    !isStreamStopped(context.res, context.streamState) &&
    context.streamState.rawScanned < context.maxStudents;

/**
 * Streams one keyset-paginated phase of enrollments in bounded CSV_BATCH_SIZE chunks.
 *
 * @param {object} context - Shared CSV streaming state, limits, and metadata.
 * @param {{ buildFilter: Function, sort: object }} phase - Phase filter builder and sort order.
 * @returns {Promise<void>}
 */
const streamKeysetPhase = async (context, phase) => {
    let cursor = null;
    while (canContinueStream(context)) {
        const batchLimit = Math.min(
            CSV_BATCH_SIZE,
            context.maxStudents - context.streamState.rawScanned
        );
        const filter = phase.buildFilter(context.courseId, cursor);
        const rawEnrollments = await Enrollment.find(filter)
            .select("_id user enrolledAt createdAt")
            .sort(phase.sort)
            .limit(batchLimit)
            .lean();
        if (rawEnrollments.length === 0) break;

        context.streamState.rawScanned += rawEnrollments.length;
        cursor = rawEnrollments[rawEnrollments.length - 1];
        const hasMore = rawEnrollments.length === batchLimit;
        const shouldContinue = await processEnrollmentBatch(context, rawEnrollments);
        if (!shouldContinue || !hasMore) break;
    }
};

const streamAllCsvBatches = async (context) => {
    for (const phase of PHASE_CONFIGS) {
        if (!canContinueStream(context)) break;
        await streamKeysetPhase(context, phase);
    }
};

/**
 * Streams a UTF-8 BOM, formula-neutralized CSV gradebook export in 250-student keyset batches.
 *
 * @param {string|import("mongoose").Types.ObjectId} courseId - Target course identifier.
 * @param {string|import("mongoose").Types.ObjectId} actorId - Requesting user identifier.
 * @param {import("http").ServerResponse} res - Writable HTTP response stream.
 * @param {string|null} [requestId=null] - Correlation ID for structured logging.
 * @returns {Promise<void>}
 * @throws {AppError} 400/403/404 for context failures or 413 when enrollments exceed MAX_CSV_EXPORT_STUDENTS.
 */
const streamCourseGradebookCsv = async (courseId, actorId, res, requestId = null) => {
    const startedAt = Date.now();
    const { actor, course } = await resolveGradebookContext(courseId, actorId);
    await assertWithinExportCap(course._id, actor._id, startedAt, requestId);
    const meta = await loadCourseAssessmentMeta(course);
    // Prepend UTF-8 BOM so spreadsheet clients (e.g., Excel) decode Unicode text properly.
    const headerChunk = `${UTF8_BOM}${formatCsvRow(buildCsvHeaders(meta))}`;

    setCsvResponseHeaders(res, course.title);
    const streamState = { aborted: false, rowsWritten: 0, rawScanned: 0, lazyExpiredCount: 0 };
    const onClose = () => {
        if (!res.writableFinished) streamState.aborted = true;
    };
    res.on("close", onClose);

    try {
        const headerOk = await writeCsvChunk(res, headerChunk, streamState);
        if (headerOk) {
            const context = {
                courseId: course._id,
                meta,
                res,
                streamState,
                nowMs: Date.now(),
                maxStudents: MAX_CSV_EXPORT_STUDENTS,
            };
            await streamAllCsvBatches(context);
        }
        if (!isStreamStopped(res, streamState)) {
            res.end();
        }
    } finally {
        res.off("close", onClose);
        logger.info("Course gradebook CSV exported", {
            requestId,
            userId: String(actor._id),
            courseId: String(course._id),
            studentCount: streamState.rowsWritten,
            lazyExpiredCount: streamState.lazyExpiredCount,
            aborted: streamState.aborted,
            capRejected: false,
            durationMs: Date.now() - startedAt,
        });
    }
};

module.exports = {
    MAX_CSV_EXPORT_STUDENTS,
    CSV_BATCH_SIZE,
    getCourseGradebook,
    streamCourseGradebookCsv,
};

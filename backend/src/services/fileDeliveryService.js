/**
 * @file File authorization (public thumbnails and `lms_media` cookie-gated assets) and HTTP 206 Range streaming.
 */

const path = require("path");
const User = require("../models/User");
const Enrollment = require("../models/Enrollment");
const { isAdminRole } = require("../middleware/authmiddleware");
const { MEDIA_COOKIE_NAME } = require("./authService");
const storageService = require("./storageService");
const mediaTokenService = require("./mediaTokenService");
const { prevalidateRange, buildContentDisposition } = require("../utils/rangePrevalidation");
const logger = require("../utils/logger");

const CLIENT_ABORT_CODES = new Set(["ECONNABORTED", "EPIPE", "ECONNRESET"]);
const CONFLICTING_SEND_HEADERS = [
    "Content-Type",
    "Content-Disposition",
    "Accept-Ranges",
    "ETag",
    "Last-Modified",
    "Content-Security-Policy",
];
const SEND_ERROR_MESSAGES = {
    416: "Range Not Satisfiable",
    404: "File not found",
    403: "Access denied",
};

const isAvatarAsset = (asset) => Boolean(asset && asset.visibility === "avatar");

/**
 * Checks whether a loaded FileAsset is an attached public user avatar image.
 * @param {Object|null|undefined} asset - FileAsset document.
 * @returns {boolean} True when the asset is a public avatar image.
 */
const isPublicAvatar = (asset) =>
    Boolean(asset && asset.status === "attached" && asset.visibility === "avatar" && asset.kind === "image");

/**
 * Checks whether a loaded FileAsset is missing, detached from a course (unless a valid public avatar),
 * or staged for deletion.
 * @param {Object|null|undefined} asset - Loaded FileAsset document.
 * @returns {boolean} True when the asset cannot be served.
 */
const isAssetUnavailable = (asset) => {
    if (!asset || asset.status === "deleting") return true;
    if (isAvatarAsset(asset)) return !isPublicAvatar(asset);
    return !asset.course;
};

const isPublishedOrUnsetCourse = (course) =>
    !course.status || course.status === "published";

const isCurrentCourseThumbnail = (asset) => {
    if (asset.kind !== "image" || !asset.course.thumbnail) return false;
    return String(asset.course.thumbnail) === String(asset._id);
};

/**
 * Checks whether a loaded FileAsset is an attached public image thumbnail on a published course.
 * @param {Object} asset - FileAsset populated with its parent `course`.
 * @returns {boolean} True when the asset may be served publicly without a media cookie.
 */
const isPublicPublishedThumbnail = (asset) => {
    if (asset.status !== "attached" || asset.visibility !== "public") return false;
    if (!isCurrentCourseThumbnail(asset)) return false;
    return isPublishedOrUnsetCourse(asset.course);
};

const isRoleAllowedForAttachedAsset = (decoded, asset) => {
    if (isAdminRole(decoded.role)) return true;
    if (decoded.role === "instructor") {
        if (!asset.course.instructor) return false;
        return String(asset.course.instructor) === decoded.userId;
    }
    if (decoded.role === "student") {
        return isPublishedOrUnsetCourse(asset.course);
    }
    return false;
};

const isPendingAssetUploaderOrAdmin = (decoded, asset) =>
    decoded.userId === String(asset.uploadedBy) || isAdminRole(decoded.role);

const checkInstructorSubmissionAccess = (decoded, asset) => {
    if (asset.status !== "attached") {
        return { status: 403, message: "Access denied for pending submission media" };
    }
    const isOwner = Boolean(asset.course.instructor && String(asset.course.instructor) === decoded.userId);
    return isOwner ? null : { status: 403, message: "Access denied for this submission media" };
};

const checkStudentSubmissionAccess = async (user, asset) => {
    const isUploader = Boolean(asset.uploadedBy && String(asset.uploadedBy) === String(user._id));
    if (!isUploader || !isPublishedOrUnsetCourse(asset.course)) {
        return { status: 403, message: "Access denied for this submission media" };
    }
    const enrolled = await Enrollment.exists({ user: user._id, course: asset.course._id });
    return enrolled ? null : { status: 403, message: "Access denied for this submission media" };
};

const resolveVerifiedSubmissionUser = async (decoded) => {
    // Re-read the live User record so suspended or role-changed accounts lose submission access immediately.
    const user = await User.findById(decoded.userId).select("_id role isActive");
    if (!user) return { error: { status: 401, message: "User no longer exists" } };
    if (user.isActive === false) return { error: { status: 403, message: "Your account has been suspended" } };
    if (user.role !== decoded.role) return { error: { status: 403, message: "Access denied for submission media" } };
    return { user };
};

const checkSubmissionAssetAccess = async (decoded, asset) => {
    const { user, error } = await resolveVerifiedSubmissionUser(decoded);
    if (error) return error;

    if (isAdminRole(user.role)) return null;
    if (user.role === "instructor") return checkInstructorSubmissionAccess(decoded, asset);
    if (user.role === "student") return checkStudentSubmissionAccess(user, asset);
    return { status: 403, message: "Access denied for submission media" };
};

const checkAssetRoleOrPendingAccess = (decoded, asset) => {
    if (asset.visibility === "submission") {
        return checkSubmissionAssetAccess(decoded, asset);
    }
    if (asset.status === "pending") {
        return isPendingAssetUploaderOrAdmin(decoded, asset)
            ? null
            : { status: 403, message: "Access denied for pending media asset" };
    }
    if (!isRoleAllowedForAttachedAsset(decoded, asset)) {
        return { status: 403, message: "Access denied for this course media" };
    }
    return null;
};

const authorizeProtectedAssetRequest = async (req, asset) => {
    const decoded = mediaTokenService.verifyMediaToken(req.cookies?.[MEDIA_COOKIE_NAME]);
    if (!decoded) {
        return { status: 401, message: "Media session required" };
    }
    req.user = { id: decoded.userId };

    if (!mediaTokenService.hasActiveCourseGrant(decoded, asset.course._id)) {
        return { status: 403, message: "Access denied for this course media" };
    }
    return checkAssetRoleOrPendingAccess(decoded, asset);
};

/**
 * Authorizes public published thumbnails or cookie-gated course/pending/submission media requests.
 * @param {Object} req - Express request carrying `cookies.lms_media`.
 * @param {Object} asset - Populated FileAsset document.
 * @param {boolean} isPublic - Result from `isPublicPublishedThumbnail(asset)`.
 * @returns {Promise<{ status: number, message: string } | null>} Error descriptor when denied, otherwise null.
 */
const authorizeFileAccess = async (req, asset, isPublic) => {
    if (isPublic) return null;
    return authorizeProtectedAssetRequest(req, asset);
};

const buildDeliveryHeaders = (asset, isPublic, isDownload) => {
    const cacheControl = isPublic ? "public, max-age=300" : "private, no-store";
    const headers = {
        "Content-Type": asset.mimeType,
        "Content-Disposition": buildContentDisposition(asset.originalName, isDownload),
        "Cache-Control": cacheControl,
        // Advertise byte-range support so browsers can issue HTTP 206 partial requests for video seeking.
        "Accept-Ranges": "bytes",
        "X-Content-Type-Options": "nosniff",
    };
    if (asset.mimeType === "application/pdf") {
        // Restrict embedded PDFs from executing external scripts or loading remote resources.
        headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'self'; object-src 'self'";
    }
    return { headers, cacheControl };
};

const stripStreamHeaders = (res, keepContentRange) => {
    // Clear streaming headers before sending a JSON error payload; preserve Content-Range only for HTTP 416.
    for (const header of CONFLICTING_SEND_HEADERS) {
        res.removeHeader(header);
    }
    if (!keepContentRange) {
        res.removeHeader("Content-Range");
    }
};

const resolveSendErrorStatus = (err) => {
    if (err.statusCode) return err.statusCode;
    if (err.status) return err.status;
    return err.code === "ENOENT" ? 404 : 500;
};

const handlePostHeaderStreamError = ({ err, req, res }) => {
    logger.error("Post-header file stream error", {
        error: err.message,
        code: err.code,
        fileId: req.params.id,
        requestId: req.id,
    });
    res.destroy(err);
};

const sendPreHeaderStreamError = ({ err, req, res, size, cacheControl }) => {
    const status = resolveSendErrorStatus(err);
    stripStreamHeaders(res, status === 416);

    if (status === 416) {
        res.set("Cache-Control", cacheControl);
        res.set("Content-Range", `bytes */${size}`);
    }
    if (SEND_ERROR_MESSAGES[status]) {
        res.status(status).json({ status: "fail", message: SEND_ERROR_MESSAGES[status] });
        return;
    }

    logger.error("Unexpected file stream error", {
        error: err.message,
        code: err.code,
        fileId: req.params.id,
        requestId: req.id,
    });
    res.status(500).json({ status: "error", message: "Failed to stream file" });
};

const handleSendFileError = ({ err, req, res, size, cacheControl }) => {
    // Ignore benign client disconnects triggered by video seeking or aborted downloads.
    if (!err || CLIENT_ABORT_CODES.has(err.code)) return;
    if (res.headersSent) {
        // Once response bytes begin flowing, status codes cannot change; tear down the socket instead.
        handlePostHeaderStreamError({ err, req, res });
        return;
    }
    sendPreHeaderStreamError({ err, req, res, size, cacheControl });
};

/**
 * Prevalidates HTTP Range headers and streams a verified FileAsset via root-relative res.sendFile().
 * @param {Object} params - Streaming parameters.
 * @param {Object} params.req - Express request object.
 * @param {Object} params.res - Express response object.
 * @param {Object} params.asset - Authorized FileAsset document.
 * @param {boolean} params.isPublic - Controls public short-TTL vs `private, no-store` caching.
 * @returns {Promise<Object|undefined>|Object|undefined} Express response, Promise (in S3 mode), or undefined.
 */
const DEFAULT_S3_READ_TTL_SECONDS = 900;
const MIN_S3_READ_TTL_SECONDS = 60;
const MAX_S3_READ_TTL_SECONDS = 3600;

const resolveReadTtlSeconds = () => {
    const parsed = Number(process.env.S3_PRESIGN_READ_TTL_SECONDS);
    if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_S3_READ_TTL_SECONDS;
    return Math.min(Math.max(Math.floor(parsed), MIN_S3_READ_TTL_SECONDS), MAX_S3_READ_TTL_SECONDS);
};

const shouldProxyS3Asset = (asset, isPublic) => {
    // Always proxy private submission assets so live DB/enrollment revocation has zero redirect window.
    if (asset.visibility === "submission") return true;
    const mode = storageService.getS3DeliveryMode();
    if (mode === "proxy") return true;
    if (mode !== "hybrid") return false;
    // Proxy PDFs (for inline CSP headers) and non-public images (so credentialed fetch() in
    // useProtectedCoverUrl does not fail on S3 lacking Access-Control-Allow-Credentials).
    return asset.mimeType === "application/pdf" || (!isPublic && asset.kind === "image");
};

const isS3NotFoundError = (err) =>
    err?.name === "NoSuchKey" || err?.name === "NotFound" || err?.$metadata?.httpStatusCode === 404;

const isS3InvalidRangeError = (err) =>
    err?.name === "InvalidRange" || err?.$metadata?.httpStatusCode === 416;

const respondRangeUnsatisfiable = (res, cacheControl, contentRange) => {
    res.set("Cache-Control", cacheControl);
    res.set("Content-Range", contentRange);
    return res.status(416).json({ status: "fail", message: "Range Not Satisfiable" });
};

const resolveRedirectCacheControl = (isPublic, ttlSeconds) => {
    if (!isPublic) return "private, no-store";
    const maxAge = Math.min(300, Math.max(0, ttlSeconds - 15));
    return maxAge > 0 ? `public, max-age=${maxAge}` : "private, no-store";
};

const redirectToPresignedS3 = async ({ req, res, asset, isPublic }) => {
    const ttlSeconds = resolveReadTtlSeconds();
    const objectCacheControl = isPublic ? "public, max-age=300" : "private, no-store";
    const redirectCacheControl = resolveRedirectCacheControl(isPublic, ttlSeconds);
    const contentDisposition = buildContentDisposition(asset.originalName, req.query.download === "1");
    const signedUrl = await storageService.getPresignedGetUrl({
        storageKey: asset.storageKey,
        contentType: asset.mimeType,
        contentDisposition,
        cacheControl: objectCacheControl,
        expiresIn: ttlSeconds,
    });
    res.set("Cache-Control", redirectCacheControl);
    res.set("X-Content-Type-Options", "nosniff");
    return res.redirect(302, signedUrl);
};

const applyS3StreamHeaders = ({ res, headers, s3Obj, isRange }) => {
    res.set(headers);
    if (s3Obj.contentLength !== undefined) {
        res.set("Content-Length", String(s3Obj.contentLength));
    }
    if (s3Obj.etag) {
        res.set("ETag", s3Obj.etag);
    }
    if (s3Obj.lastModified instanceof Date) {
        res.set("Last-Modified", s3Obj.lastModified.toUTCString());
    }
    if (isRange && s3Obj.contentRange) {
        res.set("Content-Range", s3Obj.contentRange);
    }
};

const handleS3BodyStreamError = ({ err, req, res, size, cacheControl }) => {
    // Only ignore upstream errors once the client response socket is already closed.
    if (!err || res.destroyed || res.writableEnded) return;
    if (res.headersSent) {
        handlePostHeaderStreamError({ err, req, res });
        return;
    }
    sendPreHeaderStreamError({ err, req, res, size, cacheControl });
};

const destroyStreamIfPresent = (bodyStream) => {
    if (typeof bodyStream?.destroy === "function") {
        bodyStream.destroy();
    }
};

const pipeS3BodyStream = ({ bodyStream, req, res, size, cacheControl }) => {
    res.on("close", () => {
        if (!res.writableFinished) destroyStreamIfPresent(bodyStream);
    });
    if (typeof bodyStream?.on === "function") {
        bodyStream.on("error", (err) => handleS3BodyStreamError({ err, req, res, size, cacheControl }));
    }
    bodyStream.pipe(res);
};

const proxyS3Stream = async ({ req, res, asset, isPublic }) => {
    const { headers, cacheControl } = buildDeliveryHeaders(asset, isPublic, req.query.download === "1");
    const rangeResult = prevalidateRange(req, asset.size);
    if (rangeResult.action === "unsatisfiable") {
        return respondRangeUnsatisfiable(res, cacheControl, rangeResult.contentRange);
    }

    const isRange = rangeResult.action === "range";
    let s3Obj;
    try {
        s3Obj = await storageService.getObjectStream({
            storageKey: asset.storageKey,
            range: isRange ? req.headers.range : undefined,
            ifRange: isRange ? req.headers["if-range"] : undefined,
        });
    } catch (err) {
        if (isS3NotFoundError(err)) {
            return res.status(404).json({ status: "fail", message: "File not found" });
        }
        if (isS3InvalidRangeError(err)) {
            return respondRangeUnsatisfiable(res, cacheControl, `bytes */${asset.size}`);
        }
        throw err;
    }

    if (res.destroyed || res.writableEnded) {
        destroyStreamIfPresent(s3Obj.body);
        return undefined;
    }

    const servedRange = isRange && Boolean(s3Obj.contentRange);
    applyS3StreamHeaders({ res, headers, s3Obj, isRange: servedRange });
    res.status(servedRange ? 206 : 200);
    pipeS3BodyStream({ bodyStream: s3Obj.body, req, res, size: asset.size, cacheControl });
    return undefined;
};

const deliverS3File = ({ req, res, asset, isPublic }) => {
    if (!shouldProxyS3Asset(asset, isPublic)) {
        return redirectToPresignedS3({ req, res, asset, isPublic });
    }
    return proxyS3Stream({ req, res, asset, isPublic });
};

const streamValidatedFile = ({ req, res, asset, isPublic }) => {
    if (storageService.isS3Driver()) {
        return deliverS3File({ req, res, asset, isPublic });
    }

    const { headers, cacheControl } = buildDeliveryHeaders(asset, isPublic, req.query.download === "1");
    // Normalize/validate Range headers before Express 5 `res.sendFile()` to avoid unhandled parser quirks.
    const rangeResult = prevalidateRange(req, asset.size);
    if (rangeResult.action === "unsatisfiable") {
        return respondRangeUnsatisfiable(res, cacheControl, rangeResult.contentRange);
    }

    const safePath = storageService.resolveSafeFilePath(asset.storageKey);
    // Serve by basename + `{ root }` to keep file access strictly jailed inside the storage directory.
    return res.sendFile(
        path.basename(safePath),
        { root: storageService.getFilesDir(), dotfiles: "deny", index: false, cacheControl: false, headers },
        (err) => handleSendFileError({ err, req, res, size: asset.size, cacheControl })
    );
};

module.exports = {
    isAssetUnavailable,
    isPublicPublishedThumbnail,
    isPublicAvatar,
    authorizeFileAccess,
    streamValidatedFile,
};

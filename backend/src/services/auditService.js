/**
 * @file Administrative audit log persistence with post-commit structured logging.
 */

const AuditLog = require("../models/AuditLog");
const { afterTransactionCommit } = require("./governanceLockService");
const logger = require("../utils/logger");

/**
 * Persists an administrative audit event and mirrors it to the application logger.
 * @param {Object} params - Audit event details.
 * @param {Object} params.req - Express request providing `user._id`, `ip`, and `id`.
 * @param {string} params.action - Audit action identifier (e.g. `ROLE_UPDATED`).
 * @param {string} params.targetType - Target model/resource type name.
 * @param {string|Object|null} [params.targetId=null] - Affected document ID, if any.
 * @param {Object} [params.metadata={}] - Action-specific context payload.
 * @returns {Promise<Object|null>} Created AuditLog document, or null when unauthenticated or persistence fails.
 */
const recordAudit = async ({ req, action, targetType, targetId = null, metadata = {} }) => {
    try {
        if (!req?.user?._id) return null;

        const entry = await AuditLog.create({
            actor: req.user._id,
            action,
            targetType,
            targetId,
            metadata,
            ip: req.ip || "",
        });

        // Defer log emission until commit so rolled-back transactions never leave misleading audit logs.
        afterTransactionCommit(() => {
            logger.info(`Audit: ${action}`, {
                auditId: entry._id,
                actorId: req.user._id,
                targetType,
                targetId,
                requestId: req.id,
            });
        });

        return entry;
    } catch (error) {
        // Audit recording is best-effort and must not fail the primary administrative operation.
        logger.error("Failed to record audit log", {
            action,
            targetType,
            error: error.message,
        });
        return null;
    }
};

module.exports = { recordAudit };

/**
 * @file Request correlation ID assignment and structured Morgan HTTP logging
 * with URL and header-token redaction.
 */

const morgan = require('morgan');
const logger = require('../utils/logger');
const sanitizeUrlForLog = require('../utils/sanitizeUrlForLog');
const crypto = require('crypto');

const SENSITIVE_HEADER_PATTERN = /\b(authorization|cookie)\s*[:=]\s*(?:bearer\s+)?[^\s;,"']+(?:\s*;\s*[^\s;,"']+)*/gi;
const redactSensitiveTokens = (message) =>
    message.replace(SENSITIVE_HEADER_PATTERN, '$1=[REDACTED]');

/**
 * Assigns a per-request UUID to `req.id` so Morgan logs, error responses, and
 * service/controller log entries can be correlated across a single request.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {void}
 */
// Generate unique ID for each request
const assignId = (req, res, next) => {
    req.id = crypto.randomUUID();
    next();
};

// Custom Morgan tokens
morgan.token('id', (req) => req.id);
morgan.token('user-id', (req) => req.user ? req.user.id : 'unauthenticated');
morgan.token('client-ip', (req) => req.ip);
morgan.token('cleanUrl', (req) => sanitizeUrlForLog(req.originalUrl || req.url));

const SKIPPED_LOG_PATHS = new Set(['/favicon.ico', '/api/health', '/api/health/ready']);

/**
 * Morgan middleware writing redacted HTTP access logs to the application logger,
 * skipping `/favicon.ico` and health-probe requests.
 */
const requestLogger = morgan(
    ':client-ip - :user-id [:id] ":method :cleanUrl HTTP/:http-version" :status :res[content-length] - :response-time ms',
    {
        stream: {
            write: (message) => {
                logger.info(redactSensitiveTokens(message.trim()), { type: 'http_request' });
            },
        },
        skip: (req) => {
            // Skip logging for static assets and load-balancer health probes
            return SKIPPED_LOG_PATHS.has(sanitizeUrlForLog(req.originalUrl || req.url));
        }
    }
);

module.exports = { assignId, requestLogger };

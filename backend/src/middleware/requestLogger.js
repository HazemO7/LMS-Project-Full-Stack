const morgan = require('morgan');
const logger = require('../utils/logger');
const sanitizeUrlForLog = require('../utils/sanitizeUrlForLog');
const crypto = require('crypto');

const SENSITIVE_HEADER_PATTERN = /\b(authorization|cookie)\s*[:=]\s*(?:bearer\s+)?[^\s;,"']+(?:\s*;\s*[^\s;,"']+)*/gi;
const redactSensitiveTokens = (message) =>
    message.replace(SENSITIVE_HEADER_PATTERN, '$1=[REDACTED]');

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

const requestLogger = morgan(
    ':client-ip - :user-id [:id] ":method :cleanUrl HTTP/:http-version" :status :res[content-length] - :response-time ms',
    {
        stream: {
            write: (message) => {
                logger.info(redactSensitiveTokens(message.trim()), { type: 'http_request' });
            },
        },
        skip: (req) => {
            // Skip logging for static assets or health checks if needed
            return sanitizeUrlForLog(req.originalUrl) === '/favicon.ico';
        }
    }
);

module.exports = { assignId, requestLogger };

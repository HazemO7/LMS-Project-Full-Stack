/**
 * @file Shared Winston logger writing to rotating log files and stdout/stderr.
 * Uses `info` level in production and `debug` otherwise; emits console logs in every environment for Docker visibility.
 */
const winston = require('winston');
const path = require('path');

const LOG_FILE_MAX_SIZE = 10 * 1024 * 1024; // 10 MB
const LOG_FILE_MAX_FILES = 5;

const logFormat = winston.format.printf(({ level, message, timestamp, ...metadata }) => {
    let msg = `${timestamp} [${level.toUpperCase()}]: ${message}`;
    if (Object.keys(metadata).length > 0) {
        msg += ` ${JSON.stringify(metadata)}`;
    }
    return msg;
});

const logger = winston.createLogger({
    level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
    format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.errors({ stack: true }),
        winston.format.splat()
    ),
    defaultMeta: { service: 'lms-backend' },
    transports: [
        new winston.transports.File({ 
            filename: path.join(__dirname, '../../logs/error.log'), 
            level: 'error',
            maxsize: LOG_FILE_MAX_SIZE,
            maxFiles: LOG_FILE_MAX_FILES,
            tailable: true,
            format: winston.format.combine(winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }), logFormat)
        }),
        new winston.transports.File({ 
            filename: path.join(__dirname, '../../logs/combined.log'),
            maxsize: LOG_FILE_MAX_SIZE,
            maxFiles: LOG_FILE_MAX_FILES,
            tailable: true,
            format: winston.format.combine(winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }), logFormat)
        }),
    ],
});

// Always add console in both dev and prod for Docker/server logs visibility
logger.add(new winston.transports.Console({
    format: winston.format.combine(
        winston.format.colorize(),
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.printf(({ level, message, timestamp, ...metadata }) => {
            let msg = `${timestamp} [${level}]: ${message}`;
            const { service, ...metaToLog } = metadata;
            if (Object.keys(metaToLog).length > 0) {
                msg += ` ${JSON.stringify(metaToLog)}`;
            }
            return msg;
        })
    ),
}));

module.exports = logger;

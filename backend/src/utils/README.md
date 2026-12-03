# Utils

## Overview
Provides shared backend utility primitives for operational error representation, async Express handler error forwarding, Winston file/console logging, bcrypt-safe password policy validation and temporary password generation, and log URL sanitization.

## Interface
- `[AppError.js:AppError]` — Default export class extending `Error` with `constructor(message, statusCode)`.
- `[catchAsync.js:catchAsync]` — Default export higher-order wrapper `catchAsync(fn)` returning `(req, res, next) => void`.
- `[logger.js:logger]` — Default export configured `winston` Logger instance.
- `[passwordUtils.js:MAX_BCRYPT_BYTES]` — Exported numeric constant `72`.
- `[passwordUtils.js:isPasswordOverByteLimit]` — Exported function `(password) => boolean`.
- `[passwordUtils.js:validatePasswordPolicy]` — Exported function `(password) => boolean`.
- `[passwordUtils.js:generateTemporaryPassword]` — Exported function `(length = 12) => string`.
- `[sanitizeUrlForLog.js:sanitizeUrlForLog]` — Default export helper `(rawUrl) => string` stripping query strings and redacting reset tokens in `/reset-password/:token` paths.

## Invariants
- `[AppError.js:AppError]` — Sets `this.statusCode = statusCode`, `this.status` to `'fail'` when `String(statusCode).startsWith('4')` else `'error'`, and `this.isOperational = true`.
- `[catchAsync.js:catchAsync]` — Expects `fn(req, res, next)` to return a Promise/thenable supporting `.catch(next)` so rejections propagate to Express error middleware.
- `[logger.js:logger]` & `[logger.js:logFormat]` — Selects level `'info'` when `process.env.NODE_ENV === 'production'` else `'debug'`, attaches `defaultMeta: { service: 'lms-backend' }` (stripped in Console transport), rotates both `error.log` and `combined.log` File transports (`maxsize: 10 * 1024 * 1024`, `maxFiles: 5`, `tailable: true`), and formats file logs as `YYYY-MM-DD HH:mm:ss [LEVEL]: message` plus optional JSON metadata.
- `[passwordUtils.js:MAX_BCRYPT_BYTES]` & `[passwordUtils.js:isPasswordOverByteLimit]` — Enforces bcrypt's 72-byte UTF-8 ceiling (`Buffer.byteLength(password, 'utf8') > 72`).
- `[passwordUtils.js:validatePasswordPolicy]` — Returns `true` iff `password` is a string of length `>= 8`, UTF-8 byte length `<= 72`, and contains uppercase (`/[A-Z]/`), lowercase (`/[a-z]/`), digit (`/\d/`), and special (`/[!@#$%^&*(),.?":{}|<>]/`) characters.
- `[passwordUtils.js:generateTemporaryPassword]` — Enforces `targetLength = Math.max(length, 10)`, guarantees at least one character from each required character class, and performs a Fisher-Yates shuffle with `crypto.randomInt`.
- `[sanitizeUrlForLog.js:sanitizeUrlForLog]` — Coerces falsy inputs to `""`, strips everything from `?` onward, and replaces `/reset-password/[^/?#]+` (case-insensitive) with `$1[REDACTED]`.

## Side Effects
- `[AppError.js:Error.captureStackTrace]` — Captures stack trace on the constructed `AppError` instance.
- `[catchAsync.js:catchAsync]` — Invokes `fn(req, res, next)` and passes any rejected promise error to `next`.
- `[logger.js:logger]` — Reads `process.env.NODE_ENV` at module load and configures `winston` File transports targeting `../../logs/error.log` (level `'error'`) and `../../logs/combined.log` with `maxsize: 10 * 1024 * 1024`, `maxFiles: 5`, and `tailable: true`, plus a Console transport.
- `[passwordUtils.js:crypto.randomInt]` — Consumes cryptographic randomness via `crypto.randomInt` when generating temporary passwords.

## Verification
- Run: `npm test` (from `backend/`)

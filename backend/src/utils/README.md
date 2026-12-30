# Utils

## Overview
Provides shared backend utility primitives for operational error representation, async Express handler error forwarding, Winston file/console logging, bcrypt-safe password policy validation and temporary password generation, HTTP Range pre-validation and RFC 5987 Content-Disposition header building (`rangePrevalidation.js`), UTF-8 BOM CSV export formatting and formula-injection neutralization (`csvExportUtils.js`), and log URL sanitization.

## Interface
- `[AppError.js:AppError]` — Default export class extending `Error` with `constructor(message, statusCode)`.
- `[catchAsync.js:catchAsync]` — Default export higher-order wrapper `catchAsync(fn)` returning `(req, res, next) => void`.
- `[csvExportUtils.js:UTF8_BOM]` — Exported UTF-8 byte-order mark constant (`"\uFEFF"`).
- `[csvExportUtils.js:neutralizeCsvFormula]` — Exported function `(value) => string` prefixing `"'"` when `String(value ?? "")` matches `/^[\s]*[=+\-@\t\r]/`.
- `[csvExportUtils.js:escapeCsvCell]` — Exported function `(value) => string` returning `""` for `null`/`undefined`, neutralizing formula triggers, and RFC 4180-quoting cells containing `,`, `"`, `\r`, or `\n`.
- `[csvExportUtils.js:formatCsvRow]` — Exported function `(cells) => string` formatting cells into a CRLF-terminated CSV line.
- `[csvExportUtils.js:disambiguateAssessmentTitles]` — Exported function `(items, prefix, pointsKey) => string[]` normalizing assessment prefixes, neutralizing raw `item.title` before prefixing, and appending collision-free `(#2)`, `(#3)`, ... suffixes.
- `[csvExportUtils.js:buildGradebookExportFilename]` — Exported function `(courseTitle) => string` building an RFC 5987 `Content-Disposition` attachment header with UTF-8 and safe ASCII fallback filenames.
- `[logger.js:logger]` — Default export configured `winston` Logger instance.
- `[passwordUtils.js:MAX_BCRYPT_BYTES]` — Exported numeric constant `72`.
- `[passwordUtils.js:isPasswordOverByteLimit]` — Exported function `(password) => boolean`.
- `[passwordUtils.js:validatePasswordPolicy]` — Exported function `(password) => boolean`.
- `[passwordUtils.js:generateTemporaryPassword]` — Exported function `(length = 12) => string`.
- `[rangePrevalidation.js:prevalidateRange]` — Exported function `(req, size) => { action, contentRange? }` pre-validating HTTP `Range` headers ahead of `res.sendFile()`.
- `[rangePrevalidation.js:buildContentDisposition]` — Exported function `(originalName, isDownload) => string` generating `inline` or RFC 5987 UTF-8 `attachment` headers.
- `[sanitizeUrlForLog.js:sanitizeUrlForLog]` — Default export helper `(rawUrl) => string` stripping query strings and redacting tokens in `/reset-password/:token` and `/verify-email/:token` paths.
- `[urlValidator.js:isHttpOrHttpsUrl]` — Exported helper `(value) => boolean` verifying `value` is a string parsing to an `http:` or `https:` URL.

## Invariants
- `[AppError.js:AppError]` — Sets `this.statusCode = statusCode`, `this.status` to `'fail'` when `String(statusCode).startsWith('4')` else `'error'`, and `this.isOperational = true`.
- `[catchAsync.js:catchAsync]` — Expects `fn(req, res, next)` to return a Promise/thenable supporting `.catch(next)` so rejections propagate to Express error middleware.
- `[csvExportUtils.js:neutralizeCsvFormula]`, `[csvExportUtils.js:escapeCsvCell]`, `[csvExportUtils.js:formatCsvRow]`, `[csvExportUtils.js:disambiguateAssessmentTitles]`, `[csvExportUtils.js:buildGradebookExportFilename]` — Neutralize leading formula triggers (`/^[\s]*[=+\-@\t\r]/`) on raw titles prior to `Quiz: `/`Assignment: ` prefixing and on all string cells, terminate rows with `\r\n`, track formatted assessment headers in a `Set` to avoid collisions with existing `(#N)` titles, strip `/`, `\`, and control characters (`[\x00-\x1f\x7f]`) with surrogate-safe `<= 136`-char stem truncation (`<= 150` chars with `-gradebook.csv`), and fall back to `"gradebook.csv"` (never `"-gradebook.csv"`) when the ASCII stem has no alphanumeric characters.
- `[logger.js:logger]` & `[logger.js:logFormat]` — Selects level `'info'` when `process.env.NODE_ENV === 'production'` else `'debug'`, attaches `defaultMeta: { service: 'lms-backend' }` (stripped in text Console transport, preserved in JSON mode), omits `error.log`/`combined.log` File transports when `process.env.LOG_TO_FILE === 'false'` (otherwise rotates with `maxsize: 10 * 1024 * 1024`, `maxFiles: 5`, `tailable: true` formatted as `YYYY-MM-DD HH:mm:ss [LEVEL]: message`), and emits ISO-8601 JSON without ANSI colors on the Console transport when `process.env.LOG_FORMAT === 'json'`.
- `[passwordUtils.js:MAX_BCRYPT_BYTES]` & `[passwordUtils.js:isPasswordOverByteLimit]` — Enforces bcrypt's 72-byte UTF-8 ceiling (`Buffer.byteLength(password, 'utf8') > 72`).
- `[passwordUtils.js:validatePasswordPolicy]` — Returns `true` iff `password` is a string of length `>= 8`, UTF-8 byte length `<= 72`, and contains uppercase (`/[A-Z]/`), lowercase (`/[a-z]/`), digit (`/\d/`), and special (`/[!@#$%^&*(),.?":{}|<>]/`) characters.
- `[passwordUtils.js:generateTemporaryPassword]` — Enforces `targetLength = Math.max(length, 10)`, guarantees at least one character from each required character class, and performs a Fisher-Yates shuffle with `crypto.randomInt`.
- `[rangePrevalidation.js:prevalidateRange]` & `[rangePrevalidation.js:buildContentDisposition]` — Normalizes `BYTES=` case, strips unknown RFC 9110 `token` range units for `200`, clamps oversized `BigInt` suffix lengths and end offsets to `size` bounds (`206`), rejects empty/multi-range/malformed/`bytes=-0`/`0`-byte ranges (`416`), and emits ASCII fallback + RFC 5987 UTF-8 filenames (`'()*!` encoded, CR/LF/NUL stripped).
- `[sanitizeUrlForLog.js:sanitizeUrlForLog]` — Coerces falsy inputs to `""`, strips everything from `?` onward, and replaces `/(?:reset-password|verify-email)/[^/?#]+` (case-insensitive) with `$1[REDACTED]`.

## Side Effects
- `[AppError.js:Error.captureStackTrace]` — Captures stack trace on the constructed `AppError` instance.
- `[catchAsync.js:catchAsync]` — Invokes `fn(req, res, next)` and passes any rejected promise error to `next`.
- `[logger.js:logger]` — Reads `process.env.NODE_ENV`, `process.env.LOG_TO_FILE`, and `process.env.LOG_FORMAT` at module load and configures `winston` File transports targeting `../../logs/error.log` (level `'error'`) and `../../logs/combined.log` (unless `LOG_TO_FILE === 'false'`) plus a Console transport (colorized text by default or ISO-8601 JSON when `LOG_FORMAT === 'json'`).
- `[passwordUtils.js:crypto.randomInt]` — Consumes cryptographic randomness via `crypto.randomInt` when generating temporary passwords.
- `[rangePrevalidation.js:prevalidateRange]` — Mutates `req.headers.range` in-place (deleting it for non-`bytes` units or rewriting normalized/clamped `bytes=...` ranges).

## Verification
- Run: `npm test` (from `backend/`)

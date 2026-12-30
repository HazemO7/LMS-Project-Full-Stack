# Backend

## Overview
Express 5 REST API and MongoDB (Mongoose 9) server package for the LMS platform (`app.js`), composing security middleware, rate-limited authentication, 4-tier RBAC governance, curriculum and enrollment management, auto-graded quizzes (`/api/quizzes`), assignments and grading (`/api/assignments`), instructor dashboard and pending grading queue (`/api/instructor`), paginated course gradebook and streaming UTF-8 BOM CSV export (`/api/courses/:id/gradebook*`), additive unified course progress (`/api/courses/:id/progress`), protected local media storage with private submission files and HTTP 206 Range streaming (`/api/files`), background media reaping, idempotent database seeding, and standalone CLI administration scripts.

## Interface
- `[app.js:module.exports]`: Exports the configured Express application instance (`app`).
- `[app.js:app.get("/api/health")]`, `[app.js:app.get("/api/health/ready")]`: Unauthenticated, un-rate-limited liveness (`200 { status: "ok", uptime }` / `503 { status: "shutting_down" }`) and DB readiness (`200 { status: "ready", db: "connected" }` / `503 { status: "shutting_down" }` during shutdown or `503 { status: "not_ready", db }`) probes registered before `globalErrorHandler`.
- `[app.js:parseTrustProxy]`, `[app.js:parseMongoMaxPoolSize]`, `[app.js:exitAfterFailedBootstrap]`, `[app.js:createGracefulShutdown]`, `[app.js:setShuttingDown]`: Parses `TRUST_PROXY` and `MONGO_MAX_POOL_SIZE` (default `20`), handles failed initial DB exit and graceful `SIGTERM`/`SIGINT` draining, and exposes `app.setShuttingDown(flag)` for shutdown/test control.
- `[app.js:courseRoutes]`, `[app.js:userRoutes]`, `[app.js:authRoutes]`, `[app.js:adminRoutes]`, `[app.js:fileRoutes]`, `[app.js:quizRoutes]`, `[app.js:assignmentRoutes]`, `[app.js:instructorRoutes]`, `[app.js:moduleRoutes]`, `[app.js:lessonRoutes]`: Mounts `/api/courses`, `/api/users`, `/api/auth`, `/api/admin`, `/api/files`, `/api/quizzes`, `/api/assignments`, `/api/instructor`, `/api/modules` (`./src/routes/moudleRoutes`), and `/api/lessons` routers.
- `[app.js:app.get("/api/my-courses")]`, `[app.js:app.post("/api/lessons/:id/complete")]`, `[app.js:app.get("/api/courses/:id/progress")]`: Mounts student-authorized endpoints guarded by `protect` and `authorize("student")`, delegating to `enrollmentController.getMyCourses`, `progressController.completeLesson`, and `progressController.getCourseProgress`.
- `[app.js:mediaReaperService]`: Starts the non-transactional background media reaper only when `DBconnected()` succeeds (`connected && mongoose.connection.readyState === 1`) and stops it on `SIGTERM`/`SIGINT` when `require.main === module`.
- `[app.js:parseTrustProxy]`, `[app.js:cors]`, `[app.js:port]`, `[app.js:DBconnected]`, `[.env.example]`: `app.js` reads `TRUST_PROXY`, `CLIENT_URL`, `NODE_ENV`, `PORT` (fallback `3000`), `MONGO_MAX_POOL_SIZE` (default `20`), and `DB_URL` / `MONGO_URI` (`DBconnected()` returns `true` on connection + seeding success and `false` on error); `.env.example` provides template defaults (`PORT=8000`, `DB_URL`, `JWT_SECRET`, `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `UPLOAD_ROOT=/usr/src/app/uploads`, `STORAGE_DRIVER=local`, `TRUST_PROXY=1`, `COOKIE_SECURE=false`, plus commented optional S3 vars, `MONGO_MAX_POOL_SIZE`, `LOG_TO_FILE`, `LOG_FORMAT`, SMTP vars, and `GOOGLE_CLIENT_ID`).
- `[package.json:scripts]`, `[package.json:jest]`: Defines npm scripts `start` (`node app.js`), `dev` (`nodemon app.js`), `test` (`jest --runInBand --forceExit`), and `test:coverage` (`jest --runInBand --forceExit --coverage`), with Jest `collectCoverageFrom: ["app.js", "src/**/*.js", "!src/tests/**"]` and `coverageReporters: ["text", "lcov", "clover"]`.
- `[Dockerfile]`: Two-stage build on `node:22-alpine` (`deps` runs `npm ci --omit=dev`; runtime runs `apk upgrade --no-cache` and removes `npm`/`npx`/`corepack`/`yarn` for Trivy `CRITICAL`/`HIGH` gates), creates non-root `node`-owned `/usr/src/app/logs`, `/usr/src/app/uploads/tmp`, and `/usr/src/app/uploads/files`, sets `ENV UPLOAD_ROOT=/usr/src/app/uploads`, switches to `USER node`, declares `EXPOSE 8000`, and runs `CMD ["node", "app.js"]`.
- [scripts](./scripts/README.md): Standalone administrative CLI utility (`createAdmin.js`) to idempotently bootstrap or promote the initial `super_admin` user.
- [src](./src/README.md): Intermediate Blueprint covering `controllers`, `middleware`, `models`, `routes`, `seed`, `services`, `utils`, `validators`, and `tests`.

## Invariants
- `[app.js:parseTrustProxy]`, `[app.js:app.set]`: Sets Express `"trust proxy"` from `process.env.TRUST_PROXY` via `[app.js:parseTrustProxy]` before request middleware without producing `NaN`.
- `[app.js:assignId]`, `[app.js:requestLogger]`: Request ID assignment and HTTP request logging are registered before security, body parsing, and route handlers.
- `[app.js:helmet]`, `[app.js:app.disable]`: Helmet runs with `{ crossOriginResourcePolicy: false }` and the `x-powered-by` header is disabled.
- `[app.js:cors]`: CORS permits `[process.env.CLIENT_URL]` in production, adding `"http://localhost"` and `"http://localhost:5173"` only when `process.env.NODE_ENV !== "production"` (non-falsy entries), with `credentials: true` and `exposedHeaders: ["Content-Disposition"]`.
- `[app.js:cookieParser]`, `[app.js:express.json]`: Cookie parsing (`cookieParser()`) and JSON body parsing (`express.json()`) run before all route handlers.
- `[app.js:protect]`, `[app.js:authorize]`: Direct student routes (`/api/my-courses`, `/api/lessons/:id/complete`, `/api/courses/:id/progress`) enforce JWT authentication and `authorize("student")`.
- `[app.js:globalErrorHandler]`: Global error-handling middleware is mounted last after all routes.
- `[app.js:DBconnected]`: Requires `process.env.DB_URL || process.env.MONGO_URI` to be truthy, otherwise throws `Error("DB_URL is not configured")` internally before logging.
- `[app.js:require.main]`: Database connection, `seedAll()`, `mediaReaperService.startMediaReaper()` (only if `DBconnected()` returns `true` and `mongoose.connection.readyState === 1`), and `app.listen()` run only when `app.js` is executed directly (`require.main === module`).

## Side Effects
- `[app.js:dotenv.config]`: Loads environment variables from `.env` into `process.env` before importing `logger` and `requestLogger`.
- `[app.js:progressRoutes]`: Requires `./src/routes/progressRoutes` at module load time (stored in `progressRoutes` without mounting via `app.use`).
- `[app.js:logger.info]`: Logs `"Registered routes successfully"` at module load time.
- `[app.js:DBconnected]`, `[app.js:seedAll]`: When run directly, connects to MongoDB via `mongoose.connect(dbUrl, { maxPoolSize })` (default `20`) and runs `seedAll()`, logging connection status or errors via `logger`; initial connection failure logs an error and exits with code `1` so orchestrators catch broken DB deployments.
- `[app.js:mediaReaperService]`: When `require.main === module` and `DBconnected()` resolves `true` (`connected && mongoose.connection.readyState === 1`), calls `mediaReaperService.startMediaReaper()` (`15m` `.unref()` interval); registers re-entrancy-guarded async `SIGTERM`/`SIGINT` shutdown handlers that mark `isShuttingDown = true`, stop the reaper, wait `5s` for load-balancer drain propagation, await `server.close()` (closing idle keep-alive sockets), close Mongoose (`forceExit` timer at `40s`), and exit.
- `[app.js:app.listen]`: When `require.main === module`, immediately binds an HTTP server on `port` with `keepAliveTimeout = 70000` and `headersTimeout = 71000` (`> 65s` ALB idle timeout) without awaiting `DBconnected()` and logs the listening port via `logger.info`.

## Verification
- Run: `npm test` (inside `backend/`, executes `jest --runInBand --forceExit`)
- Run: `npm run test:coverage` (inside `backend/`, executes `jest --runInBand --forceExit --coverage`)

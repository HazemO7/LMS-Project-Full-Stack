/**
 * @file Express application entrypoint, middleware pipeline, route mounting, and DB bootstrap.
 * Exports the configured `app` for tests; starts listening and the media reaper only when executed directly.
 */
const express = require("express")
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");

require("dotenv").config();

const app = express();
const mongoose = require("mongoose");
const logger = require("./src/utils/logger");
const { assignId, requestLogger } = require("./src/middleware/requestLogger");

const DEFAULT_MONGO_MAX_POOL_SIZE = 20;
const SERVER_KEEP_ALIVE_TIMEOUT_MS = 70000;
const SERVER_HEADERS_TIMEOUT_MS = 71000;
const SHUTDOWN_DRAIN_DELAY_MS = 5000;
const SHUTDOWN_FORCE_EXIT_MS = 40000;
const MONGO_READY_STATES = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
};

let isShuttingDown = false;

const parseMongoMaxPoolSize = (rawValue) => {
    const parsed = Number(rawValue);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_MONGO_MAX_POOL_SIZE;
};

// Fail-closed allowlist for TRUST_PROXY parsing (booleans, positive hop counts, or Express IP presets).
const TRUST_PROXY_LITERALS = {
    false: false,
    "0": false,
    true: true,
};

const TRUST_PROXY_PRESETS = new Set(["loopback", "linklocal", "uniquelocal"]);

const isTrustProxyPresetList = (value) =>
    value.split(",").every((part) => TRUST_PROXY_PRESETS.has(part.trim()));

const parseTrustProxyValue = (normalized) => {
    if (Object.hasOwn(TRUST_PROXY_LITERALS, normalized)) {
        return TRUST_PROXY_LITERALS[normalized];
    }
    if (/^[1-9]\d*$/.test(normalized)) return Number(normalized);
    return isTrustProxyPresetList(normalized) ? normalized : false;
};

/**
 * Parses `TRUST_PROXY` env values into a safe Express `trust proxy` setting.
 * Accepts boolean literals (`"false"`, `"0"`, `"true"`), positive integer hop counts,
 * or comma-separated presets (`loopback`, `linklocal`, `uniquelocal`); invalid values fail closed to `false`.
 *
 * @param {string|boolean|number|undefined|null} rawValue - Raw `TRUST_PROXY` environment value.
 * @returns {boolean|number|string} Normalized value for `app.set("trust proxy", ...)`.
 */
const parseTrustProxy = (rawValue) => {
    const normalized = String(rawValue ?? "").trim().toLowerCase();
    return normalized ? parseTrustProxyValue(normalized) : false;
};

app.set("trust proxy", parseTrustProxy(process.env.TRUST_PROXY));

app.use(assignId);
app.use(requestLogger);

// Disable CORP so proxied/cross-origin API media responses can be rendered by allowed frontends.
app.use(helmet({
    crossOriginResourcePolicy: false
}));

app.disable("x-powered-by");

const allowedOrigins = [
  process.env.CLIENT_URL,
  ...(process.env.NODE_ENV !== "production"
    ? ["http://localhost", "http://localhost:5173"]
    : []),
].filter(Boolean);

// Expose Content-Disposition so browser clients can read RFC 5987 download/CSV filenames.
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    exposedHeaders: ["Content-Disposition"]
  })
);

app.use(cookieParser());
app.use(express.json());

const port = process.env.PORT || 3000;

// Route imports (moudleRoutes.js and authRouters.js retain legacy filenames).
// progressRoutes is imported for legacy reference only and is intentionally not mounted below.
const courseRoutes = require("./src/routes/courseRoutes");
const moduleRoutes = require("./src/routes/moudleRoutes");
const lessonRoutes = require("./src/routes/lessonRoutes");
const progressRoutes = require("./src/routes/progressRoutes");
const authRoutes = require("./src/routes/authRouters");
const userRoutes = require("./src/routes/userRoutes");
const adminRoutes = require("./src/routes/adminRoutes");
const fileRoutes = require("./src/routes/fileRoutes");
const quizRoutes = require("./src/routes/quizRoutes");
const assignmentRoutes = require("./src/routes/assignmentRoutes");
const instructorRoutes = require("./src/routes/instructorRoutes");
const mediaReaperService = require("./src/services/mediaReaperService");

// import error middleware
const globalErrorHandler = require("./src/middleware/errorMiddleware");

// Liveness and readiness probes (exempt from auth and rate limiting).
app.get("/api/health", (_req, res) => {
    if (isShuttingDown) {
        return res.status(503).json({ status: "shutting_down" });
    }
    return res.status(200).json({ status: "ok", uptime: process.uptime() });
});

app.get("/api/health/ready", (_req, res) => {
    if (isShuttingDown) {
        return res.status(503).json({ status: "shutting_down" });
    }
    const state = mongoose.connection.readyState;
    if (state === 1) {
        return res.status(200).json({ status: "ready", db: "connected" });
    }
    return res.status(503).json({ status: "not_ready", db: MONGO_READY_STATES[state] || "unknown" });
});

// use routes
app.use("/api/courses", courseRoutes);
app.use("/api/users", userRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/files", fileRoutes);
app.use("/api/quizzes", quizRoutes);
app.use("/api/assignments", assignmentRoutes);
app.use("/api/instructor", instructorRoutes);

app.use("/api/modules", moduleRoutes);
app.use("/api/lessons", lessonRoutes);

const enrollmentController = require("./src/controllers/enrollmentController");
const progressController = require("./src/controllers/progressController");
const { protect, authorize } = require("./src/middleware/authmiddleware");

// Active student enrollment and unified progress endpoints (replaces unmounted progressRoutes).
app.get("/api/my-courses", protect, authorize("student"), enrollmentController.getMyCourses);
app.post("/api/lessons/:id/complete", protect, authorize("student"), progressController.completeLesson);
app.get("/api/courses/:id/progress", protect, authorize("student"), progressController.getCourseProgress);

logger.info("Registered routes successfully");

const seedAll = require("./src/seed/index");

/**
 * Connects to MongoDB (`DB_URL`, falling back to `MONGO_URI`) and runs startup seeders.
 * Logs errors and returns `false` instead of throwing so the caller can gate background jobs.
 *
 * @returns {Promise<boolean>} `true` when connection and seeding succeed, otherwise `false`.
 */
async function DBconnected() {
    try {
        const dbUrl = process.env.DB_URL || process.env.MONGO_URI;
        if (!dbUrl) {
            throw new Error("DB_URL is not configured");
        }

        await mongoose.connect(dbUrl, {
            maxPoolSize: parseMongoMaxPoolSize(process.env.MONGO_MAX_POOL_SIZE),
        });
        logger.info("Data Base Connected");
        await seedAll(); // run the seed orchestrator
        return true;
    } catch (error) {
        logger.error("error in connction Data Base: " + error.message, { stack: error.stack });
        return false;
    }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const closeHttpServer = (server) =>
    new Promise((resolve) => {
        server.close(() => resolve());
        server.closeIdleConnections?.();
    });

const exitAfterFailedBootstrap = (server) => {
    logger.error("Initial database connection failed; exiting process");
    const forceTimer = setTimeout(() => process.exit(1), SHUTDOWN_DRAIN_DELAY_MS);
    forceTimer.unref?.();
    server.close(() => {
        clearTimeout(forceTimer);
        process.exit(1);
    });
    server.closeIdleConnections?.();
};

const createGracefulShutdown = (server) => {
    let shutdownStarted = false;
    return async () => {
        if (shutdownStarted) return;
        shutdownStarted = true;
        isShuttingDown = true;
        mediaReaperService.stopMediaReaper();

        const forceTimer = setTimeout(() => {
            logger.error("Graceful shutdown timed out; forcing exit");
            process.exit(1);
        }, SHUTDOWN_FORCE_EXIT_MS);
        forceTimer.unref?.();

        let exitCode = 0;
        try {
            await delay(SHUTDOWN_DRAIN_DELAY_MS);
            await closeHttpServer(server);
            await mongoose.connection.close(false);
        } catch (error) {
            exitCode = 1;
            logger.error("Error during graceful shutdown", { error: error?.message });
        } finally {
            clearTimeout(forceTimer);
            process.exit(exitCode);
        }
    };
};

// Register Error Middleware as the last middleware
app.use(globalErrorHandler);

// Start DB, HTTP server, and background media reaper only when run as the main process.
if (require.main === module) {
    const server = app.listen(port, () => {
        logger.info(`server is listning on port ${port}`);
    });
    server.keepAliveTimeout = SERVER_KEEP_ALIVE_TIMEOUT_MS;
    server.headersTimeout = SERVER_HEADERS_TIMEOUT_MS;

    DBconnected().then((connected) => {
        if (connected && mongoose.connection.readyState === 1) {
            mediaReaperService.startMediaReaper();
            return;
        }
        exitAfterFailedBootstrap(server);
    });

    // Stop periodic reaper sweeps, propagate draining state, and drain connections before exit.
    const shutdown = createGracefulShutdown(server);
    process.once("SIGTERM", shutdown);
    process.once("SIGINT", shutdown);
}

app.parseTrustProxy = parseTrustProxy;
app.parseMongoMaxPoolSize = parseMongoMaxPoolSize;
app.exitAfterFailedBootstrap = exitAfterFailedBootstrap;
app.createGracefulShutdown = createGracefulShutdown;
app.setShuttingDown = (flag) => {
    isShuttingDown = Boolean(flag);
};

module.exports = app;

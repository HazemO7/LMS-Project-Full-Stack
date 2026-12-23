process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key";

const request = require("supertest");
const mongoose = require("mongoose");
const app = require("../../app");
const logger = require("../utils/logger");
const mediaReaperService = require("../services/mediaReaperService");

const originalReadyStateDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");

const mockReadyState = (value) => {
    Object.defineProperty(mongoose.connection, "readyState", {
        configurable: true,
        get: () => value,
    });
};

const restoreReadyState = () => {
    if (originalReadyStateDescriptor) {
        Object.defineProperty(mongoose.connection, "readyState", originalReadyStateDescriptor);
        return;
    }
    delete mongoose.connection.readyState;
};

describe("Health and Readiness Probes", () => {
    afterEach(() => {
        app.setShuttingDown(false);
        restoreReadyState();
    });

    it("returns 200 ok with uptime from GET /api/health during normal operation", async () => {
        const res = await request(app).get("/api/health");
        expect(res.statusCode).toBe(200);
        expect(res.body.status).toBe("ok");
        expect(typeof res.body.uptime).toBe("number");
    });

    it("returns 503 shutting_down from GET /api/health once shutdown begins", async () => {
        app.setShuttingDown(true);
        const res = await request(app).get("/api/health");
        expect(res.statusCode).toBe(503);
        expect(res.body).toEqual({ status: "shutting_down" });
    });

    it("returns 200 ready when MongoDB readyState is connected (1)", async () => {
        mockReadyState(1);
        const res = await request(app).get("/api/health/ready");
        expect(res.statusCode).toBe(200);
        expect(res.body).toEqual({ status: "ready", db: "connected" });
    });

    it("returns 503 shutting_down from GET /api/health/ready during shutdown even if DB is connected", async () => {
        mockReadyState(1);
        app.setShuttingDown(true);
        const res = await request(app).get("/api/health/ready");
        expect(res.statusCode).toBe(503);
        expect(res.body).toEqual({ status: "shutting_down" });
    });

    it.each([
        [0, "disconnected"],
        [2, "connecting"],
        [3, "disconnecting"],
        [99, "unknown"],
    ])("returns 503 not_ready when MongoDB readyState is %i (%s)", async (state, label) => {
        mockReadyState(state);
        const res = await request(app).get("/api/health/ready");
        expect(res.statusCode).toBe(503);
        expect(res.body).toEqual({ status: "not_ready", db: label });
    });
});

describe("Bootstrap & Graceful Shutdown Helpers", () => {
    let exitSpy;
    let stopReaperSpy;
    let closeDbSpy;
    let errSpy;

    beforeEach(() => {
        jest.useFakeTimers();
        exitSpy = jest.spyOn(process, "exit").mockImplementation(() => {});
        stopReaperSpy = jest.spyOn(mediaReaperService, "stopMediaReaper").mockImplementation(() => {});
        closeDbSpy = jest.spyOn(mongoose.connection, "close").mockResolvedValue();
        errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        app.setShuttingDown(false);
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it("parses MONGO_MAX_POOL_SIZE strictly and defaults invalid values to 20", () => {
        expect(app.parseMongoMaxPoolSize("35")).toBe(35);
        expect(app.parseMongoMaxPoolSize(10)).toBe(10);
        expect(app.parseMongoMaxPoolSize(undefined)).toBe(20);
        expect(app.parseMongoMaxPoolSize("0")).toBe(20);
        expect(app.parseMongoMaxPoolSize("-5")).toBe(20);
        expect(app.parseMongoMaxPoolSize("12.5")).toBe(20);
        expect(app.parseMongoMaxPoolSize("abc")).toBe(20);
    });

    it("exits with code 1 after failed DB bootstrap when server closes or timer fires", () => {
        const server = {
            close: jest.fn((cb) => cb()),
            closeIdleConnections: jest.fn(),
        };
        app.exitAfterFailedBootstrap(server);
        expect(server.close).toHaveBeenCalledTimes(1);
        expect(server.closeIdleConnections).toHaveBeenCalledTimes(1);
        expect(exitSpy).toHaveBeenCalledWith(1);

        exitSpy.mockClear();
        const stalledServer = { close: jest.fn(), closeIdleConnections: jest.fn() };
        app.exitAfterFailedBootstrap(stalledServer);
        jest.advanceTimersByTime(5000);
        expect(exitSpy).toHaveBeenCalledWith(1);
    });

    it("drains gracefully, ignores duplicate signals, and closes server and MongoDB", async () => {
        const server = {
            close: jest.fn((cb) => cb()),
            closeIdleConnections: jest.fn(),
        };
        const shutdown = app.createGracefulShutdown(server);
        const first = shutdown();
        const duplicate = shutdown();
        await jest.advanceTimersByTimeAsync(5000);
        await Promise.all([first, duplicate]);

        expect(stopReaperSpy).toHaveBeenCalledTimes(1);
        expect(server.close).toHaveBeenCalledTimes(1);
        expect(server.closeIdleConnections).toHaveBeenCalledTimes(1);
        expect(closeDbSpy).toHaveBeenCalledWith(false);
        expect(exitSpy).toHaveBeenCalledWith(0);
    });

    it("logs shutdown errors with exit code 1 and triggers force-exit timer at 40s", async () => {
        const failingServer = {
            close: jest.fn((cb) => cb()),
            closeIdleConnections: jest.fn(),
        };
        closeDbSpy.mockRejectedValueOnce(new Error("close failed"));
        const p1 = app.createGracefulShutdown(failingServer)();
        await jest.advanceTimersByTimeAsync(5000);
        await p1;
        expect(errSpy).toHaveBeenCalledWith("Error during graceful shutdown", { error: "close failed" });
        expect(exitSpy).toHaveBeenCalledWith(1);

        exitSpy.mockClear();
        const hungServer = { close: jest.fn(), closeIdleConnections: jest.fn() };
        app.createGracefulShutdown(hungServer)();
        await jest.advanceTimersByTimeAsync(40000);
        expect(errSpy).toHaveBeenCalledWith("Graceful shutdown timed out; forcing exit");
        expect(exitSpy).toHaveBeenCalledWith(1);
    });
});

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key";

const request = require("supertest");
const mongoose = require("mongoose");
const app = require("../../app");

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

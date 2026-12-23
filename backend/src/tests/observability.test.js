process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key";

const request = require("supertest");
const app = require("../../app");
const logger = require("../utils/logger");

const loadIsolatedLogger = (envOverrides) => {
    Object.assign(process.env, envOverrides);
    let isolatedLogger;
    jest.isolateModules(() => {
        isolatedLogger = require("../utils/logger");
    });
    return isolatedLogger;
};

describe("Cloud Observability: Request Logger & Winston Format", () => {
    const prevLogToFile = process.env.LOG_TO_FILE;
    const prevLogFormat = process.env.LOG_FORMAT;

    afterEach(() => {
        if (prevLogToFile === undefined) delete process.env.LOG_TO_FILE;
        else process.env.LOG_TO_FILE = prevLogToFile;

        if (prevLogFormat === undefined) delete process.env.LOG_FORMAT;
        else process.env.LOG_FORMAT = prevLogFormat;
    });

    it("skips /favicon.ico and health probe routes (including query strings) while logging other paths", async () => {
        const infoSpy = jest.spyOn(logger, "info").mockImplementation(() => {});
        try {
            await request(app).get("/favicon.ico");
            await request(app).get("/api/health");
            await request(app).get("/api/health?probe=1");
            await request(app).get("/api/health/ready");
            await request(app).get("/api/health/ready?check=1");
            await request(app).get("/api/nonexistent-observability-check");

            const httpLogs = infoSpy.mock.calls
                .filter(([, meta]) => meta?.type === "http_request")
                .map(([msg]) => msg);
            expect(httpLogs.some((msg) => msg.includes("/favicon.ico"))).toBe(false);
            expect(httpLogs.some((msg) => msg.includes("/api/health"))).toBe(false);
            expect(httpLogs.some((msg) => msg.includes("/api/nonexistent-observability-check"))).toBe(true);
        } finally {
            infoSpy.mockRestore();
        }
    });

    it("omits both File transports when LOG_TO_FILE=false while retaining Console", () => {
        const isolated = loadIsolatedLogger({ LOG_TO_FILE: "false" });
        const fileTransports = isolated.transports.filter((t) => t.name === "file");
        const consoleTransports = isolated.transports.filter((t) => t.name === "console");

        expect(fileTransports).toHaveLength(0);
        expect(consoleTransports).toHaveLength(1);
    });

    it("keeps both default File transports when LOG_TO_FILE is unset", () => {
        delete process.env.LOG_TO_FILE;
        let isolated;
        jest.isolateModules(() => {
            isolated = require("../utils/logger");
        });
        const fileTransports = isolated.transports.filter((t) => t.name === "file");
        expect(fileTransports.map((t) => t.filename).sort()).toEqual(["combined.log", "error.log"]);
    });

    it("emits ISO-8601 JSON with service metadata and zero ANSI codes when LOG_FORMAT=json", () => {
        const isolated = loadIsolatedLogger({ LOG_TO_FILE: "false", LOG_FORMAT: "json" });
        expect(isolated.defaultMeta).toEqual({ service: "lms-backend" });

        const consoleTransport = isolated.transports.find((t) => t.name === "console");
        const formatted = consoleTransport.format.transform({
            level: "info",
            message: "health check test",
            service: isolated.defaultMeta.service,
            requestId: "req-json-1",
        });
        const rawLine = formatted[Symbol.for("message")];
        expect(rawLine).not.toMatch(/\x1b\[/);

        const parsed = JSON.parse(rawLine);
        expect(parsed).toMatchObject({
            level: "info",
            message: "health check test",
            service: "lms-backend",
            requestId: "req-json-1",
        });
        expect(parsed.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });
});

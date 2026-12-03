process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key";

const request = require("supertest");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { createHash } = require("node:crypto");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const app = require("../../app");
const User = require("../models/User");
const GovernanceLock = require("../models/GovernanceLock");
const logger = require("../utils/logger");
const globalErrorHandler = require("../middleware/errorMiddleware");
const { authorize } = require("../middleware/authmiddleware");
const { buildMediaCookieOptions } = require("../services/authService");
const {
    afterTransactionCommit,
    acquireLeaseLock,
    releaseLeaseLock,
    runOptionalTransaction,
    withSuperAdminLock,
} = require("../services/governanceLockService");

let mongoServer;

const createUserWithToken = async (overrides = {}) => {
    const password = overrides.plainPassword || "Password123!";
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
        name: overrides.name || "Phase2a User",
        email: overrides.email || `user-${Date.now()}-${Math.random()}@example.com`,
        password: hashedPassword,
        role: overrides.role || "student",
        isActive: overrides.isActive ?? true,
        tokenVersion: overrides.tokenVersion ?? 0,
    });
    const token = jwt.sign(
        { id: user._id, role: user.role, tokenVersion: user.tokenVersion ?? 0 },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
    );
    return { user, token, password };
};

const findClearedMediaCookie = (res) => {
    const cookies = res.headers["set-cookie"] || [];
    return cookies.find((header) => header.startsWith("lms_media="));
};

const assertClearedMediaCookie = (res) => {
    const cookieHeader = findClearedMediaCookie(res);
    expect(cookieHeader).toBeDefined();
    expect(cookieHeader).toMatch(/lms_media=;/);
    expect(cookieHeader).toMatch(/Path=\/api\/files/i);
    expect(cookieHeader).toMatch(/HttpOnly/i);
    expect(cookieHeader).toMatch(/SameSite=Lax/i);
    expect(cookieHeader).toMatch(/Expires=Thu, 01 Jan 1970/i);
};

const createMockResponse = (headersSent = false) => {
    const res = {
        headersSent,
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
    return res;
};

beforeAll(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
});

beforeEach(async () => {
    await Promise.all([
        User.deleteMany({}),
        GovernanceLock.deleteMany({}),
    ]);
});

describe("PR #2a: Governance Lock & Post-Commit Transactions", () => {
    it("awaits async afterTransactionCommit callbacks on commit inside withSuperAdminLock", async () => {
        const events = [];
        await withSuperAdminLock(async () => {
            afterTransactionCommit(async () => {
                await new Promise((resolve) => setTimeout(resolve, 25));
                events.push("committed-async");
            });
            events.push("inside-tx");
        });

        expect(events).toEqual(["inside-tx", "committed-async"]);
    });

    it("skips afterTransactionCommit callbacks when withSuperAdminLock rolls back", async () => {
        const callback = jest.fn();
        await expect(
            withSuperAdminLock(async () => {
                afterTransactionCommit(callback);
                throw new Error("forced rollback");
            })
        ).rejects.toThrow("forced rollback");

        expect(callback).not.toHaveBeenCalled();
    });

    it("catches rejected async afterTransactionCommit callbacks without failing commit", async () => {
        const errorSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        try {
            const result = await withSuperAdminLock(async () => {
                afterTransactionCommit(async () => {
                    throw new Error("post-commit async boom");
                });
                return "ok";
            });

            expect(result).toBe("ok");
            expect(errorSpy).toHaveBeenCalledWith(
                "Post-commit callback failed",
                expect.objectContaining({ error: "post-commit async boom" })
            );
        } finally {
            errorSpy.mockRestore();
        }
    });

    it("initializes postCommitStorage and awaits async callbacks in runOptionalTransaction", async () => {
        const events = [];
        await runOptionalTransaction(async () => {
            afterTransactionCommit(async () => {
                await new Promise((resolve) => setTimeout(resolve, 20));
                events.push("optional-committed");
            });
            events.push("optional-tx");
        });

        expect(events).toEqual(["optional-tx", "optional-committed"]);
    });

    it("skips afterTransactionCommit callbacks when runOptionalTransaction rolls back", async () => {
        const callback = jest.fn();
        await expect(
            runOptionalTransaction(async () => {
                afterTransactionCommit(callback);
                throw new Error("optional rollback");
            })
        ).rejects.toThrow("optional rollback");

        expect(callback).not.toHaveBeenCalled();
    });

    it("coordinates non-transactional lease locks via acquireLeaseLock and releaseLeaseLock", async () => {
        expect(await acquireLeaseLock("media_reaper", "owner-1", 5000)).toBe(true);
        expect(await acquireLeaseLock("media_reaper", "owner-2", 5000)).toBe(false);

        await releaseLeaseLock("media_reaper", "wrong-owner");
        expect(await acquireLeaseLock("media_reaper", "owner-2", 5000)).toBe(false);

        await releaseLeaseLock("media_reaper", "owner-1");
        expect(await acquireLeaseLock("media_reaper", "owner-2", 5000)).toBe(true);
    });

    it("forwards session to runOptionalTransaction callbacks so native writes roll back on abort", async () => {
        await expect(
            runOptionalTransaction(async (session) => {
                expect(session).toBeDefined();
                await User.collection.insertOne(
                    { name: "Native Abort", email: "native-abort@example.com", password: "hash" },
                    { session }
                );
                throw new Error("abort native write");
            })
        ).rejects.toThrow("abort native write");

        expect(await User.findOne({ email: "native-abort@example.com" })).toBeNull();
    });

    it("excludes acquireLeaseLock and releaseLeaseLock from ambient transactions", async () => {
        expect(await acquireLeaseLock("media_reaper", "owner-1", 5000)).toBe(true);

        await expect(
            runOptionalTransaction(async () => {
                await releaseLeaseLock("media_reaper", "owner-1");
                throw new Error("abort after lease release");
            })
        ).rejects.toThrow("abort after lease release");

        expect(await acquireLeaseLock("media_reaper", "owner-2", 5000)).toBe(true);
    });

    it("falls back to standalone post-commit execution when runOptionalTransaction hits standalone error", async () => {
        const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});
        const txSpy = jest.spyOn(mongoose.connection, "transaction").mockRejectedValueOnce(
            new Error("Transaction numbers are only allowed on a replica set member or mongos")
        );
        const events = [];
        try {
            await runOptionalTransaction(async () => {
                afterTransactionCommit(async () => {
                    await new Promise((resolve) => setTimeout(resolve, 10));
                    events.push("standalone-error-committed");
                });
                events.push("standalone-error-body");
            });
            expect(events).toEqual(["standalone-error-body", "standalone-error-committed"]);
        } finally {
            txSpy.mockRestore();
            warnSpy.mockRestore();
        }
    });

    it("falls back to standalone post-commit execution when topology is Standalone", async () => {
        const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});
        const clientSpy = jest.spyOn(mongoose.connection, "getClient").mockReturnValueOnce({
            topology: {
                description: {
                    type: "Single",
                    servers: new Map([["local", { type: "Standalone" }]]),
                },
            },
        });
        const events = [];
        try {
            await runOptionalTransaction(async () => {
                afterTransactionCommit(async () => {
                    events.push("standalone-topo-committed");
                });
                events.push("standalone-topo-body");
            });
            expect(events).toEqual(["standalone-topo-body", "standalone-topo-committed"]);
        } finally {
            clientSpy.mockRestore();
            warnSpy.mockRestore();
        }
    });
});

describe("PR #2a: Soft Logout, Media Cookie Clearing & Purpose Isolation", () => {
    it("increments tokenVersion, clears lms_media cookie, and invalidates old Bearer token on valid logout", async () => {
        const { user, token } = await createUserWithToken({ email: "valid-logout@example.com" });

        const logoutRes = await request(app)
            .post("/api/auth/logout")
            .set("Authorization", `Bearer ${token}`);

        expect(logoutRes.statusCode).toBe(200);
        expect(logoutRes.body).toEqual({ msg: "Success Logout" });
        assertClearedMediaCookie(logoutRes);

        const refreshed = await User.findById(user._id);
        expect(refreshed.tokenVersion).toBe(1);

        const meRes = await request(app)
            .get("/api/users/me")
            .set("Authorization", `Bearer ${token}`);
        expect(meRes.statusCode).toBe(401);
    });

    it("handles legacy User documents with unset tokenVersion on soft logout", async () => {
        const { user } = await createUserWithToken({ email: "legacy-logout@example.com" });
        await User.collection.updateOne({ _id: user._id }, { $unset: { tokenVersion: "" } });
        const legacyToken = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
            expiresIn: "1d",
        });

        const res = await request(app)
            .post("/api/auth/logout")
            .set("Authorization", `Bearer ${legacyToken}`);

        expect(res.statusCode).toBe(200);
        assertClearedMediaCookie(res);
        expect((await User.findById(user._id)).tokenVersion).toBe(1);

        const meRes = await request(app)
            .get("/api/users/me")
            .set("Authorization", `Bearer ${legacyToken}`);
        expect(meRes.statusCode).toBe(401);
    });

    it("rejects media-purpose tokens on protect and ignores them during soft logout", async () => {
        const { user } = await createUserWithToken({ email: "media-purpose@example.com" });
        const mediaToken = jwt.sign(
            { id: user._id, userId: String(user._id), role: user.role, purpose: "media" },
            process.env.JWT_SECRET,
            { expiresIn: "5m" }
        );

        const meRes = await request(app)
            .get("/api/users/me")
            .set("Authorization", `Bearer ${mediaToken}`);
        expect(meRes.statusCode).toBe(401);

        const logoutRes = await request(app)
            .post("/api/auth/logout")
            .set("Authorization", `Bearer ${mediaToken}`);
        expect(logoutRes.statusCode).toBe(200);
        assertClearedMediaCookie(logoutRes);
        expect((await User.findById(user._id)).tokenVersion).toBe(0);
    });

    it("returns 200 with cleared lms_media and unchanged DB for expired, stale, suspended, or missing tokens", async () => {
        const { user } = await createUserWithToken({
            email: "stale-logout@example.com",
            tokenVersion: 2,
        });
        const suspended = await createUserWithToken({
            email: "suspended-logout@example.com",
            isActive: false,
        });
        const expiredToken = jwt.sign(
            { id: user._id, role: user.role, tokenVersion: 2 },
            process.env.JWT_SECRET,
            { expiresIn: -10 }
        );
        const staleToken = jwt.sign(
            { id: user._id, role: user.role, tokenVersion: 1 },
            process.env.JWT_SECRET,
            { expiresIn: "1d" }
        );

        for (const authHeader of [
            null,
            `Bearer ${expiredToken}`,
            `Bearer ${staleToken}`,
            `Bearer ${suspended.token}`,
        ]) {
            const reqBuilder = request(app).post("/api/auth/logout");
            if (authHeader) reqBuilder.set("Authorization", authHeader);
            const res = await reqBuilder;
            expect(res.statusCode).toBe(200);
            expect(res.body).toEqual({ msg: "Success Logout" });
            assertClearedMediaCookie(res);
        }

        expect((await User.findById(user._id)).tokenVersion).toBe(2);
        expect((await User.findById(suspended.user._id)).tokenVersion).toBe(0);
    });

    it("returns 200 with cleared lms_media when Bearer token id triggers a DB CastError on logout", async () => {
        const castErrorToken = jwt.sign(
            { id: "not-a-valid-objectid", role: "student", tokenVersion: 0 },
            process.env.JWT_SECRET,
            { expiresIn: "1d" }
        );

        const res = await request(app)
            .post("/api/auth/logout")
            .set("Authorization", `Bearer ${castErrorToken}`);

        expect(res.statusCode).toBe(200);
        expect(res.body).toEqual({ msg: "Success Logout" });
        assertClearedMediaCookie(res);
    });

    it("clears lms_media cookie on change-password and reset-password", async () => {
        const { user, token, password } = await createUserWithToken({
            email: "rotate-cookie@example.com",
        });

        const changeRes = await request(app)
            .put("/api/auth/change-password")
            .set("Authorization", `Bearer ${token}`)
            .send({ currentPassword: password, newPassword: "NewPassword123!" });

        expect(changeRes.statusCode).toBe(200);
        assertClearedMediaCookie(changeRes);
        expect((await User.findById(user._id)).tokenVersion).toBe(1);

        const plainResetToken = "b".repeat(64);
        await User.updateOne(
            { _id: user._id },
            {
                $set: {
                    resetPasswordToken: createHash("sha256").update(plainResetToken).digest("hex"),
                    resetPasswordExpire: new Date(Date.now() + 60_000),
                },
            }
        );

        const resetRes = await request(app)
            .put(`/api/auth/reset-password/${plainResetToken}`)
            .send({ password: "AnotherPassword123!" });

        expect(resetRes.statusCode).toBe(200);
        assertClearedMediaCookie(resetRes);
        expect((await User.findById(user._id)).tokenVersion).toBe(2);
    });

    it("computes buildMediaCookieOptions secure flag from COOKIE_SECURE or production HTTPS", () => {
        const prevSecure = process.env.COOKIE_SECURE;
        const prevEnv = process.env.NODE_ENV;
        try {
            process.env.COOKIE_SECURE = "false";
            process.env.NODE_ENV = "test";
            expect(buildMediaCookieOptions({ secure: false })).toEqual({
                httpOnly: true,
                sameSite: "lax",
                path: "/api/files",
                secure: false,
            });

            process.env.COOKIE_SECURE = "true";
            expect(buildMediaCookieOptions({ secure: false }).secure).toBe(true);

            process.env.COOKIE_SECURE = "false";
            process.env.NODE_ENV = "production";
            expect(buildMediaCookieOptions({ secure: true }).secure).toBe(true);
            expect(buildMediaCookieOptions({ secure: false }).secure).toBe(false);
        } finally {
            process.env.COOKIE_SECURE = prevSecure;
            process.env.NODE_ENV = prevEnv;
        }
    });
});

describe("PR #2a: Error Handling, Log Redaction, Rotation & TRUST_PROXY", () => {
    it("delegates to next(err) when res.headersSent is already true", () => {
        const err = new Error("stream interrupted");
        const res = createMockResponse(true);
        const next = jest.fn();

        globalErrorHandler(err, { method: "GET", originalUrl: "/api/files/1" }, res, next);

        expect(next).toHaveBeenCalledWith(err);
        expect(res.statusCode).toBeNull();
    });

    it("normalizes duck-typed MulterError instances to 413 or 400 without importing multer", () => {
        const prevEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = "production";
        try {
            const sizeErr = Object.assign(new Error("File too large"), {
                name: "MulterError",
                code: "LIMIT_FILE_SIZE",
            });
            const sizeRes = createMockResponse(false);
            globalErrorHandler(sizeErr, {}, sizeRes, jest.fn());
            expect(sizeRes.statusCode).toBe(413);
            expect(sizeRes.body.status).toBe("fail");

            for (const code of ["LIMIT_UNEXPECTED_FILE", "LIMIT_FILE_COUNT", "LIMIT_FIELD_VALUE"]) {
                const badErr = Object.assign(new Error(`Bad upload: ${code}`), {
                    name: "MulterError",
                    code,
                });
                const badRes = createMockResponse(false);
                globalErrorHandler(badErr, {}, badRes, jest.fn());
                expect(badRes.statusCode).toBe(400);
                expect(badRes.body.status).toBe("fail");
            }

            const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
            try {
                const unknownMulterErr = Object.assign(new Error("Too many parts"), {
                    name: "MulterError",
                    code: "LIMIT_PART_COUNT",
                });
                const unknownRes = createMockResponse(false);
                globalErrorHandler(unknownMulterErr, { method: "POST", originalUrl: "/api/files" }, unknownRes, jest.fn());
                expect(unknownRes.statusCode).toBe(500);
                expect(unknownRes.body).toEqual({ status: "error", message: "Something went very wrong!" });
            } finally {
                errSpy.mockRestore();
            }

            process.env.NODE_ENV = "development";
            const devRes = createMockResponse(false);
            globalErrorHandler(new Error("dev boom"), {}, devRes, jest.fn());
            expect(devRes.statusCode).toBe(500);
            expect(devRes.body).toEqual(
                expect.objectContaining({
                    status: "error",
                    message: "dev boom",
                    stack: expect.any(String),
                })
            );
        } finally {
            process.env.NODE_ENV = prevEnv;
        }
    });

    it("strips query strings and excludes sensitive headers in errorMiddleware, requestLogger, and authorize", async () => {
        const prevEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = "production";
        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const infoSpy = jest.spyOn(logger, "info").mockImplementation(() => {});
        const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});

        try {
            const unexpected = new Error("database glitch");
            const errReq = {
                method: "GET",
                originalUrl: "/api/files/123?token=secretQuery",
                ip: "127.0.0.1",
                id: "req-1",
                headers: { authorization: "Bearer secret", cookie: "lms_media=secret" },
            };
            const errRes = createMockResponse(false);
            globalErrorHandler(unexpected, errReq, errRes, jest.fn());
            expect(errRes.statusCode).toBe(500);
            expect(errSpy).toHaveBeenCalledWith(
                "database glitch",
                expect.objectContaining({ url: "/api/files/123" })
            );
            expect(JSON.stringify(errSpy.mock.calls[0][1])).not.toContain("secretQuery");
            expect(JSON.stringify(errSpy.mock.calls[0][1])).not.toContain("lms_media=secret");

            await request(app).get("/api/courses?token=secret123");
            const httpLogs = infoSpy.mock.calls
                .filter(([, meta]) => meta?.type === "http_request")
                .map(([msg]) => msg);
            expect(httpLogs.some((msg) => msg.includes("/api/courses"))).toBe(true);
            expect(httpLogs.some((msg) => msg.includes("secret123"))).toBe(false);

            const authzRes = createMockResponse(false);
            authorize("admin")(
                { user: { id: "u1", role: "student" }, id: "req-2", originalUrl: "/api/admin/stats?token=leak" },
                authzRes,
                jest.fn()
            );
            expect(authzRes.statusCode).toBe(403);
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining("Access denied"),
                expect.objectContaining({ url: "/api/admin/stats" })
            );
        } finally {
            process.env.NODE_ENV = prevEnv;
            errSpy.mockRestore();
            infoSpy.mockRestore();
            warnSpy.mockRestore();
        }
    });

    it("redacts reset-password token path segments across requestLogger, errorMiddleware, and authorize", async () => {
        const prevEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = "production";
        const errSpy = jest.spyOn(logger, "error").mockImplementation(() => {});
        const infoSpy = jest.spyOn(logger, "info").mockImplementation(() => {});
        const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});
        const plainSecretToken = "c".repeat(64);
        const rawUrl = `/api/auth/reset-password/${plainSecretToken}?token=querySecret`;

        try {
            await request(app).put(rawUrl).send({ password: "Password123!" });
            const httpLogs = infoSpy.mock.calls
                .filter(([, meta]) => meta?.type === "http_request")
                .map(([msg]) => msg);
            expect(httpLogs.some((msg) => msg.includes("/api/auth/reset-password/[REDACTED]"))).toBe(true);
            expect(httpLogs.some((msg) => msg.includes(plainSecretToken) || msg.includes("querySecret"))).toBe(false);

            globalErrorHandler(
                new Error("reset path failure"),
                { method: "PUT", originalUrl: rawUrl, ip: "127.0.0.1", id: "req-rp-err" },
                createMockResponse(false),
                jest.fn()
            );
            expect(errSpy).toHaveBeenCalledWith(
                "reset path failure",
                expect.objectContaining({ url: "/api/auth/reset-password/[REDACTED]" })
            );

            authorize("admin")(
                { user: { id: "u1", role: "student" }, id: "req-rp-authz", originalUrl: rawUrl },
                createMockResponse(false),
                jest.fn()
            );
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining("Access denied"),
                expect.objectContaining({ url: "/api/auth/reset-password/[REDACTED]" })
            );
        } finally {
            process.env.NODE_ENV = prevEnv;
            errSpy.mockRestore();
            infoSpy.mockRestore();
            warnSpy.mockRestore();
        }
    });

    it("redacts semicolon-separated cookie pairs in requestLogger without affecting ordinary paths", async () => {
        const infoSpy = jest.spyOn(logger, "info").mockImplementation(() => {});
        try {
            await request(app).get("/Cookie:session=firstSecret;refresh=secondSecret");
            const httpLogs = infoSpy.mock.calls
                .filter(([, meta]) => meta?.type === "http_request")
                .map(([msg]) => msg);
            expect(httpLogs.some((msg) => msg.includes("/Cookie=[REDACTED]"))).toBe(true);
            expect(httpLogs.some((msg) => msg.includes("firstSecret") || msg.includes("secondSecret"))).toBe(false);
        } finally {
            infoSpy.mockRestore();
        }
    });

    it("configures bounded rotation on both Winston file transports", () => {
        const fileTransports = logger.transports.filter(
            (transport) => transport.filename === "error.log" || transport.filename === "combined.log"
        );
        expect(fileTransports).toHaveLength(2);
        for (const transport of fileTransports) {
            expect(transport.maxsize).toBe(10 * 1024 * 1024);
            expect(transport.maxFiles).toBe(5);
            expect(transport.tailable).toBe(true);
        }
    });

    it("parses TRUST_PROXY explicitly without NaN and defaults to false when unset", () => {
        expect(app.parseTrustProxy(undefined)).toBe(false);
        expect(app.parseTrustProxy("")).toBe(false);
        expect(app.parseTrustProxy("false")).toBe(false);
        expect(app.parseTrustProxy("0")).toBe(false);
        expect(app.parseTrustProxy("true")).toBe(true);
        expect(app.parseTrustProxy("1")).toBe(1);
        expect(app.parseTrustProxy("2")).toBe(2);
        expect(app.parseTrustProxy("loopback")).toBe("loopback");
        expect(app.parseTrustProxy("loopback,uniquelocal")).toBe("loopback,uniquelocal");
        expect(app.parseTrustProxy("invalid")).toBe(false);
        expect(app.parseTrustProxy("loopback,invalid")).toBe(false);

        const prevTrustProxy = process.env.TRUST_PROXY;
        try {
            process.env.TRUST_PROXY = "1";
            let proxyApp;
            jest.isolateModules(() => {
                proxyApp = require("../../app");
            });
            expect(proxyApp.get("trust proxy")).toBe(1);

            process.env.TRUST_PROXY = "false";
            let isolatedApp;
            jest.isolateModules(() => {
                isolatedApp = require("../../app");
            });
            expect(isolatedApp.get("trust proxy")).toBe(false);
        } finally {
            process.env.TRUST_PROXY = prevTrustProxy;
        }
    });
});

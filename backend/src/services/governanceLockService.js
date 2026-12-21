/**
 * @file Distributed MongoDB governance lease locks, lease-fenced ACID transactions, and post-commit hook scheduling.
 */

const { AsyncLocalStorage } = require("async_hooks");
const mongoose = require("mongoose");
const crypto = require("crypto");
const GovernanceLock = require("../models/GovernanceLock");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const postCommitStorage = new AsyncLocalStorage();
let standaloneWarningLogged = false;

// Include all Mongoose operations in the callback (including helper queries) in the transaction.
mongoose.set("transactionAsyncLocalStorage", true);

const isStandaloneTopology = () => {
    const description = mongoose.connection.getClient?.()?.topology?.description;
    if (!description || description.type !== "Single") return false;
    const servers = Array.from(description.servers?.values?.() || []);
    return servers.length > 0 && servers.every((server) => server.type === "Standalone");
};

const isTransactionUnsupportedError = (error) =>
    Boolean(
        error &&
        /Transaction numbers are only allowed on a replica set member or mongos/i.test(error.message || "")
    );

// Standalone fallback is restricted to non-production so production always enforces ACID transactions.
const canUseStandaloneForTopology = () =>
    process.env.NODE_ENV !== "production" && isStandaloneTopology();

const canUseStandaloneForError = (error) =>
    process.env.NODE_ENV !== "production" && isTransactionUnsupportedError(error);

const logStandaloneFallbackOnce = () => {
    if (standaloneWarningLogged) return;
    standaloneWarningLogged = true;
    logger.warn("MongoDB standalone topology detected in non-production; running governance operation without ACID transaction.");
};

/**
 * Schedules a side effect to run after the active transaction/locked scope commits, or immediately if outside one.
 * @param {Function} fn - Callback (sync or async) to execute post-commit.
 * @returns {void}
 */
const afterTransactionCommit = (fn) => {
    const queue = postCommitStorage.getStore();
    if (queue) {
        queue.push(fn);
        return;
    }
    fn();
};

const createLockDocument = async (key, ownerToken, expiresAt) => {
    try {
        // Explicit `session: null` keeps lock creation outside any ambient transaction.
        await new GovernanceLock({ _id: key, ownerToken, expiresAt }).save({ session: null });
        return true;
    } catch (err) {
        // E11000 duplicate key means another caller created the lock document concurrently.
        if (err && err.code === 11000) return false;
        throw err;
    }
};

const tryAcquireLock = async (key, ownerToken, leaseMs) => {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + leaseMs);
    // Atomically steal the lock only when released (`ownerToken: null`) or its lease has expired.
    const existing = await GovernanceLock.findOneAndUpdate(
        {
            _id: key,
            $or: [{ ownerToken: null }, { expiresAt: { $lte: now } }],
        },
        { $set: { ownerToken, expiresAt } },
        { returnDocument: "after", session: null }
    );
    if (existing) return true;
    return createLockDocument(key, ownerToken, expiresAt);
};

const acquireLock = async (key, ownerToken, options) => {
    const deadline = Date.now() + options.timeoutMs;
    while (Date.now() < deadline) {
        const acquired = await tryAcquireLock(key, ownerToken, options.leaseMs);
        if (acquired) return;
        // Jittered 15-39 ms retry backoff reduces lock contention herding across concurrent callers.
        await sleep(15 + Math.floor(Math.random() * 25));
    }
    throw new AppError("Another privileged administrative change is in progress. Please retry.", 409);
};

const releaseLock = async (key, ownerToken, released) => {
    await GovernanceLock.updateOne(
        { _id: key, ownerToken },
        { $set: released },
        { session: null }
    ).catch(() => {});
};

const runPostCommitCallbacks = async (callbacks) => {
    for (const cb of callbacks) {
        try {
            await cb();
        } catch (err) {
            try {
                logger.error("Post-commit callback failed", { error: err?.message });
            } catch {
                // Never allow reporting failures to escape after commit.
            }
        }
    }
};

const runFencedTransaction = async (key, ownerToken, fn, released) => {
    const postCommitCallbacks = [];
    const result = await postCommitStorage.run(postCommitCallbacks, () =>
        mongoose.connection.transaction(async () => {
            // Clear callbacks on transaction retry so aborted attempts never execute duplicate side effects.
            postCommitCallbacks.length = 0;
            const value = await fn();
            // Fence the commit: a takeover conflicts with this write and an expired lease aborts all work.
            const fence = await GovernanceLock.updateOne(
                { _id: key, ownerToken, expiresAt: { $gt: new Date() } },
                { $set: released }
            );
            if (!fence.matchedCount) {
                throw new AppError("Governance lock expired before commit. Please retry.", 409);
            }
            return value;
        })
    );
    await runPostCommitCallbacks(postCommitCallbacks);
    return result;
};

const runStandaloneLocked = async (key, ownerToken, fn, released) => {
    logStandaloneFallbackOnce();
    const postCommitCallbacks = [];
    let result;
    try {
        result = await postCommitStorage.run(postCommitCallbacks, async () => {
            postCommitCallbacks.length = 0;
            return fn();
        });
    } finally {
        await releaseLock(key, ownerToken, released);
    }
    await runPostCommitCallbacks(postCommitCallbacks);
    return result;
};

const executeLockedWork = async (key, ownerToken, fn, released) => {
    if (canUseStandaloneForTopology()) {
        return runStandaloneLocked(key, ownerToken, fn, released);
    }
    try {
        return await runFencedTransaction(key, ownerToken, fn, released);
    } catch (error) {
        if (canUseStandaloneForError(error)) {
            return runStandaloneLocked(key, ownerToken, fn, released);
        }
        throw error;
    }
};

const resolveLockOptions = (options) => ({
    leaseMs: options?.leaseMs ?? 10000,
    timeoutMs: options?.timeoutMs ?? 5000,
});

/**
 * Serializes cross-document governance operations using a leased MongoDB lock document.
 * @param {string} key - Logical lock key stored as `GovernanceLock._id`.
 * @param {Function} fn - Critical-section callback executed inside a fenced transaction (or non-prod standalone fallback).
 * @param {Object} [options={}] - Lock lease and retry settings.
 * @param {number} [options.leaseMs=10000] - Lease expiration duration in milliseconds.
 * @param {number} [options.timeoutMs=5000] - Max wait time while retrying lock acquisition.
 * @returns {Promise<*>} Return value of `fn`.
 * @throws {AppError} 409 if the lock cannot be acquired in time or expires before commit.
 */
const withGovernanceLock = async (key, fn, options = {}) => {
    const resolved = resolveLockOptions(options);
    const ownerToken = crypto.randomUUID();
    await acquireLock(key, ownerToken, resolved);
    const released = { ownerToken: null, expiresAt: new Date(0) };
    try {
        return await executeLockedWork(key, ownerToken, fn, released);
    } catch (error) {
        // Release on thrown errors; normal completion releases inside the fenced commit or standalone `finally`.
        await releaseLock(key, ownerToken, released);
        throw error;
    }
};

/**
 * Attempts a single non-blocking acquisition of a leased `GovernanceLock` document.
 * @param {string} key - Logical lock key.
 * @param {string} ownerToken - Unique caller ownership token.
 * @param {number} [leaseMs=60000] - Lease duration in milliseconds.
 * @returns {Promise<boolean>} True if acquired, false if currently held by another active token.
 */
const acquireLeaseLock = (key, ownerToken, leaseMs = 60000) =>
    tryAcquireLock(key, ownerToken, leaseMs);

/**
 * Releases a previously acquired `GovernanceLock` lease only if `ownerToken` still matches.
 * @param {string} key - Logical lock key.
 * @param {string} ownerToken - Token that acquired the lease.
 * @returns {Promise<void>}
 */
const releaseLeaseLock = (key, ownerToken) =>
    releaseLock(key, ownerToken, { ownerToken: null, expiresAt: new Date(0) });

const runTransactionalWithPostCommit = async (fn) => {
    const postCommitCallbacks = [];
    const result = await postCommitStorage.run(postCommitCallbacks, () =>
        mongoose.connection.transaction(async (session) => {
            postCommitCallbacks.length = 0;
            return fn(session);
        })
    );
    await runPostCommitCallbacks(postCommitCallbacks);
    return result;
};

const runStandaloneWithPostCommit = async (fn) => {
    logStandaloneFallbackOnce();
    const postCommitCallbacks = [];
    const result = await postCommitStorage.run(postCommitCallbacks, async () => {
        postCommitCallbacks.length = 0;
        return fn();
    });
    await runPostCommitCallbacks(postCommitCallbacks);
    return result;
};

/**
 * Runs `fn` inside a MongoDB transaction with post-commit hooks, falling back to non-transactional execution
 * only on standalone topologies outside production.
 * @param {Function} fn - Callback receiving the Mongoose session when transactional.
 * @returns {Promise<*>} Return value of `fn`.
 */
const runOptionalTransaction = async (fn) => {
    if (canUseStandaloneForTopology()) {
        return runStandaloneWithPostCommit(fn);
    }
    try {
        return await runTransactionalWithPostCommit(fn);
    } catch (error) {
        if (canUseStandaloneForError(error)) {
            return runStandaloneWithPostCommit(fn);
        }
        throw error;
    }
};

/**
 * Serializes account governance and curriculum changes that depend on current ownership
 * or user existence, including course transfers.
 * @param {Function} fn - Critical-section callback.
 * @param {Object} [options] - Optional lock `leaseMs` and `timeoutMs` overrides.
 * @returns {Promise<*>} Return value of `fn`.
 */
const withSuperAdminLock = (fn, options) => withGovernanceLock("super_admin_mutation", fn, options);

module.exports = {
    afterTransactionCommit,
    acquireLeaseLock,
    releaseLeaseLock,
    runOptionalTransaction,
    withGovernanceLock,
    withSuperAdminLock,
};

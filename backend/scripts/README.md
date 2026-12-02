# Backend Scripts

## Overview
Standalone administrative CLI utility scripts for the backend service. Currently provides an idempotent bootstrap script to provision or promote the initial `super_admin` user account in MongoDB using environment configuration.

## Interface
- `[createAdmin.js:initializeAdmin]` — Unexported async CLI entry-point invoked immediately at module load (`no module.exports`); reads `process.env.DB_URL`, `process.env.ADMIN_EMAIL`, `process.env.ADMIN_PASSWORD`, and `process.env.ADMIN_NAME`.
- Subdirectories: None.

## Invariants
- `[createAdmin.js:initializeAdmin]` Queries for an existing `User` by `{ email: process.env.ADMIN_EMAIL }` before inserting a new document.
- `[createAdmin.js:initializeAdmin]` If a matching user exists with `role === 'admin'`, promotes `role` to `'super_admin'` and sets `isActive: true`; if any other user matches `ADMIN_EMAIL`, skips creation to avoid duplicates.
- `[createAdmin.js:initializeAdmin]` Newly created admin records are always initialized with `role: 'super_admin'`, `isActive: true`, `mustChangePassword: false`, and a `bcrypt` password hash using 10 salt rounds.

## Side Effects
- `[createAdmin.js:dotenv.config]` Loads environment variables via `require('dotenv').config()` at module load.
- `[createAdmin.js:initializeAdmin]` Executes automatically on module load, opening a MongoDB connection via `mongoose.connect(process.env.DB_URL)`.
- `[createAdmin.js:initializeAdmin]` Reads from and writes to the MongoDB `User` collection via `User.findOne`, `exists.save()`, and `adminUser.save()`.
- `[createAdmin.js:initializeAdmin]` Writes status and error messages to `console.log` / `console.error` and terminates the Node.js process with `process.exit(0)` on success or `process.exit(1)` on error.

## Verification
- Run: `npm test` (run in `backend/`)

# Seed

## Overview
Provides idempotent bootstrap seeders for initializing the initial `super_admin` user from environment variables and populating or repairing demo curriculum records (`Course`, `Module`, `Lesson`).

## Interface
- `[index.js:seedAll]` — Default export `async () => Promise<void>` orchestrating admin and course seeding.
- `[adminSeeder.js:seedAdmin]` — Default export `async () => Promise<void>` bootstrapping or promoting the initial `super_admin`.
- `[courseSeeder.js:seedCourses]` — Default export `async () => Promise<void>` seeding demo courses or repairing missing curriculum back-references.

## Invariants
- `[index.js:seedAll]` — Executes `seedAdmin()` sequentially before `seedCourses()`, catching and logging errors without rethrowing.
- `[adminSeeder.js:seedAdmin]` — Returns early without database changes if any `User` with `role: "super_admin"` already exists or if any of `process.env.ADMIN_NAME`, `process.env.ADMIN_EMAIL`, or `process.env.ADMIN_PASSWORD` is falsy.
- `[adminSeeder.js:seedAdmin]` — Promotes an existing `User` matching `ADMIN_EMAIL` to `role: "super_admin"` with `isActive: true` only when its existing `role === "admin"` (returns early for any other role); otherwise creates a new `super_admin` user with `bcrypt` salt rounds `10`, `isActive: true`, and `mustChangePassword: false`, catching/logging errors without rethrowing.
- `[courseSeeder.js:seedCourses]` — Runs inside `runOptionalTransaction` and catches/logs errors without rethrowing. Inserts demo curriculum only when `Course.countDocuments() === 0`; otherwise invokes `[courseSeeder.js:repairIncompleteSeedLinks]`.
- `[courseSeeder.js:repairIncompleteSeedLinks]`, `[courseSeeder.js:repairCourseLinks]`, `[courseSeeder.js:repairModuleLessons]` — Only process courses with `"modules.0": { $exists: true }`, and only backfill `Module.course` or `Lesson.module` when the reference is `null` or missing (`[courseSeeder.js:missingRefFilter]`).
- `[courseSeeder.js:seedCourses]` & `[courseSeeder.js:insertDemoCurriculum]` — Assigns `instructor` to the first `User` with `role` in `["instructor", "super_admin", "admin"]` (or `null`), sets `status: "published"` on inserted courses, backfills `{ status: { $exists: false } } -> "published"` when `Course.countDocuments() > 0`, and links 3 lessons across 2 modules onto `coursesData[0]` with pre-generated `mongoose.Types.ObjectId()` values before inserting 7 `Course` documents.

## Side Effects
- `[index.js:seedAll]`, `[adminSeeder.js:seedAdmin]`, `[courseSeeder.js:seedCourses]` — Log progress, warnings, and errors to `console`.
- `[adminSeeder.js:seedAdmin]` — Reads `User` via `User.findOne` and either updates an existing `"admin"` user via `existingByEmail.save()` or inserts a new `User` via `User.create`.
- `[courseSeeder.js:seedCourses]`, `[courseSeeder.js:repairCourseLinks]`, `[courseSeeder.js:repairModuleLessons]`, `[courseSeeder.js:insertDemoCurriculum]` — Execute MongoDB reads/writes inside `runOptionalTransaction`: `Course.countDocuments`, `Course.updateMany` (backfilling `{ status: { $exists: false } } -> "published"` when `count > 0`), `User.findOne`, `Module.updateMany`, `Lesson.updateMany`, `Lesson.create` (3 docs), `Module.create` (2 docs), and `Course.insertMany` (7 docs).

## Verification
- Run: `npm test` (from `backend/`)

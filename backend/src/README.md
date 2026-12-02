# Backend Source (`src`)

## Overview
Core backend application source tree organizing Express HTTP routing, request validation, authentication/authorization middleware, controllers, domain services, Mongoose data models, seeders, and shared utilities.

## Subdirectories & Boundaries
- `controllers`: [./controllers/README.md](./controllers/README.md) - Express HTTP handlers for admin governance, authentication, courses, enrollments, modules, lessons, progress, and user profiles (plus [./controllers/validation/README.md](./controllers/validation/README.md)).
- `middleware`: [./middleware/README.md](./middleware/README.md) - Request-lifecycle middleware for JWT authentication (`protect`, `authorize`), course/curriculum ownership and enrollment guards, rate limiting, request ID/HTTP logging (`assignId`, `requestLogger`), and centralized error handling (`globalErrorHandler`).
- `models`: [./models/README.md](./models/README.md) - Mongoose schemas and models (`AuditLog`, `Course`, `Enrollment`, `GovernanceLock`, `Lesson`, `Module`, `PlatformSettings`, `Progress`, `User`) with unique/compound indexes and schema constraints.
- `routes`: [./routes/README.md](./routes/README.md) - Express routers (`adminRoutes.js`, `authRouters.js`, `courseRoutes.js`, `lessonRoutes.js`, `moudleRoutes.js`, `progressRoutes.js`, `userRoutes.js`) binding endpoints to middleware chains and controllers.
- `seed`: [./seed/README.md](./seed/README.md) - Idempotent database bootstrap seeders (`seedAll`, `seedAdmin`, `seedCourses`) for initial `super_admin` setup and demo curriculum seeding/link repair.
- `services`: [./services/README.md](./services/README.md) - Domain services for admin governance (`adminGovernanceHelper`), audit logging (`auditService`), auth token/password rotation (`authService`), curriculum synchronization (`curriculumService`), email dispatch (`emailService`), and MongoDB governance locking (`governanceLockService`).
- `utils`: [./utils/README.md](./utils/README.md) - Shared primitives for operational errors (`AppError`), async Express wrapping (`catchAsync`), Winston logging (`logger`), and bcrypt-safe password policy/generation (`passwordUtils`).
- `validators`: [./validators/README.md](./validators/README.md) - Joi request-body validation schemas (`adminValidator`, `authValidator`) and the `validateRequest` middleware factory.

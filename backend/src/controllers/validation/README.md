# Validation (Controllers)

## Overview
Defines legacy/local Joi validation schemas for authentication payloads inside the controllers subtree.

## Interface
- `[authvalidation.js:registerSchema]` — Exported Joi object schema for registration payload validation.
- `[authvalidation.js:loginSchema]` — Exported Joi object schema for login payload validation.
- `[authvalidation.js:module.exports]` — Exports `{ registerSchema, loginSchema }`.

## Invariants
- `[authvalidation.js:registerSchema]` — Requires `name` as a string (min length `3`, max length `30`), `email` as a valid email string, and `password` as a string (min length `6`, max length `255`).
- `[authvalidation.js:loginSchema]` — Requires `email` as a valid email string and `password` as a string (min length `6`, max length `255`).

## Side Effects
- None

## Verification
- Run: `npm test` (from `backend/`)

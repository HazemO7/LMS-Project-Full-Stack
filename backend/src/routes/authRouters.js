/**
 * @file Authentication router mounted at `/api/auth`.
 * Retains legacy filename `authRouters.js` for import compatibility with `app.js` and tests.
 */
const express = require("express");

const router = express.Router();

const {
  register,
  login,
  logout,
  forgotPassword,
  resetPassword,
  changePassword,
  getAuthProviders,
  googleAuth,
  linkGoogleAccount,
  unlinkGoogleAccount,
} = require("../controllers/authController");

const {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  googleAuthSchema,
  validateRequest,
} = require("../validators/authValidator");

const {
  forgotPasswordLimiter,
  resetPasswordLimiter,
  changePasswordLimiter,
  loginLimiter,
} = require("../middleware/rateLimiter");

const { protect } = require("../middleware/authmiddleware");

router.get("/providers", getAuthProviders);
router.post("/register", validateRequest(registerSchema), register);
router.post("/login", loginLimiter, validateRequest(loginSchema), login);
router.post("/google", loginLimiter, validateRequest(googleAuthSchema), googleAuth);
router.post(
  "/google/link",
  protect,
  changePasswordLimiter,
  validateRequest(googleAuthSchema),
  linkGoogleAccount
);
router.delete(
  "/google/link",
  protect,
  changePasswordLimiter,
  unlinkGoogleAccount
);
// `/logout` omits `protect` so clients can perform soft logout even with an expired token.
router.post("/logout", logout);
router.post(
  "/forgot-password",
  forgotPasswordLimiter,
  validateRequest(forgotPasswordSchema),
  forgotPassword
);
router.put(
  "/reset-password/:token",
  resetPasswordLimiter,
  validateRequest(resetPasswordSchema),
  resetPassword
);
router.put(
  "/change-password",
  protect,
  changePasswordLimiter,
  validateRequest(changePasswordSchema),
  changePassword
);

/**
 * Express router for `/api/auth` registration, login, soft logout, password reset, and password rotation.
 * Applies targeted rate limiters on login, forgot-password, reset-password, and change-password,
 * and `protect` on `/change-password` (allowlisted during forced `mustChangePassword` rotation).
 *
 * @type {import("express").Router}
 */
module.exports = router;

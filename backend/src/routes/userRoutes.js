/**
 * @file Authenticated user profile, verified email-change, avatar upload, and role-update router mounted at `/api/users`.
 */
const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { protect, authorize } = require('../middleware/authmiddleware');
const {
    emailChangeLimiter,
    resetPasswordLimiter,
    uploadLimiter,
    uploadCompleteLimiter,
} = require('../middleware/rateLimiter');
const { validateRequest } = require('../validators/authValidator');
const { updateUserRoleSchema } = require('../validators/adminValidator');
const { requestEmailChangeSchema, avatarPresignSchema } = require('../validators/userValidator');
const { completeUploadSchema, validateUploadBody } = require('../validators/fileUploadValidator');
const userAvatarService = require('../services/userAvatarService');

// Static `/me*` and `/verify-email/:token` routes precede wildcard `/:id/role`.
// `GET /api/users/me` stays allowlisted during forced password rotation.
router.get('/me', protect, userController.getMe);
router.patch('/me', protect, userController.updateMe);

router.post(
    '/me/email-change',
    protect,
    emailChangeLimiter,
    validateRequest(requestEmailChangeSchema),
    userController.requestEmailChange
);
router.post(
    '/me/email-change/resend',
    protect,
    emailChangeLimiter,
    userController.resendEmailChange
);
router.delete('/me/email-change', protect, userController.cancelEmailChange);
// Unauthenticated so email verification links work from any browser or device.
router.put('/verify-email/:token', resetPasswordLimiter, userController.verifyEmailChange);

router.post(
    '/me/avatar',
    protect,
    uploadLimiter,
    userAvatarService.createAvatarUploadPrecheck(),
    userController.uploadAvatar
);
router.post(
    '/me/avatar/presign',
    protect,
    uploadLimiter,
    validateUploadBody(avatarPresignSchema),
    userController.presignAvatarUpload
);
router.post(
    '/me/avatar/complete',
    protect,
    uploadCompleteLimiter,
    validateUploadBody(completeUploadSchema),
    userController.completeAvatarUpload
);
router.delete('/me/avatar', protect, userController.deleteAvatar);

router.patch(
    '/:id/role',
    protect,
    authorize('super_admin', 'admin'),
    validateRequest(updateUserRoleSchema),
    userController.updateRole
);

/**
 * Express router for `/api/users` self-profile reads/updates, email verification, avatar management, and admin role changes.
 *
 * @type {import("express").Router}
 */
module.exports = router;

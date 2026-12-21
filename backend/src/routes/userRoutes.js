/**
 * @file Authenticated user profile and role-update router mounted at `/api/users`.
 */
const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { protect, authorize } = require('../middleware/authmiddleware');
const { validateRequest } = require('../validators/authValidator');
const { updateUserRoleSchema } = require('../validators/adminValidator');

// Static `/me` routes precede wildcard `/:id/role`; `GET /api/users/me` stays allowlisted during forced password rotation.
router.get('/me', protect, userController.getMe);
router.patch('/me', protect, userController.updateMe);
router.patch('/:id/role', protect, authorize('super_admin', 'admin'), validateRequest(updateUserRoleSchema), userController.updateRole);

/**
 * Express router for `/api/users` self-profile reads/updates and admin role changes.
 *
 * @type {import("express").Router}
 */
module.exports = router;

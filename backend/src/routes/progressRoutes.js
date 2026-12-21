/**
 * @file Legacy progress router — intentionally UNMOUNTED in `app.js`.
 * Retained for reference only; active student-authorized endpoints are registered directly
 * in `app.js` at `POST /api/lessons/:id/complete` and `GET /api/courses/:id/progress`.
 */
const express = require('express');
const router = express.Router();
const progressController = require('../controllers/progressController');
const { protect } = require('../middleware/authmiddleware');

router.post('/:id/complete', protect, progressController.completeLesson);
router.get('/:id', protect, progressController.getCourseProgress);

/**
 * Legacy unmounted Express router for lesson completion and course progress.
 *
 * @deprecated Not mounted by `app.js`; lacks `authorize("student")` role guard.
 * @type {import("express").Router}
 */
module.exports = router;

/**
 * @file Assignment and student submission router mounted at `/api/assignments`.
 * Course-scoped assignment listings (`GET /api/courses/:id/assignments`) live in `courseRoutes.js`.
 */
const express = require("express");
const router = express.Router();

const assignmentController = require("../controllers/assignmentController");
const { protect, authorize } = require("../middleware/authmiddleware");
const { validateRequest } = require("../validators/authValidator");
const {
    createAssignmentSchema,
    updateAssignmentSchema,
    upsertSubmissionSchema,
    gradeSubmissionSchema,
} = require("../validators/assessmentValidator");

// Static /submissions/* routes MUST precede wildcard /:id routes
router.patch(
    "/submissions/:submissionId/grade",
    protect,
    authorize("super_admin", "admin", "instructor"),
    validateRequest(gradeSubmissionSchema),
    assignmentController.gradeSubmission
);

router.post(
    "/",
    protect,
    authorize("super_admin", "admin", "instructor"),
    validateRequest(createAssignmentSchema),
    assignmentController.createAssignment
);
router.get("/:id", protect, assignmentController.getAssignmentById);
router.put(
    "/:id",
    protect,
    authorize("super_admin", "admin", "instructor"),
    validateRequest(updateAssignmentSchema),
    assignmentController.updateAssignment
);
router.delete(
    "/:id",
    protect,
    authorize("super_admin", "admin", "instructor"),
    assignmentController.deleteAssignment
);
router.put(
    "/:id/submission",
    protect,
    authorize("student"),
    validateRequest(upsertSubmissionSchema),
    assignmentController.upsertSubmission
);
router.get(
    "/:id/submissions",
    protect,
    authorize("super_admin", "admin", "instructor"),
    assignmentController.listSubmissions
);

/**
 * Express router for `/api/assignments` CRUD, student submission upserts, and grading.
 * Middleware chain per route: `protect`, role-based `authorize(...)` (except `GET /:id`, scoped in service),
 * and Joi `validateRequest(...)` for write payloads.
 *
 * @type {import("express").Router}
 */
module.exports = router;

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

module.exports = router;

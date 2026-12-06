const express = require("express");
const router = express.Router();

const quizController = require("../controllers/quizController");
const { protect, authorize } = require("../middleware/authmiddleware");
const { validateRequest } = require("../validators/authValidator");
const {
    createQuizSchema,
    updateQuizSchema,
    submitQuizAttemptSchema,
} = require("../validators/assessmentValidator");

// Static /attempts/* routes MUST precede wildcard /:id routes
router.post(
    "/attempts/:attemptId/submit",
    protect,
    authorize("student"),
    validateRequest(submitQuizAttemptSchema),
    quizController.submitAttempt
);
router.get("/attempts/:attemptId", protect, quizController.getAttempt);

router.post(
    "/",
    protect,
    authorize("super_admin", "admin", "instructor"),
    validateRequest(createQuizSchema),
    quizController.createQuiz
);
router.post("/:id/attempts", protect, authorize("student"), quizController.startAttempt);
router.get("/:id", protect, quizController.getQuizById);
router.put(
    "/:id",
    protect,
    authorize("super_admin", "admin", "instructor"),
    validateRequest(updateQuizSchema),
    quizController.updateQuiz
);
router.delete(
    "/:id",
    protect,
    authorize("super_admin", "admin", "instructor"),
    quizController.deleteQuiz
);

module.exports = router;

/**
 * @file Lesson CRUD router mounted at `/api/lessons`.
 * Student completion (`POST /api/lessons/:id/complete`) is mounted directly in `app.js`.
 */
const experess = require("express");
const router = experess.Router();

const lessonController = require("../controllers/lessonController");
const { protect, authorize } = require("../middleware/authmiddleware");
const { courseOwnershipGuard, curriculumReadGuard } = require("../middleware/courseOwnershipGuard");

router.post("/", protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("lesson"), lessonController.createLesson);
router.get("/", protect, authorize("super_admin", "admin"), lessonController.getLessons);
router.get("/:id", protect, curriculumReadGuard("lesson"), lessonController.getLessonById);
router.put("/:id", protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("lesson"), lessonController.updateLesson);
router.delete("/:id", protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("lesson"), lessonController.deleteLesson);
/**
 * Express router for `/api/lessons`.
 * Mutations enforce `courseOwnershipGuard("lesson")`, `GET /` is admin-only, and
 * `GET /:id` enforces `curriculumReadGuard("lesson")`.
 *
 * @type {import("express").Router}
 */
module.exports = router;
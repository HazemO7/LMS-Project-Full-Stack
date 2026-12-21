/**
 * @file Instructor Studio router mounted at `/api/instructor`.
 * Restricts all routes to `super_admin`, `admin`, and `instructor`; scope filtering runs in the service.
 */
const express = require("express");
const router = express.Router();

const instructorController = require("../controllers/instructorController");
const { protect, authorize } = require("../middleware/authmiddleware");

router.use(protect, authorize("super_admin", "admin", "instructor"));

router.get("/dashboard", instructorController.getDashboard);
router.get("/pending-submissions", instructorController.getPendingSubmissions);

/**
 * Express router for `/api/instructor` dashboard summaries and pending submission queues.
 *
 * @type {import("express").Router}
 */
module.exports = router;

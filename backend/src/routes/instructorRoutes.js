const express = require("express");
const router = express.Router();

const instructorController = require("../controllers/instructorController");
const { protect, authorize } = require("../middleware/authmiddleware");

router.use(protect, authorize("super_admin", "admin", "instructor"));

router.get("/dashboard", instructorController.getDashboard);
router.get("/pending-submissions", instructorController.getPendingSubmissions);

module.exports = router;

/**
 * @file Module CRUD router mounted at `/api/modules`.
 * Retains legacy filename `moudleRoutes.js` for import compatibility with `app.js`.
 */
const experss = require("express");
const router = experss.Router();

const moduleController = require("../controllers/moduleController");
const { protect, authorize } = require("../middleware/authmiddleware");
const { courseOwnershipGuard, curriculumReadGuard } = require("../middleware/courseOwnershipGuard");

router.post("/", protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("module"), moduleController.createModule);
router.get("/", protect, authorize("super_admin", "admin"), moduleController.getModules);
router.get("/:id", protect, curriculumReadGuard("module"), moduleController.getModuleById);
router.put("/:id", protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("module"), moduleController.updateModule);
router.delete("/:id", protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("module"), moduleController.deleteModule);

/**
 * Express router for `/api/modules`.
 * Mutations enforce `courseOwnershipGuard("module")`, `GET /` is admin-only, and
 * `GET /:id` enforces `curriculumReadGuard("module")`.
 *
 * @type {import("express").Router}
 */
module.exports = router;
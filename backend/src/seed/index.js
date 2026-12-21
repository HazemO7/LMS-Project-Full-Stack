/**
 * @file Startup seed orchestrator invoked after MongoDB connects in `app.js`.
 */
const seedAdmin = require("./adminSeeder");
const seedCourses = require("./courseSeeder");

/**
 * Runs idempotent database seeders in dependency order (`seedAdmin` before `seedCourses`
 * so demo courses can assign an existing instructor/admin owner). Logs and absorbs errors
 * so startup is not aborted.
 *
 * @returns {Promise<void>}
 */
const seedAll = async () => {
    try {
        console.log("Starting seeding process...");
        await seedAdmin();
        await seedCourses();
        console.log("Seeding process completed.");
    } catch (error) {
        console.error("Error during seeding process:", error);
    }
};

module.exports = seedAll;

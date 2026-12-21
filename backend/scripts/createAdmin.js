/**
 * @file Standalone CLI script to bootstrap or promote the initial `super_admin` account.
 * Reads `DB_URL`, `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` from the environment.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../src/models/User');

/**
 * Connects to MongoDB and ensures the configured `ADMIN_EMAIL` account exists as an active `super_admin`.
 * Promotes an existing `admin` user in place; otherwise inserts a new user with a bcrypt-hashed password
 * (bypassing Joi password-policy checks) and exits the process with code `0` or `1`.
 *
 * @returns {Promise<void>}
 */
const initializeAdmin = async () => {
    try {
        // Requires DB_URL explicitly; unlike app.js, this script does not fall back to MONGO_URI.
        await mongoose.connect(process.env.DB_URL);
        console.log('Connected to Database.');

        const adminEmail = process.env.ADMIN_EMAIL;
        const exists = await User.findOne({ email: adminEmail });

        if (exists) {
            if (exists.role === 'admin') {
                exists.role = 'super_admin';
                exists.isActive = true;
                await exists.save();
                console.log('Promoted existing admin user to super_admin.');
                process.exit(0);
            }
            console.log('Super Admin user already exists. Exiting...');
            process.exit(0);
        }

        const hashedPassword = await bcrypt.hash(process.env.ADMIN_PASSWORD, 10);

        const adminUser = new User({
            name: process.env.ADMIN_NAME,
            email: adminEmail,
            password: hashedPassword,
            role: 'super_admin',
            isActive: true,
            mustChangePassword: false
        });

        await adminUser.save();
        console.log('Super Admin user created successfully.');
        process.exit(0);
    } catch (error) {
        console.error('Error creating admin:', error);
        process.exit(1);
    }
};

initializeAdmin();

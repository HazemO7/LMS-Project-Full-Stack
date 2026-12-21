/**
 * @file Legacy/unused Joi auth validation schemas.
 * Superseded by `backend/src/validators/authValidator.js`; retained only for historical reference.
 */

const joi = require("joi");

/** Legacy/unused registration schema (superseded by `validators/authValidator.js`). */
const registerSchema = joi.object({
  name: joi.string().min(3).max(30).required(),
  email: joi.string().email().required(),
  password: joi.string().min(6).max(255).required()
});

/** Legacy/unused login schema (superseded by `validators/authValidator.js`). */
const loginSchema = joi.object({
  email: joi.string().email().required(),
  password: joi.string().min(6).max(255).required(),
});


module.exports = {
  registerSchema,
  loginSchema,
};


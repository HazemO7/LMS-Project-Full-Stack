/**
 * @file Joi schemas and field validation helpers for authenticated user profile,
 * email-change, and avatar upload endpoints.
 */

const Joi = require('joi');
const { isHttpOrHttpsUrl } = require('../utils/urlValidator');

const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 100;
const SPECIALTY_MAX_LENGTH = 100;
const BIO_MAX_LENGTH = 500;
const LOCATION_MAX_LENGTH = 100;
const SOCIAL_URL_MAX_LENGTH = 300;
const SOCIAL_LINK_KEYS = ['website', 'github', 'linkedin'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TEXT_FIELD_SPECS = [
    { key: 'specialty', maxLength: SPECIALTY_MAX_LENGTH, errorMessage: 'Specialty must not exceed 100 characters.' },
    { key: 'bio', maxLength: BIO_MAX_LENGTH, errorMessage: 'Bio must not exceed 500 characters.' },
    { key: 'location', maxLength: LOCATION_MAX_LENGTH, errorMessage: 'Location must not exceed 100 characters.' },
];

const failValidation = (message) => ({ error: { status: 400, body: { message } } });

/**
 * Joi schema for `POST /api/users/me/email-change`.
 */
const requestEmailChangeSchema = Joi.object({
    newEmail: Joi.string().trim().email().max(254).required().messages({
        'string.email': 'Please enter a valid email address.',
        'string.empty': 'Please enter a valid email address.',
        'any.required': 'Please enter a valid email address.',
    }),
    currentPassword: Joi.string().max(128).allow('').optional(),
}).required();

/**
 * Joi schema for `POST /api/users/me/avatar/presign`.
 */
const avatarPresignSchema = Joi.object({
    originalName: Joi.string().trim().min(1).max(300).required(),
    size: Joi.number().integer().min(1).required(),
    mimeType: Joi.string().trim().max(150).allow('').optional(),
}).required();

const isPlainObject = (value) =>
    Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const validateNameField = (rawName, updateData) => {
    if (rawName === undefined) return null;
    const name = String(rawName).trim();
    if (!name) return failValidation('Name and email are required.');
    if (name.length < NAME_MIN_LENGTH || name.length > NAME_MAX_LENGTH) {
        return failValidation('Full name must be between 2 and 100 characters.');
    }
    updateData.name = name;
    return null;
};

const validateTextField = ({ rawValue, spec, updateData }) => {
    if (rawValue === undefined) return null;
    const trimmed = String(rawValue ?? '').trim();
    if (trimmed.length > spec.maxLength) return failValidation(spec.errorMessage);
    updateData[spec.key] = trimmed;
    return null;
};

const validateTextFields = (body, updateData) => {
    for (const spec of TEXT_FIELD_SPECS) {
        const result = validateTextField({ rawValue: body[spec.key], spec, updateData });
        if (result?.error) return result;
    }
    return null;
};

const normalizeSocialUrl = (rawValue) => {
    const trimmed = String(rawValue ?? '').trim();
    if (!trimmed) return { value: '' };
    if (trimmed.length > SOCIAL_URL_MAX_LENGTH || !isHttpOrHttpsUrl(trimmed)) {
        return failValidation('Social links must use valid http or https URLs.');
    }
    return { value: trimmed };
};

const validateSocialLinksField = (rawSocialLinks, updateData) => {
    if (rawSocialLinks === undefined) return null;
    if (!isPlainObject(rawSocialLinks)) {
        return failValidation('Social links must use valid http or https URLs.');
    }
    for (const key of SOCIAL_LINK_KEYS) {
        if (rawSocialLinks[key] === undefined) continue;
        const result = normalizeSocialUrl(rawSocialLinks[key]);
        if (result.error) return result;
        updateData[`socialLinks.${key}`] = result.value;
    }
    return null;
};

/**
 * Validates and normalizes editable profile fields on `PATCH /api/users/me` for all roles.
 * Preserves existing `400` status codes and messages for compatibility with RBAC tests.
 *
 * @param {object} body - Request payload.
 * @returns {{ updateData?: object, error?: { status: number, body: { message: string } } }}
 */
const validateProfileFields = (body) => {
    const updateData = {};
    const validators = [
        () => validateNameField(body.name, updateData),
        () => validateTextFields(body, updateData),
        () => validateSocialLinksField(body.socialLinks, updateData),
    ];
    for (const validate of validators) {
        const result = validate();
        if (result?.error) return result;
    }
    return { updateData };
};

module.exports = {
    EMAIL_REGEX,
    NAME_MIN_LENGTH,
    NAME_MAX_LENGTH,
    SPECIALTY_MAX_LENGTH,
    BIO_MAX_LENGTH,
    LOCATION_MAX_LENGTH,
    SOCIAL_URL_MAX_LENGTH,
    requestEmailChangeSchema,
    avatarPresignSchema,
    validateProfileFields,
};

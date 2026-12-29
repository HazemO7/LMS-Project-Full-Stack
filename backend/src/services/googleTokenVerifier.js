/**
 * @file Google Identity Services ID-token verification and public OAuth configuration helpers.
 */

const { OAuth2Client } = require("google-auth-library");

const GOOGLE_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const MAX_DISPLAY_NAME_LENGTH = 100;

let cachedClient = null;
let cachedClientId = null;

/**
 * Builds a structured HTTP error descriptor returned by auth service helpers.
 * @param {number} status - HTTP status code.
 * @param {string} message - User-facing error message.
 * @param {object} [extra={}] - Additional response body fields (e.g., `code`, `lockedUntil`).
 * @returns {{ status: number, body: object }} Error descriptor.
 */
const buildAuthError = (status, message, extra = {}) => ({
    status,
    body: { message, ...extra },
});

const getOAuthClient = (clientId) => {
    if (!cachedClient || cachedClientId !== clientId) {
        cachedClient = new OAuth2Client(clientId);
        cachedClientId = clientId;
    }
    return cachedClient;
};

/**
 * Returns public Google Sign-In configuration derived from `GOOGLE_CLIENT_ID`.
 * @returns {{ enabled: boolean, clientId: string | null }} Public provider status for clients.
 */
const getGoogleAuthConfig = () => {
    const clientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
    return {
        enabled: Boolean(clientId),
        clientId: clientId || null,
    };
};

const readTrimmedString = (value) => {
    if (typeof value !== "string") return "";
    return value.trim();
};

const extractPartsName = (payload) => {
    const given = readTrimmedString(payload.given_name);
    const family = readTrimmedString(payload.family_name);
    return [given, family].filter(Boolean).join(" ");
};

const deriveDisplayName = (payload, normalizedEmail) => {
    const candidates = [
        readTrimmedString(payload.name),
        extractPartsName(payload),
        normalizedEmail.split("@")[0],
        "Learner",
    ];
    return candidates.find(Boolean).slice(0, MAX_DISPLAY_NAME_LENGTH);
};

const extractTrustedClaims = (payload, clientId) => {
    if (!payload) return null;
    const googleId = readTrimmedString(payload.sub);
    if (!googleId) return null;
    if (!GOOGLE_ISSUERS.has(payload.iss)) return null;
    if (payload.aud !== clientId) return null;
    const email = readTrimmedString(payload.email).toLowerCase();
    if (!email) return null;

    return {
        googleId,
        email,
        emailVerified: payload.email_verified === true,
        name: deriveDisplayName(payload, email),
    };
};

const validateGooglePayload = (payload, clientId) => {
    const claims = extractTrustedClaims(payload, clientId);
    if (!claims) {
        return { error: buildAuthError(401, "Invalid or expired Google credential.") };
    }
    if (!claims.emailVerified) {
        return { error: buildAuthError(401, "Google account email is not verified.") };
    }
    return {
        identity: {
            googleId: claims.googleId,
            email: claims.email,
            name: claims.name,
        },
    };
};

/**
 * Verifies a Google ID token signature, issuer, audience, and verified email claim.
 * @param {string} credential - Raw Google Identity Services ID token JWT.
 * @param {string} clientId - Configured Google OAuth 2.0 Web Client ID.
 * @returns {Promise<{ identity?: { googleId: string, email: string, name: string }, error?: object }>}
 */
const verifyGoogleIdToken = async (credential, clientId) => {
    try {
        const ticket = await getOAuthClient(clientId).verifyIdToken({
            idToken: credential,
            audience: clientId,
        });
        return validateGooglePayload(ticket.getPayload(), clientId);
    } catch {
        return { error: buildAuthError(401, "Invalid or expired Google credential.") };
    }
};

module.exports = {
    buildAuthError,
    getGoogleAuthConfig,
    verifyGoogleIdToken,
};

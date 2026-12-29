/**
 * @file Zero-dependency lazy loader and button renderer for Google Identity Services (GIS).
 * Uses a module-level credential delegate so GIS's singleton `initialize()` never holds
 * stale React closures across route transitions.
 */

export const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const MIN_BUTTON_WIDTH = 200;
const MAX_BUTTON_WIDTH = 400;
const DEFAULT_BUTTON_WIDTH = 320;

let scriptLoadPromise = null;
let initializedClientId = null;
let activeCredentialHandler = null;

const getGoogleIdApi = (win = globalThis.window) => win?.google?.accounts?.id || null;

/**
 * Clamps a candidate Google button pixel width to GIS's supported `[200, 400]` range.
 * @param {number} rawWidth - Measured container width in pixels.
 * @returns {number} Rounded pixel width between `200` and `400`.
 */
export const clampGoogleButtonWidth = (rawWidth) => {
  const numeric = Number(rawWidth);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return DEFAULT_BUTTON_WIDTH;
  }
  return Math.min(MAX_BUTTON_WIDTH, Math.max(MIN_BUTTON_WIDTH, Math.round(numeric)));
};

const handleGisCredentialResponse = (response) => {
  if (response?.credential && typeof activeCredentialHandler === 'function') {
    activeCredentialHandler(response.credential);
  }
};

/**
 * Lazily injects the Google Identity Services script once per page session.
 * Cleans up the script node and cached promise on error so subsequent retries can succeed.
 * @param {Document} [doc] - Document override for unit testing.
 * @param {Window} [win] - Window override for unit testing.
 * @returns {Promise<object>} Resolves with `window.google.accounts.id`.
 */
export const loadGoogleIdentityScript = (doc = globalThis.document, win = globalThis.window) => {
  const existingApi = getGoogleIdApi(win);
  if (existingApi) {
    return Promise.resolve(existingApi);
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }
  if (!doc?.createElement || !doc?.head?.appendChild) {
    return Promise.reject(new Error('Google Identity Services requires a browser document.'));
  }

  scriptLoadPromise = new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;

    script.onload = () => {
      const api = getGoogleIdApi(win);
      if (!api) {
        script.remove?.();
        scriptLoadPromise = null;
        reject(new Error('Google Identity Services script loaded without initializing API.'));
        return;
      }
      resolve(api);
    };

    script.onerror = () => {
      script.remove?.();
      scriptLoadPromise = null;
      reject(new Error('Failed to load Google Identity Services script.'));
    };

    doc.head.appendChild(script);
  });

  return scriptLoadPromise;
};

/**
 * Initializes GIS once per `clientId` and swaps the delegated credential handler on every call.
 * @param {string} clientId - Google OAuth 2.0 Web Client ID.
 * @param {(credential: string) => void} onCredential - Latest credential callback.
 * @param {Window} [win] - Window override for unit testing.
 * @returns {object | null} The GIS ID API when available.
 */
export const initializeGoogleIdentity = (clientId, onCredential, win = globalThis.window) => {
  const api = getGoogleIdApi(win);
  if (!api || !clientId) return null;

  activeCredentialHandler = onCredential;
  if (initializedClientId !== clientId) {
    api.initialize({
      client_id: clientId,
      callback: handleGisCredentialResponse,
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    initializedClientId = clientId;
  }
  return api;
};

/**
 * Renders the official Google Sign-In button into `containerEl`.
 * @param {HTMLElement} containerEl - Host DOM node for Google's iframe button.
 * @param {object} options - Rendering configuration.
 * @param {string} options.clientId - Google OAuth 2.0 Web Client ID.
 * @param {(credential: string) => void} options.onCredential - Callback invoked with the ID token.
 * @param {'outline' | 'filled_black' | 'filled_blue'} [options.theme='outline'] - GIS visual theme.
 * @param {string} [options.locale='en'] - Button UI locale (`'en'` or `'ar'`).
 * @param {'signin_with' | 'signup_with' | 'continue_with'} [options.text='signin_with'] - Button label variant.
 * @param {number} [options.width] - Desired width in pixels (clamped to `[200, 400]`).
 * @param {Window} [win] - Window override for unit testing.
 * @returns {boolean} `true` when the button was rendered.
 */
export const renderGoogleButton = (
  containerEl,
  { clientId, onCredential, theme = 'outline', locale = 'en', text = 'signin_with', width },
  win = globalThis.window
) => {
  if (!containerEl) return false;
  const api = initializeGoogleIdentity(clientId, onCredential, win);
  if (!api) return false;

  containerEl.innerHTML = '';
  api.renderButton(containerEl, {
    type: 'standard',
    theme,
    size: 'large',
    text,
    shape: 'rectangular',
    width: clampGoogleButtonWidth(width),
    locale,
  });
  return true;
};

/**
 * Disables GIS automatic account re-selection after sign-out. Safe no-op if GIS was never loaded.
 * @param {Window} [win] - Window override for unit testing.
 */
export const disableGoogleAutoSelect = (win = globalThis.window) => {
  try {
    getGoogleIdApi(win)?.disableAutoSelect?.();
  } catch {
    // Ignore third-party GIS state errors during logout.
  }
};

/**
 * Resets module-level GIS state for isolated unit tests.
 */
export const __resetGoogleIdentityForTests = () => {
  scriptLoadPromise = null;
  initializedClientId = null;
  activeCredentialHandler = null;
};

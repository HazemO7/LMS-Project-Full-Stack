/**
 * @file On-demand script loader for Google Identity Services (GIS) with deduplication
 * and failure cleanup so retries succeed after transient network errors.
 */

export const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let scriptLoadPromise = null;

/**
 * Safely reads `window.google.accounts.id` when the GIS script has initialized.
 * @param {Window} [win] - Window override for unit testing.
 * @returns {object | null} GIS ID API object or `null`.
 */
export const getGoogleIdApi = (win = globalThis.window) => win?.google?.accounts?.id || null;

const canInjectScript = (doc) =>
  Boolean(doc?.createElement) && Boolean(doc?.head?.appendChild);

const cleanupFailedScript = (script) => {
  script.remove?.();
  scriptLoadPromise = null;
};

const createGisScript = (doc) => {
  const script = doc.createElement('script');
  script.src = GIS_SCRIPT_SRC;
  script.async = true;
  script.defer = true;
  return script;
};

const attachScriptHandlers = (script, win, resolve, reject) => {
  script.onload = () => {
    const api = getGoogleIdApi(win);
    if (!api) {
      cleanupFailedScript(script);
      reject(new Error('Google Identity Services script loaded without initializing API.'));
      return;
    }
    resolve(api);
  };

  script.onerror = () => {
    cleanupFailedScript(script);
    reject(new Error('Failed to load Google Identity Services script.'));
  };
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
  if (existingApi) return Promise.resolve(existingApi);
  if (scriptLoadPromise) return scriptLoadPromise;
  if (!canInjectScript(doc)) {
    return Promise.reject(new Error('Google Identity Services requires a browser document.'));
  }

  scriptLoadPromise = new Promise((resolve, reject) => {
    const script = createGisScript(doc);
    attachScriptHandlers(script, win, resolve, reject);
    doc.head.appendChild(script);
  });

  return scriptLoadPromise;
};

/**
 * Resets cached script-load state for isolated unit tests.
 */
export const __resetGoogleScriptLoaderForTests = () => {
  scriptLoadPromise = null;
};

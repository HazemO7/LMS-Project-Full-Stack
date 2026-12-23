/**
 * @file Shared XMLHttpRequest upload transports for local multipart POST and direct-to-S3 PUT uploads.
 * Uses browser/Node-compatible globals (`globalThis.setTimeout`, `XMLHttpRequest`, `FormData`, `URL`)
 * so unit tests run directly under Node 22 without extra dependencies.
 */

export const DEFAULT_STALL_TIMEOUT_MS = 120_000;
export const DIRECT_UPLOAD_MAX_PROGRESS = 95;
// Deliberately omits the `Network error:` prefix so `translateServerError` does not blame the backend API.
export const DIRECT_NETWORK_ERROR_MESSAGE =
  'Direct upload failed: Could not connect to cloud storage. Check your network or storage CORS configuration.';
export const LOCAL_NETWORK_ERROR_MESSAGE =
  'Network error: Cannot connect to the server. Make sure the backend API is running.';
export const INVALID_PRESIGN_MESSAGE = 'Invalid presigned upload response from server.';

export const FORBIDDEN_DIRECT_HEADERS = new Set([
  'authorization',
  'cookie',
  'content-length',
  'host',
  'origin',
  'referer',
  'connection',
]);

const S3_ERROR_MESSAGES = {
  EntityTooLarge: 'Uploaded file exceeds maximum allowed size.',
  AccessDenied: 'Upload link expired or rejected by storage. Please retry.',
  ExpiredToken: 'Upload link expired or rejected by storage. Please retry.',
  SignatureDoesNotMatch: 'Upload link expired or rejected by storage. Please retry.',
  RequestExpired: 'Upload link expired or rejected by storage. Please retry.',
  RequestTimeout: 'Upload timed out. Please check your connection and try again.',
};

const XML_ENTITY_MAP = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

const XML_TAG_PATTERNS = {
  Code: /<Code>([\s\S]*?)<\/Code>/i,
  Message: /<Message>([\s\S]*?)<\/Message>/i,
};

/**
 * Builds an upload abort or inactivity-timeout error matching `fileUploaderActions` error codes.
 * @param {boolean} timedOut - `true` for stall timeout (`TIMEOUT`), `false` for user cancel (`ABORTED`).
 * @returns {Error & { code: 'TIMEOUT' | 'ABORTED' }}
 */
export const makeUploadAbortError = (timedOut) => {
  const err = new Error(
    timedOut
      ? 'Upload timed out. Please check your connection and try again.'
      : 'Upload cancelled'
  );
  err.code = timedOut ? 'TIMEOUT' : 'ABORTED';
  return err;
};

/**
 * Returns `true` when an error represents a cancelled fetch or XHR upload.
 * @param {unknown} error
 * @returns {boolean}
 */
export const isAbortError = (error) => {
  if (!error) return false;
  if (error.name === 'AbortError') return true;
  return error.code === 'ABORTED';
};

/**
 * Creates a normalized upload `Error` carrying the HTTP status code.
 * @param {Record<string, any> | null | undefined} data
 * @param {number} status
 * @returns {Error & { status: number }}
 */
export const createUploadError = (data, status) => {
  const err = new Error(data?.message || data?.msg || 'Failed to upload file');
  err.status = status;
  return err;
};

/**
 * Safely parses an XHR response string as JSON, returning `{}` when empty or malformed.
 * @param {string} text
 * @returns {Record<string, any>}
 */
export const parseXhrJson = (text) => {
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
};

/**
 * Decodes standard XML entities commonly returned in S3 error bodies.
 * @param {string} text
 * @returns {string}
 */
export const decodeXmlEntities = (text) =>
  String(text || '').replace(/&(amp|lt|gt|quot|#39);/g, (entity) => XML_ENTITY_MAP[entity] || entity);

/**
 * Extracts and decodes the text contents of a supported S3 XML error tag (`Code` or `Message`).
 * @param {string} text
 * @param {'Code' | 'Message'} tagName
 * @returns {string}
 */
export const extractXmlTag = (text, tagName) => {
  const pattern = XML_TAG_PATTERNS[tagName];
  if (!pattern) return '';
  const match = pattern.exec(String(text || ''));
  return match ? decodeXmlEntities(match[1]).trim() : '';
};

/**
 * Parses `<Code>` and `<Message>` fields from an S3 XML error response.
 * @param {string} text
 * @returns {{ code: string, message: string }}
 */
export const parseS3XmlError = (text) => ({
  code: extractXmlTag(text, 'Code'),
  message: extractXmlTag(text, 'Message'),
});

/**
 * Maps known S3 XML error codes to user-facing messages supported by `translateServerError`.
 * @param {string} code
 * @returns {string}
 */
export const mapS3ErrorCode = (code) => S3_ERROR_MESSAGES[code] || '';

const resolveJsonUploadMessage = (json) => json?.message || json?.msg || '';

/**
 * Converts a non-2xx direct storage XHR response (JSON or S3 XML) into a normalized upload error.
 * @param {XMLHttpRequest} xhr
 * @returns {Error & { status: number }}
 */
export const mapS3ErrorResponse = (xhr) => {
  const json = parseXhrJson(xhr.responseText);
  if (resolveJsonUploadMessage(json)) {
    return createUploadError(json, xhr.status);
  }
  const xml = parseS3XmlError(xhr.responseText);
  const message = mapS3ErrorCode(xml.code) || xml.message || 'Direct storage upload failed.';
  return createUploadError({ message }, xhr.status);
};

/**
 * Computes a clamped integer upload progress percentage in `[0, maxPct]`.
 * @param {number} loaded
 * @param {number} total
 * @param {number} [maxPct=100]
 * @returns {number}
 */
export const computeProgressPercent = (loaded, total, maxPct = 100) => {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const pct = Math.round((loaded / total) * maxPct);
  return Math.min(Math.max(pct, 0), maxPct);
};

/**
 * Returns `true` only for valid `http:` or `https:` URLs.
 * @param {unknown} rawUrl
 * @returns {boolean}
 */
export const isSafeHttpUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

const isPositiveDuration = (ms) => Number.isFinite(ms) && ms > 0;

/**
 * Creates an inactivity watchdog that aborts `xhr` if no progress fires within `stallMs`.
 * @param {XMLHttpRequest} xhr
 * @param {number} stallMs
 * @returns {{ arm: () => void, clear: () => void, dispose: () => void, didTimeout: () => boolean }}
 */
export const createStallWatchdog = (xhr, stallMs) => {
  let timerId = null;
  let timedOut = false;
  let disposed = false;

  const clear = () => {
    if (timerId !== null) {
      globalThis.clearTimeout(timerId);
      timerId = null;
    }
  };

  const dispose = () => {
    disposed = true;
    clear();
  };

  const arm = () => {
    clear();
    if (disposed) return;
    if (!isPositiveDuration(stallMs)) return;
    timerId = globalThis.setTimeout(() => {
      timedOut = true;
      xhr.abort();
    }, stallMs);
  };

  return { arm, clear, dispose, didTimeout: () => timedOut };
};

/**
 * Binds an `AbortSignal` to `handleAbort` and returns a cleanup callback.
 * @param {AbortSignal | undefined} signal
 * @param {() => void} handleAbort
 * @returns {() => void}
 */
export const bindAbortSignal = (signal, handleAbort) => {
  if (!signal) return () => {};
  signal.addEventListener('abort', handleAbort, { once: true });
  return () => signal.removeEventListener('abort', handleAbort);
};

const isHttpSuccess = (status) => status >= 200 && status < 300;

const isAllowedDirectHeader = (name, value) => {
  if (typeof value !== 'string' || value.length === 0) return false;
  return !FORBIDDEN_DIRECT_HEADERS.has(name.toLowerCase());
};

const applyDirectHeaders = (xhr, headers) => {
  if (!headers || typeof headers !== 'object') return;
  for (const [name, value] of Object.entries(headers)) {
    if (isAllowedDirectHeader(name, value)) {
      xhr.setRequestHeader(name, value);
    }
  }
};

const handleXhrProgress = ({ event, watchdog, onProgress, maxProgress }) => {
  watchdog.arm();
  if (event.lengthComputable && typeof onProgress === 'function') {
    onProgress(computeProgressPercent(event.loaded, event.total, maxProgress));
  }
};

const attachXhrHandlers = ({ xhr, watchdog, cleanup, config, resolve, reject }) => {
  xhr.upload.onprogress = (event) =>
    handleXhrProgress({
      event,
      watchdog,
      onProgress: config.onProgress,
      maxProgress: config.maxProgress,
    });
  xhr.onload = () => {
    cleanup();
    if (isHttpSuccess(xhr.status)) {
      resolve(config.parseSuccess(xhr));
    } else {
      reject(config.parseFailure(xhr));
    }
  };
  xhr.onerror = () => {
    cleanup();
    reject(new Error(config.networkErrorMessage));
  };
  xhr.onabort = () => {
    cleanup();
    reject(makeUploadAbortError(watchdog.didTimeout()));
  };
};

const executeXhrUpload = (config) =>
  new Promise((resolve, reject) => {
    const { signal, stallTimeoutMs = DEFAULT_STALL_TIMEOUT_MS } = config.options || {};
    if (signal?.aborted) {
      reject(makeUploadAbortError(false));
      return;
    }

    const xhr = new XMLHttpRequest();
    const watchdog = createStallWatchdog(xhr, stallTimeoutMs);
    const unbindAbort = bindAbortSignal(signal, () => xhr.abort());
    const cleanup = () => {
      watchdog.dispose();
      unbindAbort();
    };

    config.setupRequest(xhr);
    attachXhrHandlers({ xhr, watchdog, cleanup, config, resolve, reject });
    // Arm before send() so synchronous completions or throws cannot re-arm a cleared timer.
    watchdog.arm();
    try {
      xhr.send(config.body);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });

const attachBearerToken = (xhr, token) => {
  if (token) {
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
  }
};

/**
 * Uploads a single file as `multipart/form-data` (`file` field) to a local backend endpoint.
 * @param {{
 *   url: string,
 *   file: File | Blob,
 *   token?: string | null,
 *   onProgress?: (pct: number) => void,
 *   options?: { signal?: AbortSignal, stallTimeoutMs?: number },
 * }} params
 * @returns {Promise<Record<string, any>>}
 */
export const sendMultipartXhr = ({ url, file, token, onProgress, options = {} }) => {
  const formData = new FormData();
  formData.append('file', file);

  return executeXhrUpload({
    body: formData,
    onProgress,
    maxProgress: 100,
    networkErrorMessage: LOCAL_NETWORK_ERROR_MESSAGE,
    options,
    setupRequest: (xhr) => {
      xhr.open('POST', url);
      xhr.withCredentials = true;
      attachBearerToken(xhr, token);
    },
    parseSuccess: (xhr) => parseXhrJson(xhr.responseText),
    parseFailure: (xhr) => createUploadError(parseXhrJson(xhr.responseText), xhr.status),
  });
};

const isValidPutTarget = (url, method) => {
  if (!isSafeHttpUrl(url)) return false;
  return String(method || 'PUT').toUpperCase() === 'PUT';
};

/**
 * Uploads a raw `File`/`Blob` directly to a presigned S3 PUT URL without cookies or Bearer auth.
 * Forwards all allowed server-signed headers (including `Content-Type` and `x-amz-server-side-encryption`).
 * @param {{
 *   url: string,
 *   method?: string,
 *   headers?: Record<string, string>,
 *   file: File | Blob,
 *   onProgress?: (pct: number) => void,
 *   options?: { signal?: AbortSignal, stallTimeoutMs?: number },
 * }} params
 * @returns {Promise<{ ok: true }>}
 */
export const sendDirectPutXhr = ({
  url,
  method = 'PUT',
  headers = {},
  file,
  onProgress,
  options = {},
}) => {
  if (!isValidPutTarget(url, method)) {
    return Promise.reject(new Error(INVALID_PRESIGN_MESSAGE));
  }

  return executeXhrUpload({
    body: file,
    onProgress,
    maxProgress: DIRECT_UPLOAD_MAX_PROGRESS,
    networkErrorMessage: DIRECT_NETWORK_ERROR_MESSAGE,
    options,
    setupRequest: (xhr) => {
      xhr.open('PUT', url);
      xhr.withCredentials = false;
      applyDirectHeaders(xhr, headers);
    },
    parseSuccess: () => ({ ok: true }),
    parseFailure: mapS3ErrorResponse,
  });
};

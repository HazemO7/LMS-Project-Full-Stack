/**
 * @file Dual-mode upload orchestrator supporting backend capability discovery (`GET /api/files/config`),
 * local multipart fallback, and 3-step direct-to-S3 uploads (`presign` -> XHR `PUT` -> `complete`).
 */

import {
  DEFAULT_STALL_TIMEOUT_MS,
  INVALID_PRESIGN_MESSAGE,
  createUploadError,
  isAbortError,
  isSafeHttpUrl,
  makeUploadAbortError,
  sendDirectPutXhr,
  sendMultipartXhr,
} from './uploadTransport.js';

export const UPLOAD_CONFIG_TTL_MS = 60_000;
export const UPLOAD_CONFIG_TIMEOUT_MS = 10_000;
export const MAX_UPLOAD_FILENAME_LENGTH = 180;

export const UPLOAD_MODE_ENDPOINTS = {
  course: {
    localPath: '/files/upload',
    presignPath: '/files/presign',
    completePath: '/files/complete',
  },
  submission: {
    localPath: '/files/submission-upload',
    presignPath: '/files/submission-presign',
    completePath: '/files/submission-complete',
  },
  avatar: {
    localPath: '/users/me/avatar',
    presignPath: '/users/me/avatar/presign',
    completePath: '/users/me/avatar/complete',
  },
};

const DRIVER_MISMATCH_EXACT = 'Direct S3 upload is not enabled on the current storage driver';
const DRIVER_MISMATCH_PREFIX = 'Direct S3 upload is enabled;';

/**
 * Computes a non-reversible FNV-1a 32-bit hex digest to scope the config cache per auth token
 * without retaining raw JWT strings in memory.
 * @param {string | null | undefined} token
 * @returns {string}
 */
export const hashTokenScope = (token) => {
  if (!token) return 'anon';
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

const sliceSafeUtf16 = (str, maxLen) => {
  if (maxLen <= 0) return '';
  let end = Math.min(str.length, maxLen);
  const lastCode = str.charCodeAt(end - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    end -= 1;
  }
  return str.slice(0, end);
};

const stripControlChars = (text) => {
  let result = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      result += text[i];
    }
  }
  return result;
};

const truncateFilename = (cleaned) => {
  if (cleaned.length <= MAX_UPLOAD_FILENAME_LENGTH) return cleaned;
  const dotIdx = cleaned.lastIndexOf('.');
  if (dotIdx <= 0) return sliceSafeUtf16(cleaned, MAX_UPLOAD_FILENAME_LENGTH);
  const ext = cleaned.slice(dotIdx);
  if (ext.length >= MAX_UPLOAD_FILENAME_LENGTH) {
    return sliceSafeUtf16(cleaned, MAX_UPLOAD_FILENAME_LENGTH);
  }
  return `${sliceSafeUtf16(cleaned, MAX_UPLOAD_FILENAME_LENGTH - ext.length)}${ext}`;
};

/**
 * Strips path segments and control characters and truncates long names while preserving extensions.
 * @param {unknown} rawName
 * @returns {string}
 */
export const normalizeUploadFilename = (rawName) => {
  const base = String(rawName || 'file').split(/[\\/]/).pop() || 'file';
  const cleaned = stripControlChars(base).trim();
  if (!cleaned) return 'file';
  return truncateFilename(cleaned);
};

/**
 * Validates file presence and non-empty size before initiating presign or multipart upload requests.
 * @param {File | Blob | null | undefined} file
 * @returns {void}
 */
export const validateFileForUpload = (file) => {
  if (!file) {
    throw createUploadError({ message: 'No file uploaded' }, 400);
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    throw createUploadError({ message: 'Uploaded file must not be empty.' }, 415);
  }
};

/**
 * Returns `true` when `GET /api/files/config` returns a status indicating an older local-only backend.
 * @param {number} status
 * @returns {boolean}
 */
export const isFallbackConfigStatus = (status) =>
  status === 404 || status === 405 || status === 501;

/**
 * Detects backend 400 responses indicating the server's active storage driver changed after caching.
 * @param {unknown} error
 * @returns {boolean}
 */
export const isStorageDriverMismatchError = (error) => {
  if (error?.status !== 400) return false;
  if (typeof error?.message !== 'string') return false;
  if (error.message === DRIVER_MISMATCH_EXACT) return true;
  return error.message.startsWith(DRIVER_MISMATCH_PREFIX);
};

const assertNotAborted = (signal) => {
  if (signal?.aborted) {
    throw makeUploadAbortError(false);
  }
};

/**
 * Races `promise` against an `AbortSignal` without aborting the underlying shared promise.
 * @template T
 * @param {Promise<T>} promise
 * @param {AbortSignal | undefined} signal
 * @returns {Promise<T>}
 */
export const awaitWithAbort = (promise, signal) => {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(makeUploadAbortError(false));

  return new Promise((resolve, reject) => {
    const handleAbort = () => reject(makeUploadAbortError(false));
    signal.addEventListener('abort', handleAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', handleAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', handleAbort);
        reject(error);
      }
    );
  });
};

const isValidPresignData = (data) => {
  if (!data || typeof data !== 'object') return false;
  if (!isSafeHttpUrl(data.uploadUrl)) return false;
  if (typeof data.uploadTicket !== 'string' || data.uploadTicket.length === 0) return false;
  return String(data.method || 'PUT').toUpperCase() === 'PUT';
};

/**
 * Validates and normalizes the JSON response returned by `/presign` endpoints.
 * @param {any} response
 * @returns {{ method: 'PUT', uploadUrl: string, headers: Record<string, string>, uploadTicket: string, expiresAt: number | undefined }}
 */
export const validatePresignPayload = (response) => {
  const data = response?.data ?? response;
  if (!isValidPresignData(data)) {
    throw new Error(INVALID_PRESIGN_MESSAGE);
  }
  const headers = data.headers && typeof data.headers === 'object' ? data.headers : {};
  return {
    method: 'PUT',
    uploadUrl: data.uploadUrl,
    headers,
    uploadTicket: data.uploadTicket,
    expiresAt: data.expiresAt,
  };
};

const normalizeConfigPayload = (body) => {
  const data = body?.data ?? body;
  return {
    storageDriver: data?.storageDriver || 'local',
    directUpload: Boolean(data?.directUpload),
  };
};

const LOCAL_FALLBACK_CONFIG = { storageDriver: 'local', directUpload: false };

const isPositiveDuration = (ms) => Number.isFinite(ms) && ms > 0;

const resolveStepTimeoutMs = (options) => {
  if (options && options.stallTimeoutMs !== undefined) return options.stallTimeoutMs;
  return DEFAULT_STALL_TIMEOUT_MS;
};

const buildAuthJsonHeaders = (token) => ({
  'Content-Type': 'application/json',
  ...(token && { Authorization: `Bearer ${token}` }),
});

const createStepAbortController = (callerSignal, timeoutMs) => {
  const controller = new AbortController();
  let timedOut = false;
  let timerId = null;

  const handleCallerAbort = () => controller.abort();
  if (callerSignal) {
    callerSignal.addEventListener('abort', handleCallerAbort, { once: true });
  }
  if (isPositiveDuration(timeoutMs)) {
    timerId = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  const cleanup = () => {
    if (timerId !== null) {
      globalThis.clearTimeout(timerId);
      timerId = null;
    }
    if (callerSignal) {
      callerSignal.removeEventListener('abort', handleCallerAbort);
    }
  };

  return { signal: controller.signal, didTimeout: () => timedOut, cleanup };
};

const normalizeStepError = ({ error, callerSignal, didTimeout }) => {
  if (callerSignal?.aborted) return makeUploadAbortError(false);
  if (didTimeout()) return makeUploadAbortError(true);
  if (isAbortError(error)) return makeUploadAbortError(false);
  return error;
};

const isConfigFetchAbort = (error, signal) => isAbortError(error) || Boolean(signal?.aborted);

const startConfigDeadline = ({ controller, timeoutMs, onTimeout }) => {
  if (!isPositiveDuration(timeoutMs)) return () => {};
  const timerId = globalThis.setTimeout(() => {
    onTimeout();
    controller.abort();
  }, timeoutMs);
  return () => globalThis.clearTimeout(timerId);
};

const executeConfigFetch = async ({ url, headers, signal, fetchFn, parseError }) => {
  try {
    const res = await fetchFn(url, { method: 'GET', headers, credentials: 'include', signal });
    if (res.ok) return normalizeConfigPayload(await res.json());
    if (isFallbackConfigStatus(res.status)) return { ...LOCAL_FALLBACK_CONFIG };
    throw await parseError(res, 'Failed to load upload configuration');
  } catch (error) {
    if (isConfigFetchAbort(error, signal)) throw makeUploadAbortError(true);
    throw error;
  }
};

const executeJsonPost = async ({
  url,
  headers,
  body,
  fallbackMessage,
  signal,
  timeoutMs,
  fetchFn,
  parseError,
}) => {
  assertNotAborted(signal);
  const step = createStepAbortController(signal, timeoutMs);
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(body),
      signal: step.signal,
    });
    if (!res.ok) {
      throw await parseError(res, fallbackMessage);
    }
    return await res.json();
  } catch (error) {
    throw normalizeStepError({ error, callerSignal: signal, didTimeout: step.didTimeout });
  } finally {
    step.cleanup();
  }
};

const buildPresignBody = (file, courseId) => ({
  ...(courseId ? { courseId } : {}),
  originalName: normalizeUploadFilename(file.name),
  size: file.size,
  mimeType: file.type || '',
});

const notifyProgress = (onProgress, pct) => {
  if (typeof onProgress === 'function') {
    onProgress(pct);
  }
};

const shouldRetryDriverMismatch = (error, allowRetry, signal) => {
  if (!allowRetry) return false;
  if (signal?.aborted) return false;
  return isStorageDriverMismatchError(error);
};

/**
 * Creates a dual-mode upload client backed by injected HTTP and XHR transport dependencies.
 * @param {{
 *   baseUrl: string,
 *   fetchFn: typeof fetch,
 *   getToken: () => string | null,
 *   parseError: (res: Response, fallbackMessage: string) => Promise<Error>,
 *   sendMultipart?: typeof sendMultipartXhr,
 *   sendDirectPut?: typeof sendDirectPutXhr,
 *   now?: () => number,
 * }} deps
 */
export const createUploadClient = ({
  baseUrl,
  fetchFn,
  getToken,
  parseError,
  sendMultipart = sendMultipartXhr,
  sendDirectPut = sendDirectPutXhr,
  now = () => Date.now(),
  configTimeoutMs = UPLOAD_CONFIG_TIMEOUT_MS,
}) => {
  let configCache = null;
  let inFlightConfig = null;
  let cacheGen = 0;

  const resetUploadConfigCache = () => {
    cacheGen += 1;
    configCache = null;
    inFlightConfig = null;
  };

  const buildJsonHeaders = () => buildAuthJsonHeaders(getToken());

  const readSessionBoundToken = (expectedScope) => {
    const token = getToken();
    if (hashTokenScope(token) !== expectedScope) {
      throw makeUploadAbortError(false);
    }
    return token;
  };

  const storeConfigCache = (value, tokenScope, requestGen) => {
    // Skip caching if a reset or newer request superseded this discovery call.
    if (requestGen !== cacheGen) return value;
    configCache = {
      value,
      tokenScope,
      expiresAt: now() + UPLOAD_CONFIG_TTL_MS,
    };
    return value;
  };

  const isCacheFresh = (tokenScope) => {
    if (!configCache || configCache.tokenScope !== tokenScope) return false;
    return now() < configCache.expiresAt;
  };

  const isInFlightMatching = (tokenScope) =>
    Boolean(inFlightConfig && inFlightConfig.tokenScope === tokenScope);

  const clearInFlightEntry = (entry) => {
    if (inFlightConfig === entry) {
      inFlightConfig = null;
    }
  };

  const fetchFreshConfig = async ({ tokenScope, requestGen, signal }) => {
    const payload = await executeConfigFetch({
      url: `${baseUrl}/files/config`,
      headers: buildJsonHeaders(),
      signal,
      fetchFn,
      parseError,
    });
    return storeConfigCache(payload, tokenScope, requestGen);
  };

  const startConfigRequest = (tokenScope) => {
    cacheGen += 1;
    const requestGen = cacheGen;
    const controller = new AbortController();
    const entry = { promise: null, tokenScope };
    const clearDeadline = startConfigDeadline({
      controller,
      timeoutMs: configTimeoutMs,
      onTimeout: () => clearInFlightEntry(entry),
    });
    const promise = fetchFreshConfig({ tokenScope, requestGen, signal: controller.signal }).finally(() => {
      clearDeadline();
      clearInFlightEntry(entry);
    });
    // Prevent unhandled rejections if every caller aborts before the shared request settles.
    promise.catch(() => {});
    entry.promise = promise;
    inFlightConfig = entry;
    return promise;
  };

  const getUploadConfig = async ({ forceRefresh = false, signal } = {}) => {
    assertNotAborted(signal);
    const tokenScope = hashTokenScope(getToken());
    if (!forceRefresh && isCacheFresh(tokenScope)) {
      return configCache.value;
    }
    const promise =
      !forceRefresh && isInFlightMatching(tokenScope)
        ? inFlightConfig.promise
        : startConfigRequest(tokenScope);
    return awaitWithAbort(promise, signal);
  };

  const postJsonStep = ({ path, body, fallbackMessage, options, sessionScope }) => {
    const token = readSessionBoundToken(sessionScope);
    return executeJsonPost({
      url: `${baseUrl}${path}`,
      headers: buildAuthJsonHeaders(token),
      body,
      fallbackMessage,
      signal: options.signal,
      timeoutMs: resolveStepTimeoutMs(options),
      fetchFn,
      parseError,
    });
  };

  const uploadViaDirectS3 = async ({ mode, file, courseId, onProgress, options, sessionScope }) => {
    const { presignPath, completePath } = UPLOAD_MODE_ENDPOINTS[mode];
    const presignRes = await postJsonStep({
      path: presignPath,
      body: buildPresignBody(file, courseId),
      fallbackMessage: 'Failed to prepare file upload',
      options,
      sessionScope,
    });
    const presign = validatePresignPayload(presignRes);

    assertNotAborted(options.signal);
    readSessionBoundToken(sessionScope);
    await sendDirectPut({
      url: presign.uploadUrl,
      method: presign.method,
      headers: presign.headers,
      file,
      onProgress,
      options,
    });

    assertNotAborted(options.signal);
    const completeRes = await postJsonStep({
      path: completePath,
      body: { uploadTicket: presign.uploadTicket },
      fallbackMessage: 'Failed to finalize file upload',
      options,
      sessionScope,
    });
    notifyProgress(onProgress, 100);
    return completeRes;
  };

  const uploadViaLocalMultipart = ({ mode, file, courseId, onProgress, options, sessionScope }) => {
    const token = readSessionBoundToken(sessionScope);
    const { localPath } = UPLOAD_MODE_ENDPOINTS[mode];
    const query = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
    const url = `${baseUrl}${localPath}${query}`;
    return sendMultipart({ url, file, token, onProgress, options });
  };

  const executeModeUpload = (config, params) =>
    config.directUpload ? uploadViaDirectS3(params) : uploadViaLocalMultipart(params);

  const attemptUpload = async (params) => {
    const config = await getUploadConfig({
      forceRefresh: params.forceRefresh,
      signal: params.options.signal,
    });
    readSessionBoundToken(params.sessionScope);
    try {
      return await executeModeUpload(config, params);
    } catch (error) {
      if (shouldRetryDriverMismatch(error, params.allowRetry, params.options.signal)) {
        readSessionBoundToken(params.sessionScope);
        resetUploadConfigCache();
        notifyProgress(params.onProgress, 0);
        return attemptUpload({ ...params, forceRefresh: true, allowRetry: false });
      }
      throw error;
    }
  };

  const upload = async ({ mode = 'course', file, courseId, onProgress, options = {} }) => {
    if (!UPLOAD_MODE_ENDPOINTS[mode]) {
      throw new Error('Invalid upload mode');
    }
    validateFileForUpload(file);
    assertNotAborted(options.signal);
    const sessionScope = hashTokenScope(getToken());
    return attemptUpload({
      mode,
      file,
      courseId,
      onProgress,
      options,
      sessionScope,
      forceRefresh: false,
      allowRetry: true,
    });
  };

  return {
    getUploadConfig,
    resetUploadConfigCache,
    upload,
  };
};

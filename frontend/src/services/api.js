const BASE_URL = import.meta.env.VITE_API_URL || '/api';

const getHeaders = (tokenOverride) => {
  const token = tokenOverride !== undefined ? tokenOverride : localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token && { Authorization: `Bearer ${token}` }),
  };
};

const customFetch = async (url, options) => {
  try {
    return await fetch(url, options);
  } catch (error) {
    if (error.message === 'Failed to fetch' || error.name === 'TypeError') {
      throw new Error('Network error: Cannot connect to the server. Make sure the backend API is running.');
    }
    throw error;
  }
};

const parseError = async (res, fallbackMessage) => {
  const data = await res.json().catch(() => ({}));
  const error = new Error(data.msg || data.message || fallbackMessage);
  error.status = res.status;
  if (data.code !== undefined) {
    error.code = data.code;
  }
  if (data.remainingAttempts !== undefined) {
    error.remainingAttempts = data.remainingAttempts;
  }
  if (data.lockedUntil !== undefined) {
    error.lockedUntil = data.lockedUntil;
  }
  return error;
};

const requestJson = async (path, options, fallbackMessage, allowEmpty = false) => {
  const res = await customFetch(`${BASE_URL}${path}`, options);
  if (!res.ok) throw await parseError(res, fallbackMessage);
  return allowEmpty ? res.json().catch(() => ({})) : res.json();
};

const jsonOptions = (method, body, extra = {}) => ({
  method,
  headers: getHeaders(),
  ...(body !== undefined && { body: JSON.stringify(body) }),
  ...extra,
});

export const authAPI = {
  login: (credentials) =>
    requestJson('/auth/login', jsonOptions('POST', credentials, { credentials: 'include' }), 'Login failed'),
  register: (userData) =>
    requestJson('/auth/register', jsonOptions('POST', userData), 'Registration failed'),
  logout: async (tokenOverride) => {
    const res = await customFetch(`${BASE_URL}/auth/logout`, {
      method: 'POST',
      headers: getHeaders(tokenOverride),
      credentials: 'include',
    });
    if (!res.ok) return {};
    return res.json().catch(() => ({}));
  },
  forgotPassword: (email) =>
    requestJson(
      '/auth/forgot-password',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) },
      'Request failed. Please try again.',
      true
    ),
  resetPassword: (token, password) =>
    requestJson(
      `/auth/reset-password/${token}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ password }),
      },
      'Password reset failed. The link may be invalid or expired.',
      true
    ),
  changePassword: ({ currentPassword, newPassword }) =>
    requestJson(
      '/auth/change-password',
      jsonOptions('PUT', { currentPassword, newPassword }, { credentials: 'include' }),
      'Failed to change password',
      true
    ),
};

const parseXhrJson = (text) => {
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
};

const createUploadError = (data, status) => {
  const err = new Error(data?.message || data?.msg || 'Failed to upload file');
  err.status = status;
  return err;
};

const makeUploadAbortError = (timedOut) => {
  const err = new Error(
    timedOut
      ? 'Upload timed out. Please check your connection and try again.'
      : 'Upload cancelled'
  );
  err.code = timedOut ? 'TIMEOUT' : 'ABORTED';
  return err;
};

const createStallWatchdog = (xhr, stallMs) => {
  let timerId = null;
  let timedOut = false;

  const clear = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  };

  const arm = () => {
    clear();
    if (!Number.isFinite(stallMs) || stallMs <= 0) return;
    timerId = window.setTimeout(() => {
      timedOut = true;
      xhr.abort();
    }, stallMs);
  };

  return { arm, clear, didTimeout: () => timedOut };
};

const extractFileId = (fileId) => {
  if (!fileId) return '';
  if (typeof fileId === 'string') return fileId;
  return fileId._id || fileId.id || '';
};

const attachUploadAuthHeader = (xhr) => {
  const token = localStorage.getItem('token');
  if (token) {
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
  }
};

const bindAbortSignal = (signal, handleAbort) => {
  if (signal) signal.addEventListener('abort', handleAbort, { once: true });
};

const attachUploadProgressHandler = (xhr, watchdog, onProgress) => {
  xhr.upload.onprogress = (e) => {
    watchdog.arm();
    if (e.lengthComputable && typeof onProgress === 'function') {
      onProgress(Math.round((e.loaded / e.total) * 100));
    }
  };
};

const attachUploadCompletionHandlers = ({ xhr, cleanup, watchdog, resolve, reject }) => {
  xhr.onload = () => {
    cleanup();
    const data = parseXhrJson(xhr.responseText);
    if (xhr.status >= 200 && xhr.status < 300) {
      resolve(data);
    } else {
      reject(createUploadError(data, xhr.status));
    }
  };
  xhr.onerror = () => {
    cleanup();
    reject(new Error('Network error: Cannot connect to the server. Make sure the backend API is running.'));
  };
  xhr.onabort = () => {
    cleanup();
    reject(makeUploadAbortError(watchdog.didTimeout()));
  };
};

const uploadFileToEndpoint = (endpointPath, { file, courseId, onProgress, options = {} }) =>
  new Promise((resolve, reject) => {
    const { signal, stallTimeoutMs = 120_000 } = options;
    if (signal?.aborted) {
      reject(makeUploadAbortError(false));
      return;
    }

    const xhr = new XMLHttpRequest();
    const formData = new FormData();
    formData.append('file', file);

    const watchdog = createStallWatchdog(xhr, stallTimeoutMs);
    const handleAbort = () => xhr.abort();
    const cleanup = () => {
      watchdog.clear();
      if (signal) signal.removeEventListener('abort', handleAbort);
    };
    bindAbortSignal(signal, handleAbort);

    xhr.open('POST', `${BASE_URL}${endpointPath}?courseId=${encodeURIComponent(courseId)}`);
    xhr.withCredentials = true;
    attachUploadAuthHeader(xhr);
    attachUploadProgressHandler(xhr, watchdog, onProgress);
    attachUploadCompletionHandlers({ xhr, cleanup, watchdog, resolve, reject });

    xhr.send(formData);
    watchdog.arm();
  });

export const filesAPI = {
  getFileUrl: (fileId, options = {}) => {
    const id = extractFileId(fileId);
    if (!id) return '';
    const suffix = options?.download ? '?download=1' : '';
    return `${BASE_URL}/files/${encodeURIComponent(id)}${suffix}`;
  },
  createSession: (courseId) =>
    requestJson(
      '/files/session',
      jsonOptions('POST', { courseId }, { credentials: 'include' }),
      'Failed to establish media session'
    ),
  deleteFile: (fileId) =>
    requestJson(
      `/files/${encodeURIComponent(fileId)}`,
      jsonOptions('DELETE', undefined, { credentials: 'include' }),
      'Failed to delete file',
      true
    ),
  upload: (file, courseId, onProgress, options = {}) =>
    uploadFileToEndpoint('/files/upload', { file, courseId, onProgress, options }),
  uploadSubmission: (file, courseId, onProgress, options = {}) =>
    uploadFileToEndpoint('/files/submission-upload', { file, courseId, onProgress, options }),
};

export const coursesAPI = {
  getAll: (page = 1, limit = 10, search = '', options = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit), search });
    if (options?.includeManageable) params.set('includeManageable', 'true');
    return requestJson(`/courses?${params.toString()}`, { headers: getHeaders() }, 'Failed to fetch courses');
  },
  getMyCourses: () =>
    requestJson('/my-courses', { headers: getHeaders() }, 'Failed to fetch enrolled courses'),
  getById: (id) =>
    requestJson(`/courses/${id}`, { headers: getHeaders() }, 'Failed to fetch course'),
  getByIdFull: (id) =>
    requestJson(`/courses/${id}/full`, { headers: getHeaders() }, 'Failed to fetch course details'),
  enroll: (id) =>
    requestJson(`/courses/${id}/enroll`, jsonOptions('POST'), 'Failed to enroll'),
  create: (courseData) =>
    requestJson('/courses', jsonOptions('POST', courseData), 'Failed to create course'),
  update: (id, courseData) =>
    requestJson(`/courses/${id}`, jsonOptions('PUT', courseData), 'Failed to update course'),
  delete: (id) =>
    requestJson(`/courses/${id}`, jsonOptions('DELETE'), 'Failed to delete course'),
};

export const modulesAPI = {
  create: (moduleData) =>
    requestJson('/modules', jsonOptions('POST', moduleData), 'Failed to create module'),
  update: (id, moduleData) =>
    requestJson(`/modules/${id}`, jsonOptions('PUT', moduleData), 'Failed to update module'),
  delete: (id) =>
    requestJson(`/modules/${id}`, jsonOptions('DELETE'), 'Failed to delete module'),
};

export const lessonsAPI = {
  create: (lessonData) =>
    requestJson('/lessons', jsonOptions('POST', lessonData), 'Failed to create lesson'),
  update: (id, lessonData) =>
    requestJson(`/lessons/${id}`, jsonOptions('PUT', lessonData), 'Failed to update lesson'),
  delete: (id) =>
    requestJson(`/lessons/${id}`, jsonOptions('DELETE'), 'Failed to delete lesson'),
};

export const quizzesAPI = {
  listByCourse: (courseId) =>
    requestJson(
      `/courses/${encodeURIComponent(courseId)}/quizzes`,
      { headers: getHeaders() },
      'Failed to load course quizzes'
    ),
  getById: (id) =>
    requestJson(`/quizzes/${encodeURIComponent(id)}`, { headers: getHeaders() }, 'Failed to load quiz'),
  create: (quizData) =>
    requestJson('/quizzes', jsonOptions('POST', quizData), 'Failed to create quiz'),
  update: (id, quizData) =>
    requestJson(`/quizzes/${encodeURIComponent(id)}`, jsonOptions('PUT', quizData), 'Failed to update quiz'),
  delete: (id) =>
    requestJson(`/quizzes/${encodeURIComponent(id)}`, jsonOptions('DELETE'), 'Failed to delete quiz'),
  startAttempt: (quizId) =>
    requestJson(`/quizzes/${encodeURIComponent(quizId)}/attempts`, jsonOptions('POST'), 'Failed to start quiz attempt'),
  getAttempt: (attemptId) =>
    requestJson(
      `/quizzes/attempts/${encodeURIComponent(attemptId)}`,
      { headers: getHeaders() },
      'Failed to load quiz attempt'
    ),
  submitAttempt: (attemptId, answers) =>
    requestJson(
      `/quizzes/attempts/${encodeURIComponent(attemptId)}/submit`,
      jsonOptions('POST', { answers }),
      'Failed to submit quiz attempt'
    ),
};

export const assignmentsAPI = {
  listByCourse: (courseId) =>
    requestJson(
      `/courses/${encodeURIComponent(courseId)}/assignments`,
      { headers: getHeaders() },
      'Failed to load course assignments'
    ),
  getById: (id) =>
    requestJson(
      `/assignments/${encodeURIComponent(id)}`,
      { headers: getHeaders() },
      'Failed to load assignment'
    ),
  create: (assignmentData) =>
    requestJson('/assignments', jsonOptions('POST', assignmentData), 'Failed to create assignment'),
  update: (id, assignmentData) =>
    requestJson(
      `/assignments/${encodeURIComponent(id)}`,
      jsonOptions('PUT', assignmentData),
      'Failed to update assignment'
    ),
  delete: (id) =>
    requestJson(`/assignments/${encodeURIComponent(id)}`, jsonOptions('DELETE'), 'Failed to delete assignment'),
  upsertSubmission: (assignmentId, payload) =>
    requestJson(
      `/assignments/${encodeURIComponent(assignmentId)}/submission`,
      jsonOptions('PUT', payload),
      'Failed to submit assignment'
    ),
  listSubmissions: (assignmentId, status = 'all') =>
    requestJson(
      `/assignments/${encodeURIComponent(assignmentId)}/submissions?status=${encodeURIComponent(status || 'all')}`,
      { headers: getHeaders() },
      'Failed to load submissions'
    ),
  gradeSubmission: (submissionId, payload) =>
    requestJson(
      `/assignments/submissions/${encodeURIComponent(submissionId)}/grade`,
      jsonOptions('PATCH', payload),
      'Failed to save grade'
    ),
};

export const progressAPI = {
  getCourseProgress: (courseId) =>
    requestJson(`/courses/${courseId}/progress`, { headers: getHeaders() }, 'Failed to fetch progress'),
  completeLesson: (lessonId, courseId) =>
    requestJson(`/lessons/${lessonId}/complete`, jsonOptions('POST', { courseId }), 'Failed to update lesson completion'),
};

export const usersAPI = {
  getMe: () => requestJson('/users/me', { headers: getHeaders() }, 'Failed to fetch user profile'),
  updateMe: (userData) =>
    requestJson('/users/me', jsonOptions('PATCH', userData), 'Failed to update profile'),
};

export const adminAPI = {
  getStats: () =>
    requestJson('/admin/stats', { headers: getHeaders() }, 'Failed to load platform stats'),
  getUsers: ({ page = 1, limit = 10, role = 'all', status = 'all', search = '', cursor = '', cursorMode = false } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit), role, status, search });
    if (cursor) params.set('cursor', cursor);
    if (cursorMode) params.set('cursorMode', 'true');
    return requestJson(`/admin/users?${params.toString()}`, { headers: getHeaders() }, 'Failed to load users');
  },
  createUser: (payload) =>
    requestJson('/admin/users', jsonOptions('POST', payload), 'Failed to create user'),
  updateUserRole: (userId, role) =>
    requestJson(`/admin/users/${userId}/role`, jsonOptions('PATCH', { role }), 'Failed to update user role'),
  updateUserStatus: (userId, payload) =>
    requestJson(`/admin/users/${userId}/status`, jsonOptions('PATCH', payload), 'Failed to update user status'),
  deleteUser: (userId) =>
    requestJson(`/admin/users/${userId}`, jsonOptions('DELETE'), 'Failed to delete user'),
  getCourses: ({ page = 1, limit = 10, search = '' } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit), search });
    return requestJson(`/admin/courses?${params.toString()}`, { headers: getHeaders() }, 'Failed to load courses');
  },
  transferCourse: (courseId, newInstructorId) =>
    requestJson(`/admin/courses/${courseId}/transfer`, jsonOptions('PATCH', { newInstructorId }), 'Failed to transfer course ownership'),
  getCourseEnrollments: (courseId) =>
    requestJson(`/admin/courses/${courseId}/enrollments`, { headers: getHeaders() }, 'Failed to load enrollments'),
  enrollUser: (courseId, payload) =>
    requestJson(`/admin/courses/${courseId}/enrollments`, jsonOptions('POST', payload), 'Failed to enroll user'),
  unenrollUser: (courseId, userId) =>
    requestJson(`/admin/courses/${courseId}/enrollments/${userId}`, jsonOptions('DELETE'), 'Failed to remove enrollment'),
  getSettings: () =>
    requestJson('/admin/settings', { headers: getHeaders() }, 'Failed to load platform settings'),
  updateSettings: (payload) =>
    requestJson('/admin/settings', jsonOptions('PUT', payload), 'Failed to update platform settings'),
  getAuditLogs: ({ page = 1, limit = 15, action = 'all' } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit), action });
    return requestJson(`/admin/audit-logs?${params.toString()}`, { headers: getHeaders() }, 'Failed to load audit logs');
  },
};

const hasQueryValue = (value) => value !== undefined && value !== null && value !== '';

const buildQueryString = (entries) => {
  const params = new URLSearchParams();
  for (const [key, value] of entries) {
    if (hasQueryValue(value)) params.set(key, String(value));
  }
  return params.toString();
};

const getBlobHeaders = () => {
  const token = localStorage.getItem('token');
  return {
    Accept: 'text/csv, application/json',
    ...(token && { Authorization: `Bearer ${token}` }),
  };
};

const stripOuterQuotes = (value) => value.trim().replace(/^"(.*)"$/, '$1').trim();

const tryDecodeUriComponent = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
};

const parseFilenameStar = (disposition) => {
  const rawMatch = disposition.match(/filename\*\s*=\s*([^;\r\n]+)/i);
  if (!rawMatch) return '';
  const unquoted = stripOuterQuotes(rawMatch[1]);
  const valueMatch = unquoted.match(/^(?:[^';\s]*'[^';\s]*')?(.*)$/);
  if (!valueMatch) return '';
  const cleaned = stripOuterQuotes(valueMatch[1]);
  if (!cleaned) return '';
  return tryDecodeUriComponent(cleaned).trim();
};

const parsePlainFilename = (disposition) => {
  const quoted = disposition.match(/(?:^|;\s*)filename\s*=\s*"([^"\r\n]+)"/i);
  if (quoted && quoted[1].trim()) return quoted[1].trim();
  const unquoted = disposition.match(/(?:^|;\s*)filename\s*=\s*([^;\r\n"]+)/i);
  if (unquoted && unquoted[1].trim()) return unquoted[1].trim();
  return '';
};

const extractContentDispositionFilename = (disposition, fallbackFilename) => {
  const header = String(disposition || '');
  return parseFilenameStar(header) || parsePlainFilename(header) || fallbackFilename;
};

export const downloadBlob = async (
  path,
  fallbackFilename = 'download.csv',
  fallbackError = 'Failed to download file'
) => {
  const res = await customFetch(`${BASE_URL}${path}`, {
    method: 'GET',
    headers: getBlobHeaders(),
  });
  if (!res.ok) throw await parseError(res, fallbackError);
  const blob = await res.blob();
  const filename = extractContentDispositionFilename(
    res.headers.get('Content-Disposition') || '',
    fallbackFilename
  );
  return { blob, filename };
};

export const instructorAPI = {
  getDashboard: ({ scope = 'mine', status = 'all', page = 1, limit = 25 } = {}) => {
    const query = buildQueryString([
      ['scope', scope],
      ['status', status],
      ['page', page],
      ['limit', limit],
    ]);
    return requestJson(
      `/instructor/dashboard?${query}`,
      { headers: getHeaders() },
      'Failed to load instructor dashboard'
    );
  },
  getPendingSubmissions: ({ scope = 'mine', courseId = '', page = 1, limit = 25 } = {}) => {
    const query = buildQueryString([
      ['scope', scope],
      ['courseId', courseId],
      ['page', page],
      ['limit', limit],
    ]);
    return requestJson(
      `/instructor/pending-submissions?${query}`,
      { headers: getHeaders() },
      'Failed to load pending submissions'
    );
  },
};

const GRADEBOOK_QUERY_DEFAULTS = {
  page: 1,
  limit: 25,
  search: '',
  sort: 'enrolled_desc',
};

const mergeDefinedOptions = (defaults, options) => {
  const merged = { ...defaults };
  for (const [key, value] of Object.entries(options || {})) {
    if (value !== undefined && value !== null) merged[key] = value;
  }
  return merged;
};

const buildGradebookQuery = (options) => {
  const opts = mergeDefinedOptions(GRADEBOOK_QUERY_DEFAULTS, options);
  const trimmedSearch = opts.search ? String(opts.search).trim() : '';
  return buildQueryString([
    ['page', opts.page],
    ['limit', opts.limit],
    ['search', trimmedSearch],
    ['sort', opts.sort],
  ]);
};

export const gradebookAPI = {
  getCourseGradebook: (courseId, options) =>
    requestJson(
      `/courses/${encodeURIComponent(courseId)}/gradebook?${buildGradebookQuery(options)}`,
      { headers: getHeaders() },
      'Failed to load course gradebook'
    ),
  exportCourseGradebookCsv: (courseId, fallbackFilename = 'gradebook.csv') =>
    downloadBlob(
      `/courses/${encodeURIComponent(courseId)}/gradebook/export`,
      fallbackFilename,
      'Failed to export course gradebook'
    ),
};

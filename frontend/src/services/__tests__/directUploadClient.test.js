/**
 * @file Node 22 unit tests for `directUploadClient.js` and S3/upload Arabic error localization.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_UPLOAD_FILENAME_LENGTH,
  UPLOAD_CONFIG_TTL_MS,
  awaitWithAbort,
  createUploadClient,
  hashTokenScope,
  isFallbackConfigStatus,
  isStorageDriverMismatchError,
  normalizeUploadFilename,
  validateFileForUpload,
  validatePresignPayload,
} from '../directUploadClient.js';
import { DIRECT_NETWORK_ERROR_MESSAGE } from '../uploadTransport.js';
import { translateServerError } from '../../i18n/translations.js';

const jsonResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const defaultParseError = async (res, fallback) => {
  const data = await res.json().catch(() => ({}));
  const err = new Error(data.msg || data.message || fallback);
  err.status = res.status;
  return err;
};

const makeFile = (content = 'data', name = 'slides.pdf', type = 'application/pdf') =>
  new File([content], name, { type });

const makeS3Presign = (overrides = {}) => ({
  status: 'success',
  data: {
    mode: 's3',
    method: 'PUT',
    uploadUrl: 'https://bucket.s3.eu-central-1.amazonaws.com/staging/id.pdf?sig=1',
    headers: {
      'Content-Type': 'application/pdf',
      'x-amz-server-side-encryption': 'AES256',
    },
    uploadTicket: 'ticket-jwt-123',
    expiresAt: Date.now() + 300_000,
    ...overrides,
  },
});

const makeClient = (overrides = {}) => {
  const calls = { fetch: [], multipart: [], directPut: [] };
  let token = 'token-user-1';
  let currentTime = 1_000;

  const client = createUploadClient({
    baseUrl: '/api',
    fetchFn: async (url, init) => {
      calls.fetch.push({ url, init });
      if (overrides.fetchFn) return overrides.fetchFn(url, init, calls.fetch.length);
      return jsonResponse(200, { status: 'success', data: { storageDriver: 'local', directUpload: false } });
    },
    getToken: () => token,
    parseError: defaultParseError,
    sendMultipart: async (params) => {
      calls.multipart.push(params);
      if (overrides.sendMultipart) return overrides.sendMultipart(params, calls.multipart.length);
      params.onProgress?.(100);
      return { status: 'success', data: { _id: 'local-asset' } };
    },
    sendDirectPut: async (params) => {
      calls.directPut.push(params);
      if (overrides.sendDirectPut) return overrides.sendDirectPut(params, calls.directPut.length);
      params.onProgress?.(95);
      return { ok: true };
    },
    now: () => currentTime,
    ...(overrides.configTimeoutMs !== undefined && { configTimeoutMs: overrides.configTimeoutMs }),
  });

  return {
    client,
    calls,
    setToken: (next) => {
      token = next;
    },
    advanceTime: (ms) => {
      currentTime += ms;
    },
  };
};

test('pure helpers validate files, normalize names, scope tokens, and validate presign payloads', () => {
  assert.equal(hashTokenScope(null), 'anon');
  assert.equal(hashTokenScope('abc'), hashTokenScope('abc'));
  assert.notEqual(hashTokenScope('abc'), hashTokenScope('xyz'));

  assert.equal(normalizeUploadFilename('C:\\fakepath\\bad\u0000name\u007f.pdf'), 'badname.pdf');
  assert.equal(normalizeUploadFilename('   '), 'file');
  const longName = `${'a'.repeat(250)}.mp4`;
  const truncated = normalizeUploadFilename(longName);
  assert.equal(truncated.length, MAX_UPLOAD_FILENAME_LENGTH);
  assert.equal(truncated.endsWith('.mp4'), true);

  assert.throws(() => validateFileForUpload(null), { status: 400, message: 'No file uploaded' });
  assert.throws(() => validateFileForUpload(makeFile('', 'empty.pdf')), {
    status: 415,
    message: 'Uploaded file must not be empty.',
  });

  assert.equal(isFallbackConfigStatus(404), true);
  assert.equal(isFallbackConfigStatus(405), true);
  assert.equal(isFallbackConfigStatus(501), true);
  assert.equal(isFallbackConfigStatus(401), false);

  assert.equal(
    isStorageDriverMismatchError({
      status: 400,
      message: 'Direct S3 upload is enabled; use /api/files/presign and /api/files/complete',
    }),
    true
  );
  assert.equal(
    isStorageDriverMismatchError({
      status: 400,
      message: 'Direct S3 upload is not enabled on the current storage driver',
    }),
    true
  );
  assert.equal(isStorageDriverMismatchError({ status: 400, message: 'Other error' }), false);

  assert.throws(() => validatePresignPayload({ data: { uploadUrl: 'ftp://bad', uploadTicket: 't' } }));
  assert.throws(() => validatePresignPayload({ data: { uploadUrl: 'https://ok', uploadTicket: '' } }));
  assert.throws(() =>
    validatePresignPayload({ data: { uploadUrl: 'https://ok', uploadTicket: 't', method: 'POST' } })
  );
});

test('getUploadConfig caches within TTL, deduplicates in-flight calls, and resets on token change', async () => {
  let resolveConfig;
  const ctx = makeClient({
    fetchFn: () =>
      new Promise((resolve) => {
        resolveConfig = resolve;
      }),
  });

  const p1 = ctx.client.getUploadConfig();
  const p2 = ctx.client.getUploadConfig();
  assert.equal(ctx.calls.fetch.length, 1);
  assert.equal(ctx.calls.fetch[0].url, '/api/files/config');
  assert.equal(ctx.calls.fetch[0].init.credentials, 'include');
  assert.equal(ctx.calls.fetch[0].init.headers.Authorization, 'Bearer token-user-1');

  resolveConfig(jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } }));
  const [c1, c2] = await Promise.all([p1, p2]);
  assert.deepEqual(c1, { storageDriver: 's3', directUpload: true });
  assert.deepEqual(c2, c1);

  await ctx.client.getUploadConfig();
  assert.equal(ctx.calls.fetch.length, 1);

  ctx.advanceTime(UPLOAD_CONFIG_TTL_MS + 1);
  const p3 = ctx.client.getUploadConfig();
  resolveConfig(jsonResponse(200, { status: 'success', data: { storageDriver: 'local', directUpload: false } }));
  assert.deepEqual(await p3, { storageDriver: 'local', directUpload: false });
  assert.equal(ctx.calls.fetch.length, 2);

  ctx.setToken('token-user-2');
  const p4 = ctx.client.getUploadConfig();
  resolveConfig(jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } }));
  assert.deepEqual(await p4, { storageDriver: 's3', directUpload: true });
  assert.equal(ctx.calls.fetch.length, 3);

  ctx.client.resetUploadConfigCache();
  const p5 = ctx.client.getUploadConfig();
  resolveConfig(jsonResponse(200, { status: 'success', data: { storageDriver: 'local', directUpload: false } }));
  assert.deepEqual(await p5, { storageDriver: 'local', directUpload: false });
  assert.equal(ctx.calls.fetch.length, 4);
});

test('getUploadConfig falls back on 404/405/501 and does not cache 401/500 errors', async () => {
  for (const status of [404, 405, 501]) {
    const ctx = makeClient({ fetchFn: async () => jsonResponse(status, { message: 'Not found' }) });
    const cfg = await ctx.client.getUploadConfig();
    assert.deepEqual(cfg, { storageDriver: 'local', directUpload: false });
    await ctx.client.getUploadConfig();
    assert.equal(ctx.calls.fetch.length, 1);
  }

  const ctx = makeClient({
    fetchFn: async (_url, _init, attempt) =>
      attempt === 1
        ? jsonResponse(401, { message: 'Unauthorized' })
        : jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } }),
  });
  await assert.rejects(ctx.client.getUploadConfig(), { status: 401, message: 'Unauthorized' });
  const recovered = await ctx.client.getUploadConfig();
  assert.deepEqual(recovered, { storageDriver: 's3', directUpload: true });
  assert.equal(ctx.calls.fetch.length, 2);
});

test('aborting one caller during shared config fetch does not abort sibling caller', async () => {
  let resolveConfig;
  const ctx = makeClient({
    fetchFn: () =>
      new Promise((resolve) => {
        resolveConfig = resolve;
      }),
  });
  const abortA = new AbortController();
  const pA = ctx.client.getUploadConfig({ signal: abortA.signal });
  const pB = ctx.client.getUploadConfig();

  abortA.abort();
  await assert.rejects(pA, { code: 'ABORTED' });

  resolveConfig(jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } }));
  assert.deepEqual(await pB, { storageDriver: 's3', directUpload: true });
});

test('awaitWithAbort rejects cleanly on pre-aborted signals', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(awaitWithAbort(Promise.resolve('ok'), controller.signal), { code: 'ABORTED' });
});

test('upload dispatches course and submission uploads to local multipart endpoints', async () => {
  const ctx = makeClient();
  const file = makeFile();

  await ctx.client.upload({ mode: 'course', file, courseId: 'c/1' });
  await ctx.client.upload({ mode: 'submission', file, courseId: 'c/2' });

  assert.equal(ctx.calls.multipart.length, 2);
  assert.equal(ctx.calls.multipart[0].url, '/api/files/upload?courseId=c%2F1');
  assert.equal(ctx.calls.multipart[1].url, '/api/files/submission-upload?courseId=c%2F2');
  assert.equal(ctx.calls.directPut.length, 0);
});

test('upload runs 3-step direct S3 flow for course and submission with headers and progress 100', async () => {
  const progress = [];
  const ctx = makeClient({
    fetchFn: async (url) => {
      if (url === '/api/files/config') {
        return jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } });
      }
      if (url.endsWith('presign')) {
        return jsonResponse(200, makeS3Presign());
      }
      return jsonResponse(201, { status: 'success', data: { _id: 's3-asset', status: 'pending' } });
    },
  });

  const courseRes = await ctx.client.upload({
    mode: 'course',
    file: makeFile('bytes', 'deck.pdf', 'application/pdf'),
    courseId: 'course-1',
    onProgress: (pct) => progress.push(pct),
  });
  assert.deepEqual(courseRes, { status: 'success', data: { _id: 's3-asset', status: 'pending' } });
  assert.deepEqual(progress, [95, 100]);

  const submissionRes = await ctx.client.upload({
    mode: 'submission',
    file: makeFile('bytes', 'work.pdf', 'application/pdf'),
    courseId: 'course-2',
  });
  assert.deepEqual(submissionRes, { status: 'success', data: { _id: 's3-asset', status: 'pending' } });

  const urls = ctx.calls.fetch.map((call) => call.url);
  assert.deepEqual(urls, [
    '/api/files/config',
    '/api/files/presign',
    '/api/files/complete',
    '/api/files/submission-presign',
    '/api/files/submission-complete',
  ]);
  assert.deepEqual(ctx.calls.directPut[0].headers, {
    'Content-Type': 'application/pdf',
    'x-amz-server-side-encryption': 'AES256',
  });
  assert.equal(ctx.calls.multipart.length, 0);
});

test('upload converts fetch AbortError during presign and skips complete when cancelled after PUT', async () => {
  const abortError = new Error('The operation was aborted');
  abortError.name = 'AbortError';
  const presignCtx = makeClient({
    fetchFn: async (url) => {
      if (url === '/api/files/config') {
        return jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } });
      }
      throw abortError;
    },
  });
  await assert.rejects(
    presignCtx.client.upload({ mode: 'course', file: makeFile(), courseId: 'c1' }),
    { code: 'ABORTED', message: 'Upload cancelled' }
  );

  const postPutController = new AbortController();
  const putCtx = makeClient({
    fetchFn: async (url) => {
      if (url === '/api/files/config') {
        return jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } });
      }
      return jsonResponse(200, makeS3Presign());
    },
    sendDirectPut: async () => {
      postPutController.abort();
      return { ok: true };
    },
  });
  await assert.rejects(
    putCtx.client.upload({
      mode: 'course',
      file: makeFile(),
      courseId: 'c1',
      options: { signal: postPutController.signal },
    }),
    { code: 'ABORTED' }
  );
  assert.equal(putCtx.calls.fetch.some((call) => call.url.endsWith('complete')), false);
});

test('upload retries once on storage driver mismatch and stops after second mismatch', async () => {
  const progress = [];
  const localToS3 = makeClient({
    fetchFn: async (url, _init, attempt) => {
      if (url === '/api/files/config') {
        return attempt === 1
          ? jsonResponse(200, { status: 'success', data: { storageDriver: 'local', directUpload: false } })
          : jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } });
      }
      if (url === '/api/files/presign') return jsonResponse(200, makeS3Presign());
      return jsonResponse(201, { status: 'success', data: { _id: 'retried-s3' } });
    },
    sendMultipart: async () => {
      const err = new Error('Direct S3 upload is enabled; use /api/files/presign and /api/files/complete');
      err.status = 400;
      throw err;
    },
  });

  const retried = await localToS3.client.upload({
    mode: 'course',
    file: makeFile(),
    courseId: 'c1',
    onProgress: (pct) => progress.push(pct),
  });
  assert.deepEqual(retried, { status: 'success', data: { _id: 'retried-s3' } });
  assert.deepEqual(progress, [0, 95, 100]);

  const infiniteMismatch = makeClient({
    fetchFn: async (url) => {
      if (url === '/api/files/config') {
        return jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } });
      }
      return jsonResponse(400, { message: 'Direct S3 upload is not enabled on the current storage driver' });
    },
  });
  await assert.rejects(
    infiniteMismatch.client.upload({ mode: 'course', file: makeFile(), courseId: 'c1' }),
    { status: 400, message: 'Direct S3 upload is not enabled on the current storage driver' }
  );
  assert.equal(infiniteMismatch.calls.fetch.filter((c) => c.url === '/api/files/config').length, 2);
});

test('getUploadConfig times out stalled discovery and allows a subsequent retry', async () => {
  let attempt = 0;
  const ctx = makeClient({
    configTimeoutMs: 20,
    fetchFn: (_url, init) => {
      attempt += 1;
      if (attempt === 1) {
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          }, { once: true });
        });
      }
      return Promise.resolve(jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } }));
    },
  });

  await assert.rejects(ctx.client.getUploadConfig(), { code: 'TIMEOUT' });
  const recovered = await ctx.client.getUploadConfig();
  assert.deepEqual(recovered, { storageDriver: 's3', directUpload: true });
  assert.equal(attempt, 2);
});

test('stale config response after reset cannot overwrite newer cached config', async () => {
  const resolvers = [];
  const ctx = makeClient({
    fetchFn: () =>
      new Promise((resolve) => {
        resolvers.push(resolve);
      }),
  });

  const stalePromise = ctx.client.getUploadConfig();
  ctx.client.resetUploadConfigCache();
  const freshPromise = ctx.client.getUploadConfig();

  resolvers[1](jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } }));
  assert.deepEqual(await freshPromise, { storageDriver: 's3', directUpload: true });

  resolvers[0](jsonResponse(404, { message: 'Legacy server' }));
  assert.deepEqual(await stalePromise, { storageDriver: 'local', directUpload: false });

  assert.deepEqual(await ctx.client.getUploadConfig(), { storageDriver: 's3', directUpload: true });
  assert.equal(ctx.calls.fetch.length, 2);
});

test('upload aborts local multipart and direct S3 steps when session changes or logs out', async () => {
  const localCtx = makeClient({
    fetchFn: async () => {
      localCtx.setToken('token-user-2');
      return jsonResponse(200, { status: 'success', data: { storageDriver: 'local', directUpload: false } });
    },
  });
  await assert.rejects(
    localCtx.client.upload({ mode: 'course', file: makeFile(), courseId: 'c1' }),
    { code: 'ABORTED' }
  );
  assert.equal(localCtx.calls.multipart.length, 0);

  const prePutCtx = makeClient({
    fetchFn: async (url) => {
      if (url === '/api/files/config') {
        return jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } });
      }
      prePutCtx.setToken(null);
      return jsonResponse(200, makeS3Presign());
    },
  });
  await assert.rejects(
    prePutCtx.client.upload({ mode: 'course', file: makeFile(), courseId: 'c1' }),
    { code: 'ABORTED' }
  );
  assert.equal(prePutCtx.calls.directPut.length, 0);

  const preCompleteCtx = makeClient({
    fetchFn: async (url) => {
      if (url === '/api/files/config') {
        return jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } });
      }
      return jsonResponse(200, makeS3Presign());
    },
    sendDirectPut: async () => {
      preCompleteCtx.setToken('token-user-2');
      return { ok: true };
    },
  });
  await assert.rejects(
    preCompleteCtx.client.upload({ mode: 'course', file: makeFile(), courseId: 'c1' }),
    { code: 'ABORTED' }
  );
  assert.equal(preCompleteCtx.calls.fetch.some((c) => c.url.endsWith('complete')), false);

  const retryCtx = makeClient({
    fetchFn: async () =>
      jsonResponse(200, { status: 'success', data: { storageDriver: 'local', directUpload: false } }),
    sendMultipart: async () => {
      retryCtx.setToken('token-user-2');
      const err = new Error('Direct S3 upload is enabled; use /api/files/presign and /api/files/complete');
      err.status = 400;
      throw err;
    },
  });
  await assert.rejects(
    retryCtx.client.upload({ mode: 'course', file: makeFile(), courseId: 'c1' }),
    { code: 'ABORTED' }
  );
  assert.equal(retryCtx.calls.fetch.length, 1);
});

test('upload enforces stallTimeoutMs deadline across presign and complete requests', async () => {
  const presignStall = makeClient({
    fetchFn: (url, init) => {
      if (url === '/api/files/config') {
        return Promise.resolve(jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } }));
      }
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        }, { once: true });
      });
    },
  });
  await assert.rejects(
    presignStall.client.upload({
      mode: 'course',
      file: makeFile(),
      courseId: 'c1',
      options: { stallTimeoutMs: 20 },
    }),
    { code: 'TIMEOUT' }
  );

  const completeStall = makeClient({
    fetchFn: (url, init) => {
      if (url === '/api/files/config') {
        return Promise.resolve(jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } }));
      }
      if (url === '/api/files/presign') {
        return Promise.resolve(jsonResponse(200, makeS3Presign()));
      }
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        }, { once: true });
      });
    },
  });
  await assert.rejects(
    completeStall.client.upload({
      mode: 'course',
      file: makeFile(),
      courseId: 'c1',
      options: { stallTimeoutMs: 20 },
    }),
    { code: 'TIMEOUT' }
  );
});

test('response-body read aborts normalize to ABORTED for presign/complete and TIMEOUT for config', async () => {
  const makeAbortingBodyResponse = () => ({
    ok: true,
    status: 200,
    json: async () => {
      const err = new Error('Body aborted');
      err.name = 'AbortError';
      throw err;
    },
  });

  const configCtx = makeClient({
    configTimeoutMs: 20,
    fetchFn: (_url, init) =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => {
              const err = new Error('Body timed out');
              err.name = 'AbortError';
              reject(err);
            }, { once: true });
          }),
      }),
  });
  await assert.rejects(configCtx.client.getUploadConfig(), { code: 'TIMEOUT' });

  const presignCtx = makeClient({
    fetchFn: async (url) => {
      if (url === '/api/files/config') {
        return jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } });
      }
      return makeAbortingBodyResponse();
    },
  });
  await assert.rejects(
    presignCtx.client.upload({ mode: 'course', file: makeFile(), courseId: 'c1' }),
    { code: 'ABORTED' }
  );

  const completeCtx = makeClient({
    fetchFn: async (url) => {
      if (url === '/api/files/config') {
        return jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } });
      }
      if (url === '/api/files/presign') return jsonResponse(200, makeS3Presign());
      return makeAbortingBodyResponse();
    },
  });
  await assert.rejects(
    completeCtx.client.upload({ mode: 'course', file: makeFile(), courseId: 'c1' }),
    { code: 'ABORTED' }
  );
});

test('translateServerError localizes S3/upload messages and dynamic size limits in Arabic', () => {
  assert.equal(
    translateServerError('Uploaded file must not be empty.', 'ar'),
    'لا يمكن أن يكون الملف المرفوع فارغاً.'
  );
  assert.equal(
    translateServerError('Unsupported file extension.', 'ar'),
    'امتداد هذا الملف غير مدعوم.'
  );
  assert.equal(
    translateServerError(DIRECT_NETWORK_ERROR_MESSAGE, 'ar'),
    'فشل الرفع المباشر: تعذّر الاتصال بخدمة التخزين السحابي. تحقق من اتصالك بالإنترنت أو إعدادات CORS.'
  );
  assert.equal(
    translateServerError('Uploaded video exceeds the 250 MB platform limit.', 'ar'),
    'يتجاوز حجم الفيديو المرفوع الحد الأقصى للمنصة (250 ميجابايت).'
  );
  assert.equal(
    translateServerError('Uploaded document exceeds the 25 MB platform limit.', 'ar'),
    'يتجاوز حجم المستند المرفوع الحد الأقصى للمنصة (25 ميجابايت).'
  );
  assert.equal(
    translateServerError('Uploaded image exceeds the 10 MB platform limit.', 'ar'),
    'يتجاوز حجم الصورة المرفوعة الحد الأقصى للمنصة (10 ميجابايت).'
  );
  assert.equal(
    translateServerError('Uploaded video exceeds the 250 MB platform limit.', 'en'),
    'Uploaded video exceeds the 250 MB platform limit.'
  );
  assert.equal(
    translateServerError('Failed to upload file', 'ar'),
    'فشل رفع الملف. يرجى المحاولة مرة أخرى.'
  );
  assert.equal(
    translateServerError('Failed to prepare upload', 'ar'),
    'تعذّر تجهيز الرفع. يرجى المحاولة مرة أخرى.'
  );
  assert.equal(
    translateServerError(
      'Direct S3 upload is enabled; use /api/files/presign and /api/files/complete',
      'ar'
    ),
    'الرفع المباشر إلى S3 مفعّل حالياً؛ يرجى إعادة المحاولة.'
  );
  assert.equal(
    translateServerError(
      'Direct S3 upload is enabled; use /api/files/submission-presign and /api/files/submission-complete',
      'ar'
    ),
    'الرفع المباشر إلى S3 مفعّل حالياً؛ يرجى إعادة المحاولة.'
  );
});

test('upload supports avatar mode in local multipart and direct S3 modes without courseId', async () => {
  const localCtx = makeClient();
  await localCtx.client.upload({
    mode: 'avatar',
    file: makeFile('png-bytes', 'avatar.png', 'image/png'),
  });
  assert.equal(localCtx.calls.multipart.length, 1);
  assert.equal(localCtx.calls.multipart[0].url, '/api/users/me/avatar');

  const s3Ctx = makeClient({
    fetchFn: async (url) => {
      if (url.endsWith('/files/config')) {
        return jsonResponse(200, { status: 'success', data: { storageDriver: 's3', directUpload: true } });
      }
      if (url.endsWith('/users/me/avatar/presign')) {
        return jsonResponse(200, makeS3Presign());
      }
      if (url.endsWith('/users/me/avatar/complete')) {
        return jsonResponse(200, { status: 'success', data: { _id: 'u1', avatar: 'av1' } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  });

  const res = await s3Ctx.client.upload({
    mode: 'avatar',
    file: makeFile('png-bytes', 'avatar.png', 'image/png'),
  });
  assert.deepEqual(res, { status: 'success', data: { _id: 'u1', avatar: 'av1' } });
  const presignCall = s3Ctx.calls.fetch.find((call) => call.url.endsWith('/users/me/avatar/presign'));
  const parsedPresignBody = JSON.parse(presignCall.init.body);
  assert.equal('courseId' in parsedPresignBody, false);
  assert.equal(parsedPresignBody.originalName, 'avatar.png');
});

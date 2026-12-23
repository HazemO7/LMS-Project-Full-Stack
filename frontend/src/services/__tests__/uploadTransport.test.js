/**
 * @file Node 22 unit tests for `uploadTransport.js` (direct S3 PUT & local multipart XHR).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIRECT_NETWORK_ERROR_MESSAGE,
  DIRECT_UPLOAD_MAX_PROGRESS,
  INVALID_PRESIGN_MESSAGE,
  LOCAL_NETWORK_ERROR_MESSAGE,
  computeProgressPercent,
  isAbortError,
  isSafeHttpUrl,
  parseS3XmlError,
  sendDirectPutXhr,
  sendMultipartXhr,
} from '../uploadTransport.js';

const createMockXhrClass = (onSend) => {
  const instances = [];

  class FakeXmlHttpRequest {
    constructor() {
      this.method = '';
      this.url = '';
      this.withCredentials = false;
      this.headers = {};
      this.body = undefined;
      this.status = 0;
      this.responseText = '';
      this.aborted = false;
      this.upload = { onprogress: null };
      this.onload = null;
      this.onerror = null;
      this.onabort = null;
      instances.push(this);
    }

    open(method, url) {
      this.method = method;
      this.url = url;
    }

    setRequestHeader(name, value) {
      this.headers[name] = value;
    }

    send(body) {
      this.body = body;
      if (onSend) onSend(this);
    }

    abort() {
      this.aborted = true;
      if (this.onabort) this.onabort();
    }
  }

  return { FakeXmlHttpRequest, instances };
};

const installMockXhr = (t, onSend) => {
  const original = globalThis.XMLHttpRequest;
  const mock = createMockXhrClass(onSend);
  globalThis.XMLHttpRequest = mock.FakeXmlHttpRequest;
  t.after(() => {
    globalThis.XMLHttpRequest = original;
  });
  return mock.instances;
};

const createSampleFile = () => new File(['hello-world'], 'lecture.mp4', { type: 'video/mp4' });

test('sendDirectPutXhr sends raw file with signed headers and strips forbidden headers', async (t) => {
  const progress = [];
  const file = createSampleFile();
  const instances = installMockXhr(t, (xhr) => {
    xhr.upload.onprogress({ lengthComputable: true, loaded: 5, total: 10 });
    xhr.upload.onprogress({ lengthComputable: true, loaded: 10, total: 10 });
    xhr.status = 200;
    xhr.onload();
  });

  const result = await sendDirectPutXhr({
    url: 'https://bucket.s3.eu-central-1.amazonaws.com/staging/test.mp4?X-Amz-Signature=abc',
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'x-amz-server-side-encryption': 'AES256',
      Authorization: 'Bearer should-not-send',
      'Content-Length': '999',
      Cookie: 'lms_media=secret',
      Host: 'evil.example',
      Origin: 'https://evil.example',
      Referer: 'https://evil.example/page',
      Connection: 'keep-alive',
      'X-Empty': '',
      'X-Non-String': 123,
    },
    file,
    onProgress: (pct) => progress.push(pct),
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(instances.length, 1);
  const xhr = instances[0];
  assert.equal(xhr.method, 'PUT');
  assert.equal(xhr.withCredentials, false);
  assert.equal(xhr.body, file);
  assert.equal(xhr.body instanceof FormData, false);
  assert.deepEqual(xhr.headers, {
    'Content-Type': 'video/mp4',
    'x-amz-server-side-encryption': 'AES256',
  });
  assert.deepEqual(progress, [48, DIRECT_UPLOAD_MAX_PROGRESS]);
});

test('sendDirectPutXhr rejects invalid URL or non-PUT method', async () => {
  const file = createSampleFile();
  await assert.rejects(
    sendDirectPutXhr({ url: 'ftp://example.com/file.mp4', file }),
    { message: INVALID_PRESIGN_MESSAGE }
  );
  await assert.rejects(
    sendDirectPutXhr({ url: 'javascript:alert(1)', file }),
    { message: INVALID_PRESIGN_MESSAGE }
  );
  await assert.rejects(
    sendDirectPutXhr({ url: 'https://bucket.s3.amazonaws.com/file.mp4', method: 'POST', file }),
    { message: INVALID_PRESIGN_MESSAGE }
  );
});

test('sendDirectPutXhr maps known S3 XML error codes and decodes XML entities', async (t) => {
  const xmlCases = [
    {
      code: 'EntityTooLarge',
      message: 'Your proposed upload exceeds the maximum allowed size',
      expected: 'Uploaded file exceeds maximum allowed size.',
      status: 400,
    },
    {
      code: 'AccessDenied',
      message: 'Access Denied',
      expected: 'Upload link expired or rejected by storage. Please retry.',
      status: 403,
    },
    {
      code: 'ExpiredToken',
      message: 'Token expired',
      expected: 'Upload link expired or rejected by storage. Please retry.',
      status: 403,
    },
    {
      code: 'SignatureDoesNotMatch',
      message: 'Mismatch',
      expected: 'Upload link expired or rejected by storage. Please retry.',
      status: 403,
    },
    {
      code: 'RequestExpired',
      message: 'Expired',
      expected: 'Upload link expired or rejected by storage. Please retry.',
      status: 403,
    },
    {
      code: 'RequestTimeout',
      message: 'Timeout',
      expected: 'Upload timed out. Please check your connection and try again.',
      status: 400,
    },
    {
      code: 'CustomError',
      message: 'Bucket &lt;prod&gt; rejected &amp; logged &quot;key&quot; &#39;x&#39;',
      expected: 'Bucket <prod> rejected & logged "key" \'x\'',
      status: 500,
    },
  ];

  for (const item of xmlCases) {
    installMockXhr(t, (xhr) => {
      xhr.status = item.status;
      xhr.responseText = `<Error><Code>${item.code}</Code><Message>${item.message}</Message></Error>`;
      xhr.onload();
    });
    await assert.rejects(
      sendDirectPutXhr({ url: 'https://bucket.s3.amazonaws.com/key.mp4', file: createSampleFile() }),
      (err) => {
        assert.equal(err.status, item.status);
        assert.equal(err.message, item.expected);
        return true;
      }
    );
  }
});

test('sendDirectPutXhr prefers JSON message and falls back on empty error body', async (t) => {
  installMockXhr(t, (xhr) => {
    xhr.status = 403;
    xhr.responseText = JSON.stringify({ message: 'Storage policy denied' });
    xhr.onload();
  });
  await assert.rejects(
    sendDirectPutXhr({ url: 'https://bucket.s3.amazonaws.com/key.mp4', file: createSampleFile() }),
    { status: 403, message: 'Storage policy denied' }
  );

  installMockXhr(t, (xhr) => {
    xhr.status = 502;
    xhr.responseText = '';
    xhr.onload();
  });
  await assert.rejects(
    sendDirectPutXhr({ url: 'https://bucket.s3.amazonaws.com/key.mp4', file: createSampleFile() }),
    { status: 502, message: 'Direct storage upload failed.' }
  );
});

test('sendDirectPutXhr reports distinct CORS/network message on onerror', async (t) => {
  installMockXhr(t, (xhr) => xhr.onerror());
  await assert.rejects(
    sendDirectPutXhr({ url: 'https://bucket.s3.amazonaws.com/key.mp4', file: createSampleFile() }),
    (err) => {
      assert.equal(err.message, DIRECT_NETWORK_ERROR_MESSAGE);
      assert.equal(err.message.startsWith('Network error:'), false);
      return true;
    }
  );
});

test('sendDirectPutXhr supports pre-aborted signal, mid-flight cancel, and stall timeout', async (t) => {
  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(
    sendDirectPutXhr({
      url: 'https://bucket.s3.amazonaws.com/key.mp4',
      file: createSampleFile(),
      options: { signal: preAborted.signal },
    }),
    { code: 'ABORTED', message: 'Upload cancelled' }
  );

  const midFlight = new AbortController();
  installMockXhr(t, () => {});
  const cancelPromise = sendDirectPutXhr({
    url: 'https://bucket.s3.amazonaws.com/key.mp4',
    file: createSampleFile(),
    options: { signal: midFlight.signal, stallTimeoutMs: 5000 },
  });
  midFlight.abort();
  await assert.rejects(cancelPromise, { code: 'ABORTED', message: 'Upload cancelled' });

  installMockXhr(t, () => {});
  await assert.rejects(
    sendDirectPutXhr({
      url: 'https://bucket.s3.amazonaws.com/key.mp4',
      file: createSampleFile(),
      options: { stallTimeoutMs: 15 },
    }),
    { code: 'TIMEOUT', message: 'Upload timed out. Please check your connection and try again.' }
  );
});

test('sendMultipartXhr sends credentials, Bearer token, FormData file, and 0..100 progress', async (t) => {
  const progress = [];
  const file = createSampleFile();
  const instances = installMockXhr(t, (xhr) => {
    xhr.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
    xhr.upload.onprogress({ lengthComputable: true, loaded: 2, total: 2 });
    xhr.status = 201;
    xhr.responseText = JSON.stringify({ status: 'success', data: { _id: 'asset-1' } });
    xhr.onload();
  });

  const res = await sendMultipartXhr({
    url: '/api/files/upload?courseId=course123',
    file,
    token: 'jwt-abc',
    onProgress: (pct) => progress.push(pct),
  });

  assert.deepEqual(res, { status: 'success', data: { _id: 'asset-1' } });
  const xhr = instances[0];
  assert.equal(xhr.method, 'POST');
  assert.equal(xhr.withCredentials, true);
  assert.deepEqual(xhr.headers, { Authorization: 'Bearer jwt-abc' });
  assert.equal(xhr.body instanceof FormData, true);
  assert.equal(xhr.body.get('file').name, 'lecture.mp4');
  assert.deepEqual(progress, [50, 100]);
});

test('sendMultipartXhr omits Authorization without token and maps errors and network failure', async (t) => {
  const instances = installMockXhr(t, (xhr) => {
    xhr.status = 415;
    xhr.responseText = JSON.stringify({ msg: 'Unsupported file' });
    xhr.onload();
  });

  await assert.rejects(
    sendMultipartXhr({ url: '/api/files/upload?courseId=1', file: createSampleFile() }),
    { status: 415, message: 'Unsupported file' }
  );
  assert.deepEqual(instances[0].headers, {});

  installMockXhr(t, (xhr) => xhr.onerror());
  await assert.rejects(
    sendMultipartXhr({ url: '/api/files/upload?courseId=1', file: createSampleFile() }),
    { message: LOCAL_NETWORK_ERROR_MESSAGE }
  );
});

test('transport pure helpers handle edge cases cleanly', () => {
  assert.equal(computeProgressPercent(5, 0, 100), 0);
  assert.equal(computeProgressPercent(20, 10, 95), 95);
  assert.equal(computeProgressPercent(-2, 10, 100), 0);
  assert.equal(isSafeHttpUrl('https://example.com/a'), true);
  assert.equal(isSafeHttpUrl('http://localhost:9000/bucket'), true);
  assert.equal(isSafeHttpUrl('file:///etc/passwd'), false);
  assert.equal(isSafeHttpUrl(''), false);
  assert.equal(isAbortError({ name: 'AbortError' }), true);
  assert.equal(isAbortError({ code: 'ABORTED' }), true);
  assert.equal(isAbortError({ code: 'TIMEOUT' }), false);
  assert.equal(isAbortError(null), false);
  assert.deepEqual(parseS3XmlError('<Error><Code>NoSuchKey</Code><Message>Missing</Message></Error>'), {
    code: 'NoSuchKey',
    message: 'Missing',
  });
});

/**
 * @file Node 22 unit tests for Google Identity Services lazy loader, width clamping,
 * callback delegation, and logout auto-select cleanup.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GIS_SCRIPT_SRC,
  __resetGoogleIdentityForTests,
  clampGoogleButtonWidth,
  disableGoogleAutoSelect,
  loadGoogleIdentityScript,
  renderGoogleButton,
} from '../googleIdentity.js';

const createMockDocument = () => {
  const appended = [];
  const doc = {
    head: {
      appendChild(node) {
        appended.push(node);
        return node;
      },
    },
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(),
        removed: false,
        remove() {
          this.removed = true;
        },
      };
    },
  };
  return { doc, appended };
};

test('clampGoogleButtonWidth clamps values to GIS [200, 400] bounds with safe fallback', () => {
  assert.equal(clampGoogleButtonWidth(NaN), 320);
  assert.equal(clampGoogleButtonWidth(undefined), 320);
  assert.equal(clampGoogleButtonWidth(0), 320);
  assert.equal(clampGoogleButtonWidth(120), 200);
  assert.equal(clampGoogleButtonWidth(285.6), 286);
  assert.equal(clampGoogleButtonWidth(620), 400);
});

test('loadGoogleIdentityScript deduplicates concurrent loads and recovers after error', async () => {
  __resetGoogleIdentityForTests();
  const { doc, appended } = createMockDocument();
  const win = {};

  const firstAttempt = loadGoogleIdentityScript(doc, win);
  const secondAttempt = loadGoogleIdentityScript(doc, win);
  assert.equal(appended.length, 1);
  assert.equal(appended[0].src, GIS_SCRIPT_SRC);
  assert.equal(firstAttempt, secondAttempt);

  appended[0].onerror();
  await assert.rejects(firstAttempt, /Failed to load Google Identity Services/);
  assert.equal(appended[0].removed, true);

  const retryAttempt = loadGoogleIdentityScript(doc, win);
  assert.equal(appended.length, 2);
  const mockApi = { initialize() {}, renderButton() {}, disableAutoSelect() {} };
  win.google = { accounts: { id: mockApi } };
  appended[1].onload();

  const resolvedApi = await retryAttempt;
  assert.equal(resolvedApi, mockApi);
});

test('renderGoogleButton delegates callbacks without stale closures and clamps width', () => {
  __resetGoogleIdentityForTests();
  let initCallback = null;
  let initializeCalls = 0;
  let lastRenderOptions = null;

  const win = {
    google: {
      accounts: {
        id: {
          initialize(opts) {
            initializeCalls += 1;
            initCallback = opts.callback;
          },
          renderButton(_el, opts) {
            lastRenderOptions = opts;
          },
        },
      },
    },
  };

  const container = { innerHTML: 'stale' };
  const received = [];

  assert.equal(
    renderGoogleButton(
      container,
      {
        clientId: 'client-1.apps.googleusercontent.com',
        onCredential: (token) => received.push(`first:${token}`),
        theme: 'outline',
        locale: 'en',
        text: 'signin_with',
        width: 550,
      },
      win
    ),
    true
  );
  assert.equal(initializeCalls, 1);
  assert.equal(container.innerHTML, '');
  assert.equal(lastRenderOptions.width, 400);

  initCallback({ credential: 'tok-1' });

  renderGoogleButton(
    container,
    {
      clientId: 'client-1.apps.googleusercontent.com',
      onCredential: (token) => received.push(`second:${token}`),
      theme: 'filled_black',
      locale: 'ar',
      text: 'continue_with',
      width: 150,
    },
    win
  );
  assert.equal(initializeCalls, 1);
  assert.equal(lastRenderOptions.width, 200);
  assert.equal(lastRenderOptions.theme, 'filled_black');
  assert.equal(lastRenderOptions.locale, 'ar');

  initCallback({ credential: 'tok-2' });
  assert.deepEqual(received, ['first:tok-1', 'second:tok-2']);
});

test('disableGoogleAutoSelect is a safe no-op when GIS is absent and invokes API when loaded', () => {
  assert.doesNotThrow(() => disableGoogleAutoSelect({}));

  let called = 0;
  disableGoogleAutoSelect({
    google: {
      accounts: {
        id: {
          disableAutoSelect() {
            called += 1;
          },
        },
      },
    },
  });
  assert.equal(called, 1);
});

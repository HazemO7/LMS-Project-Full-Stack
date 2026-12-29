/**
 * @file Node 22 unit tests for Google Identity Services lazy loader, width clamping,
 * per-button flow ownership, unmount/logout invalidation, and auto-select cleanup.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GIS_SCRIPT_SRC,
  __resetGoogleIdentityForTests,
  clampGoogleButtonWidth,
  createGoogleFlowId,
  disableGoogleAutoSelect,
  loadGoogleIdentityScript,
  renderGoogleButton,
  unregisterGoogleFlow,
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

const createMockGisWindow = () => {
  let initCallback = null;
  let initializeCalls = 0;
  let disableAutoSelectCalls = 0;
  const renderedButtons = [];

  const win = {
    google: {
      accounts: {
        id: {
          initialize(opts) {
            initializeCalls += 1;
            initCallback = opts.callback;
          },
          renderButton(_el, opts) {
            renderedButtons.push(opts);
          },
          disableAutoSelect() {
            disableAutoSelectCalls += 1;
          },
        },
      },
    },
  };

  return {
    win,
    getInitCallback: () => initCallback,
    getInitializeCalls: () => initializeCalls,
    getDisableAutoSelectCalls: () => disableAutoSelectCalls,
    getRenderedButtons: () => renderedButtons,
  };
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

test('renderGoogleButton updates handler for same flowId, binds state, and clamps width', () => {
  __resetGoogleIdentityForTests();
  const gis = createMockGisWindow();
  const container = { innerHTML: 'stale' };
  const received = [];
  const flowId = createGoogleFlowId('signin');

  const boundId = renderGoogleButton(
    container,
    {
      clientId: 'client-1.apps.googleusercontent.com',
      flowId,
      onCredential: (token) => received.push(`first:${token}`),
      theme: 'outline',
      locale: 'en',
      text: 'signin_with',
      width: 550,
    },
    gis.win
  );
  assert.equal(boundId, flowId);
  assert.equal(gis.getInitializeCalls(), 1);
  assert.equal(container.innerHTML, '');
  const firstOpts = gis.getRenderedButtons()[0];
  assert.equal(firstOpts.width, 400);
  assert.equal(firstOpts.state, flowId);

  gis.getInitCallback()({ credential: 'tok-1', state: flowId });

  renderGoogleButton(
    container,
    {
      clientId: 'client-1.apps.googleusercontent.com',
      flowId,
      onCredential: (token) => received.push(`second:${token}`),
      theme: 'filled_black',
      locale: 'ar',
      text: 'continue_with',
      width: 150,
    },
    gis.win
  );
  assert.equal(gis.getInitializeCalls(), 1);
  const secondOpts = gis.getRenderedButtons()[1];
  assert.equal(secondOpts.width, 200);
  assert.equal(secondOpts.theme, 'filled_black');
  assert.equal(secondOpts.locale, 'ar');

  gis.getInitCallback()({ credential: 'tok-2', state: flowId });
  assert.deepEqual(received, ['first:tok-1', 'second:tok-2']);
});

test('abandoned link popup after unmount cannot trigger newly mounted sign-in handler', () => {
  __resetGoogleIdentityForTests();
  const gis = createMockGisWindow();
  const received = [];

  const linkFlowId = createGoogleFlowId('link');
  renderGoogleButton(
    { innerHTML: '' },
    {
      clientId: 'client-1.apps.googleusercontent.com',
      flowId: linkFlowId,
      onCredential: (token) => received.push(`link:${token}`),
      text: 'continue_with',
    },
    gis.win
  );
  const linkOpts = gis.getRenderedButtons()[0];
  linkOpts.click_listener();

  // User leaves Profile (link button unmounts) and visits Login (sign-in button mounts).
  unregisterGoogleFlow(linkFlowId);
  const signinFlowId = createGoogleFlowId('signin');
  renderGoogleButton(
    { innerHTML: '' },
    {
      clientId: 'client-1.apps.googleusercontent.com',
      flowId: signinFlowId,
      onCredential: (token) => received.push(`signin:${token}`),
      text: 'signin_with',
    },
    gis.win
  );

  // Delayed popup completions (both with state and without state) must be ignored.
  gis.getInitCallback()({ credential: 'abandoned-with-state', state: linkFlowId });
  gis.getInitCallback()({ credential: 'abandoned-no-state' });
  assert.deepEqual(received, []);

  // Only a credential bound to the active sign-in flow reaches the sign-in handler.
  gis.getInitCallback()({ credential: 'fresh-signin', state: signinFlowId });
  assert.deepEqual(received, ['signin:fresh-signin']);
});

test('disableGoogleAutoSelect invalidates active flows and is a safe no-op when GIS is absent', () => {
  __resetGoogleIdentityForTests();
  assert.doesNotThrow(() => disableGoogleAutoSelect({}));

  const gis = createMockGisWindow();
  const received = [];
  const flowId = createGoogleFlowId('signin');
  renderGoogleButton(
    { innerHTML: '' },
    {
      clientId: 'client-1.apps.googleusercontent.com',
      flowId,
      onCredential: (token) => received.push(token),
    },
    gis.win
  );
  gis.getRenderedButtons()[0].click_listener();

  disableGoogleAutoSelect(gis.win);
  assert.equal(gis.getDisableAutoSelectCalls(), 1);

  gis.getInitCallback()({ credential: 'post-logout-token', state: flowId });
  gis.getInitCallback()({ credential: 'post-logout-no-state' });
  assert.deepEqual(received, []);
});

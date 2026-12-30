import test from 'node:test';
import assert from 'node:assert/strict';
import { prefetchRoute, resolveRouteKey } from '../routeLoaders.js';

test('resolveRouteKey maps all static lazy routes including trailing slashes and queries', () => {
  assert.equal(resolveRouteKey('/about'), 'about');
  assert.equal(resolveRouteKey('/about/'), 'about');
  assert.equal(resolveRouteKey('/contact?ref=footer'), 'contact');
  assert.equal(resolveRouteKey('/login#top'), 'login');
  assert.equal(resolveRouteKey('/register'), 'register');
  assert.equal(resolveRouteKey('/forgot-password'), 'forgotPassword');
  assert.equal(resolveRouteKey('/course/new'), 'createCourse');
  assert.equal(resolveRouteKey('/course/new/?draft=1'), 'createCourse');
  assert.equal(resolveRouteKey('/profile'), 'profile');
  assert.equal(resolveRouteKey('/admin'), 'adminDashboard');
  assert.equal(resolveRouteKey('/instructor'), 'instructorDashboard');
});

test('resolveRouteKey maps dynamic routes and prioritizes /course/new over /course/:id', () => {
  assert.equal(resolveRouteKey('/course/new'), 'createCourse');
  assert.equal(resolveRouteKey('/course/abc123'), 'courseDetails');
  assert.equal(resolveRouteKey('/course/abc123?view=gradebook'), 'courseDetails');
  assert.equal(resolveRouteKey('/reset-password/token-xyz'), 'resetPassword');
  assert.equal(resolveRouteKey('/verify-email/token-xyz'), 'verifyEmail');
});

test('resolveRouteKey returns null for eager, root, empty, and unknown paths', () => {
  assert.equal(resolveRouteKey('/'), null);
  assert.equal(resolveRouteKey('/courses'), null);
  assert.equal(resolveRouteKey('/courses?tab=enrolled'), null);
  assert.equal(resolveRouteKey('/unknown-route'), null);
  assert.equal(resolveRouteKey(''), null);
  assert.equal(resolveRouteKey(null), null);
});

test('prefetchRoute invokes each importer only once per route key', async () => {
  let calls = 0;
  const cache = new Set();
  const importers = {
    about: () => {
      calls += 1;
      return Promise.resolve({ About: true });
    },
  };

  await prefetchRoute('/about', importers, cache);
  const second = prefetchRoute('/about?tab=team', importers, cache);

  assert.equal(calls, 1);
  assert.equal(second, null);
});

test('prefetchRoute evicts failed route keys so subsequent attempts can retry', async () => {
  let attempts = 0;
  const cache = new Set();
  const importers = {
    login: () => {
      attempts += 1;
      if (attempts === 1) return Promise.reject(new Error('network blip'));
      return Promise.resolve({ Login: true });
    },
  };

  const firstResult = await prefetchRoute('/login', importers, cache);
  assert.equal(firstResult, null);
  assert.equal(cache.has('login'), false);

  const secondResult = await prefetchRoute('/login', importers, cache);
  assert.deepEqual(secondResult, { Login: true });
  assert.equal(attempts, 2);
  assert.equal(cache.has('login'), true);
});

test('prefetchRoute is a no-op for eager or unknown routes', () => {
  let calls = 0;
  const cache = new Set();
  const importers = {
    about: () => {
      calls += 1;
      return Promise.resolve({});
    },
  };

  assert.equal(prefetchRoute('/', importers, cache), null);
  assert.equal(prefetchRoute('/courses', importers, cache), null);
  assert.equal(prefetchRoute('/nope', importers, cache), null);
  assert.equal(calls, 0);
  assert.equal(cache.size, 0);
});

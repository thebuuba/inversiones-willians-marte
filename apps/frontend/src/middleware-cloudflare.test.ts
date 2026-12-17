import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { buildCsp, middleware } from './middleware.ts';

const middlewareUrl = new URL('./middleware.ts', import.meta.url);
const proxyUrl = new URL('./proxy.ts', import.meta.url);
const source = readFileSync(middlewareUrl, 'utf8');

test('keeps request interception on the Edge-compatible middleware convention', () => {
  assert.equal(existsSync(proxyUrl), false);
  assert.match(source, /export function middleware\(/);
  assert.doesNotMatch(source, /\bBuffer\b/);
});

function withEnvironment(values: Record<string, string | undefined>, run: () => void) {
  const env = process.env as Record<string, string | undefined>;
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, env[key]]));
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  try {
    run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
  }
}

test('omits HTTPS upgrade for loopback while preserving the other CSP protections', () => {
  withEnvironment({ IWM_DESKTOP: undefined }, () => {
    const csp = buildCsp('test-nonce', { isLoopback: true });
    assert.doesNotMatch(csp, /upgrade-insecure-requests/);
    assert.match(csp, /'nonce-test-nonce'/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
    if (process.env.NODE_ENV !== 'development') {
      assert.match(buildCsp('test-nonce'), /upgrade-insecure-requests/);
    }
  });
});

test('desktop never upgrades loopback requests even when the CSP option is omitted', () => {
  withEnvironment({ IWM_DESKTOP: 'true' }, () => {
    assert.doesNotMatch(buildCsp('test-nonce'), /upgrade-insecure-requests/);
  });
});

test('relative API URLs rely on self without introducing a backend fallback origin', () => {
  withEnvironment({ NEXT_PUBLIC_API_URL: '/api/v1', INTERNAL_API_URL: 'http://127.0.0.1:41234/api/v1' }, () => {
    const csp = buildCsp('test-nonce', { isLoopback: true });
    assert.match(csp, /connect-src 'self'/);
    assert.doesNotMatch(csp, /localhost:3000|127\.0\.0\.1:41234|\/api\/v1/);
  });
});

test('middleware detects localhost and dynamic loopback ports on incoming requests', () => {
  withEnvironment({ IWM_DESKTOP: undefined }, () => {
    for (const origin of ['http://127.0.0.1:41234', 'http://localhost:3002']) {
      const response = middleware(new NextRequest(`${origin}/inicio`));
      const csp = response.headers.get('Content-Security-Policy');
      assert.ok(csp);
      assert.doesNotMatch(csp, /upgrade-insecure-requests/);
      assert.match(csp, /'nonce-/);
    }
  });
});

test('production web CSP still upgrades insecure requests on non-loopback origins', () => {
  withEnvironment({ IWM_DESKTOP: undefined }, () => {
    const response = middleware(new NextRequest('https://app.example.com/inicio'));
    const csp = response.headers.get('Content-Security-Policy');
    assert.ok(csp);
    if (process.env.NODE_ENV !== 'development') assert.match(csp, /upgrade-insecure-requests/);
  });
});

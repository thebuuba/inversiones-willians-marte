import assert from 'node:assert/strict';
import test from 'node:test';
import { NextResponse } from 'next/server';
import {
  clearRefreshCookie, fetchBackend, getBackendApiUrl, REFRESH_COOKIE_NAME,
  setRefreshCookie, shouldUseSecureRefreshCookie,
} from './auth-session-proxy.ts';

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

test('resolves a relative public API URL through the absolute internal API', () => {
  withEnvironment({
    NEXT_PUBLIC_API_URL: '/api/v1', INTERNAL_API_URL: 'http://127.0.0.1:41234/api/v1/',
    IWM_DESKTOP: undefined,
  }, () => assert.equal(getBackendApiUrl(), 'http://127.0.0.1:41234/api/v1'));
});

test('desktop prefers its runtime internal API over an embedded absolute public URL', () => {
  withEnvironment({
    NEXT_PUBLIC_API_URL: 'https://api.example.com/api/v1',
    INTERNAL_API_URL: 'http://127.0.0.1:41234/api/v1/', IWM_DESKTOP: 'true',
  }, () => assert.equal(getBackendApiUrl(), 'http://127.0.0.1:41234/api/v1'));
});

test('ignores invalid and non-http API URLs and falls back to the local development API', () => {
  for (const invalid of [undefined, '/api/v1', 'http://', 'ftp://example.com/api/v1']) {
    withEnvironment({ NEXT_PUBLIC_API_URL: invalid, INTERNAL_API_URL: invalid, IWM_DESKTOP: 'true' },
      () => assert.equal(getBackendApiUrl(), 'http://localhost:3000/api/v1'));
  }
  withEnvironment({ NEXT_PUBLIC_API_URL: 'https://api.example.com/api/v1/', INTERNAL_API_URL: '/api/v1',
    IWM_DESKTOP: 'true' }, () => assert.equal(getBackendApiUrl(), 'https://api.example.com/api/v1'));
});

test('secure refresh cookies are restricted to production web runtimes', () => {
  assert.equal(shouldUseSecureRefreshCookie({ NODE_ENV: 'production' }), true);
  assert.equal(shouldUseSecureRefreshCookie({ NODE_ENV: 'production', IWM_DESKTOP: 'false' }), true);
  assert.equal(shouldUseSecureRefreshCookie({ NODE_ENV: 'production', IWM_DESKTOP: 'true' }), false);
  assert.equal(shouldUseSecureRefreshCookie({ NODE_ENV: 'development' }), false);
  assert.equal(shouldUseSecureRefreshCookie({ NODE_ENV: 'test' }), false);
});

test('setting and clearing refresh cookies use the same desktop-safe secure policy', () => {
  for (const desktop of [undefined, 'true']) {
    withEnvironment({ NODE_ENV: 'production', IWM_DESKTOP: desktop }, () => {
      const setResponse = NextResponse.json({ success: true });
      setRefreshCookie(setResponse, 'refresh-secret');
      const refresh = setResponse.cookies.get(REFRESH_COOKIE_NAME);
      assert.equal(refresh?.secure, desktop !== 'true');
      assert.equal(refresh?.httpOnly, true);
      assert.equal(refresh?.sameSite, 'lax');
      assert.equal(refresh?.path, '/api/auth/session');
      const clearResponse = NextResponse.json({ success: true });
      clearRefreshCookie(clearResponse);
      const cleared = clearResponse.cookies.get(REFRESH_COOKIE_NAME);
      assert.equal(cleared?.secure, desktop !== 'true');
      assert.equal(cleared?.maxAge, 0);
      assert.equal(cleared?.httpOnly, true);
      assert.equal(cleared?.path, '/api/auth/session');
    });
  }
});

test('prefers the API URL embedded in the deployed frontend build', () => {
  const env = process.env as Record<string, string | undefined>;
  const previousPublicUrl = env.NEXT_PUBLIC_API_URL;
  const previousInternalUrl = env.INTERNAL_API_URL;
  env.NEXT_PUBLIC_API_URL = 'https://api.example.com/api/v1';
  env.INTERNAL_API_URL = 'https://incorrect.example.com';

  try {
    assert.equal(getBackendApiUrl(), 'https://api.example.com/api/v1');
  } finally {
    if (previousPublicUrl === undefined) delete env.NEXT_PUBLIC_API_URL;
    else env.NEXT_PUBLIC_API_URL = previousPublicUrl;
    if (previousInternalUrl === undefined) delete env.INTERNAL_API_URL;
    else env.INTERNAL_API_URL = previousInternalUrl;
  }
});

test('uses the private Cloudflare service binding when it is available', async () => {
  const contextSymbol = Symbol.for('__cloudflare-context__');
  const runtime = globalThis as typeof globalThis & Record<symbol, unknown>;
  const previousContext = runtime[contextSymbol];
  const env = process.env as Record<string, string | undefined>;
  const previousPublicUrl = env.NEXT_PUBLIC_API_URL;
  let receivedRequest: Request | undefined;

  env.NEXT_PUBLIC_API_URL = 'https://api.example.com/api/v1';

  runtime[contextSymbol] = {
    env: {
      BACKEND_API: {
        async fetch(request: Request) {
          receivedRequest = request;
          return Response.json({ success: true }, { status: 201 });
        },
      },
    },
    cf: undefined,
    ctx: {},
  };

  try {
    const response = await fetchBackend('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'test' }),
    });

    assert.equal(response.status, 201);
    assert.ok(receivedRequest);
    assert.equal(new URL(receivedRequest.url).pathname, '/api/v1/auth/login');
  } finally {
    if (previousPublicUrl === undefined) delete env.NEXT_PUBLIC_API_URL;
    else env.NEXT_PUBLIC_API_URL = previousPublicUrl;
    if (previousContext === undefined) delete runtime[contextSymbol];
    else runtime[contextSymbol] = previousContext;
  }
});

test('uses direct fetch for localhost even when a development binding exists', async () => {
  const contextSymbol = Symbol.for('__cloudflare-context__');
  const runtime = globalThis as typeof globalThis & Record<symbol, unknown>;
  const previousContext = runtime[contextSymbol];
  const env = process.env as Record<string, string | undefined>;
  const previousPublicUrl = env.NEXT_PUBLIC_API_URL;
  const previousFetch = globalThis.fetch;
  let directFetchCalled = false;

  env.NEXT_PUBLIC_API_URL = 'http://localhost:3000/api/v1';
  runtime[contextSymbol] = {
    env: { BACKEND_API: { fetch: () => Promise.reject(new Error('unavailable binding')) } },
    cf: undefined,
    ctx: {},
  };
  globalThis.fetch = async () => {
    directFetchCalled = true;
    return Response.json({ success: true });
  };

  try {
    const response = await fetchBackend('/auth/login', { method: 'POST' });
    assert.equal(response.status, 200);
    assert.equal(directFetchCalled, true);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousPublicUrl === undefined) delete env.NEXT_PUBLIC_API_URL;
    else env.NEXT_PUBLIC_API_URL = previousPublicUrl;
    if (previousContext === undefined) delete runtime[contextSymbol];
    else runtime[contextSymbol] = previousContext;
  }
});

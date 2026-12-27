import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';
import {
  DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT,
  dynamic, resolveDesktopProxyTarget, runtime,
} from './route.ts';

const originalFetch = globalThis.fetch;
const env = process.env as Record<string, string | undefined>;
const originalDesktop = env.IWM_DESKTOP;
const originalInternalUrl = env.INTERNAL_API_URL;
const contextSymbol = Symbol.for('__cloudflare-context__');
const runtimeGlobal = globalThis as typeof globalThis & Record<symbol, unknown>;
const originalCloudflareContext = runtimeGlobal[contextSymbol];
const context = () => ({ params: Promise.resolve({ path: ['documents', 'foto 1'] }) });

beforeEach(() => {
  delete env.IWM_DESKTOP;
  delete env.INTERNAL_API_URL;
  delete runtimeGlobal[contextSymbol];
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [name, value] of [
    ['IWM_DESKTOP', originalDesktop], ['INTERNAL_API_URL', originalInternalUrl],
  ]) {
    if (value === undefined) delete env[name!];
    else env[name!] = value;
  }
  if (originalCloudflareContext === undefined) delete runtimeGlobal[contextSymbol];
  else runtimeGlobal[contextSymbol] = originalCloudflareContext;
});

test('uses the dynamic Node runtime and exports every supported method', () => {
  assert.equal(runtime, 'nodejs');
  assert.equal(dynamic, 'force-dynamic');
  for (const handler of [GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS]) {
    assert.equal(typeof handler, 'function');
  }
});

test('disables the proxy unless desktop or a valid private API URL is configured', () => {
  assert.equal(resolveDesktopProxyTarget(['health'], '', {}), null);
  assert.equal(resolveDesktopProxyTarget(['health'], '', { INTERNAL_API_URL: '' }), null);
  for (const invalid of ['/api/v1', 'ftp://example.com', 'http://', 'not a url']) {
    assert.equal(resolveDesktopProxyTarget(['health'], '', { INTERNAL_API_URL: invalid }), null);
    assert.equal(resolveDesktopProxyTarget(['health'], '', {
      IWM_DESKTOP: 'true', INTERNAL_API_URL: invalid,
    }), null);
  }
});

test('preserves base API path, encodes segments and preserves query string', () => {
  assert.equal(resolveDesktopProxyTarget(['clients', 'José / foto'], '?q=a%20b&all=1', {
    INTERNAL_API_URL: 'http://127.0.0.1:41234/api/v1/',
  }), 'http://127.0.0.1:41234/api/v1/clients/Jos%C3%A9%20%2F%20foto?q=a%20b&all=1');
  assert.equal(resolveDesktopProxyTarget(['health'], '', { IWM_DESKTOP: 'true' }),
    'http://localhost:3000/api/v1/health');
});

test('rejects traversal segments', () => {
  for (const segment of ['.', '..']) {
    assert.equal(resolveDesktopProxyTarget(['clients', segment, 'secret'], '', {
      IWM_DESKTOP: 'true',
    }), null);
  }
});

test('returns 404 without contacting the backend when disabled or traversing', async () => {
  globalThis.fetch = async () => { throw new Error('must not fetch'); };
  const response = await GET(new Request('http://localhost:3002/api/v1/health'), context());
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { success: false, error: 'Not found' });
  env.IWM_DESKTOP = 'true';
  const rejected = await GET(new Request('http://localhost:3002/api/v1/health'), {
    params: Promise.resolve({ path: ['..'] }),
  });
  assert.equal(rejected.status, 404);
});

test('forwards safe headers and JSON body, streams response and preserves cookies', async () => {
  env.INTERNAL_API_URL = 'http://127.0.0.1:41234/api/v1';
  const body = JSON.stringify({ name: 'José' });
  const outgoingHeaders = {
    authorization: 'Bearer token', 'content-type': 'application/json', accept: 'application/pdf',
    'x-idempotency-key': 'one', 'x-request-id': 'request-1', cookie: 'session=secret',
    'user-agent': 'IWM', 'x-untrusted': 'do not forward', host: 'wrong.example',
  };
  const upstreamHeaders = new Headers({
    'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="foto.pdf"',
    'cache-control': 'private, no-store', 'x-request-id': 'request-1', etag: '"v1"',
    'content-length': '3', 'x-upstream-secret': 'hidden',
  });
  upstreamHeaders.append('set-cookie', 'first=1; HttpOnly; Path=/');
  upstreamHeaders.append('set-cookie', 'second=2; Path=/');
  globalThis.fetch = async (input, init) => {
    assert.equal(input, 'http://127.0.0.1:41234/api/v1/documents/foto%201?download=1');
    assert.equal(init?.method, 'POST');
    assert.equal(init?.redirect, 'manual');
    assert.ok(init?.body instanceof ArrayBuffer);
    assert.equal(new TextDecoder().decode(init.body), body);
    const headers = new Headers(init.headers);
    for (const name of ['authorization', 'content-type', 'accept', 'x-idempotency-key',
      'x-request-id', 'cookie', 'user-agent']) {
      assert.equal(headers.get(name), outgoingHeaders[name as keyof typeof outgoingHeaders]);
    }
    assert.equal(headers.has('x-untrusted'), false);
    assert.equal(headers.has('host'), false);
    return new Response(new Uint8Array([0, 128, 255]), { status: 201, headers: upstreamHeaders });
  };
  const response = await POST(new Request('http://127.0.0.1:32100/api/v1/documents/foto%201?download=1', {
    method: 'POST', headers: outgoingHeaders, body,
  }), context());
  assert.equal(response.status, 201);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array([0, 128, 255]));
  for (const name of ['content-type', 'content-disposition', 'cache-control', 'x-request-id',
    'etag', 'content-length']) {
    assert.equal(response.headers.get(name), upstreamHeaders.get(name));
  }
  assert.deepEqual(response.headers.getSetCookie(), upstreamHeaders.getSetCookie());
  assert.equal(response.headers.has('x-upstream-secret'), false);
});

test('forwards if-none-match and returns 304 with its etag and a null body', async () => {
  env.INTERNAL_API_URL = 'http://127.0.0.1:41234/api/v1';
  globalThis.fetch = async (_input, init) => {
    assert.equal(new Headers(init?.headers).get('if-none-match'), '"sync-v4"');
    return new Response(null, {
      status: 304,
      headers: { etag: '"sync-v4"' },
    });
  };

  const response = await GET(new Request('http://localhost:3002/api/v1/sync/head', {
    headers: { 'if-none-match': '"sync-v4"' },
  }), { params: Promise.resolve({ path: ['sync', 'head'] }) });

  assert.equal(response.status, 304);
  assert.equal(response.headers.get('etag'), '"sync-v4"');
  assert.equal(response.body, null);
});

test('uses the Cloudflare backend binding for non-local targets', async () => {
  env.INTERNAL_API_URL = 'https://api.example.com/api/v1';
  let receivedRequest: Request | undefined;
  runtimeGlobal[contextSymbol] = {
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
  globalThis.fetch = async () => {
    throw new Error('global fetch must not be called');
  };

  const response = await POST(new Request('http://localhost:3002/api/v1/documents/foto%201', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"name":"binding"}',
  }), context());

  assert.equal(response.status, 201);
  assert.ok(receivedRequest);
  assert.equal(receivedRequest.url, 'https://api.example.com/api/v1/documents/foto%201');
  assert.equal(receivedRequest.method, 'POST');
  assert.equal(await receivedRequest.text(), '{"name":"binding"}');
});

test('uses global fetch for localhost and 127.0.0.1 even when a binding exists', async () => {
  runtimeGlobal[contextSymbol] = {
    env: {
      BACKEND_API: {
        fetch: () => Promise.reject(new Error('local targets must not use the binding')),
      },
    },
    cf: undefined,
    ctx: {},
  };

  for (const hostname of ['localhost', '127.0.0.1']) {
    env.INTERNAL_API_URL = `http://${hostname}:41234/api/v1`;
    let directFetchCalled = false;
    globalThis.fetch = async (input) => {
      directFetchCalled = true;
      assert.equal(input, `http://${hostname}:41234/api/v1/documents/foto%201`);
      return Response.json({ success: true });
    };

    const response = await GET(
      new Request('http://localhost:3002/api/v1/documents/foto%201'),
      context(),
    );
    assert.equal(response.status, 200);
    assert.equal(directFetchCalled, true);
  }
});

test('preserves multipart and binary upload bytes without requiring duplex streams', async () => {
  env.IWM_DESKTOP = 'true';
  for (const contentType of ['multipart/form-data; boundary=IWM', 'application/octet-stream']) {
    const bytes = new Uint8Array([0, 13, 10, 128, 255]);
    globalThis.fetch = async (_input, init) => {
      assert.equal(new Headers(init?.headers).get('content-type'), contentType);
      assert.ok(init?.body instanceof ArrayBuffer);
      assert.deepEqual(new Uint8Array(init.body), bytes);
      return new Response(null, { status: 204 });
    };
    const response = await PUT(new Request('http://localhost:3002/api/v1/documents', {
      method: 'PUT', headers: { 'content-type': contentType }, body: bytes,
    }), context());
    assert.equal(response.status, 204);
  }
});

test('forwards each method and omits GET and HEAD request bodies', async () => {
  env.IWM_DESKTOP = 'true';
  for (const [method, handler] of Object.entries({ GET, HEAD, PATCH, DELETE, OPTIONS })) {
    globalThis.fetch = async (_input, init) => {
      assert.equal(init?.method, method);
      if (method === 'GET' || method === 'HEAD') assert.equal(init?.body, undefined);
      else assert.ok(init?.body instanceof ArrayBuffer);
      return new Response(null, { status: 204 });
    };
    const response = await handler(new Request('http://localhost:3002/api/v1/documents', { method }), context());
    assert.equal(response.status, 204);
    assert.equal(response.body, null);
  }
});

test('preserves upstream error and redirect statuses', async () => {
  env.IWM_DESKTOP = 'true';
  for (const status of [302, 401, 503]) {
    globalThis.fetch = async () => new Response('upstream response', { status });
    const response = await GET(new Request('http://localhost:3002/api/v1/documents'), context());
    assert.equal(response.status, status);
    assert.equal(await response.text(), 'upstream response');
  }
});

test('returns a Spanish 502 error when local fetch rejects or times out', async () => {
  env.IWM_DESKTOP = 'true';
  for (const error of [new TypeError('ECONNREFUSED'), new DOMException('timeout', 'TimeoutError')]) {
    globalThis.fetch = async () => { throw error; };
    const response = await GET(new Request('http://localhost:3002/api/v1/health'), context());
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), {
      success: false, error: 'El servicio local no está disponible.',
    });
  }
});

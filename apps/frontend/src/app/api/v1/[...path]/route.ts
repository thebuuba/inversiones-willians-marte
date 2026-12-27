import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function resolveDesktopProxyTarget(
  pathSegments: string[],
  search: string,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const configuredBase = env.INTERNAL_API_URL;
  let base = 'http://localhost:3000/api/v1';
  if (configuredBase) {
    if (!/^https?:\/\//i.test(configuredBase)) return null;
    try {
      const url = new URL(configuredBase);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    } catch {
      return null;
    }
    base = configuredBase;
  } else if (env.IWM_DESKTOP !== 'true') {
    return null;
  }
  if (pathSegments.some((segment) => segment === '.' || segment === '..')) return null;
  return `${base.replace(/\/$/, '')}/${pathSegments.map(encodeURIComponent).join('/')}${search}`;
}

const requestHeaderNames = [
  'authorization', 'content-type', 'accept', 'x-idempotency-key',
  'x-request-id', 'cookie', 'user-agent', 'if-none-match',
];
const responseHeaderNames = [
  'content-type', 'content-disposition', 'cache-control', 'x-request-id',
  'etag', 'content-length',
];

type BackendService = {
  fetch(request: Request): Promise<Response>;
};

function getBackendService(): BackendService | undefined {
  try {
    return (
      getCloudflareContext().env as CloudflareEnv & {
        BACKEND_API?: BackendService;
      }
    ).BACKEND_API;
  } catch {
    return undefined;
  }
}

async function proxyRequest(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const target = resolveDesktopProxyTarget(path, new URL(request.url).search);
  if (target === null) {
    return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
  }

  const headers = new Headers();
  for (const name of requestHeaderNames) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  try {
    const body = request.method === 'GET' || request.method === 'HEAD'
      ? undefined
      : await request.arrayBuffer();
    const backend = getBackendService();
    const isLocalBackend = /^https?:\/\/(localhost|127\.0\.0\.1)(?::|\/)/.test(target);
    const upstream = backend && !isLocalBackend
      ? await backend.fetch(new Request(target, {
        method: request.method,
        headers,
        body,
        redirect: 'manual',
      }))
      : await fetch(target, {
        method: request.method,
        headers,
        body,
        redirect: 'manual',
        cache: 'no-store',
      });
    const responseHeaders = new Headers();
    for (const name of responseHeaderNames) {
      const value = upstream.headers.get(name);
      if (value !== null) responseHeaders.set(name, value);
    }
    for (const cookie of upstream.headers.getSetCookie()) {
      responseHeaders.append('set-cookie', cookie);
    }
    const responseBody = upstream.status === 204 || upstream.status === 304
      ? null
      : upstream.body;
    return new Response(responseBody, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'El servicio local no está disponible.' },
      { status: 502 },
    );
  }
}

export {
  proxyRequest as GET,
  proxyRequest as POST,
  proxyRequest as PUT,
  proxyRequest as PATCH,
  proxyRequest as DELETE,
  proxyRequest as HEAD,
  proxyRequest as OPTIONS,
};

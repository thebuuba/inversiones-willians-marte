import { NextRequest, NextResponse } from 'next/server';

const isDev = process.env.NODE_ENV === 'development';

function resolveBackendOrigin() {
  const apiUrl =
    process.env.NEXT_PUBLIC_API_URL ??
    process.env.INTERNAL_API_URL ??
    'http://localhost:3000/api/v1';
  if (apiUrl.startsWith('/')) return '';
  try {
    return new URL(apiUrl.replace(/\/$/, '')).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function buildCsp(nonce: string, options: { isLoopback?: boolean } = {}) {
  const backendOrigin = resolveBackendOrigin();
  const mediapipeOrigins = 'https://cdn.jsdelivr.net https://storage.googleapis.com';
  const connectSrc = isDev
    ? `'self' ${backendOrigin} ${mediapipeOrigins} ws:`
    : `'self' ${backendOrigin} ${mediapipeOrigins}`;

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval' ${mediapipeOrigins}${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSrc}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    ...(!isDev && !options.isLoopback && process.env.IWM_DESKTOP !== 'true'
      ? ['upgrade-insecure-requests']
      : []),
  ].join('; ');
}

export function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const isLoopback =
    request.nextUrl.hostname === '127.0.0.1' ||
    request.nextUrl.hostname === 'localhost' ||
    process.env.IWM_DESKTOP === 'true';
  const csp = buildCsp(nonce, { isLoopback });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|fonts/|icons/|mediapipe/|favicon\\.ico|manifest\\.webmanifest|sw\\.js).*)',
  ],
};

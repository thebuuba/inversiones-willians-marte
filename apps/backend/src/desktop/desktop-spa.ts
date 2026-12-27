import { HttpException, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { AuthService } from '../modules/auth/auth.service';
import { LoginDto } from '../modules/auth/dto/login.dto';
import { InitializeSetupDto } from '../modules/setup/dto/initialize-setup.dto';
import { SetupService } from '../modules/setup/setup.service';

const COOKIE_NAME = 'iwm_refresh_token';
const COOKIE_OPTIONS = { httpOnly: true, path: '/', sameSite: 'lax' as const, secure: false };
const validation = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
const deferredNotFound = new WeakMap<NestExpressApplication, () => void>();

export const DESKTOP_CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://storage.googleapis.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://cdn.jsdelivr.net https://storage.googleapis.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; worker-src 'self' blob:";

export function readDesktopRefreshCookie(header: string | undefined): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== COOKIE_NAME) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim()) || undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

// Nest installs a terminal 404 during init. Defer that public adapter hook so
// SPA routes can be registered after init, behind every Nest API route.
export function prepareDesktopRouting(app: NestExpressApplication) {
  const server = app.getHttpAdapter().getInstance();
  server.use((req, _res, next) => {
    if (req.method === 'GET' || req.method === 'POST') {
      req.url = req.url.replace(
        /^\/api\/payroll-voucher-capture\/([^/?]+)(\/(?:scan|confirm))?(?=\?|$)/,
        '/api/v1/payroll/voucher-capture-sessions/$1$2',
      );
      req.url = req.url.replace(
        /^\/api\/(document-capture|client-photo-capture)\/([^/?]+)(\/upload)?(?=\?|$)/,
        (_match, kind: string, token: string, upload: string | undefined) =>
          `/api/v1/${kind === 'document-capture' ? 'documents/capture-sessions' : 'clients/photo-capture-sessions'}/${token}${upload ?? ''}`,
      );
    }
    next();
  });
  const adapter = app.getHttpAdapter();
  if (!adapter.setNotFoundHandler) throw new Error('Desktop requires an Express not-found handler');
  const installNotFound = adapter.setNotFoundHandler.bind(adapter);
  adapter.setNotFoundHandler = (...args: Parameters<typeof installNotFound>) => {
    deferredNotFound.set(app, () => {
      installNotFound(...args);
    });
    adapter.setNotFoundHandler = installNotFound;
  };
}

function clearCookie(res: Response) {
  res.cookie(COOKIE_NAME, '', { ...COOKIE_OPTIONS, maxAge: 0 });
}

function sendSession(res: Response, session: Record<string, unknown>) {
  const { refreshToken, ...data } = session;
  if (typeof refreshToken === 'string') {
    res.cookie(COOKIE_NAME, refreshToken, { ...COOKIE_OPTIONS, maxAge: 2_592_000_000 });
  }
  res.json({ success: true, data });
}

function sendError(res: Response, error: unknown, clearUnauthorized = false) {
  const status = error instanceof HttpException ? error.getStatus() : 500;
  const body = error instanceof HttpException ? error.getResponse() : undefined;
  const message =
    typeof body === 'string'
      ? body
      : body && typeof body === 'object' && 'message' in body
        ? body.message
        : 'El servicio de autenticación no está disponible.';
  if (status === 401 && clearUnauthorized) clearCookie(res);
  res.status(status).json({ success: false, error: message, message });
}

export function configureDesktopSpa(
  app: NestExpressApplication,
  options: { spaDir?: string; port: number },
) {
  const server = app.getHttpAdapter().getInstance();
  const auth = app.get(AuthService);
  const setup = app.get(SetupService);
  const sessionRoute = (
    handler: (req: Request, res: Response) => Promise<void>,
    clearUnauthorized = false,
    limit = 30,
  ) => {
    // Direct service calls bypass controller guards. Preserve their per-IP,
    // per-route one-minute auth limits on this same-origin desktop adapter.
    const attempts = new Map<string, { count: number; expires: number }>();
    return async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const now = Date.now();
      for (const [key, attempt] of attempts) if (attempt.expires <= now) attempts.delete(key);
      const key = req.ip ?? req.socket.remoteAddress ?? 'loopback';
      const attempt = attempts.get(key) ?? { count: 0, expires: now + 60_000 };
      attempts.set(key, attempt);
      if (++attempt.count > limit) {
        res.setHeader('Retry-After', String(Math.ceil((attempt.expires - now) / 1000)));
        res.status(429).json({ success: false, error: 'Demasiados intentos. Intente más tarde.' });
        return;
      }
      try {
        await handler(req, res);
      } catch (error) {
        sendError(res, error, clearUnauthorized);
      }
    };
  };

  server.post(
    '/api/auth/session/login',
    sessionRoute(
      async (req, res) => {
        const dto = (await validation.transform(req.body as unknown, {
          type: 'body',
          metatype: LoginDto,
        })) as LoginDto;
        sendSession(res, await auth.login(dto));
      },
      false,
      5,
    ),
  );
  server.post(
    '/api/auth/session/refresh',
    sessionRoute(async (req, res) => {
      const token = readDesktopRefreshCookie(req.headers.cookie);
      if (!token) {
        clearCookie(res);
        res.status(401).json({ success: false, error: 'No hay una sesión para renovar.' });
        return;
      }
      sendSession(res, await auth.refresh(token));
    }, true),
  );
  server.post(
    '/api/auth/session/logout',
    sessionRoute(async (req, res) => {
      const token = readDesktopRefreshCookie(req.headers.cookie);
      if (token) await auth.logout(token).catch(() => undefined);
      clearCookie(res);
      res.status(204).end();
    }),
  );
  server.post(
    '/api/auth/session/setup',
    sessionRoute(
      async (req, res) => {
        const dto = (await validation.transform(req.body as unknown, {
          type: 'body',
          metatype: InitializeSetupDto,
        })) as InitializeSetupDto;
        sendSession(res, await setup.initialize(dto));
      },
      false,
      5,
    ),
  );
  server.get('/api/mobile-base-url', (_req, res) => {
    const candidates = Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
      (addresses ?? [])
        .filter((address) => address.family === 'IPv4' && !address.internal)
        .map((address) => ({ name, address: address.address })),
    );
    candidates.sort(
      (a, b) =>
        Number(/wi-?fi|wireless|wlan/i.test(b.name)) - Number(/wi-?fi|wireless|wlan/i.test(a.name)),
    );
    const address = candidates[0]?.address;
    if (!address) {
      res.status(503).json({ error: 'No local network address available' });
      return;
    }
    res.json({ baseUrl: `http://${address}:${options.port}` });
  });

  if (options.spaDir && existsSync(join(options.spaDir, 'index.html'))) {
    const root = resolve(options.spaDir);
    app.useStaticAssets(join(root, 'assets'), {
      prefix: '/assets',
      maxAge: '1y',
      immutable: true,
      index: false,
    });
    for (const directory of ['fonts', 'icons', 'mediapipe']) {
      app.useStaticAssets(join(root, directory), {
        prefix: `/${directory}`,
        maxAge: '1d',
        index: false,
      });
    }
    server.get('/theme-init.js', (_req, res, next) => {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(join(root, 'theme-init.js'), (error) => {
        if (error) next(error);
      });
    });
    server.use((req, res, next) => {
      if (
        req.method !== 'GET' ||
        req.path === '/api' ||
        req.path.startsWith('/api/') ||
        /\.(?:js|css|map|png|svg|woff2|wasm|ico|tflite)$/i.test(req.path)
      ) {
        next();
        return;
      }
      res.set({
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Content-Security-Policy': DESKTOP_CSP,
      });
      res.sendFile(join(root, 'index.html'), (error) => {
        if (error) next(error);
      });
    });
  }
  deferredNotFound.get(app)?.();
  deferredNotFound.delete(app);
}

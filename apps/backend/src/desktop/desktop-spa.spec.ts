import { Controller, Get, Param, UnauthorizedException } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { ResponseInterceptor } from '../common/interceptors/response.interceptor';
import { AuthService } from '../modules/auth/auth.service';
import { SetupService } from '../modules/setup/setup.service';
import { configureNestApplication } from '../bootstrap';
import {
  configureDesktopSpa,
  prepareDesktopRouting,
  readDesktopRefreshCookie,
} from './desktop-spa';

@Controller()
class ProbeController {
  @Get('health') health() {
    return { status: 'ok' };
  }
  @Get('documents/capture-sessions/:token') capture(@Param('token') token: string) {
    return { token };
  }
}

describe('Desktop SPA and sessions', () => {
  let app: NestExpressApplication;
  let directory: string;
  const session = { accessToken: 'access', refreshToken: 'secret', user: { id: 'one' } };
  const auth = { login: jest.fn(), refresh: jest.fn(), logout: jest.fn() };
  const setup = { initialize: jest.fn() };

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'iwm-spa-'));
    await mkdir(join(directory, 'assets'));
    await writeFile(join(directory, 'index.html'), '<html>Desktop SPA</html>');
    await writeFile(join(directory, 'assets', 'app.js'), 'console.log(1)');
    const module = await Test.createTestingModule({
      controllers: [ProbeController],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
        { provide: AuthService, useValue: auth },
        { provide: SetupService, useValue: setup },
      ],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureNestApplication(app);
    prepareDesktopRouting(app);
    await app.init();
    configureDesktopSpa(app, { spaDir: directory, port: 47821 });
  });

  beforeEach(() => {
    jest.resetAllMocks();
    auth.login.mockResolvedValue(session);
    auth.refresh.mockResolvedValue({ ...session, refreshToken: 'rotated' });
    auth.logout.mockResolvedValue(undefined);
    setup.initialize.mockResolvedValue(session);
  });

  afterAll(async () => {
    await app?.close();
    await rm(directory, { recursive: true, force: true });
  });

  it('rewrites mobile payroll voucher routes into the versioned API', () => {
    type RoutingMiddleware = (
      req: { method: string; url: string },
      res: unknown,
      next: () => void,
    ) => void;
    let middleware!: RoutingMiddleware;
    const adapter = {
      getInstance: () => ({
        use: (handler: RoutingMiddleware) => {
          middleware = handler;
        },
      }),
      setNotFoundHandler: jest.fn(),
    };
    prepareDesktopRouting({ getHttpAdapter: () => adapter } as unknown as NestExpressApplication);
    for (const suffix of ['', '/scan', '/confirm']) {
      const req = {
        method: suffix ? 'POST' : 'GET',
        url: `/api/payroll-voucher-capture/phone-token${suffix}?test=1`,
      };
      const next = jest.fn();
      middleware(req, {}, next);
      expect(req.url).toBe(`/api/v1/payroll/voucher-capture-sessions/phone-token${suffix}?test=1`);
      expect(next).toHaveBeenCalledTimes(1);
    }
    const unknown = { method: 'GET', url: '/api/payroll-voucher-capture/phone-token/unknown' };
    middleware(unknown, {}, jest.fn());
    expect(unknown.url).toBe('/api/payroll-voucher-capture/phone-token/unknown');
  });

  it('parses only the exact cookie and safely handles malformed encoding', () => {
    expect(readDesktopRefreshCookie('other=one; iwm_refresh_token=a%3Db%2Fc')).toBe('a=b/c');
    expect(readDesktopRefreshCookie('iwm_refresh_token_extra=x')).toBeUndefined();
    expect(readDesktopRefreshCookie('iwm_refresh_tokenX')).toBeUndefined();
    expect(readDesktopRefreshCookie('iwm_refresh_token=%ZZ')).toBeUndefined();
    expect(readDesktopRefreshCookie(undefined)).toBeUndefined();
  });

  it('logs in, sets a loopback cookie, and redacts the refresh token', async () => {
    const result = await request(app.getHttpServer())
      .post('/api/auth/session/login')
      .send({ username: 'admin', password: 'long-password' })
      .expect(200);
    expect(auth.login).toHaveBeenCalledWith({ username: 'admin', password: 'long-password' });
    expect(result.body).toEqual({
      success: true,
      data: { accessToken: 'access', user: { id: 'one' } },
    });
    expect(result.headers['cache-control']).toBe('no-store');
    const cookie = result.headers['set-cookie'][0];
    for (const flag of [
      'iwm_refresh_token=secret',
      'Max-Age=2592000',
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
    ])
      expect(cookie).toContain(flag);
    expect(cookie).not.toContain('Secure');
  });

  it('validates direct login input and forwards Nest exception status', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/session/login')
      .send({ username: 123 })
      .expect(400);
    expect(auth.login).not.toHaveBeenCalled();
    auth.login.mockRejectedValueOnce(new UnauthorizedException('Credenciales inválidas'));
    const response = await request(app.getHttpServer())
      .post('/api/auth/session/login')
      .send({ username: 'admin', password: 'long-password' })
      .expect(401);
    expect(response.body).toEqual({
      success: false,
      error: 'Credenciales inválidas',
      message: 'Credenciales inválidas',
    });
  });

  it('refreshes and rotates a cookie without exposing its token', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/session/refresh')
      .set('Cookie', 'other=1; iwm_refresh_token=previous')
      .expect(200);
    expect(auth.refresh).toHaveBeenCalledWith('previous');
    expect(response.headers['set-cookie'][0]).toContain('iwm_refresh_token=rotated');
    expect(response.body.data.refreshToken).toBeUndefined();
  });

  it('rejects a missing refresh session and clears an expired session', async () => {
    const missing = await request(app.getHttpServer())
      .post('/api/auth/session/refresh')
      .expect(401);
    expect(missing.body).toEqual({ success: false, error: 'No hay una sesión para renovar.' });
    expect(auth.refresh).not.toHaveBeenCalled();
    auth.refresh.mockRejectedValueOnce(new UnauthorizedException('Expired'));
    const response = await request(app.getHttpServer())
      .post('/api/auth/session/refresh')
      .set('Cookie', 'iwm_refresh_token=expired')
      .expect(401);
    expect(response.headers['set-cookie'][0]).toContain('Max-Age=0');
  });

  it('logs out and clears the cookie even when revocation fails', async () => {
    auth.logout.mockRejectedValueOnce(new Error('offline'));
    const response = await request(app.getHttpServer())
      .post('/api/auth/session/logout')
      .set('Cookie', 'iwm_refresh_token=previous')
      .expect(204);
    expect(auth.logout).toHaveBeenCalledWith('previous');
    expect(response.headers['set-cookie'][0]).toContain('Max-Age=0');
    await request(app.getHttpServer()).post('/api/auth/session/logout').expect(204);
  });

  it('creates a setup session with identical cookie redaction', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/session/setup')
      .send({ adminName: 'Admin', adminUsername: 'admin', adminPassword: 'long-password' })
      .expect(200);
    expect(response.headers['set-cookie'][0]).toContain('iwm_refresh_token=secret');
    expect(response.body.data.refreshToken).toBeUndefined();
  });

  it('serves SPA navigation behind API routes and preserves API and missing file 404s', async () => {
    const page = await request(app.getHttpServer()).get('/inicio').expect(200);
    expect(page.text).toContain('Desktop SPA');
    expect(page.headers['cache-control']).toBe('no-cache');
    expect(page.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(page.headers['x-frame-options']).toBe('DENY');
    await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    for (const path of ['/api/v1/missing', '/api/missing', '/missing.js', '/missing.wasm']) {
      const response = await request(app.getHttpServer()).get(path).expect(404);
      expect(response.text).not.toContain('Desktop SPA');
    }
    const asset = await request(app.getHttpServer()).get('/assets/app.js').expect(200);
    expect(asset.headers['cache-control']).toContain('max-age=31536000, immutable');
  });

  it('rewrites capture convenience URLs into the Nest routes before dispatch', async () => {
    const result = await request(app.getHttpServer())
      .get('/api/document-capture/mobile-token')
      .expect(200);
    expect(result.body.data.token).toBe('mobile-token');
  });

  it('preserves controller login rate limits and allows requests after the window expires', async () => {
    let now = Date.now() + 60_001;
    const clock = jest.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      const login = () =>
        request(app.getHttpServer())
          .post('/api/auth/session/login')
          .send({ username: 'admin', password: 'long-password' });
      for (let attempt = 0; attempt < 5; attempt++) await login().expect(200);
      const blocked = await login().expect(429);
      expect(blocked.headers['retry-after']).toBe('60');
      expect(auth.login).toHaveBeenCalledTimes(5);
      now += 60_001;
      await login().expect(200);
    } finally {
      clock.mockRestore();
    }
  });
});

import { NextResponse } from 'next/server';
import {
  fetchBackend,
  parseBackendJson,
  setRefreshCookie,
  unavailableResponse,
} from '@/lib/server/auth-session-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let response: Response;
  try {
    response = await fetchBackend('/setup/initialize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return unavailableResponse();
  }

  const body = await parseBackendJson(response);
  const refreshToken = body.data?.refreshToken;
  const publicData = { ...(body.data ?? {}) };
  delete publicData.refreshToken;
  const result = NextResponse.json(
    { ...body, ...(body.data ? { data: publicData } : {}) },
    { status: response.status, headers: { 'cache-control': 'no-store' } },
  );
  if (response.ok && typeof refreshToken === 'string') {
    setRefreshCookie(result, refreshToken);
  }
  return result;
}

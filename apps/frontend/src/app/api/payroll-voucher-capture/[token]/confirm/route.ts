import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/server/auth-session-proxy';

export async function POST(request: Request, props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  let body: string;
  try {
    body = await request.text();
  } catch {
    return NextResponse.json(
      { success: false, error: 'No se pudo leer la confirmación.', statusCode: 400 },
      { status: 400 },
    );
  }

  let response: Response;
  try {
    response = await fetchBackend(
      `/payroll/voucher-capture-sessions/${encodeURIComponent(token)}/confirm`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(20_000),
      },
    );
  } catch {
    return NextResponse.json(
      { success: false, error: 'El servicio de captura no está disponible.', statusCode: 502 },
      { status: 502 },
    );
  }

  return new NextResponse(await response.text(), {
    status: response.status,
    headers: { 'content-type': response.headers.get('content-type') ?? 'application/json' },
  });
}

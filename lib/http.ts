import { NextResponse } from 'next/server';
import { ZodError, type ZodType } from 'zod';
import { logger } from './logger';

const log = logger('api');

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function json(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

// Rejects cross-site state-changing requests (CSRF defence on top of SameSite cookies).
function checkOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) return;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  let originHost = '';
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, 'מקור בקשה לא תקין');
  }
  if (originHost !== host) throw new HttpError(403, 'מקור בקשה לא מורשה');
}

type Ctx = { params: Promise<Record<string, string>> };

export function route<C = Ctx>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') checkOrigin(req);
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError) {
        const msg = e.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
        return json({ error: `קלט לא תקין - ${msg}` }, { status: 400 });
      }
      log.error(`${req.method} ${new URL(req.url).pathname} failed`, e);
      return json({ error: 'שגיאת שרת. נסה שוב.' }, { status: 500 });
    }
  };
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, 'גוף הבקשה אינו JSON תקין');
  }
  return schema.parse(raw);
}

import { evaluateQuoteAlerts } from '@/lib/alerts';
import { requireUser } from '@/lib/auth';
import { route } from '@/lib/http';
import { logger } from '@/lib/logger';
import { getQuotes } from '@/lib/market';
import { parseSymbolList } from '@/lib/symbols';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

const log = logger('stream');
const TICK_MS = 10_000; // free hosting plan: half the CPU of a 5s tick; quotes are cached ~10s anyway
const ALERT_EVERY = 3; // quote alerts every 3rd tick (30s); background jobs cover the rest
const LIFETIME_MS = 55_000; // close before serverless limits; EventSource reconnects automatically

// Server-Sent Events stream of live quotes. Keys stay on the server; the browser only sees prices.
export const GET = route(async (req) => {
  const user = await requireUser();
  const symbols = parseSymbolList(new URL(req.url).searchParams.get('symbols'), 80);
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let ticks = 0;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const started = Date.now();
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const finish = () => {
        if (closed) return;
        closed = true;
        if (timer) clearTimeout(timer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      req.signal.addEventListener('abort', finish);

      controller.enqueue(encoder.encode(`retry: 3000\n\n`));
      send('hello', { tickMs: TICK_MS, symbols });

      const tick = async () => {
        if (closed) return;
        try {
          if (symbols.length) {
            const { quotes, failed } = await getQuotes(symbols);
            send('quotes', { quotes, failed, serverTime: Date.now() });
            if (ticks++ % ALERT_EVERY === 0) {
              const events = await evaluateQuoteAlerts(user, quotes);
              if (events.length) send('alerts', events);
            }
          } else send('ping', { serverTime: Date.now() });
        } catch (e) {
          log.warn('tick failed', e);
          send('error', { message: 'שגיאה בקבלת נתונים מהספק' });
        }
        if (Date.now() - started > LIFETIME_MS) finish();
        else timer = setTimeout(tick, TICK_MS);
      };
      await tick();
    },
    cancel() {
      closed = true;
      if (timer) clearTimeout(timer);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
});

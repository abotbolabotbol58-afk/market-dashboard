import 'server-only';
import { db } from './db';
import { logger } from './logger';

const log = logger('jobs');
const g = globalThis as unknown as { __running?: Set<string> };
const running = (g.__running ??= new Set());

export type JobOutcome<T> = { ran: boolean; result?: T; error?: string };

// Runs fn at most once per minIntervalMs across instances (state stored in DB).
export async function runThrottled<T>(key: string, minIntervalMs: number, fn: () => Promise<T>, force = false): Promise<JobOutcome<T>> {
  if (running.has(key)) return { ran: false };
  const state = await db.jobState.findUnique({ where: { key } });
  if (!force && state && Date.now() - state.lastRunAt.getTime() < minIntervalMs) return { ran: false };
  running.add(key);
  const now = new Date();
  await db.jobState.upsert({
    where: { key },
    update: { lastRunAt: now, lastStatus: 'running' },
    create: { key, lastRunAt: now, lastStatus: 'running' },
  });
  try {
    const result = await fn();
    await db.jobState.update({
      where: { key },
      data: { lastStatus: 'ok', lastError: null, info: JSON.stringify(result ?? null).slice(0, 2000) },
    });
    return { ran: true, result };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    log.warn(`job ${key} failed`, msg);
    await db.jobState.update({ where: { key }, data: { lastStatus: 'error', lastError: msg.slice(0, 500) } }).catch(() => undefined);
    return { ran: true, error: msg };
  } finally {
    running.delete(key);
  }
}

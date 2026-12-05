import { z } from 'zod';
import { normalizeSymbol } from './symbols';
import { ALERT_TYPES, TIMEFRAMES } from './types';

export const symbolSchema = z
  .string()
  .transform((s, ctx) => {
    const n = normalizeSymbol(s);
    if (!n) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'סימול לא תקין' });
      return z.NEVER;
    }
    return n;
  });

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email('אימייל לא תקין').max(200),
  password: z.string().min(8, 'סיסמה חייבת להכיל לפחות 8 תווים').max(200),
  name: z.string().trim().max(80).optional(),
});

export const watchlistCreateSchema = z.object({ name: z.string().trim().min(1, 'שם חובה').max(60) });
export const watchlistUpdateSchema = z.object({ name: z.string().trim().min(1).max(60).optional(), position: z.number().int().min(0).max(1000).optional() });
export const itemAddSchema = z.object({ symbol: symbolSchema });
export const itemsReorderSchema = z.object({ symbols: z.array(symbolSchema).max(500) });

export const alertCreateSchema = z.object({
  symbol: symbolSchema,
  type: z.enum(ALERT_TYPES),
  threshold: z.number().finite(),
  note: z.string().trim().max(200).optional(),
});
export const alertUpdateSchema = z.object({ enabled: z.boolean().optional(), threshold: z.number().finite().optional(), note: z.string().trim().max(200).optional() });

export const settingsSchema = z.object({
  name: z.string().trim().max(80).optional(),
  theme: z.enum(['dark', 'light', 'system']).optional(),
  defaultWatchlistId: z.string().max(40).nullable().optional(),
  defaultTimeframe: z.enum(TIMEFRAMES).optional(),
  notifyInApp: z.boolean().optional(),
  notifyPush: z.boolean().optional(),
  alertCooldownMin: z.number().int().min(1).max(1440).optional(),
  digestEnabled: z.boolean().optional(),
  // "16:15, 20:30, 22:50" -> "16:15,20:30,22:50" (0-6 times, HH:MM, Israel time)
  digestTimes: z
    .string()
    .max(60)
    .transform((s, ctx) => {
      const parts = s.split(/[,\s]+/).filter(Boolean);
      const bad = parts.filter((p) => !/^([01]?\d|2[0-3]):[0-5]\d$/.test(p));
      if (bad.length || parts.length > 6) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'שעות לא תקינות. כתוב למשל 16:15, 20:30, 22:50 (עד 6 שעות)' });
        return z.NEVER;
      }
      return [...new Set(parts.map((p) => p.padStart(5, '0')))].sort().join(',');
    })
    .optional(),
});

export const xAccountSchema = z.object({
  username: z
    .string()
    .trim()
    .transform((s) => s.replace(/^@/, '').replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, '').split(/[/?]/)[0])
    .pipe(z.string().regex(/^[A-Za-z0-9_]{1,15}$/, 'שם משתמש X לא תקין')),
});

export const pushSubscribeSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(300), auth: z.string().min(5).max(100) }),
});

export const youtubeAddSchema = z.object({ url: z.string().trim().min(5).max(500) });

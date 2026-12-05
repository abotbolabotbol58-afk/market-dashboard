import 'server-only';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import type { User } from '@prisma/client';
import { db } from './db';
import { env } from './env';
import { HttpError } from './http';

export const SESSION_COOKIE = 'md_session';
const SESSION_DAYS = 30;

function sha256(v: string) {
  return crypto.createHash('sha256').update(v).digest('hex');
}

export function hashPassword(pw: string) {
  return bcrypt.hash(pw, 11);
}

export function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

export async function createSession(userId: string) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.session.create({ data: { id: sha256(token), userId, expiresAt } });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { id: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<User | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { id: sha256(token) }, include: { user: true } });
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  return session.user;
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, 'נדרשת התחברות');
  return user;
}

export function publicUser(u: User) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    theme: u.theme,
    defaultWatchlistId: u.defaultWatchlistId,
    defaultTimeframe: u.defaultTimeframe,
    notifyInApp: u.notifyInApp,
    notifyPush: u.notifyPush,
    alertCooldownMin: u.alertCooldownMin,
    digestEnabled: u.digestEnabled,
    digestTimes: u.digestTimes,
    voiceEnabled: !!u.voiceTokenHash,
  };
}

// Cron/automation auth: "Authorization: Bearer <secret>" or "?key=<secret>".
// Accepts APP_SECRET, or CRON_SECRET (which Vercel Cron sends automatically).
export function isCronAuthorized(req: Request): boolean {
  const header = req.headers.get('authorization') ?? '';
  const provided = header.startsWith('Bearer ') ? header.slice(7) : (new URL(req.url).searchParams.get('key') ?? '');
  const a = Buffer.from(sha256(provided));
  return [env.appSecret, env.cronSecret].some((secret) => secret.length >= 16 && crypto.timingSafeEqual(a, Buffer.from(sha256(secret))));
}

// Simple in-memory login throttle: 10 attempts per 15 minutes per key.
const attempts = new Map<string, { count: number; reset: number }>();
export function checkLoginRate(key: string) {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) {
    attempts.set(key, { count: 1, reset: now + 15 * 60_000 });
    return;
  }
  a.count++;
  if (a.count > 10) throw new HttpError(429, 'יותר מדי ניסיונות התחברות. נסה שוב בעוד כמה דקות.');
}

import 'server-only';
import type { User } from '@prisma/client';
import { hashPassword, requireUser } from './auth';
import { db } from './db';
import { DEFAULT_WATCHLIST } from './defaults';
import { env } from './env';
import { HttpError } from './http';

export function isOwner(u: Pick<User, 'email'>) {
  return env.ownerEmails.includes(u.email.toLowerCase());
}

export async function requireOwner(): Promise<User> {
  const user = await requireUser();
  if (!isOwner(user)) throw new HttpError(403, 'אין הרשאה לעמוד הניהול');
  return user;
}

/** Can edit shared content (tracked X accounts, YouTube sources): the owner or an admin. */
export function canManage(u: Pick<User, 'email' | 'role'>) {
  return u.role === 'admin' || isOwner(u);
}

export async function requireManager(): Promise<User> {
  const user = await requireUser();
  if (!canManage(user)) throw new HttpError(403, 'רק מנהל יכול לשנות את זה');
  return user;
}

// Public sign-up: always allowed for the very first user; afterwards controlled by the owner
// (stored in the DB), falling back to the ALLOW_REGISTRATION env var.
export async function registrationOpen(): Promise<boolean> {
  if ((await db.user.count()) === 0) return true;
  const s = await db.appSetting.findUnique({ where: { key: 'registrationOpen' } });
  return s ? s.value === 'true' : env.allowRegistration;
}

export async function setRegistrationOpen(open: boolean) {
  await db.appSetting.upsert({ where: { key: 'registrationOpen' }, update: { value: String(open) }, create: { key: 'registrationOpen', value: String(open) } });
}

// Creates a user with the default watchlist (used by sign-up and by the owner's admin page).
export async function createUserWithDefaults(input: { email: string; password: string; name?: string | null }) {
  if (await db.user.findUnique({ where: { email: input.email } })) throw new HttpError(409, 'האימייל כבר רשום');
  const first = (await db.user.count()) === 0;
  const user = await db.user.create({
    data: {
      email: input.email,
      name: input.name || null,
      passwordHash: await hashPassword(input.password),
      role: first ? 'admin' : 'user',
      watchlists: {
        create: { name: 'המניות שלי', position: 0, items: { create: DEFAULT_WATCHLIST.map((symbol, position) => ({ symbol, position })) } },
      },
    },
    include: { watchlists: true },
  });
  return db.user.update({ where: { id: user.id }, data: { defaultWatchlistId: user.watchlists[0]?.id ?? null } });
}

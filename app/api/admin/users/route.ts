import { db } from '@/lib/db';
import { json, parseBody, route } from '@/lib/http';
import { createUserWithDefaults, isOwner, registrationOpen, requireOwner } from '@/lib/users';
import { credentialsSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  await requireOwner();
  const users = await db.user.findMany({
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      sessions: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
      _count: { select: { pushSubscriptions: true, alerts: true } },
    },
  });
  return json({
    users: users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      createdAt: u.createdAt,
      lastLoginAt: u.sessions[0]?.createdAt ?? null,
      pushDevices: u._count.pushSubscriptions,
      alerts: u._count.alerts,
      isOwner: isOwner(u),
    })),
    registrationOpen: await registrationOpen(),
  });
});

export const POST = route(async (req) => {
  await requireOwner();
  const body = await parseBody(req, credentialsSchema);
  const user = await createUserWithDefaults(body);
  return json({ user: { id: user.id, email: user.email } }, { status: 201 });
});

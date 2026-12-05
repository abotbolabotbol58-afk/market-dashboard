import { z } from 'zod';
import { json, parseBody, route } from '@/lib/http';
import { registrationOpen, requireOwner, setRegistrationOpen } from '@/lib/users';

export const dynamic = 'force-dynamic';

export const PATCH = route(async (req) => {
  await requireOwner();
  const { registrationOpen: open } = await parseBody(req, z.object({ registrationOpen: z.boolean() }));
  await setRegistrationOpen(open);
  return json({ registrationOpen: await registrationOpen() });
});

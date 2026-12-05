import { createSession, publicUser } from '@/lib/auth';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { createUserWithDefaults, registrationOpen } from '@/lib/users';
import { credentialsSchema } from '@/lib/validation';

export const POST = route(async (req) => {
  const body = await parseBody(req, credentialsSchema);
  if (!(await registrationOpen())) throw new HttpError(403, 'ההרשמה סגורה. פנה למנהל האתר כדי שיפתח לך חשבון.');
  const user = await createUserWithDefaults(body);
  await createSession(user.id);
  return json({ user: publicUser(user) }, { status: 201 });
});

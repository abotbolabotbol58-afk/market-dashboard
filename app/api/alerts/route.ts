import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { alertCreateSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const user = await requireUser();
  const alerts = await db.alert.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
  return json({ alerts });
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const body = await parseBody(req, alertCreateSchema);
  if ((body.type === 'prob_up_above' || body.type === 'prob_down_above') && (body.threshold < 1 || body.threshold > 99)) {
    throw new HttpError(400, 'הסתברות חייבת להיות בין 1 ל-99');
  }
  if ((body.type === 'sentiment_above' || body.type === 'sentiment_below') && Math.abs(body.threshold) > 1) {
    throw new HttpError(400, 'Sentiment חייב להיות בין -1 ל-1');
  }
  const count = await db.alert.count({ where: { userId: user.id } });
  if (count >= 200) throw new HttpError(400, 'מקסימום 200 התראות');
  const alert = await db.alert.create({ data: { ...body, userId: user.id } });
  return json({ alert }, { status: 201 });
});

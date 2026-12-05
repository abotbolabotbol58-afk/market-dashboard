import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

// Public, no DB: the build the server is running. Clients reload when it differs from theirs.
export function GET() {
  return json({ version: process.env.NEXT_PUBLIC_BUILD_ID ?? '' }, { headers: { 'cache-control': 'no-store' } });
}

import 'server-only';
import crypto from 'node:crypto';
import { db } from './db';
import { loadSummaryData } from './digest';
import { computeRegime } from './market';
import type { Quote } from './types';

/*
 * Spoken Hebrew market summary for Siri ("Hey Siri, מה המצב בשוק") / CarPlay and the car-mode page.
 * Plain sentences only: no emoji, symbols or tickers-in-parentheses, so text-to-speech reads it naturally.
 */

const INDEX_SPOKEN: Record<string, string> = {
  SPY: 'אס אנד פי 500',
  QQQ: 'נאסדק',
  IWM: 'ראסל 2000',
};

const REGIME_SPOKEN = { risk_on: 'חיובי, תיאבון לסיכון', neutral: 'ניטרלי', risk_off: 'שלילי, זהירות' } as const;

const num = (n: number, digits = 1) => Math.abs(n).toFixed(digits).replace(/\.0+$/, '');

function spokenPrice(n: number) {
  return n >= 100 ? Math.round(n).toString() : n.toFixed(2).replace(/\.00$/, '');
}

// "NVIDIA Corporation" -> "NVIDIA"; keeps names short so they are read quickly.
function shortName(q: Quote | undefined, sym: string) {
  const name = (q?.name || sym)
    .replace(/\.com\b/i, '')
    .replace(/[,.]?\s+(Inc|Corp|Corporation|Ltd|Limited|Holdings|Company|Co|plc|N\.V|S\.A|Group|Class [A-C])\.?(\s|$).*/i, '')
    .trim();
  return name.length > 2 && name.length <= 24 ? name : sym;
}

function move(changePct: number, closed: boolean) {
  if (Math.abs(changePct) < 0.05) return closed ? 'נסגר ללא שינוי' : 'ללא שינוי';
  const up = changePct > 0;
  const verb = closed ? (up ? 'עלה' : 'ירד') : up ? 'עולה' : 'יורד';
  return `${verb} ${num(changePct)} אחוז`;
}

export async function buildVoiceSummary(userId: string): Promise<string> {
  const [{ stocks, quotes, prob }, regime] = await Promise.all([loadSummaryData(userId), computeRegime().catch(() => null)]);
  const state = quotes.SPY?.marketState ?? 'closed';
  const closed = state === 'closed' || state === 'post';
  const parts: string[] = [];

  parts.push(state === 'regular' ? 'המסחר בוול סטריט פתוח.' : state === 'pre' ? 'מסחר טרום פתיחה.' : state === 'post' ? 'מסחר אחרי הנעילה.' : 'השוק סגור. לפי הנעילה האחרונה:');
  if (regime) parts.push(`מצב השוק ${REGIME_SPOKEN[regime.regime]}.`);

  for (const s of ['SPY', 'QQQ', 'IWM']) {
    const q = quotes[s];
    if (q) parts.push(`${INDEX_SPOKEN[s]} ${move(q.changePct, closed)}.`);
  }
  const vix = quotes.VIX;
  if (vix) parts.push(`מדד הפחד עומד על ${num(vix.price)}${vix.price >= 25 ? ', תנודתיות גבוהה' : vix.price <= 15 ? ', שוק רגוע' : ''}.`);

  if (!stocks.length) {
    parts.push('אין מניות ברשימת המעקב שלך.');
  } else {
    parts.push('המניות שלך:');
    for (const s of stocks) {
      const q = quotes[s];
      if (!q) continue;
      let line = `${shortName(q, s)} ${move(q.changePct, closed)}, מחיר ${spokenPrice(q.price)} דולר`;
      if (q.extSession && q.extChangePct != null && Math.abs(q.extChangePct) >= 0.1) {
        line += `, ובמסחר ${q.extSession === 'pre' ? 'המוקדם' : 'המאוחר'} ${q.extChangePct > 0 ? 'עוד עלייה של' : 'ירידה של'} ${num(q.extChangePct)} אחוז`;
      }
      const p = prob[s];
      if (p != null && Math.abs(p - 0.5) >= 0.05) line += `. סיכוי ${p > 0.5 ? 'לעלייה' : 'לירידה'} ${Math.round(Math.max(p, 1 - p) * 100)} אחוז`;
      parts.push(line + '.');
    }
  }
  parts.push('זה לא ייעוץ השקעות.');
  return parts.join(' ');
}

const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

/** Creates (or replaces) the user's personal Siri link token. Only the hash is stored. */
export async function rotateVoiceToken(userId: string) {
  const token = crypto.randomBytes(24).toString('base64url');
  await db.user.update({ where: { id: userId }, data: { voiceTokenHash: sha256(token) } });
  return token;
}

export async function userForVoiceToken(token: string) {
  if (!token || token.length < 20) return null;
  return db.user.findFirst({ where: { voiceTokenHash: sha256(token) }, select: { id: true } });
}

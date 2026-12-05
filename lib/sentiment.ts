// Finance-tuned lexicon sentiment with negation handling. Runs locally, no API cost.
const POS: Record<string, number> = {
  beat: 2, beats: 2, beating: 1.5, surge: 2, surges: 2, surged: 2, soar: 2, soars: 2, soared: 2, rally: 1.5, rallies: 1.5,
  rallied: 1.5, jump: 1.5, jumps: 1.5, jumped: 1.5, gain: 1, gains: 1, gained: 1, rise: 1, rises: 1, rose: 1, climb: 1,
  climbs: 1, climbed: 1, upgrade: 2, upgraded: 2, upgrades: 2, outperform: 1.5, bullish: 2, bull: 1, breakout: 1.5,
  record: 1, high: 0.5, highs: 1, strong: 1, stronger: 1, strength: 1, growth: 1, grow: 1, grows: 1, profit: 1,
  profitable: 1.5, raise: 1, raises: 1, raised: 1, boost: 1.5, boosts: 1.5, optimistic: 1.5, optimism: 1.5, upside: 1.5,
  buy: 1, accumulate: 1, rebound: 1.5, rebounds: 1.5, recovery: 1, recover: 1, recovers: 1, exceed: 1.5, exceeds: 1.5,
  exceeded: 1.5, tops: 1.5, approval: 1.5, approved: 1.5, wins: 1, win: 1, deal: 0.5, partnership: 1, expansion: 1,
  dovish: 1, cut: 0.3, cuts: 0.3, easing: 1, soft: 0.3, resilient: 1.5, robust: 1.5, momentum: 0.5, green: 1, ath: 2,
  squeeze: 1, moon: 1.5, rip: 1, ripping: 1.5, higher: 1, buyback: 1.5, dividend: 0.5, guidance_up: 2,
};
const NEG: Record<string, number> = {
  miss: 2, misses: 2, missed: 2, plunge: 2, plunges: 2, plunged: 2, crash: 2.5, crashes: 2.5, crashed: 2.5, tumble: 2,
  tumbles: 2, tumbled: 2, slump: 2, slumps: 2, slumped: 2, drop: 1.5, drops: 1.5, dropped: 1.5, fall: 1, falls: 1,
  fell: 1, decline: 1, declines: 1, declined: 1, sink: 1.5, sinks: 1.5, sank: 1.5, slide: 1, slides: 1, downgrade: 2,
  downgraded: 2, downgrades: 2, underperform: 1.5, bearish: 2, bear: 1, selloff: 2, 'sell-off': 2, weak: 1.5, weaker: 1.5,
  weakness: 1.5, loss: 1.5, losses: 1.5, lose: 1, cut_guidance: 2, warns: 2, warning: 1.5, warn: 1.5, lawsuit: 1.5,
  probe: 1.5, investigation: 1.5, fraud: 2.5, recall: 1.5, layoffs: 1.5, layoff: 1.5, bankruptcy: 3, default: 2,
  recession: 2, inflation: 0.7, hawkish: 1.5, tariff: 1, tariffs: 1, risk: 0.5, risks: 0.7, fear: 1.5, fears: 1.5,
  concern: 1, concerns: 1, volatile: 0.7, volatility: 0.5, lower: 1, lowers: 1.5, lowered: 1.5, slowdown: 1.5, slows: 1,
  pessimistic: 1.5, downside: 1.5, sell: 1, short: 0.5, dump: 1.5, dumping: 1.5, red: 1, delay: 1, delayed: 1,
  halted: 1.5, halt: 1.5, sanctions: 1, shutdown: 1.5, crisis: 2, collapse: 2.5, collapsed: 2.5, overvalued: 1,
};
const EMOJI: Record<string, number> = { '🚀': 1.5, '📈': 1.5, '🟢': 1, '🐂': 1.5, '💪': 1, '🔥': 0.7, '📉': -1.5, '🔴': -1, '🐻': -1.5, '💀': -1.5, '⚠️': -1, '🩸': -1.5 };
const HE: [string, number][] = [
  ['עלייה', 1], ['עליות', 1], ['זינוק', 2], ['זינק', 2], ['שיא', 1], ['חיובי', 1], ['אופטימ', 1.5], ['צמיחה', 1], ['רווח', 1],
  ['ירידה', -1], ['ירידות', -1], ['נפילה', -1.5], ['צנח', -2], ['קריסה', -2.5], ['שלילי', -1], ['מיתון', -2], ['הפסד', -1.5],
  ['חשש', -1], ['פאניקה', -2],
];
const NEGATORS =new Set(['not', 'no', "n't", 'never', 'without', 'despite', 'fails', 'failed', 'neither', 'nor', 'hardly']);
const INTENSIFIERS: Record<string, number> = { very: 1.4, sharply: 1.5, massive: 1.5, huge: 1.4, big: 1.2, significantly: 1.4, slightly: 0.6, modestly: 0.7 };

export interface SentimentResult {
  score: number; // -1..1
  label: 'positive' | 'negative' | 'neutral';
  confidence: number; // 0..1
}

export function analyzeSentiment(text: string): SentimentResult {
  const lower = text.toLowerCase();
  let raw = 0;
  let hits = 0;
  for (const [e, w] of Object.entries(EMOJI)) {
    const n = text.split(e).length - 1;
    if (n) {
      raw += w * Math.min(n, 3);
      hits += n;
    }
  }
  const tokens = lower
    .replace(/guidance (raised|up|higher)/g, 'guidance_up')
    .replace(/(cuts?|lowers?|lowered) guidance/g, 'cut_guidance')
    .replace(/n't/g, " n't")
    .split(/[^a-z_'\-]+/)
    .filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const w = POS[t] ?? (NEG[t] != null ? -NEG[t] : 0);
    if (!w) continue;
    let mult = 1;
    for (let j = Math.max(0, i - 3); j < i; j++) {
      if (NEGATORS.has(tokens[j])) mult *= -0.8;
      if (INTENSIFIERS[tokens[j]]) mult *= INTENSIFIERS[tokens[j]];
    }
    raw += w * mult;
    hits++;
  }
  // Hebrew stems (posts from Israeli accounts): substring match, prefixes make tokenizing unreliable.
  for (const [stem, w] of HE) {
    const n = text.split(stem).length - 1;
    if (n) {
      raw += w * Math.min(n, 3);
      hits += n;
    }
  }
  const score = Math.tanh(raw / 3);
  const confidence = hits === 0 ? 0 : Math.min(1, 0.25 + hits * 0.15) * Math.min(1, 0.4 + Math.abs(score));
  const label = score > 0.15 ? 'positive' : score < -0.15 ? 'negative' : 'neutral';
  return { score: Math.round(score * 1000) / 1000, label, confidence: Math.round(confidence * 1000) / 1000 };
}

const HIGH = /\b(fed|fomc|powell|cpi|ppi|pce|jobs report|nonfarm|payrolls|rate (cut|hike|decision)|recession|default|bankruptcy|halted|earnings|guidance|merger|acquisition|acquire|sec charges|downgrade|upgrade|tariff|breaking|war|sanctions|treasury yields?|gdp)\b/i;
const MEDIUM = /\b(analyst|price target|forecast|outlook|revenue|sales|deliveries|launch|lawsuit|probe|investigation|buyback|dividend|ipo|layoffs?|contract|deal|partnership|options flow|unusual)\b/i;

export function classifyImportance(text: string, opts: { breakingSource?: boolean } = {}): 'high' | 'medium' | 'low' {
  if (HIGH.test(text)) return 'high';
  if (opts.breakingSource && /^\s*(\*|breaking|just in|🚨)/i.test(text)) return 'high';
  if (MEDIUM.test(text)) return 'medium';
  return 'low';
}

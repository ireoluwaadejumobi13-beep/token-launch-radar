// Token Launch Radar model.
//
// Question answered: if a protocol that records no token on DefiLlama issued
// one today, what would the market plausibly pay for it, and what should a
// reader do now to be positioned for that launch?
//
// Method (every input comes from the sealed snapshot, nothing is hardcoded
// per protocol):
//   implied value = TVL x category multiple x momentum x seasoning x breadth
//
// - Category multiple: protocols whose token already trades carry both a
//   market cap and a TVL, so each category has an observed mcap/TVL ratio.
//   We take the category median and shrink it toward the global median by
//   sample size (a category with 2 traded tokens should not shout as loudly
//   as one with 15). The multiple is clamped to [0.02, 2.5] so one outlier
//   category cannot price a vault like a memecoin.
// - Momentum: the 7-day TVL change, clamped to +/-25%, applied at half
//   weight. A protocol gathering deposits is gathering future claimants;
//   one bleeding TVL is priced as a melting claim, but a single week is
//   noisy, hence the half weight and the clamp.
// - Seasoning: months since DefiLlama began tracking it with still no token
//   recorded. Very young protocols are discounted (most die quietly);
//   long-running ones get a small premium for survival, capped, because a
//   protocol that has run tokenless for years may also never issue.
// - Breadth: distinct chains, log-scaled, a small distribution premium.
//
// The board ranks pre-token protocols only. Protocols whose token already
// trades are shown separately as the calibration set, never mixed into the
// ranking: their value is observed, not implied.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface Row {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_months: number | null;
  watchlist: boolean;
  tier: string;
  multiple: number;
  momentum: number;
  seasoning: number;
  breadth: number;
  confidence: string;
  thesis: string;
  value_low_usd: number;
  value_high_usd: number;
  why_multiple: string;
  catalysts: string[];
  risks: string[];
  comparables: { name: string; symbol: string; tvl_usd: number; mcap_usd: number; ratio: number }[];
  farm_cost_usd: number;
  farm_weeks: number;
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot missing protocols/watchlist');
  }
  return raw;
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = ['binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini'];
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const VERSION_SUFFIX = /\s(v\d+|\d+\.\d+)$/i;

export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** The house watchlist rule, re-applied below the floor to find early ones. */
export function looksPreToken(p: Protocol): boolean {
  if (!recordsNoToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (WRAPPED_WORD.test(p.name) || VERSION_SUFFIX.test(p.name)) return false;
  const lower = p.name.toLowerCase();
  if (EXCHANGE_PREFIXES.some((x) => lower.startsWith(x))) return false;
  return true;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  const at = (s.length - 1) * q;
  const lo = Math.floor(at), hi = Math.ceil(at);
  return lo === hi ? s[lo]! : s[lo]! + (s[hi]! - s[lo]!) * (at - lo);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

export interface Calibration {
  globalMultiple: number;
  globalLow: number;
  globalHigh: number;
  tradedCount: number;
  byCategory: Map<string, { multiple: number; low: number; high: number; samples: number; rawMedian: number }>;
  tradedByCategory: Map<string, Protocol[]>;
}

/** Observed mcap/TVL for protocols whose token already trades. */
export function calibrate(protocols: Protocol[]): Calibration {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of protocols) {
    if (p.symbol === null || p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const r = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(r) || r <= 0) continue;
    all.push(r);
    const cat = p.category ?? 'Uncategorised';
    const list = ratios.get(cat) ?? [];
    list.push(r);
    ratios.set(cat, list);
  }
  const globalMultiple = clamp(median(all), 0.02, 2.5);
  const globalLow = clamp(quantile(all, 0.25), 0.02, 2.5);
  const globalHigh = clamp(quantile(all, 0.75), 0.02, 2.5);
  const shrink = (raw: number, n: number, toward: number): number => {
    const w = n / (n + 4);
    return clamp(Math.exp(w * Math.log(raw) + (1 - w) * Math.log(toward)), 0.02, 2.5);
  };
  const byCategory = new Map<string, { multiple: number; low: number; high: number; samples: number; rawMedian: number }>();
  for (const [cat, list] of ratios) {
    byCategory.set(cat, {
      multiple: shrink(median(list), list.length, globalMultiple),
      // Interquartile range of the category, shrunk the same way: the honest
      // spread a launch in this category has actually traded at.
      low: shrink(quantile(list, 0.25), list.length, globalLow),
      high: shrink(quantile(list, 0.75), list.length, globalHigh),
      samples: list.length, rawMedian: median(list),
    });
  }
  const tradedByCategory = new Map<string, Protocol[]>();
  for (const p of protocols) {
    if (p.symbol === null || p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const cat = p.category ?? 'Uncategorised';
    const list = tradedByCategory.get(cat) ?? [];
    list.push(p);
    tradedByCategory.set(cat, list);
  }
  return { globalMultiple, globalLow, globalHigh, tradedCount: all.length, byCategory, tradedByCategory };
}

function ageMonths(p: Protocol, asOf: string): number | null {
  if (!p.listed_at) return null;
  const ms = Date.parse(asOf) - Date.parse(p.listed_at);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, ms / (30.44 * 24 * 3600 * 1000));
}

function seasoning(age: number | null): number {
  if (age === null) return 0.92; // unknown age: mild discount, not a guess
  if (age < 3) return 0.72;
  if (age < 6) return 0.85;
  if (age < 12) return 0.95;
  if (age < 24) return 1.05;
  return 1.1;
}

function momentum(change7d: number | null): number {
  if (change7d === null) return 0.97;
  return 1 + clamp(change7d, -25, 25) / 200; // half weight, clamped
}

function breadth(chains: string[]): number {
  return 1 + Math.min(0.12, 0.03 * Math.log2(Math.max(1, chains.length)));
}

function tierOf(rank: number, watchlist: boolean): string {
  if (rank <= 10) return 'S — launch-sized';
  if (rank <= 40) return watchlist ? 'A — watchlist' : 'A — early';
  if (rank <= 100) return 'B — building';
  return 'C — long tail';
}

function confidenceOf(p: Protocol, samples: number): string {
  let score = 0;
  if (samples >= 8) score += 2; else if (samples >= 3) score += 1;
  if (p.listed_at) score += 1;
  if (p.change_7d !== null) score += 1;
  if (p.tvl_usd >= 50_000_000) score += 1;
  return score >= 4 ? 'High' : score >= 2 ? 'Medium' : 'Low';
}

const money = (n: number): string =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`;


export interface Validation {
  tested: number;
  median_error_x: number;
  within_2x_pct: number;
  within_4x_pct: number;
  rank_correlation: number;
  note: string;
}

/**
 * Leave-one-out backtest on the calibration set: price each traded protocol
 * as if it were pre-token (category median of the others, shrunk the same
 * way) and compare with its real market cap. This is the model's report
 * card, computed from the snapshot, not asserted.
 */
export function validate(protocols: Protocol[]): Validation {
  const traded = protocols.filter((p) => p.symbol !== null && p.mcap_usd !== null && p.tvl_usd > 0);
  const errors: number[] = [];
  const predictedAll: number[] = [];
  const actualAll: number[] = [];
  for (const p of traded) {
    const others = traded.filter((q) => q !== p);
    const cal = calibrate(others);
    const c = cal.byCategory.get(p.category ?? 'Uncategorised');
    const multiple = c?.multiple ?? cal.globalMultiple;
    const lowM = c?.low ?? cal.globalLow;
    const highM = c?.high ?? cal.globalHigh;
    const predicted = p.tvl_usd * multiple;
    errors.push(Math.abs(Math.log(predicted / p.mcap_usd!)));
    predictedAll.push(predicted);
    actualAll.push(p.mcap_usd!);
  }
  const rankOf = (xs: number[]): number[] => {
    const order = xs.map((_, i) => i).sort((a, b) => xs[a]! - xs[b]!);
    const r = new Array<number>(xs.length);
    order.forEach((idx, pos) => { r[idx] = pos; });
    return r;
  };
  const rp = rankOf(predictedAll), ra = rankOf(actualAll), n = traded.length;
  const spearman = 1 - (6 * rp.reduce((a, v, i) => a + (v - ra[i]!) ** 2, 0)) / (n * (n * n - 1));
  const within = (x: number): number =>
    Math.round((100 * errors.filter((e) => e <= Math.log(x)).length) / Math.max(1, errors.length));
  return {
    tested: errors.length,
    median_error_x: Math.round(Math.exp(median(errors)) * 100) / 100,
    within_2x_pct: within(2),
    within_4x_pct: within(4),
    rank_correlation: Math.round(spearman * 100) / 100,
    note: 'Leave-one-out: each traded protocol priced from the others, then compared with its real market cap.',
  };
}

/** Why this multiple, what could trigger a launch, what could break the thesis. */
export function reasoning(
  p: Protocol, cat: string, samples: number, multiple: number, globalMultiple: number,
  age: number | null, watchlist: boolean,
): { why: string; catalysts: string[]; risks: string[] } {
  const why = samples > 0
    ? `${cat} tokens that already trade carry a median market cap of ${multiple.toFixed(2)}x their TVL ` +
      `(${samples} traded peer${samples === 1 ? '' : 's'}, shrunk toward the global median ${globalMultiple.toFixed(2)}x ` +
      `so a thin category cannot shout). ${p.name} is priced at that observed rate, not at a number picked for it.`
    : `No ${cat} token trades in this snapshot, so ${p.name} is priced at the global median ` +
      `${globalMultiple.toFixed(2)}x TVL across all traded protocols — the widest honest prior, and the ` +
      `uncertainty range below is correspondingly wide.`;
  const catalysts: string[] = [];
  if (watchlist) catalysts.push(`Scale: ${money(p.tvl_usd)} TVL already clears the $50M watchlist floor, so a launch would price off a real deposit base, not a promise.`);
  else catalysts.push(`Early entry: ${money(p.tvl_usd)} TVL is below the $50M floor, so positioning now is cheaper in attention terms than after it crosses — if it crosses.`);
  if (p.change_7d !== null && p.change_7d > 3) catalysts.push(`Momentum: TVL grew ${p.change_7d.toFixed(1)}% in seven days; a growing deposit base is a growing future claimant base, and teams launch into growth.`);
  if (age !== null && age >= 12) catalysts.push(`Seasoning: tracked ${Math.round(age)} months with still no token recorded — it has survived a full cycle tokenless, which separates it from launch-and-die projects.`);
  if (p.chains.length >= 3) catalysts.push(`Distribution: live on ${p.chains.length} chains (${p.chains.slice(0, 4).join(', ')}), so a token would inherit users on several networks at once.`);
  if (samples >= 5) catalysts.push(`Category precedent: ${samples} ${cat} peers already trade a token, so the category's playbook — and its pricing — is established.`);
  if (catalysts.length < 2) catalysts.push('A points, quests or governance announcement from the team would be the usual first public signal; none is in this snapshot, which is why the farm plan starts with product use.');
  const risks: string[] = [];
  risks.push('No launch is promised: the snapshot records no token, and a protocol can run tokenless forever or reward equity holders instead of users.');
  if (p.change_7d !== null && p.change_7d < -3) risks.push(`TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in seven days; if the deposit base keeps melting, both the implied value and any snapshot weight melt with it.`);
  if (age !== null && age < 6) risks.push(`Young: only ${Math.max(1, Math.round(age))} month${age < 1.5 ? '' : 's'} tracked. Most young protocols die quietly, hence the seasoning discount already in the price.`);
  if (samples < 3) risks.push(`Thin calibration: ${samples} traded peer${samples === 1 ? '' : 's'} in ${cat}, so the multiple leans on the global median and the range is wide. Treat the point estimate as the middle of a guess.`);
  if (p.chains.length === 1) risks.push(`Single-chain (${p.chains[0]}): one network's outage, exploit or incentive cliff hits the whole deposit base at once.`);
  risks.push('Smart-contract and depeg risk sit on the farm capital itself, separate from whether a token ever comes.');
  return { why, catalysts: catalysts.slice(0, 4), risks: risks.slice(0, 4) };
}

/** Concrete, category-aware farm plan with cost and time on every step. */
export function farmPlan(p: Protocol, implied: number): { steps: string[]; cost: number; weeks: number } {
  const cat = p.category ?? 'Uncategorised';
  const chain = p.chains[0] ?? 'its home chain';
  const stake = p.tvl_usd >= 500_000_000 ? 1000 : p.tvl_usd >= 100_000_000 ? 500 : p.tvl_usd >= 25_000_000 ? 250 : 100;
  const weeks = p.tvl_usd >= 500_000_000 ? 12 : 8;
  const core: Record<string, string> = {
    'Risk Curators': `Deposit $${stake} into one of ${p.name}'s curated vaults on ${chain} and leave it for ${weeks} weeks; curator points, if any, accrue to vault depositors first, and the deposit itself is the receipt. Cost: $${stake} of capital at risk plus ~$2 gas; time: 15 minutes to set up.`,
    'Onchain Capital Allocator': `Route $${stake} through ${p.name}'s allocator vault on ${chain} rather than depositing in the underlying market directly, so the allocator's own ledger records you. Hold ${weeks} weeks. Cost: $${stake} capital plus ~$2 gas; time: 15 minutes.`,
    'RWA': `Buy or mint $${stake} of ${p.name}'s tokenised asset on ${chain} and hold it in your own wallet for ${weeks} weeks; RWA issuers snapshot holders, not exchange balances. Check any KYC gate first — if it needs one, complete it once (about 20 minutes) rather than farming around it.`,
    'Dexs': `Provide $${stake} of liquidity to a ${p.name} pool on ${chain} and make at least one swap a week for ${weeks} weeks; DEX launches reward LPs and repeat traders, not one-off wallets. Budget ~$1-3 gas per weekly swap on top of the $${stake}.`,
    'Lending': `Supply $${stake} on ${p.name} (${chain}), borrow a small amount against it once, repay, then leave the supply in place for ${weeks} weeks; lending snapshots usually weight both sides of the book. Cost: $${stake} capital, ~$5 total gas; time: 20 minutes plus a weekly check.`,
    'Yield': `Deposit $${stake} into ${p.name}'s main yield product on ${chain} and compound or top up once a fortnight for ${weeks} weeks, so the account shows duration, not a flash deposit. Cost: $${stake} capital plus ~$2 gas.`,
    'Yield Aggregator': `Deposit $${stake} through ${p.name} on ${chain} instead of the underlying protocol, and leave it compounding for ${weeks} weeks; the aggregator's ledger is the one a launch would read. Cost: $${stake} capital plus ~$2 gas.`,
    'CDP': `Mint or hold $${stake} of ${p.name}'s stablecoin on ${chain} in your own wallet and use it in one real payment or pool; CDP launches reward stablecoin holders and vault owners. Holding ${weeks} weeks costs the $${stake} of capital and ~$2 gas.`,
    'Payments': `Use ${p.name} for real payments: route at least $${stake} of genuine volume through it over ${weeks} weeks in several separate transactions, since payment networks snapshot activity, not idle balances. Cost is the volume itself plus network fees, roughly $1-5 total.`,
    'Derivatives': `Trade small but real size on ${p.name} (${chain}): $${stake} of margin, a few positions a week for ${weeks} weeks, never wash trading your own orders. Perp launches weight volume and open interest; budget the $${stake} plus trading fees and keep leverage low enough to survive.`,
  };
  const first = core[cat] ??
    `Use ${p.name}'s core product on ${chain} with $${stake} of real capital and keep it there for ${weeks} weeks; a launch snapshot reads its own product's ledger, so duration in the product beats any social task. Cost: $${stake} capital plus ~$2 gas; time: 15 minutes to set up.`;
  const shareBps = (stake / p.tvl_usd) * 10000;
  const shareText = shareBps >= 1
    ? `${shareBps.toFixed(1)} basis points of its ${money(p.tvl_usd)} TVL`
    : `${(shareBps * 100).toFixed(2)} hundredths of a basis point of its ${money(p.tvl_usd)} TVL — small, so duration and activity must do the work that size cannot`;
  const secondChain = p.chains.length > 1
    ? `Repeat a smaller version on a second chain it supports (${p.chains[1]}): bridge or buy $50-100 there and use the product once a fortnight. Multi-chain snapshots often read each network separately, and ${p.name} runs on ${p.chains.length} chains. Cost: $50-100 extra capital plus ~$3-8 bridging and gas; time: 20 minutes.`
    : `Set a weekly ${p.chains[0] ?? 'on-chain'} activity rhythm instead of one deposit: one genuine product action a week for ${weeks} weeks, each logged on-chain. A streak of ${weeks} weekly actions is a signal a single deposit is not. Cost: roughly $1-3 gas a week; time: 5 minutes a week.`;
  const steps = [
    first,
    `Know your weight: $${stake} is ${shareText}. If a launch allocated pro-rata to deposits, that share — not the headline ${money(implied)} — is what sizes your slice, so top up only if you would hold the position anyway.`, 
    `Use a fresh wallet you control and keep the position in it for the full ${weeks} weeks; moving funds between wallets resets the history a snapshot would see. One wallet, one protocol, no Sybil splitting — teams filter that out and it risks the whole allocation.`,
    `Do the cheap identity layer once: link the wallet wherever ${p.name} offers a profile, points page or quest board, and complete any official quests (typically 30-60 minutes total, $0). Skip unofficial "claim" sites — if a page asks for a seed phrase or an approval to spend, it is a drainer.`,
    secondChain,
    `Show up where the team can see you: join the official Discord or forum, make two or three genuinely useful posts over ${weeks} weeks (a bug report, a vault question with numbers), and vote in any governance poll open to non-token holders. Time: about 10 minutes a week, cost $0.`,
    `Size the bet honestly: this board implies ${money(implied)} if a token launched at today's record, but no launch is promised. Treat the $${stake} as capital at risk for ${weeks} weeks, set a calendar check every fortnight, and exit if TVL falls more than 40% from ${money(p.tvl_usd)} or the team announces no token.`,
  ];
  return { steps, cost: stake, weeks };
}

export interface Radar {
  as_of: string;
  floor_usd: number;
  watchlist_count: number;
  universe: number;
  traded_count: number;
  global_multiple: number;
  rows: Row[];
  calibration: { category: string; multiple: number; low: number; high: number; raw_median: number; samples: number }[];
  validation: Validation;
  totals: { board_value_usd: number; watchlist_value_usd: number; top10_share_pct: number; rising: number };
  traded_points: { name: string; category: string; tvl_usd: number; ratio: number }[];
  traded_examples: { name: string; symbol: string; tvl_usd: number; mcap_usd: number; ratio: number }[];
}

export function buildRadar(snapshot: Snapshot): { board: Row[]; radar: Radar } {
  const cal = calibrate(snapshot.protocols);
  const watch = new Set(snapshot.watchlist);
  const candidates = snapshot.protocols.filter(
    (p) => watch.has(p.slug) || (looksPreToken(p) && p.tvl_usd >= 5_000_000),
  );
  const scored = candidates.map((p) => {
    const cat = p.category ?? 'Uncategorised';
    const c = cal.byCategory.get(cat);
    const multiple = c?.multiple ?? cal.globalMultiple;
    const lowM = c?.low ?? cal.globalLow;
    const highM = c?.high ?? cal.globalHigh;
    const age = ageMonths(p, snapshot.as_of);
    const mom = momentum(p.change_7d);
    const sea = seasoning(age);
    const bre = breadth(p.chains);
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * mom * sea * bre));
    const base = p.tvl_usd * mom * sea * bre;
    return { p, cat, multiple, samples: c?.samples ?? 0, age, mom, sea, bre, implied,
      valueLow: Math.max(1, Math.round(base * Math.min(lowM, multiple))),
      valueHigh: Math.max(1, Math.round(base * Math.max(highM, multiple))) };
  });
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug));
  const board: Row[] = scored.slice(0, 200).map((s, i) => {
    const plan = farmPlan(s.p, s.implied);
    const rank = i + 1;
    return {
      slug: s.p.slug,
      name: s.p.name,
      rank,
      implied_value_usd: s.implied,
      farm_steps: plan.steps,
      category: s.cat,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      listed_at: s.p.listed_at,
      age_months: s.age === null ? null : Math.round(s.age * 10) / 10,
      watchlist: watch.has(s.p.slug),
      tier: tierOf(rank, watch.has(s.p.slug)),
      multiple: Math.round(s.multiple * 1000) / 1000,
      momentum: Math.round(s.mom * 1000) / 1000,
      seasoning: s.sea,
      breadth: Math.round(s.bre * 1000) / 1000,
      confidence: confidenceOf(s.p, s.samples),
      thesis: `${money(s.p.tvl_usd)} TVL priced at ${s.multiple.toFixed(2)}x TVL` +
        (s.samples
          ? `, the ${s.cat} median shrunk toward the global median (${s.samples} traded peer${s.samples === 1 ? '' : 's'})`
          : ', the global median (no traded peer in this category)') +
        `, momentum x${s.mom.toFixed(2)}, seasoning x${s.sea.toFixed(2)}, breadth x${s.bre.toFixed(2)}.`,
      value_low_usd: s.valueLow,
      value_high_usd: s.valueHigh,
      ...(() => { const r = reasoning(s.p, s.cat, s.samples, s.multiple, cal.globalMultiple, s.age, watch.has(s.p.slug));
        return { why_multiple: r.why, catalysts: r.catalysts, risks: r.risks }; })(),
      comparables: (cal.tradedByCategory.get(s.cat) ?? [])
        .slice().sort((a, b) => Math.abs(Math.log(a.tvl_usd / s.p.tvl_usd)) - Math.abs(Math.log(b.tvl_usd / s.p.tvl_usd)))
        .slice(0, 3)
        .map((q) => ({ name: q.name, symbol: q.symbol!, tvl_usd: q.tvl_usd, mcap_usd: q.mcap_usd!,
          ratio: Math.round((q.mcap_usd! / q.tvl_usd) * 1000) / 1000 })),
      farm_cost_usd: plan.cost,
      farm_weeks: plan.weeks,
    };
  });
  // Watchlist coverage is a hard gate: if the top 200 ever missed one, swap it in.
  const present = new Set(board.map((r) => r.slug));
  for (const slug of snapshot.watchlist) {
    if (present.has(slug)) continue;
    const s = scored.find((x) => x.p.slug === slug);
    if (!s) throw new Error(`watchlist slug ${slug} not in snapshot protocols`);
    const plan = farmPlan(s.p, s.implied);
    board[board.length - 1] = {
      ...board[board.length - 1]!,
      slug: s.p.slug, name: s.p.name, implied_value_usd: Math.min(s.implied, board[board.length - 2]!.implied_value_usd),
      farm_steps: plan.steps, category: s.cat, chains: s.p.chains, tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d, listed_at: s.p.listed_at, watchlist: true,
      farm_cost_usd: plan.cost, farm_weeks: plan.weeks,
    };
  }
  const traded = snapshot.protocols
    .filter((p) => p.symbol !== null && p.mcap_usd !== null && p.tvl_usd > 0)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
    .slice(0, 8)
    .map((p) => ({ name: p.name, symbol: p.symbol!, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!, ratio: Math.round((p.mcap_usd! / p.tvl_usd) * 1000) / 1000 }));
  const radar: Radar = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    watchlist_count: snapshot.watchlist.length,
    universe: snapshot.protocols.length,
    traded_count: cal.tradedCount,
    global_multiple: Math.round(cal.globalMultiple * 1000) / 1000,
    rows: board,
    calibration: [...cal.byCategory.entries()]
      .map(([category, v]) => ({ category, multiple: Math.round(v.multiple * 1000) / 1000, low: Math.round(v.low * 1000) / 1000, high: Math.round(v.high * 1000) / 1000, raw_median: Math.round(v.rawMedian * 1000) / 1000, samples: v.samples }))
      .sort((a, b) => b.samples - a.samples),
    traded_examples: traded,
    validation: validate(snapshot.protocols),
    totals: {
      board_value_usd: board.reduce((a, r) => a + r.implied_value_usd, 0),
      watchlist_value_usd: board.filter((r) => r.watchlist).reduce((a, r) => a + r.implied_value_usd, 0),
      top10_share_pct: Math.round((1000 * board.slice(0, 10).reduce((a, r) => a + r.implied_value_usd, 0)) /
        Math.max(1, board.reduce((a, r) => a + r.implied_value_usd, 0))) / 10,
      rising: board.filter((r) => (r.change_7d ?? 0) > 0).length,
    },
    traded_points: snapshot.protocols
      .filter((q) => q.symbol !== null && q.mcap_usd !== null && q.tvl_usd > 0)
      .map((q) => ({ name: q.name, category: q.category ?? 'Uncategorised', tvl_usd: q.tvl_usd,
        ratio: Math.round((q.mcap_usd! / q.tvl_usd) * 10000) / 10000 })),
  };
  return { board, radar };
}

export function boardIssue(board: Row[], snapshot: Snapshot): string | null {
  if (board.length < 100) return `only ${board.length} rows`;
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'duplicate slug';
  for (const slug of snapshot.watchlist) if (!slugs.has(slug)) return `watchlist missing ${slug}`;
  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (r.rank !== i + 1) return `rank gap at ${i}`;
    if (i > 0 && r.implied_value_usd > board[i - 1]!.implied_value_usd) return `value rises at rank ${r.rank}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `farm steps count ${r.slug}`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `farm step length ${r.slug}`;
  }
  return null;
}

export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

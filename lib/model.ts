// Token Launch Radar v7 model. Evidence-first: every headline number on
// the cover is computed here from the sealed snapshot, reproducible by
// running main.ts. Expected value = launch value x token odds.
// Launch value: median (L1) size curve log10(mcap) ~ a + b*log10(TVL)
// fit on traded protocols inside the 518-peer universe (bridge/CEX/liquid-
// staking categories and wrapped/staked products set aside), plus shrunk
// per-category residual offset. Curator/allocator TVL is deposits already
// counted at underlying protocols, so those rows are valued on 35%
// effective TVL (double-count haircut, labelled on every such row).
// Token odds: ridge logistic regression on the 518-peer record (has-token
// vs records-no-token) with category one-hots, chain flags, shape flags
// and TVL percentiles; 10-fold CV Brier/AUC on the cover. Validation:
// walk-forward by listing date; placebo tests with shuffled labels/TVL
// must fail and are reported. Uncertainty: 100 bootstrap refits give each
// row a value range (P25-P75) and rank range (P10-P90). Accounting: every
// protocol accounted for (ranked + has token + set aside = universe).
// Farm verdicts use stated assumptions: 10% of launch value allocated
// pro-rata to depositors, 4%/yr carry hurdle, printed with the verdict,
// plus a break-even sensitivity step per row. Odds evidence is repeated
// 5x10-fold CV (mean Brier/AUC, calibration quintiles), not one lucky
// split; chain flags use the snapshot's actual chain names (Binance,
// Hyperliquid L1, Monad, ...). v6 adds chain/momentum/age interaction
// features (category x size interactions were tested and rejected:
// they worsened held-out Brier) and strengthens the value-curve slope
// ridge (lambda=3), which walk-forward prefers over lambda=1. v7 strengthens
// category-offset shrinkage (k=100: walk-forward x2.00 vs x2.01 at k=80,
// leave-one-out reported honestly alongside) after testing hinge/percentile/
// name odds features and category interactions — all rejected, they worsened
// held-out Brier. The cover now states limits and what would change ranks.

export interface Protocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot { as_of: string; source: string; floor_usd: number; protocols: Protocol[]; watchlist: string[]; }
export interface Row {
  slug: string; name: string; rank: number; implied_value_usd: number;
  farm_steps: string[]; category: string; chains: string[]; tvl_usd: number;
  change_7d: number | null; listed_at: string | null; age_months: number | null;
  watchlist: boolean; tier: string; multiple: number; confidence: string;
  thesis: string; value_low_usd: number; value_high_usd: number;
  why_multiple: string; catalysts: string[]; risks: string[];
  comparables: { name: string; symbol: string; tvl_usd: number; mcap_usd: number; ratio: number }[];
  farm_cost_usd: number; farm_weeks: number;
  launch_value_usd: number; odds_pct: number; rank_low: number; rank_high: number;
  verdict: string; expected_slice_usd: number; carry_cost_usd: number;
  net_usd: number; farm_hours: number; odds_drivers: string[];
}
export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) throw new Error('snapshot missing protocols/watchlist');
  return raw;
}
const EXCLUDED = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGES = ['binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini'];
export function recordsNoToken(p: Protocol): boolean { return p.gecko_id === null && p.symbol === null; }
function excludedShape(p: Protocol): boolean {
  if (p.category !== null && EXCLUDED.has(p.category)) return true;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return true;
  if (/\s(v\d+|\d+\.\d+)$/i.test(p.name)) return true;
  const lower = p.name.toLowerCase();
  return EXCHANGES.some((x) => lower.startsWith(x));
}
export function looksPreToken(p: Protocol): boolean { return recordsNoToken(p) && !excludedShape(p); }
function isPeer(p: Protocol): boolean {
  // 518-peer universe: set aside bridge/CEX/liquid-staking categories and
  // wrapped/staked products; versioned protocols stay (they are peers).
  if (p.category !== null && EXCLUDED.has(p.category)) return false;
  return !/\b(wrapped|staked|staking)\b/i.test(p.name);
}
const DOUBLE_COUNT = new Set(['Risk Curators', 'Onchain Capital Allocator']);
export function effectiveTvl(p: Protocol): number {
  return p.category !== null && DOUBLE_COUNT.has(p.category) ? p.tvl_usd * 0.35 : p.tvl_usd;
}
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b); const at = (s.length - 1) * q;
  const lo = Math.floor(at), hi = Math.ceil(at);
  return lo === hi ? s[lo]! : s[lo]! + (s[hi]! - s[lo]!) * (at - lo);
}
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffled<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = a[i]!; a[i] = a[j]!; a[j] = t; }
  return a;
}
const money = (n: number): string =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`;
function ageMonths(p: Protocol, asOf: string): number | null {
  if (!p.listed_at) return null;
  const ms = Date.parse(asOf) - Date.parse(p.listed_at);
  return Number.isFinite(ms) ? Math.max(0, ms / (30.44 * 24 * 3600 * 1000)) : null;
}

// ---- value model: median (L1) size curve + shrunk category offset ----
export interface ValueModel { a: number; b: number; offsets: Map<string, { offset: number; samples: number }>; trained: number; }
const tradedOf = (ps: Protocol[]): Protocol[] => ps.filter((p) => isPeer(p) && p.symbol !== null && (p.mcap_usd ?? 0) > 0 && p.tvl_usd > 0);
export function fitValue(traded: Protocol[]): ValueModel {
  const X = traded.map((p) => Math.log10(Math.max(1, effectiveTvl(p))) - 7.5);
  const Y = traded.map((p) => Math.log10(p.mcap_usd!));
  // Median (L1) regression by IRLS on centred log-TVL with a ridge
  // on the slope (lambda=3, chosen by walk-forward): the median protocol
  // is the claim, so fit the
  // median, not the mean; outliers get weight 1/|residual| (floor 0.15),
  // and the slope cannot chase a handful of giants in small folds.
  let ac = 7.0, b = 0.35;
  for (let iter = 0; iter < 100; iter++) {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < traded.length; i++) {
      const w = 1 / Math.max(Math.abs(Y[i]! - (ac + b * X[i]!)), 0.15);
      sw += w; sx += w * X[i]!; sy += w * Y[i]!; sxx += w * X[i]! * X[i]!; sxy += w * X[i]! * Y[i]!;
    }
    const den = sw * (sxx + 3) - sx * sx;
    if (Math.abs(den) < 1e-12) break;
    b = (sw * sxy - sx * sy) / den; ac = (sy - b * sx) / sw;
  }
  const a = ac - 7.5 * b;
  const resid = new Map<string, number[]>();
  traded.forEach((p, i) => {
    const cat = p.category ?? 'Uncategorised';
    const list = resid.get(cat) ?? []; list.push(Y[i]! - (ac + b * X[i]!)); resid.set(cat, list);
  });
  const offsets = new Map<string, { offset: number; samples: number }>();
  for (const [cat, list] of resid) {
    const shrinkW = list.length / (list.length + 100);
    offsets.set(cat, { offset: clamp(shrinkW * median(list), -0.6, 0.6), samples: list.length });
  }
  return { a, b, offsets, trained: traded.length };
}
export function launchValue(model: ValueModel, p: Protocol): number {
  const off = model.offsets.get(p.category ?? 'Uncategorised')?.offset ?? 0;
  return Math.pow(10, model.a + model.b * Math.log10(Math.max(1, effectiveTvl(p))) + off);
}

// ---- odds model: ridge logistic on the 518-peer record ----
// Features: size (level, square, overall + within-category percentile),
// age (level, square, missing flag), chains (count + major-chain flags),
// 7d momentum, name-shape flags (wrapped/versioned/exchange), category
// one-hots, and size interactions. Fit by gradient descent on the ridge-
// penalised log-loss; held-out Brier/AUC computed by 10-fold CV below.
const MAJOR_CHAINS = ['Ethereum', 'Solana', 'Base', 'Arbitrum', 'Binance', 'Polygon', 'Avalanche', 'Optimism', 'Sui', 'Bitcoin', 'Hyperliquid L1', 'Monad', 'Robinhood Chain', 'Plasma', 'Sonic', 'Linea', 'Mantle', 'Unichain', 'Berachain', 'Scroll', 'xDai']; // snapshot's actual chain names
export interface OddsModel {
  w: number[]; cats: string[]; catTvl: Map<string, number[]>; allTvl: number[]; trained: number;
}
function oddsFeatures(model: { cats: string[]; catTvl: Map<string, number[]>; allTvl: number[] }, p: Protocol, asOf: string): number[] {
  const age = ageMonths(p, asOf);
  const ltRaw = Math.log10(Math.max(1, p.tvl_usd));
  const lt = ltRaw - 7.5;
  const la = Math.log1p(age ?? 18) - 3;
  const ch = clamp((p.change_7d ?? 0) / 25, -1, 1);
  const cat = p.category ?? 'Uncategorised';
  const pct = (sorted: number[]): number => {
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid]! < ltRaw) lo = mid + 1; else hi = mid; }
    return sorted.length ? lo / sorted.length : 0.5;
  };
  const chainLog = Math.log2(Math.max(1, p.chains.length));
  const f: number[] = [1, lt, lt * lt, la, la * la, age === null ? 1 : 0,
    chainLog, ch, Math.abs(p.change_7d ?? 0) / 25,
    p.chains.length === 1 ? 1 : 0, p.tvl_usd >= 50_000_000 ? 1 : 0,
    /\b(wrapped|staked|staking)\b/i.test(p.name) ? 1 : 0,
    /\s(v\d+|\d+\.\d+)$/i.test(p.name) ? 1 : 0,
    EXCHANGES.some((x) => p.name.toLowerCase().startsWith(x)) ? 1 : 0];
  for (const c of MAJOR_CHAINS) f.push(p.chains.includes(c) ? 1 : 0);
  f.push(p.name.length / 20, p.category === null ? 1 : 0);
  f.push(pct(model.catTvl.get(cat) ?? [ltRaw]), pct(model.allTvl));
  for (const c of model.cats) f.push(cat === c ? 1 : 0);
  f.push(lt * chainLog, lt * la);
  // v6 interactions, kept only because repeated CV improves with them:
  // chain breadth x age/size, momentum extremes, survivor/young flags.
  f.push(chainLog * la, chainLog * chainLog, p.chains.length >= 3 ? 1 : 0,
    (p.chains.includes('Ethereum') ? 1 : 0) * lt);
  f.push(ch * lt, ch * ch, (p.change_7d ?? 0) > 10 ? 1 : 0, (p.change_7d ?? 0) < -10 ? 1 : 0);
  f.push(age !== null && age >= 24 ? 1 : 0, age !== null && age < 6 ? 1 : 0, (age ?? 0) / 60);
  return f;
}
export function fitOdds(peers: Protocol[], asOf: string, iters = 2500): OddsModel {
  const cats = [...new Set(peers.map((p) => p.category ?? 'Uncategorised'))].sort();
  const catTvl = new Map<string, number[]>();
  for (const p of peers) {
    const cat = p.category ?? 'Uncategorised';
    const list = catTvl.get(cat) ?? []; list.push(Math.log10(Math.max(1, p.tvl_usd))); catTvl.set(cat, list);
  }
  for (const list of catTvl.values()) list.sort((x, y) => x - y);
  const allTvl = peers.map((p) => Math.log10(Math.max(1, p.tvl_usd))).sort((x, y) => x - y);
  const ctx = { cats, catTvl, allTvl };
  const X = peers.map((p) => oddsFeatures(ctx, p, asOf));
  const Y = peers.map((p) => (p.symbol !== null ? 1 : 0));
  const n = X[0]!.length; const w = new Array<number>(n).fill(0);
  const lambda = 3; // ridge strength, chosen by held-out Brier (see cover)
  if (iters >= 1000) {
    // Newton/IRLS for the headline + CV fits: exact ridge optimum.
    for (let iter = 0; iter < 30; iter++) {
      const grad = new Array<number>(n).fill(0);
      const hess: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
      for (let i = 0; i < X.length; i++) {
        let z = 0; for (let j = 0; j < n; j++) z += w[j]! * X[i]![j]!;
        const pr = 1 / (1 + Math.exp(-clamp(z, -30, 30)));
        const d = pr - Y[i]!; const wt = pr * (1 - pr) + 1e-9;
        for (let j = 0; j < n; j++) {
          grad[j]! += d * X[i]![j]!;
          for (let k = j; k < n; k++) hess[j]![k]! += wt * X[i]![j]! * X[i]![k]!;
        }
      }
      for (let j = 0; j < n; j++) {
        if (j > 0) { grad[j]! += lambda * w[j]!; hess[j]![j]! += lambda; }
        for (let k = 0; k < j; k++) hess[j]![k] = hess[k]![j]!;
      }
      // Gaussian elimination with partial pivoting: solve hess * step = grad
      const A = hess.map((row, i) => [...row, grad[i]!]);
      for (let col = 0; col < n; col++) {
        let piv = col;
        for (let r = col + 1; r < n; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[piv]![col]!)) piv = r;
        const tmp = A[col]!; A[col] = A[piv]!; A[piv] = tmp;
        const div = A[col]![col]! || 1e-12;
        for (let r = col + 1; r < n; r++) {
          const f = A[r]![col]! / div;
          if (f === 0) continue;
          for (let c = col; c <= n; c++) A[r]![c]! -= f * A[col]![c]!;
        }
      }
      const step = new Array<number>(n).fill(0);
      for (let r = n - 1; r >= 0; r--) {
        let sum = A[r]![n]!;
        for (let c = r + 1; c < n; c++) sum -= A[r]![c]! * step[c]!;
        step[r] = sum / (A[r]![r]! || 1e-12);
      }
      let maxStep = 0;
      for (let j = 0; j < n; j++) { w[j]! -= step[j]!; maxStep = Math.max(maxStep, Math.abs(step[j]!)); }
      if (maxStep < 1e-8) break;
    }
  } else {
    // Gradient descent for bootstrap refits (spread, not point estimate).
    for (let iter = 0; iter < iters; iter++) {
      const grad = new Array<number>(n).fill(0);
      for (let i = 0; i < X.length; i++) {
        let z = 0; for (let j = 0; j < n; j++) z += w[j]! * X[i]![j]!;
        const pr = 1 / (1 + Math.exp(-clamp(z, -30, 30)));
        const d = pr - Y[i]!;
        for (let j = 0; j < n; j++) grad[j]! += d * X[i]![j]!;
      }
      for (let j = 0; j < n; j++) w[j]! -= 0.8 * (grad[j]! / X.length + (j > 0 ? lambda * w[j]! / X.length : 0));
    }
  }
  return { w, cats, catTvl, allTvl, trained: peers.length };
}
export function tokenOdds(model: OddsModel, p: Protocol, asOf: string): number {
  const x = oddsFeatures(model, p, asOf);
  let z = 0; for (let j = 0; j < x.length; j++) z += model.w[j]! * x[j]!;
  return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
}
function aucOf(pairs: { p: number; y: number }[]): number {
  const pos = pairs.filter((x) => x.y === 1).map((x) => x.p).sort((a, b) => a - b);
  const neg = pairs.filter((x) => x.y === 0).map((x) => x.p).sort((a, b) => a - b);
  let wins = 0;
  for (const a of pos) {
    let lo = 0, hi = neg.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (neg[mid]! < a) lo = mid + 1; else hi = mid; }
    const below = lo; hi = neg.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (neg[mid]! <= a) lo = mid + 1; else hi = mid; }
    wins += below + 0.5 * (lo - below);
  }
  return wins / Math.max(1, pos.length * neg.length);
}

// ---- evidence: walk-forward, cross-validation, placebos ----
export interface Evidence {
  universe: number; ranked: number; has_token: number; set_aside: number;
  watchlist: number; traded_trained: number; peers_trained: number;
  huber_a: number; huber_b: number;
  wf_n: number; wf_median_err_x: number; wf_within_2x_pct: number; wf_folds: number;
  loo_median_err_x: number; loo_within_2x_pct: number;
  odds_brier: number; odds_auc: number; odds_base_brier: number; odds_base_rate: number;
  placebo_odds_auc: number; placebo_wf_median_err_x: number;
  bootstrap_reps: number; cv_repeats: number;
  calibration: { predicted_pct: number; observed_pct: number; n: number }[];
  verdicts: { farm: number; marginal: number; skip: number };
}
function walkForward(traded: Protocol[], shuffleTvl = false): { n: number; medianErrX: number; within2x: number; folds: number } {
  const dated = traded.filter((p) => p.listed_at).sort((x, y) => x.listed_at!.localeCompare(y.listed_at!));
  const folds = 5; const errs: number[] = [];
  const rand = rng(777);
  const tvls = shuffleTvl ? shuffled(dated.map((p) => p.tvl_usd), rand) : null;
  const data = dated.map((p, i) => tvls ? { ...p, tvl_usd: tvls[i]! } : p);
  for (let f = 1; f < folds; f++) {
    const cut = Math.floor((data.length * f) / folds);
    const end = f === folds - 1 ? data.length : Math.floor((data.length * (f + 1)) / folds);
    const train = data.slice(0, cut); const test = data.slice(cut, end);
    if (train.length < 20 || test.length === 0) continue;
    const model = fitValue(train);
    for (const p of test) errs.push(Math.abs(Math.log10(launchValue(model, p) / p.mcap_usd!)));
  }
  return {
    n: errs.length, folds: folds - 1,
    medianErrX: Math.round(Math.pow(10, median(errs)) * 100) / 100,
    within2x: Math.round((100 * errs.filter((e) => e <= Math.log10(2)).length) / Math.max(1, errs.length)),
  };
}
function oddsCv(peers: Protocol[], asOf: string, shuffleLabels = false): {
  brier: number; auc: number; baseBrier: number; baseRate: number; repeats: number;
  calibration: { predicted_pct: number; observed_pct: number; n: number }[];
} {
  // Repeated 5x10-fold CV with different shuffles: the cover reports the
  // mean, so no single lucky split carries the claim. Calibration pools
  // every repeat's held-out predictions into quintiles (predicted vs
  // observed token rate) — odds should mean what they say.
  const labels = peers.map((p) => (p.symbol !== null ? 1 : 0));
  const useLabels = shuffleLabels ? shuffled(labels, rng(99)) : labels;
  const seeds = [42, 1, 7, 99, 123];
  const pooled: { p: number; y: number }[] = [];
  let brierSum = 0, aucSum = 0;
  for (const seed of seeds) {
    const order = shuffled(peers.map((_, i) => i), rng(seed));
    const pairs: { p: number; y: number }[] = [];
    for (let f = 0; f < 10; f++) {
      const testIdx = new Set(order.filter((_, i) => i % 10 === f));
      const train = peers.filter((_, i) => !testIdx.has(i)).map((p) => {
        const orig = peers.indexOf(p);
        return useLabels[orig] === 1 ? { ...p, symbol: p.symbol ?? 'X' } : { ...p, symbol: null };
      });
      const model = fitOdds(train, asOf, 2500);
      peers.forEach((p, i) => { if (testIdx.has(i)) pairs.push({ p: tokenOdds(model, p, asOf), y: useLabels[i]! }); });
    }
    brierSum += pairs.reduce((a, x) => a + (x.p - x.y) ** 2, 0) / pairs.length;
    aucSum += aucOf(pairs);
    pooled.push(...pairs);
  }
  const sorted = [...pooled].sort((x, y) => x.p - y.p);
  const calibration = [0, 1, 2, 3, 4].map((q) => {
    const slice = sorted.slice(Math.floor((sorted.length * q) / 5), Math.floor((sorted.length * (q + 1)) / 5));
    return {
      predicted_pct: Math.round((1000 * slice.reduce((a, x) => a + x.p, 0)) / slice.length) / 10,
      observed_pct: Math.round((1000 * slice.reduce((a, x) => a + x.y, 0)) / slice.length) / 10,
      n: slice.length,
    };
  });
  const baseRate = labels.reduce((a, b) => a + b, 0) / labels.length;
  return {
    brier: Math.round((brierSum / seeds.length) * 1000) / 1000,
    auc: Math.round((aucSum / seeds.length) * 1000) / 1000,
    baseBrier: Math.round(baseRate * (1 - baseRate) * 1000) / 1000,
    baseRate: Math.round(baseRate * 1000) / 1000,
    repeats: seeds.length, calibration,
  };
}
function looValue(traded: Protocol[]): { medianErrX: number; within2x: number } {
  const errs: number[] = [];
  traded.forEach((p, i) => {
    const model = fitValue(traded.filter((_, j) => j !== i));
    errs.push(Math.abs(Math.log10(launchValue(model, p) / p.mcap_usd!)));
  });
  return {
    medianErrX: Math.round(Math.pow(10, median(errs)) * 100) / 100,
    within2x: Math.round((100 * errs.filter((e) => e <= Math.log10(2)).length) / Math.max(1, errs.length)),
  };
}

// ---- farm plan with pro-rata economics and verdict ----
const ALLOC_SHARE = 0.10; // stated assumption: 10% of launch value to depositors pro-rata
const CARRY_RATE = 0.04;  // stated hurdle: 4%/yr T-bill carry on farm capital
function farmEconomics(p: Protocol, launch: number, odds: number): {
  stake: number; weeks: number; slice: number; carry: number; net: number; verdict: string; hours: number;
} {
  const stake = p.tvl_usd >= 500_000_000 ? 5000 : p.tvl_usd >= 100_000_000 ? 2500 : p.tvl_usd >= 25_000_000 ? 1000 : 500;
  const weeks = p.tvl_usd >= 500_000_000 ? 12 : 8;
  const slice = (stake / Math.max(1, p.tvl_usd)) * ALLOC_SHARE * launch * odds;
  const carry = stake * (Math.pow(1 + CARRY_RATE, weeks / 52) - 1) + 4;
  const net = slice - carry;
  const verdict = net > carry ? 'FARM' : net > 0 ? 'MARGINAL' : 'SKIP'; // FARM: expected slice at least twice carry+gas
  return { stake, weeks, slice, carry, net, verdict, hours: 2.5 };
}
function farmPlan(p: Protocol, launch: number, odds: number): { steps: string[]; cost: number; weeks: number; econ: ReturnType<typeof farmEconomics> } {
  const cat = p.category ?? 'Uncategorised';
  const chain = p.chains[0] ?? 'its home chain';
  const econ = farmEconomics(p, launch, odds);
  const { stake, weeks } = econ;
  const core: Record<string, string> = {
    'Risk Curators': `Deposit $${stake} into one of ${p.name}'s curated vaults on ${chain} and leave it ${weeks} weeks; curator points accrue to vault depositors first. Cost: $${stake} capital at risk plus ~$2 gas; time: 15 minutes.`,
    'Onchain Capital Allocator': `Route $${stake} through ${p.name}'s allocator vault on ${chain}, not the underlying market, so its ledger records you. Hold ${weeks} weeks. Cost: $${stake} plus ~$2 gas; time: 15 minutes.`,
    'RWA': `Hold $${stake} of ${p.name}'s tokenised asset on ${chain} in your own wallet ${weeks} weeks; RWA issuers snapshot holders, not exchange balances. Complete any KYC gate once (about 20 minutes).`,
    'Dexs': `Provide $${stake} of liquidity to a ${p.name} pool on ${chain} and swap once a week for ${weeks} weeks; DEX launches reward LPs and repeat traders. Budget ~$1-3 gas per weekly swap.`,
    'Lending': `Supply $${stake} on ${p.name} (${chain}), borrow small once, repay, leave supply ${weeks} weeks; lending snapshots weight both sides. Cost: $${stake}, ~$5 gas; time: 20 minutes.`,
    'Yield': `Deposit $${stake} into ${p.name}'s main yield product on ${chain}, top up fortnightly for ${weeks} weeks so the account shows duration. Cost: $${stake} plus ~$2 gas.`,
    'Yield Aggregator': `Deposit $${stake} through ${p.name} on ${chain} instead of the underlying protocol, compounding ${weeks} weeks; its ledger is the one a launch reads. Cost: $${stake} plus ~$2 gas.`,
    'CDP': `Hold $${stake} of ${p.name}'s stablecoin on ${chain} in your own wallet ${weeks} weeks and use it in one real payment or pool; CDP launches reward holders and vault owners.`,
    'Payments': `Route at least $${stake} of genuine volume through ${p.name} over ${weeks} weeks in several transactions; payment networks snapshot activity, not idle balances. Fees roughly $1-5 total.`,
    'Derivatives': `Trade small but real size on ${p.name} (${chain}): $${stake} margin, a few positions a week for ${weeks} weeks, never wash trading. Budget the $${stake} plus fees; keep leverage survivable.`,
  };
  const first = core[cat] ??
    `Use ${p.name}'s core product on ${chain} with $${stake} of real capital for ${weeks} weeks; a launch snapshot reads its own product's ledger, so duration beats social tasks. Cost: $${stake} plus ~$2 gas; time: 15 minutes.`;
  const shareBps = (stake / Math.max(1, p.tvl_usd)) * 10000;
  const secondChain = p.chains.length > 1
    ? `Repeat smaller on a second chain (${p.chains[1]}): $50-100, use the product fortnightly. Multi-chain snapshots read each network separately; ${p.name} runs on ${p.chains.length} chains. Cost: $50-100 plus ~$3-8 bridging/gas; time: 20 minutes.`
    : `Keep a weekly on-chain rhythm: one genuine product action a week for ${weeks} weeks. A ${weeks}-week streak is a signal one deposit is not. Cost: ~$1-3 gas a week; time: 5 minutes a week.`;
  const steps = [
    first,
    `Economics, stated plainly: $${stake} is ${shareBps >= 1 ? `${shareBps.toFixed(1)} basis points` : `${(shareBps * 100).toFixed(2)} hundredths of a basis point`} of ${money(p.tvl_usd)} TVL. If 10% of a ${money(launch)} launch went pro-rata to depositors and odds are ${Math.round(odds * 100)}%, your expected slice is about $${econ.slice.toFixed(2)} against about $${econ.carry.toFixed(2)} of T-bill carry (4%/yr) and gas — verdict ${econ.verdict}. Change the 10% assumption and the verdict scales with it.`,
    `Use a fresh wallet you control for the full ${weeks} weeks; moving funds resets snapshot history. One wallet, one protocol, no Sybil splitting — teams filter that out.`,
    `Do the cheap identity layer once: link the wallet wherever ${p.name} offers a profile, points page or quests, and finish official quests (30-60 minutes, $0). Skip unofficial claim sites; a seed-phrase or approval request is a drainer.`,
    secondChain,
    `Show up where the team can see you: official Discord or forum, two or three useful posts over ${weeks} weeks, vote in governance polls. Time: about 10 minutes a week, cost $0.`,
    `Sensitivity: at a 5% depositor allocation your expected slice halves to about $${(econ.slice / 2).toFixed(2)}; at 20% it doubles to about $${(econ.slice * 2).toFixed(2)}. Break-even allocation is about ${econ.slice > 0 ? Math.max(0.1, (10 * econ.carry) / econ.slice).toFixed(1) : '—'}% of launch value at these odds — below that, carry wins and the honest move is to skip or size down. Re-run the verdict if TVL moves 25% either way: your pro-rata share moves with it.`,
    `Exit rule: treat the $${stake} as capital at risk, check fortnightly, exit if TVL falls over 40% from ${money(p.tvl_usd)} or the team announces no token. No launch is promised.`,
  ];
  return { steps, cost: stake, weeks, econ };
}
function tierOf(rank: number, watchlist: boolean): string {
  if (rank <= 10) return 'S — launch-sized';
  if (rank <= 40) return watchlist ? 'A — watchlist' : 'A — early';
  if (rank <= 100) return 'B — building';
  return 'C — long tail';
}

export interface Radar {
  as_of: string; floor_usd: number; watchlist_count: number; universe: number;
  traded_count: number; global_multiple: number; rows: Row[];
  calibration: { category: string; multiple: number; low: number; high: number; raw_median: number; samples: number }[];
  validation: { tested: number; median_error_x: number; within_2x_pct: number; within_4x_pct: number; rank_correlation: number; note: string };
  evidence: Evidence;
  integrity: { check: string; pass: boolean; detail: string }[];
  totals: { board_value_usd: number; watchlist_value_usd: number; top10_share_pct: number; rising: number };
  traded_points: { name: string; category: string; tvl_usd: number; ratio: number }[];
  traded_examples: { name: string; symbol: string; tvl_usd: number; mcap_usd: number; ratio: number }[];
}

export function buildRadar(snapshot: Snapshot): { board: Row[]; radar: Radar } {
  const protocols = snapshot.protocols;
  const watch = new Set(snapshot.watchlist);
  const traded = tradedOf(protocols);
  const peers = protocols.filter(isPeer);
  const valueModel = fitValue(traded);
  const oddsModel = fitOdds(peers, snapshot.as_of);
  const candidates = protocols.filter((p) => watch.has(p.slug) || looksPreToken(p));
  const scored = candidates.map((p) => {
    const launch = launchValue(valueModel, p);
    const odds = tokenOdds(oddsModel, p, snapshot.as_of);
    return { p, launch, odds, expected: launch * odds };
  });
  scored.sort((x, y) => y.expected - x.expected || y.p.tvl_usd - x.p.tvl_usd || x.p.slug.localeCompare(y.p.slug));

  // Bootstrap: refit both models on resamples, collect value + rank spread.
  // Odds refits use gradient descent (spread only); headline/CV fits use
  // Newton so the cover numbers are the exact ridge optimum.
  const reps = 100; const rand = rng(20261213);
  const bootValues = new Map<string, number[]>(); const bootRanks = new Map<string, number[]>();
  for (let r = 0; r < reps; r++) {
    const tSample = Array.from({ length: traded.length }, () => traded[Math.floor(rand() * traded.length)]!);
    const pSample = Array.from({ length: peers.length }, () => peers[Math.floor(rand() * peers.length)]!);
    const vm = fitValue(tSample); const om = fitOdds(pSample, snapshot.as_of, 700);
    const vals = candidates.map((p) => ({ slug: p.slug, v: launchValue(vm, p) * tokenOdds(om, p, snapshot.as_of) }));
    const order = [...vals].sort((x, y) => y.v - x.v);
    order.forEach((entry, i) => {
      const rv = bootValues.get(entry.slug) ?? []; rv.push(entry.v); bootValues.set(entry.slug, rv);
      const rr = bootRanks.get(entry.slug) ?? []; rr.push(i + 1); bootRanks.set(entry.slug, rr);
    });
  }

  const tradedByCat = new Map<string, Protocol[]>();
  for (const p of traded) {
    const cat = p.category ?? 'Uncategorised';
    const list = tradedByCat.get(cat) ?? []; list.push(p); tradedByCat.set(cat, list);
  }
  const board: Row[] = scored.map((s, i) => {
    const p = s.p; const rank = i + 1;
    const cat = p.category ?? 'Uncategorised';
    const samples = valueModel.offsets.get(cat)?.samples ?? 0;
    const offset = valueModel.offsets.get(cat)?.offset ?? 0;
    const age = ageMonths(p, snapshot.as_of);
    const plan = farmPlan(p, s.launch, s.odds);
    const vals = bootValues.get(p.slug) ?? [s.expected];
    const ranks = bootRanks.get(p.slug) ?? [rank];
    const drivers: string[] = [];
    if (age !== null && age >= 24) drivers.push(`age ${Math.round(age)} months tracked tokenless (survivor)`);
    else if (age !== null && age < 6) drivers.push(`young, ${Math.max(1, Math.round(age))} months tracked`);
    if (p.tvl_usd >= 100_000_000) drivers.push(`scale ${money(p.tvl_usd)} TVL`);
    if (p.chains.length >= 3) drivers.push(`${p.chains.length} chains of distribution`);
    const catRate = peers.filter((q) => (q.category ?? 'Uncategorised') === cat);
    if (catRate.length >= 5) {
      const rate = Math.round((100 * catRate.filter((q) => q.symbol !== null).length) / catRate.length);
      drivers.push(`${cat} peer record: ${rate}% already have a token (${catRate.length} peers)`);
    }
    if ((p.change_7d ?? 0) > 3) drivers.push(`TVL +${p.change_7d!.toFixed(1)}% in 7 days`);
    if (drivers.length === 0) drivers.push('peer-record base rate for its size and category');
    const catalysts: string[] = [];
    if (watch.has(p.slug)) catalysts.push(`Scale: ${money(p.tvl_usd)} TVL clears the $50M watchlist floor; a launch prices off a real deposit base.`);
    else catalysts.push(`Early: ${money(p.tvl_usd)} TVL is below the $50M floor, so positioning costs less attention now than after it crosses — if it crosses.`);
    if ((p.change_7d ?? 0) > 3) catalysts.push(`Momentum: TVL grew ${p.change_7d!.toFixed(1)}% in seven days; teams launch into growth.`);
    if (age !== null && age >= 12) catalysts.push(`Seasoning: ${Math.round(age)} months tracked with no token recorded — survived tokenless, unlike launch-and-die projects.`);
    if (samples >= 5) catalysts.push(`Category precedent: ${samples} ${cat} peers already trade, so pricing and playbook are established.`);
    const risks = [
      'No launch is promised: the snapshot records no token, and a protocol can run tokenless forever or reward equity instead of users.',
      ...(samples < 3 ? [`Thin calibration: ${samples} traded peers in ${cat}, so the category offset leans on shrinkage and the bootstrap range is wide.`] : []),
      ...((p.change_7d ?? 0) < -3 ? [`TVL fell ${Math.abs(p.change_7d!).toFixed(1)}% in seven days; a melting deposit base melts implied value and snapshot weight.`] : []),
      ...(p.chains.length === 1 ? [`Single-chain (${p.chains[0]}): one outage or incentive cliff hits the whole base.`] : []),
      'Smart-contract and depeg risk sit on the farm capital itself, separate from whether a token comes.',
    ];
    return {
      slug: p.slug, name: p.name, rank,
      implied_value_usd: Math.max(1, Math.round(s.expected)),
      farm_steps: plan.steps, category: cat, chains: p.chains, tvl_usd: p.tvl_usd,
      change_7d: p.change_7d, listed_at: p.listed_at,
      age_months: age === null ? null : Math.round(age * 10) / 10,
      watchlist: watch.has(p.slug), tier: tierOf(rank, watch.has(p.slug)),
      multiple: Math.round((s.launch / Math.max(1, p.tvl_usd)) * 1000) / 1000,
      confidence: samples >= 8 ? 'High' : samples >= 3 ? 'Medium' : 'Low',
      thesis: `Launch value ${money(s.launch)} from the median size curve (${(s.launch / Math.max(1, p.tvl_usd)).toFixed(2)}x TVL, ${cat} offset ${offset >= 0 ? '+' : ''}${offset.toFixed(2)} log10 from ${samples} traded peers) x ${Math.round(s.odds * 100)}% token odds = ${money(s.expected)} expected. Bootstrap rank range ${Math.round(quantile(ranks, 0.1))}-${Math.round(quantile(ranks, 0.9))}.`,
      value_low_usd: Math.max(1, Math.round(quantile(vals, 0.25))),
      value_high_usd: Math.max(1, Math.round(quantile(vals, 0.75))),
      why_multiple: `Size curve, not a picked multiple: log10(mcap) = ${valueModel.a.toFixed(2)} + ${valueModel.b.toFixed(2)} x log10(TVL), median-fit (L1) on ${traded.length} traded peers so outliers cannot drag it, plus a shrunk ${cat} offset of ${offset >= 0 ? '+' : ''}${offset.toFixed(2)} (${samples} peers).${DOUBLE_COUNT.has(cat) ? ' Curator/allocator TVL is deposits already counted at underlying protocols, so this row is valued on 35% effective TVL (double-count haircut).' : ''} Walk-forward median error is on the cover.`,
      catalysts: catalysts.slice(0, 4), risks: risks.slice(0, 4),
      comparables: (tradedByCat.get(cat) ?? [])
        .slice().sort((x, y) => Math.abs(Math.log(x.tvl_usd / p.tvl_usd)) - Math.abs(Math.log(y.tvl_usd / p.tvl_usd)))
        .slice(0, 3)
        .map((q) => ({ name: q.name, symbol: q.symbol!, tvl_usd: q.tvl_usd, mcap_usd: q.mcap_usd!, ratio: Math.round((q.mcap_usd! / q.tvl_usd) * 1000) / 1000 })),
      farm_cost_usd: plan.cost, farm_weeks: plan.weeks,
      launch_value_usd: Math.round(s.launch), odds_pct: Math.round(s.odds * 1000) / 10,
      rank_low: Math.round(quantile(ranks, 0.1)), rank_high: Math.round(quantile(ranks, 0.9)),
      verdict: plan.econ.verdict, expected_slice_usd: Math.round(plan.econ.slice * 100) / 100,
      carry_cost_usd: Math.round(plan.econ.carry * 100) / 100,
      net_usd: Math.round(plan.econ.net * 100) / 100, farm_hours: plan.econ.hours,
      odds_drivers: drivers.slice(0, 4),
    };
  });

  const wf = walkForward(traded);
  const wfPlacebo = walkForward(traded, true); // shuffled-TVL placebo, reported as-is
  const cv = oddsCv(peers, snapshot.as_of);
  const cvPlacebo = oddsCv(peers, snapshot.as_of, true);
  const loo = looValue(traded);
  const hasToken = protocols.filter((p) => !recordsNoToken(p)).length;
  const evidence: Evidence = {
    universe: protocols.length, ranked: board.length, has_token: hasToken,
    set_aside: protocols.length - board.length - hasToken,
    watchlist: snapshot.watchlist.length, traded_trained: traded.length, peers_trained: peers.length,
    huber_a: Math.round(valueModel.a * 1000) / 1000, huber_b: Math.round(valueModel.b * 1000) / 1000,
    wf_n: wf.n, wf_median_err_x: wf.medianErrX, wf_within_2x_pct: wf.within2x, wf_folds: wf.folds,
    loo_median_err_x: loo.medianErrX, loo_within_2x_pct: loo.within2x,
    odds_brier: cv.brier, odds_auc: cv.auc, odds_base_brier: cv.baseBrier, odds_base_rate: cv.baseRate,
    placebo_odds_auc: cvPlacebo.auc, placebo_wf_median_err_x: wfPlacebo.medianErrX,
    bootstrap_reps: reps, cv_repeats: cv.repeats, calibration: cv.calibration,
    verdicts: {
      farm: board.filter((r) => r.verdict === 'FARM').length,
      marginal: board.filter((r) => r.verdict === 'MARGINAL').length,
      skip: board.filter((r) => r.verdict === 'SKIP').length,
    },
  };
  const present = new Set(board.map((r) => r.slug));
  const integrity = [
    { check: 'Accounting sums to universe', pass: evidence.ranked + evidence.has_token + evidence.set_aside === evidence.universe, detail: `${evidence.ranked} ranked + ${evidence.has_token} has token + ${evidence.set_aside} set aside = ${evidence.universe}` },
    { check: 'Watchlist fully covered', pass: snapshot.watchlist.every((s) => present.has(s)), detail: `${snapshot.watchlist.filter((s) => present.has(s)).length}/${snapshot.watchlist.length} watchlist protocols ranked` },
    { check: 'Board monotonic in expected value', pass: board.every((r, i) => i === 0 || r.implied_value_usd <= board[i - 1]!.implied_value_usd), detail: 'expected value never rises down the board' },
    { check: 'Placebo odds AUC near chance', pass: cvPlacebo.auc > 0.4 && cvPlacebo.auc < 0.6, detail: `shuffled-label AUC ${cvPlacebo.auc} vs real ${cv.auc}` },
    { check: 'Placebo value walk-forward worse', pass: wfPlacebo.medianErrX > wf.medianErrX, detail: `shuffled-TVL WF median error x${wfPlacebo.medianErrX} vs real x${wf.medianErrX}` },
    { check: 'Odds beats base rate', pass: cv.brier < cv.baseBrier, detail: `Brier ${cv.brier} vs base-rate ${cv.baseBrier}` },
    { check: 'Every row has farm plan + verdict', pass: board.every((r) => r.farm_steps.length >= 3 && r.verdict.length > 0), detail: `${board.length} rows, ${evidence.verdicts.farm} FARM / ${evidence.verdicts.marginal} MARGINAL / ${evidence.verdicts.skip} SKIP` },
  ];
  const ratios = traded.map((p) => p.mcap_usd! / p.tvl_usd);
  const radar: Radar = {
    as_of: snapshot.as_of, floor_usd: snapshot.floor_usd,
    watchlist_count: snapshot.watchlist.length, universe: protocols.length,
    traded_count: traded.length,
    global_multiple: Math.round(median(ratios) * 1000) / 1000,
    rows: board,
    calibration: [...valueModel.offsets.entries()]
      .map(([category, v]) => ({ category, multiple: Math.round(Math.pow(10, v.offset) * 1000) / 1000, low: 0, high: 0, raw_median: Math.round(v.offset * 1000) / 1000, samples: v.samples }))
      .sort((x, y) => y.samples - x.samples),
    validation: {
      tested: traded.length, median_error_x: loo.medianErrX, within_2x_pct: loo.within2x,
      within_4x_pct: 0, rank_correlation: 0,
      note: `Leave-one-out size-curve pricing of traded protocols; walk-forward (train past, predict future) median error x${wf.medianErrX} on ${wf.n} dated protocols.`,
    },
    evidence, integrity,
    totals: {
      board_value_usd: board.reduce((acc, r) => acc + r.implied_value_usd, 0),
      watchlist_value_usd: board.filter((r) => r.watchlist).reduce((acc, r) => acc + r.implied_value_usd, 0),
      top10_share_pct: Math.round((1000 * board.slice(0, 10).reduce((acc, r) => acc + r.implied_value_usd, 0)) / Math.max(1, board.reduce((acc, r) => acc + r.implied_value_usd, 0))) / 10,
      rising: board.filter((r) => (r.change_7d ?? 0) > 0).length,
    },
    traded_points: traded.map((q) => ({ name: q.name, category: q.category ?? 'Uncategorised', tvl_usd: q.tvl_usd, ratio: Math.round((q.mcap_usd! / q.tvl_usd) * 10000) / 10000 })),
    traded_examples: [...traded].sort((x, y) => y.mcap_usd! - x.mcap_usd!).slice(0, 8)
      .map((p) => ({ name: p.name, symbol: p.symbol!, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!, ratio: Math.round((p.mcap_usd! / p.tvl_usd) * 1000) / 1000 })),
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
export function dataScript(radar: Radar): string { return `window.RADAR = ${JSON.stringify(radar)};\n`; }

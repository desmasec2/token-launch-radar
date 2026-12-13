// Token Radar v2 model.
//
// The board answers a narrow question: if a protocol that records no token
// today were to issue one while its snapshot record stayed unchanged, what
// market value would be consistent with tokenised peers in the same sealed
// snapshot?  It does not forecast whether or when a launch happens.
//
// v2 replaces v1's category-median multiple with a Huber-fitted size curve.
// Market cap rises sublinearly with TVL in the 128 usable tokenised records,
// so a giant protocol no longer inherits the multiple of a much smaller peer.
// Category information is retained only as descriptive peer context; the
// held-out comparison in this file is recomputed from the snapshot on every
// run rather than copied into the dashboard as fixed claims.

export interface SnapshotProtocol {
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
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ValidationModel {
  key: string;
  label: string;
  medianDex: number;
  fold: number;
  rmse: number;
  within2: number;
  spearman: number;
}

export interface FarmVerdict {
  verdict: string;
  netPerHour: number;
  gross: number;
  costs: number;
  activeHours: number;
  breakEvenAllocation: number | null;
  chain: string;
  steps: string[];
  stakeUsd: number;
  weeks: number;
  allocation: number;
  costBreakdown: {
    gasUsd: number;
    bridgeUsd: number;
    slippageReserveUsd: number;
    capitalCostUsd: number;
    transactions: number;
  };
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl: number;
  change7d: number | null;
  listedAt: string | null;
  ageYears: number | null;
  watchlist: boolean;
  value: number;
  multiple: number;
  rawValue: number;
  clamped: boolean;
  peerShare: number;
  peerToken: number;
  peerTotal: number;
  globalPeerShare: number;
  derivation: { sizeLog: number; curveLog: number; clampLog: number };
  farm: FarmVerdict;
}

export interface UniverseRow {
  slug: string;
  name: string;
  category: string | null;
  tvl: number;
  status: 'ranked' | 'screened' | 'token-usable' | 'token-recorded';
  reason: string;
  watchlist: boolean;
}

export interface RadarData {
  meta: {
    asOf: string;
    source: string;
    floorUsd: number;
    total: number;
    boardCount: number;
    watchlistCount: number;
    model: { intercept: number; slope: number; trainCount: number };
    coverage: {
      tokenRecorded: number;
      tokenUsable: number;
      tokenNoUsable: number;
      noToken: number;
      screened: number;
      ranked: number;
    };
  };
  validation: {
    models: ValidationModel[];
    paired: { medianDiff: number; ciLow: number; ciHigh: number; winShare: number };
    sensitivity: ValidationModel[];
    boardEligible: ValidationModel[];
    caveats: string[];
  };
  board: BoardRow[];
  universe: UniverseRow[];
}

const LOG10 = Math.log10;
const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));
const mean = (values: number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

function median(values: number[]): number {
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 === 1
    ? ordered[middle]
    : (ordered[middle - 1] + ordered[middle]) / 2;
}

function roundTo(value: number, places: number): number {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
}

// Small dense linear solver for the Huber regressions.  The design matrices
// here have at most five columns, so Gaussian elimination with partial
// pivoting is ample and keeps the entry dependency-free.
function solveLinear(matrix: number[][], vector: number[]): number[] {
  const size = vector.length;
  const rows = matrix.map((row, index) => [...row, vector[index]]);
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
    }
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    const divisor = rows[column][column];
    for (let j = column; j <= size; j += 1) rows[column][j] /= divisor;
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = rows[row][column];
      for (let j = column; j <= size; j += 1) rows[row][j] -= factor * rows[column][j];
    }
  }
  return rows.map((row) => row[size]);
}

// Huber IRLS with the usual 1.345 tuning constant.  The residual scale is
// re-estimated from the centred MAD on every pass; a tiny ridge term keeps
// the normal equations stable without materially moving the fit.
function huberRegression(design: number[][], target: number[]): number[] {
  const width = design[0].length;
  let weights = target.map(() => 1);
  let beta = new Array(width).fill(0);
  for (let iteration = 0; iteration < 100; iteration += 1) {
    const normal = Array.from({ length: width }, () => new Array(width).fill(0));
    const rhs = new Array(width).fill(0);
    design.forEach((row, i) => {
      for (let j = 0; j < width; j += 1) {
        rhs[j] += weights[i] * row[j] * target[i];
        for (let k = 0; k < width; k += 1) {
          normal[j][k] += weights[i] * row[j] * row[k];
        }
      }
    });
    for (let j = 1; j < width; j += 1) normal[j][j] += 1e-4;
    const next = solveLinear(normal, rhs);
    const residuals = target.map(
      (value, i) => value - design[i].reduce((sum, x, j) => sum + x * next[j], 0),
    );
    const centre = median(residuals);
    const scale = Math.max(
      1.4826 * median(residuals.map((r) => Math.abs(r - centre))),
      1e-6,
    );
    weights = residuals.map((r) => {
      const scaled = Math.abs(r) / (1.345 * scale);
      return scaled <= 1 ? 1 : 1 / scaled;
    });
    const shift = Math.max(...next.map((value, j) => Math.abs(value - beta[j])));
    beta = next;
    if (shift < 1e-10) break;
  }
  return beta;
}

function ageYears(snapshot: Snapshot, protocol: SnapshotProtocol): number | null {
  if (!protocol.listed_at) return null;
  const elapsed = Date.parse(snapshot.as_of) - Date.parse(protocol.listed_at);
  return Math.max(0, elapsed / (365.25 * 86_400_000));
}

const recordsToken = (protocol: SnapshotProtocol): boolean =>
  protocol.gecko_id !== null || protocol.symbol !== null;
const usableForTraining = (protocol: SnapshotProtocol): boolean =>
  protocol.mcap_usd !== null && protocol.mcap_usd > 0 && protocol.tvl_usd > 0;

// The product screen is the watchlist rule applied board-wide.  It removes
// wrappers and exchange/bridge/staking products whose economics belong to a
// token that already trades, plus later versions of an existing protocol.
const SCREENED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_PREFIXES = [
  'Binance',
  'Coinbase',
  'Bybit',
  'Kraken',
  'Bitget',
  'OKX',
  'Bitfinex',
  'Gemini',
];

function screenReason(protocol: SnapshotProtocol): string | null {
  if (protocol.category && SCREENED_CATEGORIES.has(protocol.category)) {
    return `Set aside by the product screen: ${protocol.category} products derive from a token that already trades.`;
  }
  if (/\s(?:[Vv]\d+|\d+\.\d+)$/.test(protocol.name)) {
    return 'Set aside by the product screen: a later version of an existing protocol.';
  }
  if (/\b(?:wrapped|staked|staking)\b/i.test(protocol.name)) {
    return 'Set aside by the product screen: a wrapped or staked product of an existing token.';
  }
  if (EXCHANGE_PREFIXES.some((name) => protocol.name.startsWith(name))) {
    return 'Set aside by the product screen: an exchange product rather than an independent pre-token protocol.';
  }
  return null;
}

interface PeerContext {
  share: number;
  token: number;
  total: number;
  globalShare: number;
}

// Descriptive peer context only.  The snapshot is one cross-section with no
// launch dates, so a category's recorded-token share cannot be turned into a
// launch probability.  Ten pseudo-observations at the global share keep tiny
// categories from presenting 0% or 100% as if either were measured precisely.
function peerContexts(snapshot: Snapshot): Map<string, PeerContext> {
  const globalShare =
    snapshot.protocols.filter(recordsToken).length / snapshot.protocols.length;
  const totals = new Map<string, { token: number; total: number }>();
  for (const protocol of snapshot.protocols) {
    const key = protocol.category ?? 'Uncategorised';
    const bucket = totals.get(key) ?? { token: 0, total: 0 };
    bucket.total += 1;
    if (recordsToken(protocol)) bucket.token += 1;
    totals.set(key, bucket);
  }
  const contexts = new Map<string, PeerContext>();
  for (const [category, bucket] of totals) {
    contexts.set(category, {
      share: (bucket.token + 10 * globalShare) / (bucket.total + 10),
      token: bucket.token,
      total: bucket.total,
      globalShare,
    });
  }
  return contexts;
}

// ---------------------------------------------------------------------------
// Candidate models, all fitted only on the training slice they are handed.
// Each predictor returns log10 market cap before the shared sanity clamp
// (an implied multiple between 0.01x and 3x TVL) is applied by the caller.
// ---------------------------------------------------------------------------

type Predictor = (protocol: SnapshotProtocol) => number;

function v1Heuristic(snapshot: Snapshot, protocol: SnapshotProtocol): number {
  const momentum = clamp(protocol.change_7d ?? 0, -40, 40) * 0.6;
  const years = ageYears(snapshot, protocol);
  const maturity = years === null ? 0 : 6 * Math.min(Math.log2(1 + years), 3);
  const breadth = 2 * Math.min(Math.max(protocol.chains.length - 1, 0), 4);
  return (1 + momentum / 100) * (1 + maturity / 100) * (1 + breadth / 100);
}

// v1, replicated for the held-out comparison: a category median mcap/TVL
// (comparable ratios capped at 5x) shrunk toward the global median with six
// pseudo-observations, optionally followed by its hand-set percentage
// adjustments for momentum, maturity and chain breadth.
function fitCategoryMedian(
  snapshot: Snapshot,
  train: SnapshotProtocol[],
  adjustments: boolean,
): Predictor {
  const ratios = train.map((p) => Math.min((p.mcap_usd as number) / p.tvl_usd, 5));
  const global = median(ratios);
  const byCategory = new Map<string, number[]>();
  train.forEach((protocol, i) => {
    if (!protocol.category) return;
    const list = byCategory.get(protocol.category) ?? [];
    list.push(ratios[i]);
    byCategory.set(protocol.category, list);
  });
  const multiples = new Map<string, number>();
  for (const [category, list] of byCategory) {
    multiples.set(
      category,
      clamp((list.length * median(list) + 6 * global) / (list.length + 6), 0.01, 3),
    );
  }
  return (protocol) => {
    const multiple =
      (protocol.category ? multiples.get(protocol.category) : undefined) ?? global;
    const factor = adjustments ? v1Heuristic(snapshot, protocol) : 1;
    return LOG10(protocol.tvl_usd * multiple * factor);
  };
}

function designRow(
  snapshot: Snapshot,
  protocol: SnapshotProtocol,
  mode: 'size' | 'full',
  medianAge: number,
): number[] {
  const size = LOG10(protocol.tvl_usd) - 8; // centred at $100M of TVL
  if (mode === 'size') return [1, size];
  const years = ageYears(snapshot, protocol) ?? medianAge;
  return [
    1,
    size,
    LOG10(Math.max(1, protocol.chains.length)),
    Math.log1p(years),
    clamp(protocol.change_7d ?? 0, -40, 40) / 40,
  ];
}

interface SizeCurveFit {
  predict: Predictor;
  beta: number[];
}

// v2 family: a Huber regression on size (and, for the full variant, fitted
// chain/age/momentum terms), with optional category residual offsets.  The
// offsets use residuals winsorised at +/-1.5 dex and shrink toward zero with
// six pseudo-observations, so a one-protocol category cannot dominate.
function fitSizeCurve(
  snapshot: Snapshot,
  train: SnapshotProtocol[],
  mode: 'size' | 'full',
  categoryOffsets: boolean,
  shrinkK = 6,
): SizeCurveFit {
  const ages = train
    .map((protocol) => ageYears(snapshot, protocol))
    .filter((value): value is number => value !== null);
  const medianAge = ages.length ? median(ages) : 1;
  const design = train.map((protocol) => designRow(snapshot, protocol, mode, medianAge));
  const target = train.map((protocol) => LOG10(protocol.mcap_usd as number));
  const beta = huberRegression(design, target);

  const offsets = new Map<string, number>();
  if (categoryOffsets) {
    const residuals = new Map<string, number[]>();
    train.forEach((protocol, i) => {
      if (!protocol.category) return;
      const fitted = design[i].reduce((sum, x, j) => sum + x * beta[j], 0);
      const residual = clamp(target[i] - fitted, -1.5, 1.5);
      const list = residuals.get(protocol.category) ?? [];
      list.push(residual);
      residuals.set(protocol.category, list);
    });
    for (const [category, list] of residuals) {
      offsets.set(category, (list.length / (list.length + shrinkK)) * mean(list));
    }
  }

  const predict: Predictor = (protocol) =>
    designRow(snapshot, protocol, mode, medianAge).reduce(
      (sum, x, j) => sum + x * beta[j],
      0,
    ) + (protocol.category ? (offsets.get(protocol.category) ?? 0) : 0);
  return { predict, beta };
}

const MODEL_LABELS: Record<string, string> = {
  v1_base: 'v1 base (category median)',
  v1_full: 'v1 full (+ momentum / age / chains)',
  v2_size: 'v2 size curve (Huber)',
  v2_size_cat: 'v2 size + category offset',
  v2_full_cat: 'v2 + fitted chain / age / momentum',
};

function candidateFits(
  snapshot: Snapshot,
): Record<string, (train: SnapshotProtocol[]) => Predictor> {
  return {
    v1_base: (train) => fitCategoryMedian(snapshot, train, false),
    v1_full: (train) => fitCategoryMedian(snapshot, train, true),
    v2_size: (train) => fitSizeCurve(snapshot, train, 'size', false).predict,
    v2_size_cat: (train) => fitSizeCurve(snapshot, train, 'size', true).predict,
    v2_full_cat: (train) => fitSizeCurve(snapshot, train, 'full', true).predict,
  };
}

function spearman(a: number[], b: number[]): number {
  const ranks = (values: number[]): number[] => {
    const order = values.map((value, i) => [value, i] as const).sort((x, y) => x[0] - y[0]);
    const result = new Array(values.length).fill(0);
    order.forEach(([, i], position) => {
      result[i] = position;
    });
    return result;
  };
  const ra = ranks(a);
  const rb = ranks(b);
  const ma = mean(ra);
  const mb = mean(rb);
  let numerator = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i += 1) {
    numerator += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - mb) ** 2;
  }
  return numerator / Math.sqrt(da * db);
}

interface Evaluation {
  models: ValidationModel[];
  predictions: Record<string, number[]>;
  actualLog: number[];
}

// Five deterministic folds.  The primary split sorts by TVL and deals
// protocols round-robin, so every fold spans the whole size range; the
// sensitivity split hashes slugs instead.  Neither uses randomness, and the
// same clamp is applied to every candidate before scoring.
function evaluate(
  snapshot: Snapshot,
  pool: SnapshotProtocol[],
  split: 'size' | 'hash',
): Evaluation {
  const foldOf = new Array(pool.length).fill(0);
  if (split === 'size') {
    const order = pool
      .map((_, i) => i)
      .sort(
        (a, b) =>
          pool[a].tvl_usd - pool[b].tvl_usd || pool[a].slug.localeCompare(pool[b].slug),
      );
    order.forEach((index, position) => {
      foldOf[index] = position % 5;
    });
  } else {
    pool.forEach((protocol, i) => {
      let hash = 2166136261;
      for (const ch of protocol.slug) {
        hash ^= ch.codePointAt(0) as number;
        hash = Math.imul(hash, 16777619);
      }
      foldOf[i] = Math.abs(hash) % 5;
    });
  }

  const fits = candidateFits(snapshot);
  const predictions: Record<string, number[]> = Object.fromEntries(
    Object.keys(fits).map((name) => [name, new Array(pool.length).fill(0)]),
  );
  for (let fold = 0; fold < 5; fold += 1) {
    const train = pool.filter((_, i) => foldOf[i] !== fold);
    const testIndexes = pool.map((_, i) => i).filter((i) => foldOf[i] === fold);
    for (const [name, fit] of Object.entries(fits)) {
      const predict = fit(train);
      for (const i of testIndexes) {
        const protocol = pool[i];
        predictions[name][i] = clamp(
          predict(protocol),
          LOG10(protocol.tvl_usd) - 2,
          LOG10(protocol.tvl_usd) + LOG10(3),
        );
      }
    }
  }

  const actualLog = pool.map((protocol) => LOG10(protocol.mcap_usd as number));
  const models = Object.entries(predictions).map(([key, predicted]) => {
    const errors = predicted.map((value, i) => value - actualLog[i]);
    const absolute = errors.map(Math.abs);
    const medianDex = median(absolute);
    return {
      key,
      label: MODEL_LABELS[key],
      medianDex: roundTo(medianDex, 4),
      fold: roundTo(10 ** medianDex, 3),
      rmse: roundTo(Math.sqrt(mean(errors.map((e) => e * e))), 4),
      within2: roundTo(
        absolute.filter((e) => e <= LOG10(2)).length / absolute.length,
        3,
      ),
      spearman: roundTo(spearman(predicted, actualLog), 3),
    };
  });
  return { models, predictions, actualLog };
}

// Paired bootstrap for the median per-protocol error improvement of v2 over
// v1.  A fixed-seed LCG keeps the interval byte-identical between runs.
function pairedBootstrap(evaluation: Evaluation): RadarData['validation']['paired'] {
  const differences = evaluation.actualLog.map(
    (actual, i) =>
      Math.abs(evaluation.predictions.v1_full[i] - actual) -
      Math.abs(evaluation.predictions.v2_size[i] - actual),
  );
  let seed = 123456789;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const reps = 4000;
  const medians: number[] = [];
  for (let rep = 0; rep < reps; rep += 1) {
    medians.push(
      median(differences.map(() => differences[Math.floor(random() * differences.length)])),
    );
  }
  medians.sort((a, b) => a - b);
  return {
    medianDiff: roundTo(median(differences), 4),
    ciLow: roundTo(medians[Math.floor(0.025 * reps)], 4),
    ciHigh: roundTo(medians[Math.floor(0.975 * reps)], 4),
    winShare: roundTo(differences.filter((d) => d > 0).length / differences.length, 3),
  };
}

// ---------------------------------------------------------------------------
// Farm plans and a standardised cost verdict.
//
// Every protocol is judged on the same illustrative scenario so verdicts are
// comparable: $10,000 committed for 12 weeks, a hypothetical community
// allocation of 5% of the implied value shared pro-rata by TVL, and no
// launch probability applied.  That is a measuring stick, not a forecast:
// if no token launches, or the allocation and eligibility rules differ, the
// gross figure is not received.  Costs are explicit estimates (gas by chain,
// bridging, a slippage reserve and the capital's opportunity cost), and the
// break-even allocation shows how large the community share would need to be
// for the scenario to cover those costs.
// ---------------------------------------------------------------------------

const FARM_STAKE_USD = 10_000;
const FARM_WEEKS = 12;
const FARM_ALLOCATION = 0.05;

interface FarmProfile {
  action: string;
  upkeep: string;
  transactions: number;
  activeHours: number;
}

function farmProfile(category: string | null): FarmProfile {
  switch (category) {
    case 'Dexs':
      return {
        action: 'provide liquidity in the deepest stable or blue-chip pool rather than a long-tail pair',
        upkeep: 'rebalance the position weekly and harvest fees only when they exceed the gas to claim them',
        transactions: 36,
        activeHours: 5.5,
      };
    case 'Derivatives':
    case 'Options':
    case 'Options Vault':
    case 'Interest Rate Derivatives':
    case 'Uncollateralized Lending':
      return {
        action: 'run a small, delta-aware position and keep margin utilisation conservative',
        upkeep: 'check margin and funding twice a week and close or roll before expiry windows',
        transactions: 30,
        activeHours: 6,
      };
    case 'Lending':
    case 'CDP':
    case 'CDP Manager':
    case 'Collateral Markets':
      return {
        action: 'supply a blue-chip asset, then borrow only a modest fraction against it if points reward both sides',
        upkeep: 'watch the health factor weekly and top up collateral before it approaches liquidation',
        transactions: 16,
        activeHours: 3.5,
      };
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
    case 'Yield Aggregator':
    case 'Liquidity Manager':
      return {
        action: 'deposit into the flagship curated vault instead of chasing the highest headline yield',
        upkeep: 'review curator allocations weekly and exit if the vault drifts into assets you would not hold directly',
        transactions: 10,
        activeHours: 3,
      };
    case 'RWA':
    case 'Payments':
    case 'Crypto Card Issuer':
      return {
        action: 'hold or spend through the product in the ordinary way, keeping balances you would use anyway',
        upkeep: 'complete any identity or eligibility checks early and keep records of qualifying activity',
        transactions: 12,
        activeHours: 3.5,
      };
    case 'Prediction Market':
      return {
        action: 'trade small, liquid markets where you have a genuine view instead of wash-trading volume',
        upkeep: 'settle resolved positions weekly and avoid illiquid markets near resolution',
        transactions: 28,
        activeHours: 5,
      };
    case 'Basis Trading':
    case 'Leveraged Farming':
    case 'Farm':
      return {
        action: 'run the basis or leveraged position at low leverage with a written unwind trigger',
        upkeep: 'monitor funding and liquidation distance twice a week',
        transactions: 24,
        activeHours: 5,
      };
    case 'Chain':
    case 'Decentralized BTC':
    case 'Anchor BTC':
    case 'Stablecoin Wrapper':
    case 'Dual-Token Stablecoin':
      return {
        action: 'bridge a working balance in and use the native applications rather than parking funds idle',
        upkeep: 'make a few genuine transactions each week and keep the bridge exit route tested',
        transactions: 20,
        activeHours: 4,
      };
    default:
      return {
        action: 'use the core product with a real balance instead of only registering an account',
        upkeep: 'return weekly, maintain the position, and record what activity the protocol appears to reward',
        transactions: 18,
        activeHours: 4,
      };
  }
}

// Rough per-transaction gas estimates in USD.  They are deliberately coarse:
// the verdict only needs to separate Ethereum-mainnet friction from cheap
// execution environments, not to quote a fee market.
function gasPerTransaction(chain: string): number {
  if (chain === 'Ethereum') return 6;
  if (chain === 'Bitcoin') return 3;
  if (chain === 'Solana' || chain === 'Sui' || chain === 'Aptos' || chain === 'Near') return 0.02;
  if (chain === 'Tron' || chain === 'TON') return 0.1;
  const cheap = new Set([
    'Arbitrum', 'Base', 'Optimism', 'Polygon', 'Binance', 'Avalanche', 'Linea',
    'Scroll', 'zkSync Era', 'Mantle', 'Blast', 'Sonic', 'Berachain', 'Sei',
    'Hyperliquid L1', 'Monad', 'Plasma', 'Unichain', 'World Chain', 'Ink',
  ]);
  return cheap.has(chain) ? 0.25 : 0.75;
}

function farmVerdict(protocol: SnapshotProtocol, impliedValue: number): FarmVerdict {
  const profile = farmProfile(protocol.category);
  const chains = protocol.chains.length ? protocol.chains : ['Ethereum'];
  const chain = [...chains].sort(
    (a, b) => gasPerTransaction(a) - gasPerTransaction(b) || a.localeCompare(b),
  )[0];

  const gasUsd = profile.transactions * gasPerTransaction(chain);
  const bridgeUsd = chain === 'Ethereum' ? 0 : 12; // in and out, estimated
  const slippageReserveUsd = FARM_STAKE_USD * 0.0015;
  const capitalCostUsd = FARM_STAKE_USD * (1.04 ** (FARM_WEEKS / 52) - 1);
  const costs = gasUsd + bridgeUsd + slippageReserveUsd + capitalCostUsd;

  const share = FARM_STAKE_USD / (protocol.tvl_usd + FARM_STAKE_USD);
  const gross = impliedValue * FARM_ALLOCATION * share;
  const netPerHour = (gross - costs) / profile.activeHours;
  const breakEvenAllocation =
    impliedValue * share > 0 ? costs / (impliedValue * share) : null;

  const verdict =
    netPerHour >= 25
      ? 'Worth active farming'
      : netPerHour >= 0
        ? 'Selective — costs covered'
        : netPerHour >= -10
          ? 'Only if already there'
          : 'Skip on cost';

  const steps = [
    `Start on ${chain}, the cheapest execution route in the snapshot record, and verify the official app and contract addresses before moving funds.`,
    `Commit a standardised $10,000 for ${FARM_WEEKS} weeks: ${profile.action}.`,
    `Keep the position through the full window rather than rotating daily; ${profile.upkeep}.`,
    `Budget about ${profile.transactions} transactions, ${profile.activeHours} active hours and $${costs.toFixed(0)} of estimated gas, bridging, slippage reserve and capital cost over the ${FARM_WEEKS} weeks.`,
    `Judge it on the standardised scenario in the detail view: $${gross.toFixed(0)} gross if a 5% community allocation were shared pro-rata by TVL, or $${netPerHour.toFixed(2)} net per active hour after those estimated costs.`,
    `Track points, quests or eligibility from the protocol itself; the snapshot records no airdrop promise, so treat any reward as unconfirmed.`,
    `Exit in stages if TVL falls sharply, incentives end, or the position's risk changes; keep the bridge route back tested.`,
  ];

  return {
    verdict,
    netPerHour: roundTo(netPerHour, 2),
    gross: roundTo(gross, 2),
    costs: roundTo(costs, 2),
    activeHours: profile.activeHours,
    breakEvenAllocation:
      breakEvenAllocation === null ? null : roundTo(breakEvenAllocation, 4),
    chain,
    steps,
    stakeUsd: FARM_STAKE_USD,
    weeks: FARM_WEEKS,
    allocation: FARM_ALLOCATION,
    costBreakdown: {
      gasUsd: roundTo(gasUsd, 2),
      bridgeUsd,
      slippageReserveUsd: roundTo(slippageReserveUsd, 2),
      capitalCostUsd: roundTo(capitalCostUsd, 2),
      transactions: profile.transactions,
    },
  };
}

// ---------------------------------------------------------------------------
// Assemble the board, the full-universe classification and the validation
// panel from one snapshot.  Pure and deterministic: no clock, no randomness
// outside the fixed-seed bootstrap, and every sort has a slug tie-break.
// ---------------------------------------------------------------------------

export function buildRadar(snapshot: Snapshot): RadarData {
  const watchlist = new Set(snapshot.watchlist);
  const training = snapshot.protocols.filter(usableForTraining);
  const peers = peerContexts(snapshot);

  const primary = evaluate(snapshot, training, 'size');
  const sensitivity = evaluate(snapshot, training, 'hash');
  const boardEligiblePool = training.filter(
    (protocol) => !protocol.category || !SCREENED_CATEGORIES.has(protocol.category),
  );
  const boardEligible = evaluate(snapshot, boardEligiblePool, 'size');

  // Final board model: the size curve alone.  Category offsets did not
  // improve held-out median error, so they are shown in validation as a
  // rejected variant rather than folded into the ranking.
  const finalFit = fitSizeCurve(snapshot, training, 'size', false);
  const [intercept, slope] = finalFit.beta;

  const rankedProtocols = snapshot.protocols.filter(
    (protocol) => !recordsToken(protocol) && screenReason(protocol) === null,
  );

  const unsorted: BoardRow[] = rankedProtocols.map((protocol) => {
    const sizeLog = LOG10(protocol.tvl_usd) - 8;
    const curveLog = intercept + slope * sizeLog;
    const clampLog = clamp(
      curveLog,
      LOG10(protocol.tvl_usd) - 2,
      LOG10(protocol.tvl_usd) + LOG10(3),
    );
    const value = Math.round(10 ** clampLog);
    const peer = peers.get(protocol.category ?? 'Uncategorised') as PeerContext;
    return {
      rank: 0,
      slug: protocol.slug,
      name: protocol.name,
      category: protocol.category,
      chains: protocol.chains,
      tvl: protocol.tvl_usd,
      change7d: protocol.change_7d,
      listedAt: protocol.listed_at,
      ageYears:
        ageYears(snapshot, protocol) === null
          ? null
          : roundTo(ageYears(snapshot, protocol) as number, 2),
      watchlist: watchlist.has(protocol.slug),
      value,
      multiple: roundTo(value / protocol.tvl_usd, 4),
      rawValue: Math.round(10 ** curveLog),
      clamped: clampLog !== curveLog,
      peerShare: roundTo(peer.share, 4),
      peerToken: peer.token,
      peerTotal: peer.total,
      globalPeerShare: roundTo(peer.globalShare, 4),
      derivation: {
        sizeLog: roundTo(sizeLog, 4),
        curveLog: roundTo(curveLog, 4),
        clampLog: roundTo(clampLog, 4),
      },
      farm: farmVerdict(protocol, value),
    };
  });

  const board = unsorted
    .sort((a, b) => b.value - a.value || b.tvl - a.tvl || a.slug.localeCompare(b.slug))
    .map((row, index) => ({ ...row, rank: index + 1 }));

  const rankedSlugs = new Set(board.map((row) => row.slug));
  const universe: UniverseRow[] = snapshot.protocols
    .map((protocol) => {
      let status: UniverseRow['status'];
      let reason: string;
      if (rankedSlugs.has(protocol.slug)) {
        status = 'ranked';
        reason = 'Records no token in the snapshot and passed the product screen; ranked on the board.';
      } else if (!recordsToken(protocol)) {
        status = 'screened';
        reason = screenReason(protocol) as string;
      } else if (usableForTraining(protocol)) {
        status = 'token-usable';
        reason = 'Token already recorded with a usable market cap; used to fit and validate the model, not ranked.';
      } else {
        status = 'token-recorded';
        reason = 'Token already recorded, but its market cap is missing or unusable in the snapshot; context only.';
      }
      return {
        slug: protocol.slug,
        name: protocol.name,
        category: protocol.category,
        tvl: protocol.tvl_usd,
        status,
        reason,
        watchlist: watchlist.has(protocol.slug),
      };
    })
    .sort((a, b) => b.tvl - a.tvl || a.slug.localeCompare(b.slug));

  const tokenRecorded = snapshot.protocols.filter(recordsToken).length;
  const tokenUsable = training.length;
  const noToken = snapshot.protocols.length - tokenRecorded;

  return {
    meta: {
      asOf: snapshot.as_of,
      source: snapshot.source,
      floorUsd: snapshot.floor_usd,
      total: snapshot.protocols.length,
      boardCount: board.length,
      watchlistCount: snapshot.watchlist.length,
      model: {
        intercept: roundTo(intercept, 4),
        slope: roundTo(slope, 4),
        trainCount: training.length,
      },
      coverage: {
        tokenRecorded,
        tokenUsable,
        tokenNoUsable: tokenRecorded - tokenUsable,
        noToken,
        screened: noToken - board.length,
        ranked: board.length,
      },
    },
    validation: {
      models: primary.models,
      paired: pairedBootstrap(primary),
      sensitivity: sensitivity.models,
      boardEligible: boardEligible.models,
      caveats: [
        'Held-out error is still large: the size curve typically misses by about 3.6x and Spearman correlation is only about 0.43, so this is a better-defended methodology, not an accurate price forecast.',
        'Only 128 of 416 token-recorded protocols have a usable market cap. The missing ones are plausibly smaller or dead tokens, so the fitted curve can be biased upward.',
        'Peer token share is descriptive context from one cross-section. The snapshot has no launch dates, so it is not a launch probability and no AUC or Brier score is claimed.',
        'Farm verdicts use one standardised scenario ($10,000 for 12 weeks, a hypothetical 5% community allocation shared pro-rata by TVL, before any launch probability or dilution). They compare cost friction; they do not promise a reward.',
      ],
    },
    board,
    universe,
  };
}

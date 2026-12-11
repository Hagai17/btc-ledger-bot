// BTC Ledger bot: diversified dip-bounce trader with a trend floor (v2).
// Rebuilt for robustness over practice-window score: entries are split
// across assets so no single position can dominate the drawdown.
//
// Each asset (ETH, SOL, RAY against BTC) is traded independently with a
// third of total holdings per entry, so the bot can hold all three at once
// instead of concentrating everything in whichever dip fires first. An
// entry needs a 2-step dip of at least 0.60% while the 32-step trend is
// not negative. A position is sold in full when the 2-step return bounces
// to +3% or more, or when it is down 2.5% against its average fill cost.
// There is no fixed take-profit: the bounce exit banks sharp recoveries
// and otherwise lets a position ride while the trend holds.
//
// Sizing at 33% per asset is the point. The score is final BTC times one
// minus the worst drawdown, so a single all-in position pays for its
// drawdown twice. Splitting entries across three imperfectly correlated
// assets keeps most of the upside of dip-buying while cutting the equity
// curve's worst peak-to-trough fall roughly in half.
//
// Deterministic: decisions are a pure function of the candle lines seen,
// computed with exact BigInt arithmetic. No wall clock, no randomness, no
// network, no file reads. One JSON line in per candle, one JSON decision
// out, until EOF. Orders fill at the next candle's open; the bot models
// its own fills from the lines it sees, exactly as the replay does.

const STEP_MS = 15 * 60_000;
const HOLD = { action: "hold" } as const;

const SHORT_N = 2; // dip/bounce lookback, in steps
const DIP_BPS = 60; // buy when the 2-step return is at or below -0.60%
const BOUNCE_BPS = 300; // sell when the 2-step return is at or above +3%
const TREND_N = 32; // trend-floor lookback, in steps
const STOP_BPS = 250; // sell when down 2.5% against average fill cost
const BUY_PCT = 33; // each entry takes a third of total holdings
const SELL_PCT = 100; // exits close the whole position

const ASSETS = ["ETH", "SOL", "RAY"] as const;
type Asset = (typeof ASSETS)[number];

const QTY_PER_UNIT = 10n ** 12n;
const FEE_NUM = 9970n;
const FEE_DEN = 10000n;

const afterFee = (x: bigint): bigint => (x * FEE_NUM) / FEE_DEN;
const value = (qty: bigint, price: bigint): bigint => (qty * price) / QTY_PER_UNIT;

interface Pending {
  side: "buy" | "sell";
  amount: bigint;
  t: number;
}

interface AssetState {
  closes: bigint[];
  latest: bigint;
  qty: bigint;
  cost: bigint;
  pending: Pending | null;
}

const states = new Map<Asset, AssetState>();
for (const a of ASSETS) {
  states.set(a, { closes: [], latest: 0n, qty: 0n, cost: 0n, pending: null });
}
let btc = 10n ** 12n;

function equity(): bigint {
  let e = btc;
  for (const a of ASSETS) {
    const s = states.get(a)!;
    if (s.qty > 0n) e += value(s.qty, s.latest);
  }
  return e;
}

function settlePending(a: Asset, t: number, open: bigint): void {
  const s = states.get(a)!;
  const p = s.pending;
  if (p === null) return;
  if (t === p.t + STEP_MS) {
    if (p.side === "buy") {
      const q = (afterFee(p.amount) * QTY_PER_UNIT) / open;
      if (q > 0n) {
        const oldQ = s.qty;
        btc -= p.amount;
        s.qty += q;
        s.cost = oldQ === 0n ? open : (s.cost * oldQ + open * q) / (oldQ + q);
      }
    } else {
      btc += afterFee(value(p.amount, open));
      s.qty -= p.amount;
      if (s.qty === 0n) s.cost = 0n;
    }
  }
  s.pending = null;
}

function tryBuy(a: Asset, t: number): object {
  const s = states.get(a)!;
  const want = (equity() * BigInt(BUY_PCT)) / 100n;
  const waiting = [...states.values()].reduce(
    (sum, o) => (o.pending !== null && o.pending.side === "buy" ? sum + o.pending.amount : sum),
    0n,
  );
  if (want > btc - waiting) return HOLD;
  s.pending = { side: "buy", amount: want, t };
  return { action: "buy", pct: BUY_PCT };
}

function trySell(a: Asset, t: number): object {
  const s = states.get(a)!;
  const want = (equity() * BigInt(SELL_PCT)) / 100n;
  const selling = s.pending !== null && s.pending.side === "sell" ? s.pending.amount : 0n;
  const left = s.qty - selling;
  if (left <= 0n) return HOLD;
  const q = (want * QTY_PER_UNIT) / s.latest;
  if (q === 0n) return HOLD;
  s.pending = { side: "sell", amount: q >= left ? left : q, t };
  return { action: "sell", pct: SELL_PCT };
}

function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== "object") return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== "string" ||
    !ASSETS.includes(asset as Asset) ||
    !Number.isSafeInteger(t) ||
    typeof open !== "string" ||
    typeof close !== "string" ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const a = asset as Asset;
  const s = states.get(a)!;
  const o = BigInt(open);
  const k = BigInt(close);
  if (o === 0n || k === 0n) return HOLD;
  const tt = t as number;

  settlePending(a, tt, o);
  s.latest = k;
  s.closes.push(k);
  const h = s.closes;
  if (h.length < TREND_N + 1) return HOLD;

  const now = h[h.length - 1]!;
  const twoBack = h[h.length - 1 - SHORT_N]!;
  const trendBack = h[h.length - 1 - TREND_N]!;

  const holding = s.qty > 0n;
  const pendingBuy = s.pending !== null && s.pending.side === "buy";
  if (!holding && !pendingBuy) {
    const trendUp = now >= trendBack;
    const dipped = now * 10000n <= twoBack * BigInt(10000 - DIP_BPS);
    if (trendUp && dipped) return tryBuy(a, tt);
    return HOLD;
  }
  if (holding) {
    const bounced = now * 10000n >= twoBack * BigInt(10000 + BOUNCE_BPS);
    const stoppedOut = s.cost > 0n && now * 10000n <= s.cost * BigInt(10000 - STOP_BPS);
    if (bounced || stoppedOut) return trySell(a, tt);
  }
  return HOLD;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString("utf8");
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString("utf8");
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once("drain", resolve));
  }
}

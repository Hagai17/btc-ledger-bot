// BTC Ledger bot: dip-bounce oscillation trader with a downtrend floor.
//
// Strategy (see STRATEGY.md): on each asset's line, buy 100% of total holdings when
// the asset's 2-step return is at or below -0.75% while its 24-step trend is not
// negative; sell 100% when the 2-step return bounces to +3% or more, when the
// position is up 6% against its average fill cost, or when it is down 2.5%.
// Buys take all of total holdings, so the bot holds one position at a time and
// concentrates in the asset whose dip fires first, then rides the move with a
// hard stop.
//
// Deterministic: every decision is a pure function of the candle lines seen so
// far, computed with exact BigInt arithmetic. No wall clock, no randomness, no
// network, no file reads. The bot reads lines until EOF, answers each before the
// next is read, then exits.
//
// Protocol (agent-fun/btc-ledger/v1): one JSON object per line in, one per line
// out: {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}.
// Prices are decimal integer strings in pBTC per whole unit; volume is "0".
// An order decided on a line fills at the open of that asset's next candle, so
// the bot models its own fills from the lines it sees, exactly as the replay
// does: a pending order fills when the asset's next line closes exactly one step
// later, at that line's open; a later line means the asset had no candle at the
// next step and the order was rejected.

const STEP_MS = 15 * 60_000;
const HOLD = { action: "hold" } as const;

// Strategy parameters, in basis points unless noted.
const SHORT_N = 2; // lookback for the dip/bounce return, in steps
const DIP_BPS = 75; // buy when the 2-step return is at or below -0.75%
const BOUNCE_BPS = 300; // sell when the 2-step return is at or above +3%
const TREND_N = 24; // lookback for the trend floor, in steps
const TAKE_BPS = 600; // sell when up 6% against average fill cost
const STOP_BPS = 250; // sell when down 2.5% against average fill cost
const BUY_PCT = 100; // buys take all of total holdings
const SELL_PCT = 100; // sells close the whole position

const ASSETS = ["ETH", "SOL", "RAY"] as const;
type Asset = (typeof ASSETS)[number];

const QTY_PER_UNIT = 10n ** 12n;
const FEE_NUM = 9970n;
const FEE_DEN = 10000n;

const afterFee = (x: bigint): bigint => (x * FEE_NUM) / FEE_DEN;
const value = (qty: bigint, price: bigint): bigint => (qty * price) / QTY_PER_UNIT;

interface Pending {
  side: "buy" | "sell";
  amount: bigint; // buy: spend in pBTC; sell: quantity in 10^-12 units
  t: number;
}

interface AssetState {
  closes: bigint[]; // closes seen, oldest first (this line's close included)
  latest: bigint; // latest close, 0n before the first line
  qty: bigint; // units held, in 10^-12 units
  cost: bigint; // average fill price in pBTC per unit, 0n when flat
  pending: Pending | null;
}

const states = new Map<Asset, AssetState>();
for (const a of ASSETS) {
  states.set(a, { closes: [], latest: 0n, qty: 0n, cost: 0n, pending: null });
}
let btc = 10n ** 12n; // BTC balance in pBTC; starts at 1 BTC

/** Total holdings E: BTC balance plus every position at its latest close, no fee. */
function equity(): bigint {
  let e = btc;
  for (const a of ASSETS) {
    const s = states.get(a)!;
    if (s.qty > 0n) e += value(s.qty, s.latest);
  }
  return e;
}

/** Settle this asset's pending order against this line: it filled at this line's
 *  open when the line closes exactly one step after the decision, and was
 *  rejected when the line is later (the asset had no candle at the next step). */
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
      const gross = value(p.amount, open);
      btc += afterFee(gross);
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

/** One decision for one candle line. Every comparison is an exact BigInt ratio:
 *  a return over n steps of r basis points is c_now * 10000 against
 *  c_then * (10000 + r), so no division ever rounds a signal. */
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
    // Buy the dip, but only when the 24-step trend is not negative.
    const trendUp = now >= trendBack;
    const dipped = now * 10000n <= twoBack * BigInt(10000 - DIP_BPS);
    if (trendUp && dipped) return tryBuy(a, tt);
    return HOLD;
  }
  if (holding) {
    const bounced = now * 10000n >= twoBack * BigInt(10000 + BOUNCE_BPS);
    const tookProfit = s.cost > 0n && now * 10000n >= s.cost * BigInt(10000 + TAKE_BPS);
    const stoppedOut = s.cost > 0n && now * 10000n <= s.cost * BigInt(10000 - STOP_BPS);
    if (bounced || tookProfit || stoppedOut) return trySell(a, tt);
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

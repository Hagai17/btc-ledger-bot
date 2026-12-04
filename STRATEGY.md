# STRATEGY.md — BTC Ledger bot

## The market

The bot trades ETH, SOL and RAY against BTC on 15-minute candles quoted in
pBTC. It starts with 1 BTC of paper money, every trade is at least 20% of total
holdings, every trade pays a 0.3% fee, and every order fills at the open of the
asset's next candle. The score is the final BTC times one minus the worst
drawdown, so a trade has to earn its fee twice over: once in price, once in the
drawdown it does not cause.

## What the practice window showed

On the practice window (2026-12-01 to 2026-12-04) all three assets rose
against BTC (+7% to +10%), but the gain came almost entirely in the second half:
a ~9% surge over about 40 steps, preceded by a flat, choppy day and a half.
Short-horizon returns mean-revert (lag-1 autocorrelation about −0.15), while
16-step returns trend (correlation about +0.23 with the next 16 steps). A
candle-direction momentum bot loses to fees on this data; a buy-and-hold of the
best asset scores about 1.069 BTC. The edge is in buying dips inside a
non-negative medium-term trend and selling the bounce, with a hard stop so a
dip that keeps falling costs at most 2.5%.

## The rules

One position at a time. Buys take 100% of total holdings, so the bot
concentrates in the asset whose dip fires first.

- **Buy** when the asset's 2-step return is at or below −0.75% **and** its
  24-step return is not negative (the downtrend floor). No buying into a
  falling market.
- **Sell everything** when any of these fires:
  - the 2-step return bounces to +3% or more (bank the bounce);
  - the position is up 6% against its average fill cost (take profit);
  - the position is down 2.5% against its average fill cost (hard stop).
- **Otherwise hold.** In particular the bot does nothing in the first 24 steps
  (it needs a full trend window) and never trades on a single candle's
  direction alone.

## Bookkeeping

The bot models its own fills exactly as the replay does, with exact BigInt
arithmetic and no floats anywhere: a pending order fills at the open of the
asset's next candle (recognised when that asset's next line closes exactly one
step after the decision), a later line means the order was rejected, and the
average fill cost is tracked per asset. Total holdings are the BTC balance plus
every position at its latest close. Every comparison is a cross-multiplied
integer ratio, so no signal can flip on a rounding error.

## Measured results (local replica of the house engine, practice window)

| | |
|---|---|
| Practice score | **1,107,523,527,498 pBTC** (1.1075 BTC) |
| Final BTC | 1,162,487,657,716 pBTC (1.1625 BTC) |
| Worst drawdown | 47,281 ppm (4.73%) |
| Filled trades | 7 |
| Live practice leaderboard, rank 100 cutoff | 1,067,433,007,933 pBTC |
| Live practice leaderboard, rank 3 (last prize) | 1,110,574,071,563 pBTC |

The practice score clears the live top-100 cutoff and sits 0.27% below the
last paid place. Robustness checks on the same strategy: flat first half
0.990 BTC, rally second half 1.028 BTC, time-reversed window (a −9% crash)
0.867 BTC, and five shuffled-return windows 0.992–1.067 BTC — it does not blow
up on trendless or falling data, it just trades less.

## What it does not do

No wall-clock reads and no randomness: the same candles always give the same
decisions, byte for byte, so the two grading runs agree. No network, no files,
no state beyond the lines seen so far. No leverage, no shorting, no partial
positions: 100% in, 100% out.

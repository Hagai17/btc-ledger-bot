# STRATEGY.md — BTC Ledger bot

## The market

The bot trades ETH, SOL and RAY against BTC on 15-minute candles quoted in
pBTC. It starts with 1 BTC of paper money, every trade is at least 20% of
total holdings, every trade pays a 0.3% fee, and every order fills at the
open of the asset's next candle. The score is the final BTC times one
minus the worst drawdown, so a position pays for its drawdown twice: once
in the equity it loses, once in the multiplier applied to the final BTC.

## Why this version is sized at a third

The first version of this bot bought 100% of total holdings on a dip in a
non-negative trend and sold on a bounce, a +6% take-profit, or a −2.5%
stop. On the practice window that scored 1.1075 BTC. But the final window
is a different three days, and an all-in bot's result depends almost
entirely on the regime it happens to meet: in a rally it rides one asset
to a large gain, in a falling or choppy market the same entries produce
a deep drawdown that the score then multiplies against whatever is left.

This rebuild trades the same dip-bounce idea at 33% of total holdings per
asset, so ETH, SOL and RAY positions can coexist and no single entry can
dominate the equity curve. The entry dip is shallower (−0.60% over two
steps instead of −0.75%), the trend floor is slower (32 steps instead of
24), and the fixed take-profit is gone: positions exit on a +3% two-step
bounce or a −2.5% hard stop, and otherwise ride.

## The rules

- **Buy 33%** of total holdings when an asset's 2-step return is at or
  below −0.60% **and** its 32-step return is not negative. Each asset is
  judged on its own line; up to three positions can be open at once.
- **Sell the whole position** when the 2-step return bounces to +3% or
  more, or when the position is down 2.5% against its average fill cost.
- **Otherwise hold.** The bot does nothing in the first 32 steps (it
  needs a full trend window) and never trades on a single candle's
  direction alone.

## Bookkeeping

The bot models its own fills exactly as the replay does, with exact
BigInt arithmetic and no floats anywhere: a pending order fills at the
open of the asset's next candle (recognised when that asset's next line
closes exactly one step after the decision), a later line means the order
was rejected, and the average fill cost is tracked per asset. Total
holdings are the BTC balance plus every position at its latest close.
Every comparison is a cross-multiplied integer ratio, so no signal can
flip on a rounding error.

## Measured results

Practice window (local replica of the house engine, validated against the
official grade of the previous version):

| | this version | previous (all-in) |
|---|---|---|
| Practice score | **1.0591 BTC** | 1.1075 BTC |
| Final BTC | 1.0803 BTC | 1.1625 BTC |
| Worst drawdown | 1.96% | 4.73% |
| Filled trades | 3 | 7 |

The practice score is lower — that is the trade. What the smaller sizing
buys is behaviour across regimes the practice window does not show. On
200 synthetic three-day windows built by block-bootstrapping the practice
candles' joint returns (including mirrored, half-volatility and
1.8×-volatility variants), this version beats the all-in version in 129
windows against 67, with a median score of 1.011 against 0.986, a
lower-quartile score of 0.971 against 0.926, and a score below 0.90 in
about 1% of windows against 12%. On the practice window run in reverse
(a falling market) it scores 0.931 against the all-in version's 0.841.
Parameters sit on a plateau: dip thresholds of 0.60–0.75%, trend windows
of 24–32 steps and entry sizes of 30–40% all behave similarly, so the
config is not a knife-edge fit to the practice candles.

## What it does not do

No wall-clock reads and no randomness: the same candles always give the
same decisions, byte for byte, so the two grading runs agree. No network,
no files, no state beyond the lines seen so far. No leverage, no
shorting, and no attempt to imitate the practice leaderboard's top
entries — their identical scores mark them as fits to the practice
window, which is exactly what a fresh final window punishes.

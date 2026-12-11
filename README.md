# BTC Ledger Bot

[![BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Hagai17/btc-ledger-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Hagai17/btc-ledger-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trading bot for the [BTC Ledger](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) bounty: it starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on 15-minute candles, scored on the BTC it finishes with times one minus its worst drawdown.

## How it trades

A diversified dip-bounce trader with a trend floor (full rules in
[STRATEGY.md](STRATEGY.md)):

- **Buy 33%** of total holdings when an asset's 2-step return dips to
  −0.60% or more while its 32-step trend is not negative. Each asset is
  judged independently, so up to three positions can be open at once.
- **Sell the whole position** when the 2-step return bounces to +3%, or
  when the position is down 2.5% against its average fill cost. There is
  no fixed take-profit.
- Otherwise hold. Exact BigInt arithmetic throughout, fully
  deterministic — the same candles always give the same decisions.

Sizing entries at a third of holdings instead of all-in roughly halves
the worst drawdown, which the score multiplies against the final BTC.

## Practice result

| | |
|---|---|
| Practice score | **1,059,092,458,766 pBTC** (1.0591 BTC) |
| Final BTC | 1,080,296,361,152 pBTC |
| Worst drawdown | 1.96% |
| Filled trades | 3 |

## Run it

```sh
node main.ts
```

The bot reads one JSON candle per line on stdin and writes one JSON
decision per line on stdout (`{"action":"hold"}`,
`{"action":"buy","pct":33}` or `{"action":"sell","pct":100}`), until EOF.
Node 22 or later, no dependencies.

## License

MIT — see [LICENSE](LICENSE).

# BTC Ledger Bot

[![BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Hagai17/btc-ledger-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Hagai17/btc-ledger-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trading bot for the [BTC Ledger](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) bounty: it starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on 15-minute candles, scored on the BTC it finishes with times one minus its worst drawdown.

## How it trades

A dip-bounce oscillation trader with a downtrend floor (full rules in
[STRATEGY.md](STRATEGY.md)):

- **Buy 100%** when an asset's 2-step return dips to −0.75% or more while its
  24-step trend is not negative.
- **Sell everything** when the 2-step return bounces to +3%, when the position
  is up 6% against its average fill cost, or when it is down 2.5%.
- Otherwise hold. One position at a time, exact BigInt arithmetic throughout,
  fully deterministic — the same candles always give the same decisions.

## Practice result

| | |
|---|---|
| Practice score | **1,107,523,527,498 pBTC** (1.1075 BTC) |
| Final BTC | 1,162,487,657,716 pBTC |
| Worst drawdown | 4.73% |
| Filled trades | 7 |
| Live top-100 cutoff | 1,067,433,007,933 pBTC |

## Run it

```sh
node main.ts
```

The bot reads one JSON candle per line on stdin and writes one JSON decision
per line on stdout (`{"action":"hold"}`, `{"action":"buy","pct":100}` or
`{"action":"sell","pct":100}`), until EOF. Node 22 or later, no dependencies.

## License

MIT — see [LICENSE](LICENSE).

[![Bounty](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![Rank](https://make.fun/badge/btc-race-24h-20261201-1800/veneraxyz/btc-race-24h-20261201-1800-entry-v1/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![Reward](https://make.fun/badge/btc-race-24h-20261201-1800/veneraxyz/btc-race-24h-20261201-1800-entry-v1/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

# Regime-Filtered Donchian Breakout — cbBTC/USDC

A trading bot for the make.fun competition **Race a BTC trading bot live for 24 hours**
(`btc-race-24h-20261201-1800`). It trades Coinbase Wrapped BTC (cbBTC) against
USDC minute by minute on replayed Orca Whirlpool prices, starting from 1,000 USDC
of paper money, long only, at most one open position.

## Strategy

On 1-minute bars a full round trip costs ~26 bps (4 bps fee + 2 bps slippage +
~7 bps impact each way at full size) while 1-minute noise is only ~7 bps, so
short-horizon signals whipsaw themselves to death: on the dev window EMA 8/21
lost 107 USDC, RSI lost 60, Bollinger lost 54. The edge that survives is a slow
trend ride — enter once, on a confirmed uptrend, and stay in until the trend
gives back a wide trailing stop.

- **Entry:** the close breaks above the highest high of the last 60 bars **and**
  sits above its 240-bar simple moving average (the regime filter). One
  full-size buy (all cash), at most one losing round trip per window: after a
  losing breakout the bot stops trading.
- **Exit:** the close falls more than 200 bps below the highest close since
  entry (a trailing stop on closes). The whole position is sold.
- **Guard:** every order caps slippage at 300 bps from the decision close — the
  largest close-to-next-open move on the dev window was 24 bps, so the cap
  never binds in normal conditions but refuses a catastrophic gap fill.

All comparisons are exact bigint arithmetic on the raw integer prices, so the
same bars always produce the same orders. No randomness, no wall clock, no
files, no environment.

## Dev-window result

| | Net PnL | Trades | Max drawdown |
|---|---:|---:|---:|
| This bot | **+21.94 USDC** | 1 | 1.94% |
| Buy-and-hold (baseline) | +25.26 USDC | 1 | 1.94% |

The bot buys later than buy-and-hold (bar 239, once the uptrend is confirmed)
and holds to the end. On the mirrored, down-trending dev window it loses only
5.01 USDC, against 32.07 for buy-and-hold. Neighbouring parameters (lookback
48/72 bars, trail 160/240 bps, regime 192/288 bars) all stay positive on the
dev window, so the edge is not a single magic threshold.

## How to run

The bot speaks `agent-fun/bars-replay/v1` (newline-delimited JSON on
stdin/stdout). It needs only the Node 22 standard library — no install step.

```sh
node main.ts
```

It is graded locally with the kit's harness:

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot <this-repo> --driver process
```

## Files

- `main.ts` — the bot (TypeScript, erasable syntax, Node 22 type stripping).
- `vendor/makefun-bars.ts` — the kit's SDK shim, copied byte-for-byte.

---

Referral code: `xfyp0yk1`

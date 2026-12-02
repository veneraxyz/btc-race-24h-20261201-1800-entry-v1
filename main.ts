// Regime-filtered Donchian breakout bot for cbBTC/USDC (agent-fun/bars-replay/v1).
//
// Idea: on 1-minute bars the round trip costs ~26 bps (4 bps fee + 2 bps slippage +
// ~7 bps impact each way at full size), while 1-minute noise is only ~7 bps, so
// short-horizon signals (EMA crosses, RSI, Bollinger) whipsaw themselves to death
// on the dev window (tested: EMA 8/21 -107 USDC, RSI -60, Bollinger -54). The
// edge that survives is a slow trend ride: enter once, on a confirmed uptrend,
// and stay in until the trend gives back a wide trailing stop.
//
//   - Entry: the close breaks above the highest high of the last 60 bars AND
//     sits above its 240-bar simple moving average (the regime filter). One
//     full-size buy (all cash, capped by the weight room), at most one losing
//     round trip per window: after a losing breakout the bot stops trading.
//   - Exit: the close falls more than 200 bps below the highest close since
//     entry (a trailing stop on closes). The whole position is sold.
//   - Every order caps slippage at 300 bps from the decision close: the largest
//     close-to-next-open move on the dev window was 24 bps, so the cap never
//     binds in normal conditions but refuses a catastrophic gap fill.
//
// All comparisons are exact bigint arithmetic on the raw integer prices, so the
// same bars always produce the same orders. No randomness, no wall clock, no
// files, no environment: the only state is the bar history in this file.
//
// Dev window (1,440 bars, 2026-12-01): net PnL +21.94 USDC, 1 trade, max
// drawdown 1.94% (buy-and-hold on the same window: +25.26 USDC, 1 trade, max
// drawdown 1.94%; the bot buys later, at bar 239, once the uptrend is
// confirmed, and holds to the end). On the mirrored (down-trending) dev window
// it loses only 5.01 USDC, against 32.07 for buy-and-hold. Neighbouring
// parameters (lookback 48/72, trail 160/240 bps, regime 192/288 bars) all stay
// positive on the dev window, so the edge is not a single magic threshold.

import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
/** Breakout lookback: the highest high of this many bars before the current one. */
const LOOKBACK_BARS = 60;
/** Regime filter: the close must sit above its simple moving average over this many bars. */
const REGIME_BARS = 240;
/** Trailing stop: sell when the close falls this many bps below the peak close since entry. */
const TRAIL_BPS = 200n;
/** Slippage guard on every order, in bps from the close the order was decided on. */
const MAX_SLIPPAGE_BPS = 300;
/** Risk control: after this many losing round trips the bot stops trading for the window. */
const MAX_LOSSES = 1;
const BPS = 10_000n;

/** Closes seen so far, in bar order (bigint at the symbol's price_scale). */
const closes: bigint[] = [];
/** Highs seen so far, in bar order. */
const highs: bigint[] = [];
/** Highest close since the current position was entered, null while flat. */
let peak: bigint | null = null;
/** Losing round trips so far (an exit whose position value was below its cost). */
let losses = 0;

/** True when the latest close sits above its REGIME_BARS-bar simple moving average. */
function regimeUp(): boolean {
  if (closes.length < REGIME_BARS) return false;
  let sum = 0n;
  for (let i = closes.length - REGIME_BARS; i < closes.length; i++) sum += closes[i];
  return closes[closes.length - 1] * BigInt(REGIME_BARS) > sum;
}

/** True when the latest close breaks above the highest high of the LOOKBACK_BARS bars before it. */
function breaksOut(): boolean {
  if (closes.length <= LOOKBACK_BARS) return false;
  const close = closes[closes.length - 1];
  let hi = 0n;
  for (let i = highs.length - LOOKBACK_BARS - 1; i < highs.length - 1; i++) {
    if (highs[i] > hi) hi = highs[i];
  }
  return close > hi;
}

await runBars({
  onBatch(state: BarsState) {
    if (state.warmingUp) return [];
    const bar = state.latest.get(SYMBOL);
    if (bar === undefined) return [];
    closes.push(BigInt(bar.c));
    highs.push(BigInt(bar.h));

    const held = state.positions.get(SYMBOL);
    if (held !== undefined) {
      // Holding: exit on the trailing stop, then check whether the exit lost money.
      if (peak !== null && closes[closes.length - 1] * BPS < peak * (BPS - TRAIL_BPS)) {
        if (state.value(SYMBOL, held.qty) < held.cost) losses += 1;
        peak = null;
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      if (peak === null || closes[closes.length - 1] > peak) peak = closes[closes.length - 1];
      return [];
    }

    // Flat: enter on a confirmed uptrend breakout, unless the loss budget is spent.
    peak = null;
    if (losses >= MAX_LOSSES) return [];
    if (!regimeUp() || !breaksOut()) return [];
    const { fees } = state.hello;
    let size = state.cash;
    const room = state.weightRoom(SYMBOL);
    if (room < size) size = room;
    if (size < BigInt(fees.min_notional_quote_units)) return [];
    peak = closes[closes.length - 1];
    const orders: OrderInput[] = [
      { side: 'buy', symbol: SYMBOL, notional_quote_units: size, max_slippage_bps: MAX_SLIPPAGE_BPS },
    ];
    return orders;
  },
});

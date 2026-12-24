// lib/lab/engine.js
// The Lab's rules for opening, closing and judging a paper trade. Pure functions, no database, so a replay and the live run use the same code.
//
// COSTS: every trade pays 0.10% in and 0.10% out (fees plus slippage), taken off the result. A stop that is 1.5 ATR away is typically
// 1.5 to 3% on the 1h chart, so the cost is a real bite out of every R and a strategy has to beat it.
//
// RESULT IN R: 1R is the distance from entry to stop. Hitting the stop is -1R (a bit worse after costs), hitting a 2R target is +2R (a bit
// less after costs). Win rate is how often a trade ends above zero.
//
// BOTH HIT IN ONE BAR: if one candle touches both stop and target we count the stop. Pessimistic on purpose.
import { atr } from "./indicators.js";

export const COST_PER_SIDE = 0.001; // 0.10%
export const GRADUATE_AFTER = 30; // finished paper trades needed
export const GRADUATE_ABOVE_R = 0; // average result (after costs) must be above this
export const PAUSE_WINDOW = 10; // a graduate whose newest 10 trades average under this is paused (no pings)
export const PAUSE_BELOW_R = -0.1;

// Build the trade a candidate would open at the close of the last candle, or null.
export function openTrade(strategy, candles) {
  const rule = strategy.test(candles);
  if (!rule) return null;
  const a = atr(candles, 14);
  if (!a) return null;
  const last = candles[candles.length - 1];
  const entry = last.close;
  const risk = rule.stopMult * a;
  const long = rule.dir === "long";
  return {
    strategy: strategy.id,
    tf: strategy.tf,
    dir: rule.dir,
    barTime: last.time,
    entry,
    stop: long ? entry - risk : entry + risk,
    target: long ? entry + rule.rr * risk : entry - rule.rr * risk,
    maxBars: rule.maxBars,
  };
}

// Net result in R, costs included. `exit` is the exit price.
export function resultR(trade, exit) {
  const risk = Math.abs(trade.entry - trade.stop);
  const long = trade.dir === "long";
  const gross = (long ? exit - trade.entry : trade.entry - exit) / risk;
  const cost = (COST_PER_SIDE * (trade.entry + exit)) / risk;
  return gross - cost;
}

// Walk the candles that came AFTER the entry bar. Returns { status, exit, exitTime, r } or null if still open.
// `after` is oldest first. `barMs` is the length of one bar, used to count bars for the time stop.
export function resolveTrade(trade, after) {
  const long = trade.dir === "long";
  let n = 0;
  for (const c of after) {
    n++;
    const hitStop = long ? c.low <= trade.stop : c.high >= trade.stop;
    const hitTarget = long ? c.high >= trade.target : c.low <= trade.target;
    if (hitStop) return done("lost", trade.stop, c.time, trade);
    if (hitTarget) return done("won", trade.target, c.time, trade);
    if (n >= trade.maxBars) return done("expired", c.close, c.time, trade);
  }
  return null;
}
function done(status, exit, exitTime, trade) {
  return { status, exit, exitTime, r: resultR(trade, exit) };
}

// Judge one strategy from its finished trades (oldest first, each with .r).
export function judge(finished) {
  const n = finished.length;
  const avg = n ? finished.reduce((s, t) => s + t.r, 0) / n : 0;
  const wins = finished.filter((t) => t.r > 0).length;
  const lastN = finished.slice(-PAUSE_WINDOW);
  const lastAvg = lastN.length ? lastN.reduce((s, t) => s + t.r, 0) / lastN.length : 0;
  let state = "testing";
  if (n >= GRADUATE_AFTER) {
    if (avg <= GRADUATE_ABOVE_R) state = "failed";
    else if (lastN.length >= PAUSE_WINDOW && lastAvg < PAUSE_BELOW_R) state = "paused";
    else state = "graduated";
  }
  return { state, finished: n, winRate: n ? wins / n : 0, avgR: avg, lastAvgR: lastAvg };
}

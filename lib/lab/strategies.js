// lib/lab/strategies.js
// The Lab's candidates. Bitcoin only (Na, Dec 17: no ETH; a smaller coin only on a real, reliable opportunity).
// Every candidate is a simple, well-known idea. None of them is "proven": each one paper trades live and has to earn its place
// (30 live paper trades with a positive average after costs, see lib/lab/engine.js).
//
// A candidate looks at CLOSED candles only (oldest first, the last one just closed) and answers null (no trade) or
// { dir: "long" | "short", stopMult, rr, maxBars }:
//   stop   = stopMult x ATR(14) away from the entry
//   target = rr x that distance the other way
//   maxBars = the trade is closed at the market if neither is hit in this many bars.
//
// How the roster was picked (Dec 17): about 6 years of Bitcoin data was replayed with costs, and the wider stop and target settings were kept
// where results were not negative in both the 2020-2023 and 2024+ halves. That is a reference, not proof, and picking the best of a few
// settings flatters them. The live paper test is what decides. Dropped as negative in both halves: Dip Buy, Rally Sell, Range Buy/Sell, Washout Bounce, Trend Touch Down.
//
// Candles per timeframe (from the Coinbase feed, last 300 bars): 1h gives about 12 days, 4h (built from 1h) about 50 days, so no rule
// here reaches back further than about 200 one hour bars or 60 four hour bars.
import { ema, emaSeries, highest, lowest, sma } from "./indicators.js";

const closes = (cs) => cs.map((c) => c.close);

// ---- shared rule shapes ---------------------------------------------------------------------------------------------
// Break out of the recent range on real volume, with the trend.
function breakout(dir, cs, lookback, trendLen) {
  if (cs.length < Math.max(lookback + 2, trendLen + 2, 22)) return false;
  const c = cs[cs.length - 1];
  const volAvg = sma(cs.slice(0, -1).map((x) => x.volumeto), 20);
  if (!volAvg || c.volumeto < volAvg * 1.5) return false;
  const trend = ema(closes(cs), trendLen);
  if (dir === "long") {
    const hi = highest(cs, lookback, 1);
    return hi != null && c.close > hi && c.close > trend;
  }
  const lo = lowest(cs, lookback, 1);
  return lo != null && c.close < lo && c.close < trend;
}

// Trend follow on the slower chart: in an uptrend, price comes back to the 20 line and closes back above it.
function trendTouch(dir, cs) {
  if (cs.length < 55) return false;
  const cl = closes(cs);
  const e20 = emaSeries(cl, 20), e50 = emaSeries(cl, 50);
  const i = cs.length - 1, c = cs[i];
  if (dir === "long") return e20[i] > e50[i] && cs[i - 1].low <= e20[i - 1] && c.close > e20[i] && c.close > c.open;
  return e20[i] < e50[i] && cs[i - 1].high >= e20[i - 1] && c.close < e20[i] && c.close < c.open;
}

// ---- the roster -------------------------------------------------------------------------------------------------------
// id is permanent (trades are stored under it). tf is "1h" or "4h". Add new candidates at the end, never reuse an id.
export const STRATEGIES = [
  { id: "breakout-up-1h", name: "Breakout Up", tf: "1h", dir: "long", idea: "Day high broken on heavy volume, with the trend.",
    test: (cs) => breakout("long", cs, 24, 50) && { dir: "long", stopMult: 3, rr: 4, maxBars: 96 } },
  { id: "breakdown-1h", name: "Breakdown", tf: "1h", dir: "short", idea: "Day low broken on heavy volume, with the trend.",
    test: (cs) => breakout("short", cs, 24, 50) && { dir: "short", stopMult: 3, rr: 4, maxBars: 96 } },
  { id: "trend-touch-4h", name: "Trend Touch", tf: "4h", dir: "long", idea: "4h uptrend, back to the 20 line, close above it. Wide stop, big target.",
    test: (cs) => trendTouch("long", cs) && { dir: "long", stopMult: 3, rr: 4, maxBars: 96 } },
  { id: "trend-touch-b-4h", name: "Trend Touch B", tf: "4h", dir: "long", idea: "Same entry as Trend Touch, tighter stop and target.",
    test: (cs) => trendTouch("long", cs) && { dir: "long", stopMult: 2.5, rr: 3, maxBars: 72 } },
];

export const STRATEGY_BY_ID = Object.fromEntries(STRATEGIES.map((s) => [s.id, s]));

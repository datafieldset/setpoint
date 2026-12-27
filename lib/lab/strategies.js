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
import { atr, ema, emaSeries, highest, lowest, sma, stdev } from "./indicators.js";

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


// Bounce after a washout (Dec 27): price fell hard from a recent high, made a low in the last few bars, and the bar that just closed is green and closes
// above the previous bar's high. The first sign of a turn, not a guess at the bottom. dropPct is the fall from the highest high of the last `look`
// bars to the lowest low of the last 6.
function bounce(cs, look, dropPct) {
  if (cs.length < look + 8) return false;
  const i = cs.length - 1, c = cs[i], p = cs[i - 1];
  const hi = highest(cs, look, 6), lo = lowest(cs, 6, 0);
  if (hi == null || lo == null) return false;
  const low6 = lowest(cs.slice(0, -1), 6, 0);
  return (hi - lo) / hi >= dropPct && p.low <= low6 && c.close > c.open && c.close > p.high;
}

// Break out of a recent range with the volume to mean it. `trendLen` is optional (0 = no trend filter); `volMult` is the volume bar to clear.
function rangeBreak(dir, cs, lookback, trendLen, volMult) {
  if (cs.length < Math.max(lookback + 2, trendLen + 2, 22)) return false;
  const c = cs[cs.length - 1];
  const volAvg = sma(cs.slice(0, -1).map((x) => x.volumeto), 20);
  if (!volAvg || c.volumeto < volAvg * volMult) return false;
  const trend = trendLen ? ema(closes(cs), trendLen) : null;
  if (dir === "long") {
    const hi = highest(cs, lookback, 1);
    return hi != null && c.close > hi && (trend == null || c.close > trend);
  }
  const lo = lowest(cs, lookback, 1);
  return lo != null && c.close < lo && (trend == null || c.close < trend);
}

// Squeeze: the market has been unusually quiet (the narrowest band width of the last 100 bars on the bar before), then it breaks out of the
// last 20 bars on volume.
function squeeze(dir, cs) {
  if (cs.length < 125) return false;
  const cl = closes(cs);
  const widths = [];
  for (let k = cs.length - 101; k < cs.length - 1; k++) {
    const w = cl.slice(k - 19, k + 1);
    const m = sma(w, 20);
    widths.push((4 * stdev(w, 20)) / m);
  }
  const prevWidth = widths[widths.length - 1];
  if (prevWidth > Math.min(...widths) * 1.05) return false;
  return rangeBreak(dir, cs, 20, 0, 1.3);
}

// One big, strong bar: range of 2.5 ATR or more, closing in its top (or bottom) fifth, on twice the usual volume. Ride the push.
function thrust(dir, cs) {
  if (cs.length < 40) return false;
  const c = cs[cs.length - 1];
  const prev = cs.slice(0, -1);
  const a = atr(prev, 14);
  const volAvg = sma(prev.map((x) => x.volumeto), 20);
  if (!a || !volAvg) return false;
  const range = c.high - c.low;
  if (range < 2.5 * a || c.volumeto < 2 * volAvg) return false;
  const pos = (c.close - c.low) / range;
  return dir === "long" ? pos >= 0.8 : pos <= 0.2;
}

// Stretched too far: close more than 2.5 standard deviations under (or over) the 20 bar average and the bar turned the other way.
function stretch(dir, cs) {
  if (cs.length < 30) return false;
  const cl = closes(cs), c = cs[cs.length - 1];
  const m = sma(cl, 20), sd = stdev(cl, 20);
  if (!m || !sd) return false;
  return dir === "long" ? c.close < m - 2.5 * sd && c.close > c.open : c.close > m + 2.5 * sd && c.close < c.open;
}

// The fast average crosses the slow one on the bar that just closed.
function cross(dir, cs) {
  if (cs.length < 55) return false;
  const cl = closes(cs), e20 = emaSeries(cl, 20), e50 = emaSeries(cl, 50), i = cs.length - 1;
  return dir === "long" ? e20[i] > e50[i] && e20[i - 1] <= e50[i - 1] : e20[i] < e50[i] && e20[i - 1] >= e50[i - 1];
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
  // ---- added Dec 27 (Na: "more action"), appended so the first four keep their place ----
// All 12 ideas run live, including the 7 that replay called losers. Replay used to decide what ran, and that is the thing that failed us (Na, Dec 27:
// "isn't that the same thing we did before?"), so nothing is screened out by history now. Live paper trades decide, and the losers double as a test of
// whether replay predicts anything. Settings: the 5 ideas replay liked (Big Bounce, Breakout 4h, Thrust Up, Thrust Down, Cross Up) use the wider stop
// and 4R target picked from a small sweep, which flatters them; the 7 below use the first settings written, untuned.
  { id: "bounce-4h", name: "Big Bounce", tf: "4h", dir: "long", idea: "Fell 8% or more over a few days, then the first green 4 hour bar closes above the last one.",
    test: (cs) => bounce(cs, 18, 0.08) && { dir: "long", stopMult: 3, rr: 4, maxBars: 96 } },
  { id: "breakout-up-4h", name: "Breakout 4h", tf: "4h", dir: "long", idea: "Three week high broken on volume, above the 50 line.",
    test: (cs) => rangeBreak("long", cs, 20, 50, 1.2) && { dir: "long", stopMult: 3, rr: 4, maxBars: 96 } },
  { id: "thrust-up-1h", name: "Thrust Up", tf: "1h", dir: "long", idea: "One huge, strong green hour on double volume. Ride the push.",
    test: (cs) => thrust("long", cs) && { dir: "long", stopMult: 3, rr: 4, maxBars: 96 } },
  { id: "thrust-down-1h", name: "Thrust Down", tf: "1h", dir: "short", idea: "One huge, strong red hour on double volume. Ride the push.",
    test: (cs) => thrust("short", cs) && { dir: "short", stopMult: 3, rr: 4, maxBars: 96 } },
  { id: "cross-up-4h", name: "Cross Up", tf: "4h", dir: "long", idea: "The 20 line crosses above the 50 line on the 4 hour chart.",
    test: (cs) => cross("long", cs) && { dir: "long", stopMult: 3, rr: 4, maxBars: 96 } },
  { id: "bounce-1h", name: "Bounce", tf: "1h", dir: "long", idea: "Fell 5% or more in a day, then the first green bar closes above the last one.",
    test: (cs) => bounce(cs, 36, 0.05) && { dir: "long", stopMult: 2.5, rr: 3, maxBars: 72 } },
  { id: "breakdown-loose-1h", name: "Breakdown Quick", tf: "1h", dir: "short", idea: "Half day low broken on solid volume, below the 20 line.",
    test: (cs) => rangeBreak("short", cs, 12, 20, 1.2) && { dir: "short", stopMult: 2.5, rr: 3, maxBars: 72 } },
  { id: "breakdown-4h", name: "Breakdown 4h", tf: "4h", dir: "short", idea: "Three week low broken on volume, below the 50 line.",
    test: (cs) => rangeBreak("short", cs, 20, 50, 1.2) && { dir: "short", stopMult: 2.5, rr: 3, maxBars: 48 } },
  { id: "squeeze-up-1h", name: "Squeeze Up", tf: "1h", dir: "long", idea: "After an unusually quiet stretch, a break above the last 20 hours on volume.",
    test: (cs) => squeeze("long", cs) && { dir: "long", stopMult: 2.5, rr: 3, maxBars: 72 } },
  { id: "squeeze-down-1h", name: "Squeeze Down", tf: "1h", dir: "short", idea: "After an unusually quiet stretch, a break below the last 20 hours on volume.",
    test: (cs) => squeeze("short", cs) && { dir: "short", stopMult: 2.5, rr: 3, maxBars: 72 } },
  { id: "stretch-buy-1h", name: "Stretch Buy", tf: "1h", dir: "long", idea: "Pushed far under its 20 hour average, then a green bar.",
    test: (cs) => stretch("long", cs) && { dir: "long", stopMult: 2, rr: 2, maxBars: 36 } },
  { id: "cross-down-4h", name: "Cross Down", tf: "4h", dir: "short", idea: "The 20 line crosses below the 50 line on the 4 hour chart.",
    test: (cs) => cross("short", cs) && { dir: "short", stopMult: 3, rr: 3, maxBars: 72 } },
];

export const STRATEGY_BY_ID = Object.fromEntries(STRATEGIES.map((s) => [s.id, s]));

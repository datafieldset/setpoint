// lib/breakdown.js (v27.6, Dec 4): Breakdown Rider, a short that only trades in a crash.
//
// Rules (study 26 and the Nov 21 crash-short study, memory/overhaul-plan.md; nothing re-tuned):
//   Crash regime, read at the close of a finished 4 hour bar: price is under its 200-day AND its 50-day average (finished daily closes, taken from the day
//   before the bar's day) AND at least 12% under its highest high of the last 42 four-hour bars (7 days).
//   Trigger: that 4 hour bar closes under the lowest low of the 24 bars before it.
//   Trade: short at the next 4 hour open, stop 2 ATR (the 4 hour 14 bar average true range at the trigger bar) above, target 3R below (R = the stop distance),
//   one trade at a time, 12 bars of pause after a trade ends. Cost 0.20% in the replay.
// Replay (BTC, 2020 to Dec 5 2026): 32 trades, 38% win, +0.46R a trade, every era positive, beat 98% of random crash entries; the Dec 3 trade hit its target.
// Differences live: the entry is the live price while the next bar is open (not exactly its open); the 4 hour bars are built from about 500 hourly bars, so the ATR
// has about 120 bars of history (the replay used the full history); a 30 day cap closes a trade that has not hit its stop or target (one replay trade ran 66 days).
import { atrSeries } from "./trend.js";

export const BD_LABEL = "Breakdown Rider";
export const BD_TFS = ["4h"];
export const BD_COIN = "BTC";
export const BD_BAR_MS = 4 * 3600 * 1000;
export const BD_LOOK_BARS = 24;
export const BD_HIGH_BARS = 42;
export const BD_DROP_PCT = 12;
export const BD_ATR_STOP = 2;
export const BD_R_TARGET = 3;
export const BD_PAUSE_BARS = 12;
export const BD_MAX_HOLD_MS = 30 * 864e5;
export const BD_FIRE_WINDOW_MS = BD_BAR_MS; // the signal bar closes, the next bar opens, and the short may still be logged while that bar is open
export const BD_NEED_H1 = 300;               // hourly bars needed (75 four-hour bars: 42 for the 7 day high plus ATR warm-up)

const D = 864e5;
// Finished four hour bars built from hourly bars; the bar still forming is dropped. h1: [{ time, open, high, low, close }].
export function fourHourBars(h1, now) {
  const m = new Map();
  for (const b of h1.slice().sort((x, y) => x.time - y.time)) { const k = Math.floor(b.time / BD_BAR_MS) * BD_BAR_MS; if (!m.has(k)) m.set(k, []); m.get(k).push(b); }
  const out = [];
  for (const [k, g] of [...m.entries()].sort((a, b) => a[0] - b[0])) {
    if (g.length !== 4 || k + BD_BAR_MS > now) continue;                // a missing hour, or still forming
    if (g.some((b, i) => b.time !== k + i * 3600e3)) continue;
    out.push({ time: k, open: g[0].open, high: Math.max(...g.map((b) => b.high)), low: Math.min(...g.map((b) => b.low)), close: g[3].close });
  }
  return out;
}

// 50 and 200 day averages of the finished daily closes before the day that holds time t (the day BEFORE the bar's day), or null.
export function dailyAvgsAt(days, t) {
  const ds = Math.floor(t / D) * D - D;
  const i = days.findIndex((d) => d.time === ds); if (i < 199) return null;
  if (days[i - 199].time !== ds - 199 * D) return null;                 // no day missing in the 200
  let s50 = 0, s200 = 0; for (let j = i - 199; j <= i; j++) { s200 += days[j].close; if (j > i - 50) s50 += days[j].close; }
  return { a50: s50 / 50, a200: s200 / 200 };
}

export function breakdownPlan(entry, atr) { const risk = BD_ATR_STOP * atr; return { entry, stop: entry + risk, target: entry - BD_R_TARGET * risk }; }

// Facts about finished bar i. Returns null when there is not enough data.
function barFacts(bars, atr, days, i) {
  if (i < BD_HIGH_BARS || i < BD_LOOK_BARS + 1 || atr[i] == null) return null;
  const av = dailyAvgsAt(days, bars[i].time); if (!av) return null;
  let hi7 = 0; for (let j = i - BD_HIGH_BARS + 1; j <= i; j++) hi7 = Math.max(hi7, bars[j].high);
  let lo = Infinity; for (let j = i - BD_LOOK_BARS; j < i; j++) lo = Math.min(lo, bars[j].low);
  const c = bars[i].close, below = c < av.a200 && c < av.a50, dropPct = (1 - c / hi7) * 100, regime = below && dropPct >= BD_DROP_PCT, broke = c < lo;
  return { regime, broke, below, dropPct, hi7, lo, ...av, atr: atr[i], close: c };
}

// Every short that is due: a finished bar in the crash regime that closed under its 24 bar low, whose next bar is open now. Oldest first.
export function breakdownFires(h1, days, now, windowMs = BD_FIRE_WINDOW_MS) {
  if (!h1 || h1.length < BD_NEED_H1 || !days) return [];
  const bars = fourHourBars(h1, now); if (bars.length < BD_HIGH_BARS + 2) return [];
  const atr = atrSeries(bars), live = h1.slice().sort((a, b) => a.time - b.time).at(-1).close, out = [];
  for (let i = bars.length - 1; i >= 0; i--) {
    const nextOpen = bars[i].time + BD_BAR_MS;                             // the signal bar closes here and the next bar opens
    if (nextOpen > now) continue; if (now - nextOpen > windowMs) break;
    const f = barFacts(bars, atr, days, i); if (!f || !f.regime || !f.broke) continue;
    out.push({ barTime: bars[i].time, nextOpen, ...breakdownPlan(live, f.atr), dropPct: Number(f.dropPct.toFixed(1)), a200: f.a200, a50: f.a50 });
  }
  return out.reverse();
}

// For the Market Meter row: the newest finished bar's regime facts. null when the data is missing.
export function breakdownState(h1, days, now) {
  if (!h1 || h1.length < BD_NEED_H1 || !days) return null;
  const bars = fourHourBars(h1, now); if (bars.length < BD_HIGH_BARS + 2) return null;
  const atr = atrSeries(bars), f = barFacts(bars, atr, days, bars.length - 1); if (!f) return null;
  return { price: f.close, a50: f.a50, a200: f.a200, hi7: f.hi7, low24: f.lo, dropPct: f.dropPct, below: f.below, regime: f.regime, broke: f.broke, time: bars[bars.length - 1].time };
}

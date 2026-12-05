// lib/fast.js (v27.7, Dec 4): two fast Bitcoin public tests built on the 1 hour chart, Washout Rider (a buy) and Slide Rider (a short).
// Hush Rider, the third fast test (a short in calm markets), reuses lib/calmRider.js with dir "bear".
// Pure logic, no network or database, so the replay (scripts/replay-fast.mjs) and the cron run the very same rules.
//
// Washout Rider (Na's own method, written down): price is under its 200-day average and the 50-day is under the 200-day (a death cross), price is at least
//   WASH_DROP_PCT under its 7 day high, and a 1 hour candle sets the lowest low of the last 48 hours but closes back in the top 40% of its range (selling ran out of steam).
//   It then waits up to 3 hours for buy volume to return: the first finished 15 minute candle that closes up on volume of at least 1.5x its previous 20 candles. Buy at that close.
//   Stop 0.25 hourly ATR under the washout low (or any lower 15 minute low on the way), target 3R, 2 day cap. One at a time.
// Slide Rider: the crash short of Breakdown Rider, on the 1 hour chart. Crash regime (under the 50 and 200-day averages, at least SLIDE_DROP_PCT under the 7 day high),
//   a 1 hour candle closes under the lowest low of the 48 hours before it, short at the next 1 hour open (live price), stop 2 ATR (hourly), target 3R, 3 day cap, 12 bar pause.
// Neither rule was tuned on the live market; the numbers in ALL_SIGNALS come from scripts/replay-fast.mjs on BTC, cost 0.20% a trade.
import { atrSeries } from "./trend.js";
import { dailyAvgsAt } from "./breakdown.js";

export const HOUR = 3600e3;
export const M15 = 900e3;
export const WASH_LABEL = "Washout Rider";
export const SLIDE_LABEL = "Slide Rider";
export const FAST_COIN = "BTC";
export const WASH_TFS = ["15m"];
export const SLIDE_TFS = ["1h"];
export const WASH_DROP_PCT = 8;
export const WASH_LOW_BARS = 48;
export const WASH_HI_BARS = 168;
export const WASH_CLOSE_FRAC = 0.6;
export const WASH_WAIT_MS = 3 * HOUR;
export const WASH_VOL_MULT = 1.5;
export const WASH_VOL_BARS = 20;
export const WASH_STOP_ATR = 0.25;
export const WASH_R_TARGET = 3;
export const WASH_MAX_HOLD_MS = 2 * 864e5;
export const WASH_PAUSE_MS = 3 * HOUR;
export const SLIDE_DROP_PCT = 12;
export const SLIDE_LOOK_BARS = 48;
export const SLIDE_HI_BARS = 168;
export const SLIDE_ATR_STOP = 2;
export const SLIDE_R_TARGET = 3;
export const SLIDE_PAUSE_BARS = 12;
export const SLIDE_MAX_HOLD_MS = 3 * 864e5;
export const SLIDE_FIRE_WINDOW_MS = HOUR;
export const WASH_FIRE_AGE_MS = 20 * 60e3;
export const P = { WASH_DROP_PCT, WASH_CLOSE_FRAC, WASH_VOL_MULT, WASH_STOP_ATR, WASH_R_TARGET, SLIDE_DROP_PCT, SLIDE_LOOK_BARS, SLIDE_ATR_STOP, SLIDE_R_TARGET, WASH_LOW_BARS }; // the tunables, read by the functions below (the replay changes them to count variants; the site never does)
export const FAST_NEED_H1 = 260; // finished hourly bars needed (168 for the 7 day high, plus ATR warm-up)

// Finished hourly bars only (the one forming is dropped), oldest first, with no gaps allowed inside the last stretch used.
export function finishedHours(h1, now) {
  return h1.slice().sort((a, b) => a.time - b.time).filter((b) => b.time + HOUR <= now);
}
const gapFree = (bars, i, n) => { for (let j = i; j > i - n && j > 0; j--) if (bars[j].time - bars[j - 1].time !== HOUR) return false; return true; };

// Facts for hourly bar i. null when the data is not enough or has a hole.
export function hourFacts(bars, atr, days, i, hiBars) {
  if (i < hiBars || atr[i] == null || !gapFree(bars, i, hiBars)) return null;
  const av = dailyAvgsAt(days, bars[i].time); if (!av) return null;
  let hi = 0; for (let j = i - hiBars + 1; j <= i; j++) hi = Math.max(hi, bars[j].high);
  const c = bars[i].close;
  return { close: c, hi, dropPct: (1 - c / hi) * 100, below200: c < av.a200, below50: c < av.a50, cross: av.a50 < av.a200, a50: av.a50, a200: av.a200, atr: atr[i] };
}

// Washout trigger on finished hourly bar i, or null. { low, atr, ... }
export function washoutTrigger(bars, atr, days, i) {
  const f = hourFacts(bars, atr, days, i, WASH_HI_BARS); if (!f || i < P.WASH_LOW_BARS) return null;
  if (!(f.below200 && f.cross && f.dropPct >= P.WASH_DROP_PCT)) return null;
  let lo = Infinity; for (let j = i - P.WASH_LOW_BARS + 1; j <= i; j++) lo = Math.min(lo, bars[j].low);
  const b = bars[i]; if (b.low > lo) return null;                       // not the lowest low of the last 48 hours
  const range = b.high - b.low; if (!(range > 0) || (b.close - b.low) / range < P.WASH_CLOSE_FRAC) return null; // still closing at the lows
  return { low: b.low, atr: f.atr, dropPct: f.dropPct, a200: f.a200, a50: f.a50 };
}

const vol = (c) => (c.vol != null ? c.vol : c.volumeto); // splitBars bars carry "vol", raw exchange candles "volumeto"
// First finished 15 minute candle in [from, to) that closes up on returning volume. k15 sorted oldest first; null if none.
export function washoutConfirm(k15, from, to) {
  for (let i = WASH_VOL_BARS; i < k15.length; i++) {
    const c = k15[i]; if (c.time < from) continue; if (c.time + M15 > to) break;
    if (k15[i - WASH_VOL_BARS].time !== c.time - WASH_VOL_BARS * M15) continue; // hole in the 20 before it
    let v = 0; for (let j = i - WASH_VOL_BARS; j < i; j++) v += vol(k15[j]); v /= WASH_VOL_BARS;
    if (c.close > c.open && v > 0 && vol(c) >= P.WASH_VOL_MULT * v) return i;
  }
  return null;
}
export function washoutPlan(entry, low, atr) {
  const stop = low - P.WASH_STOP_ATR * atr, risk = entry - stop;
  return risk > 0 ? { entry, stop, target: entry + P.WASH_R_TARGET * risk } : null;
}

// Every Washout buy whose buy-volume candle just finished. h1 any hourly bars (the forming one is ignored), k15 finished-or-forming 15 minute candles with volumeto.
export function washoutFires(h1, k15, days, now, ageMs = WASH_FIRE_AGE_MS) {
  if (!h1 || !k15 || !days) return [];
  const bars = finishedHours(h1, now); if (bars.length < FAST_NEED_H1) return [];
  const atr = atrSeries(bars), kk = k15.slice().sort((a, b) => a.time - b.time).filter((c) => c.time + M15 <= now), out = [];
  for (let i = bars.length - 1; i >= 0; i--) {
    const end = bars[i].time + HOUR; if (now - end > WASH_WAIT_MS + ageMs) break;
    const t = washoutTrigger(bars, atr, days, i); if (!t) continue;
    const k = washoutConfirm(kk, end, Math.min(end + WASH_WAIT_MS, now)); if (k == null) continue;
    const c = kk[k]; if (now - (c.time + M15) > ageMs) continue;
    let low = t.low; for (const x of kk) if (x.time >= end && x.time <= c.time) low = Math.min(low, x.low);
    const p = washoutPlan(c.close, low, t.atr); if (!p) continue;
    out.push({ barTime: c.time, hourTime: bars[i].time, ...p, dropPct: Number(t.dropPct.toFixed(1)) });
  }
  return out.reverse();
}

// Slide trigger on finished hourly bar i.
export function slideTrigger(bars, atr, days, i) {
  const f = hourFacts(bars, atr, days, i, SLIDE_HI_BARS); if (!f || i < P.SLIDE_LOOK_BARS + 1) return null;
  if (!(f.below200 && f.below50 && f.dropPct >= P.SLIDE_DROP_PCT)) return null;
  let lo = Infinity; for (let j = i - P.SLIDE_LOOK_BARS; j < i; j++) lo = Math.min(lo, bars[j].low);
  if (!(f.close < lo)) return null;
  return { atr: f.atr, dropPct: f.dropPct, lo, a200: f.a200, a50: f.a50 };
}
export function slidePlan(entry, atr) { const risk = P.SLIDE_ATR_STOP * atr; return { entry, stop: entry + risk, target: entry - P.SLIDE_R_TARGET * risk }; }
export function slideFires(h1, days, now, windowMs = SLIDE_FIRE_WINDOW_MS) {
  if (!h1 || !days) return [];
  const bars = finishedHours(h1, now); if (bars.length < FAST_NEED_H1) return [];
  const atr = atrSeries(bars), live = h1.slice().sort((a, b) => a.time - b.time).at(-1).close, out = [];
  for (let i = bars.length - 1; i >= 0; i--) {
    const nextOpen = bars[i].time + HOUR; if (now - nextOpen > windowMs) break;
    const t = slideTrigger(bars, atr, days, i); if (!t) continue;
    out.push({ barTime: bars[i].time, nextOpen, ...slidePlan(live, t.atr), dropPct: Number(t.dropPct.toFixed(1)), a200: t.a200, a50: t.a50 });
  }
  return out.reverse();
}
// For the Market Meter rows: the newest finished hourly bar's facts, or null.
export function fastState(h1, days, now) {
  if (!h1 || !days) return null;
  const bars = finishedHours(h1, now); if (bars.length < FAST_NEED_H1) return null;
  const atr = atrSeries(bars), i = bars.length - 1, w = hourFacts(bars, atr, days, i, WASH_HI_BARS); if (!w) return null;
  let lo48 = Infinity; for (let j = i - P.WASH_LOW_BARS + 1; j <= i; j++) lo48 = Math.min(lo48, bars[j].low);
  let lo24 = Infinity; for (let j = i - P.SLIDE_LOOK_BARS; j < i; j++) lo24 = Math.min(lo24, bars[j].low);
  const b = bars[i], range = b.high - b.low;
  return { price: w.close, dropPct: w.dropPct, below200: w.below200, below50: w.below50, cross: w.cross, newLow: b.low <= lo48, closeFrac: range > 0 ? (b.close - b.low) / range : 0, brokeLow: w.close < lo24, time: b.time };
}

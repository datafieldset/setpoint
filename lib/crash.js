// lib/crash.js
//
// Crash Rider (v26.8, Dec 3): a Bitcoin BUY a day after a 5% one-day drop, but only while price is under its 200-week average. A public test.
// Pure logic, no network or database, like lib/flow.js and lib/flush.js, so the replay (scripts/study5/study21.py, study22.py) and the cron run the same rules.
//
// What it does, in plain words:
//   Drop    : on 1 hour bars, the close is 5% or more under the close 24 hours earlier. Only the first such bar counts, then 72 hours pass before another can.
//   Deep    : that bar's close is under the 200-week average, taken as the average of the last 1400 FINISHED daily closes (about 200 weeks).
//   Wait    : the buy is made 24 hours after the drop bar closes (the study's "wait 24h": buying right away was similar, waiting 3 days was worse).
//   Trade   : a buy at that moment, stop 10% below, target 20% above (2R). If neither is touched in 7 days the trade is closed at the market
//             (lib/resolve.js, meta.maxHoldMs). One trade at a time.
// Evidence (BTC, Binance 1 hour bars plus Coinbase daily closes, 2019 to Dec 2026, cost 0.20% per trade, memory/overhaul-plan.md Dec 2-3, studies 20, 21, 22):
// 24 trades with the one-at-a-time rule, 58% win, +3.67% average, +2.18% median, worst -10.2%, best +19.8%. THIN: 14 of the 24 trades are from 2022, 7 from
// 2023, one from Mar 2020 and two from 2026. It did not meet the usual bar (40 trades, several eras), so it is a public test with that stated.
// The same drop without the 200-week condition was noise (n=287, about +0.1% to +0.6%); under the 200-day line it was noise too.
// Entry is the live price when the cron sees the plan (the study entered at the open of the plan hour), so a late cron run enters a little off the study's price.

export const CRASH_LABEL = "Crash Rider";
export const CRASH_TFS = ["4h"];          // the chart the trade is shown and closed on (a swing trade lasting days)
export const CRASH_COIN = "BTC";
export const CRASH_BAR_MS = 3600 * 1000;
export const CRASH_DROP_PCT = 5;
export const CRASH_LOOKBACK = 24;         // bars the drop is measured over
export const CRASH_COOLDOWN = 72;         // bars after a drop before another can count
export const CRASH_WAIT_BARS = 25;        // plan time = drop bar's open + 25 hours (24 hours after it closes)
export const CRASH_AVG_DAYS = 1400;       // the 200-week average, in daily closes
export const CRASH_STOP_PCT = 10;
export const CRASH_TARGET_PCT = 20;
export const CRASH_MAX_HOLD_MS = 7 * 24 * 3600 * 1000;
export const CRASH_FIRE_WINDOW_MS = 12 * 3600 * 1000; // a plan older than this is skipped (a very late cron run must not log a stale entry). 12 hours because the scheduler has gone about 11 hours between runs; the study found waiting 24 or 48 hours gave similar results
export const CRASH_SPAN_BARS = 400;       // how many hourly bars are scanned so the 72 hour pause is counted from real earlier drops
export const CRASH_NEED_BARS = CRASH_SPAN_BARS + 2;

// Average of the last CRASH_AVG_DAYS FINISHED daily closes before the day that holds time t, or null. days: [{ time (day start, ms), close }] ascending.
export function avg200wAt(days, t) {
  const dayStart = Math.floor(t / 864e5) * 864e5;
  const prev = days.filter((d) => d.time + 864e5 <= dayStart);
  if (prev.length < CRASH_AVG_DAYS) return null;
  const last = prev.slice(-CRASH_AVG_DAYS);
  if (last[last.length - 1].time !== dayStart - 864e5) return null; // yesterday must be there
  if (last[0].time !== dayStart - CRASH_AVG_DAYS * 864e5) return null; // and no day missing inside the window
  return last.reduce((s, d) => s + d.close, 0) / CRASH_AVG_DAYS;
}

export function crashPlan(entry) {
  return { entry, stop: entry * (1 - CRASH_STOP_PCT / 100), target: entry * (1 + CRASH_TARGET_PCT / 100) };
}

// Every drop event in the finished bars (gate not applied): first bar at -5% or worse over 24 hours, 72 bars apart. Returns [{ i, chg }] oldest first.
export function crashEvents(done) {
  const out = []; let free = -1;
  for (let i = CRASH_LOOKBACK; i < done.length; i++) {
    if (i < free) continue;
    if (done[i].time - done[i - CRASH_LOOKBACK].time !== CRASH_LOOKBACK * CRASH_BAR_MS) continue; // a missing bar in the span
    const chg = (done[i].close / done[i - CRASH_LOOKBACK].close - 1) * 100;
    if (!(chg <= -CRASH_DROP_PCT)) continue;
    out.push({ i, chg }); free = i + CRASH_COOLDOWN;
  }
  return out;
}

// The state for the Market Meter: the last finished bar's 24 hour change, the 200-week line, and the newest gated drop that is still waiting for its buy (or null).
export function crashState(h1, days, now) {
  const all = h1.slice().sort((a, b) => a.time - b.time);
  const done = all.filter((b) => b.time + CRASH_BAR_MS <= now);
  if (done.length < CRASH_NEED_BARS) return null;
  const last = done[done.length - 1], base = done[done.length - 1 - CRASH_LOOKBACK];
  const avg = avg200wAt(days, last.time);
  if (!base || avg == null) return null;
  const chg = (last.close / base.close - 1) * 100;
  let waiting = null;
  for (const e of crashEvents(done)) {
    const avgE = avg200wAt(days, done[e.i].time);
    if (avgE == null || !(done[e.i].close < avgE)) continue;
    const planTime = done[e.i].time + CRASH_WAIT_BARS * CRASH_BAR_MS;
    if (planTime > now) waiting = { planTime, chg: e.chg, barTime: done[e.i].time };
  }
  return { chg24: chg, price: last.close, avg200w: avg, below: last.close < avg, waiting, time: last.time };
}

// Every buy that is due: a gated drop whose plan time has arrived within the last CRASH_FIRE_WINDOW_MS. h1 includes the forming bar, whose close is the live price.
// Returns [{ barTime (the drop bar), planTime, entry, stop, target, chg24, avg200w }] oldest first.
export function crashFires(h1, days, now, windowMs = CRASH_FIRE_WINDOW_MS) {
  const all = h1.slice().sort((a, b) => a.time - b.time);
  const done = all.filter((b) => b.time + CRASH_BAR_MS <= now);
  if (done.length < CRASH_NEED_BARS || !all.length) return [];
  const live = all[all.length - 1].close, out = [];
  for (const e of crashEvents(done)) {
    const avg = avg200wAt(days, done[e.i].time);
    if (avg == null || !(done[e.i].close < avg)) continue;
    const planTime = done[e.i].time + CRASH_WAIT_BARS * CRASH_BAR_MS;
    if (planTime > now || now - planTime > windowMs) continue;
    out.push({ barTime: done[e.i].time, planTime, ...crashPlan(live), chg24: Number(e.chg.toFixed(2)), avg200w: avg });
  }
  return out;
}

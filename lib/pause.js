// lib/pause.js (v27.8, Dec 8): the automatic pause rule, taken from the winning strategy in the "Four AIs build a trading strategy" video (Na asked for it).
// A signal keeps trading on paper when its recent results turn bad, and comes back by itself when the paper results turn good again.
//   Look at the PAUSE_WINDOW newest finished trades of one signal (live and paper trades count the same, so a paused signal can earn its way back).
//   Not paused: it pauses when it has at least PAUSE_WINDOW finished trades and their average result is under PAUSE_BELOW_R.
//   Paused: it resumes when the average result of its newest PAUSE_WINDOW trades is above RESUME_ABOVE_R.
// While paused the signal still fires and its trades still resolve, but they are marked meta.paused: no alert is sent and every customer page leaves them out.
// Pure logic, no network or database. The runner (lib/trendRunner.js) supplies the rows.
import { resultR } from "./results.js";

export const PAUSE_WINDOW = 10;
export const PAUSE_BELOW_R = -0.1;
export const RESUME_ABOVE_R = 0;

// finished: that signal's finished trades, newest first ({ r, outcome }). wasPaused: whether its latest trade (finished or open) is marked paused.
export function pauseDecision(finished, wasPaused) {
  const last = (finished || []).slice(0, PAUSE_WINDOW);
  if (last.length < PAUSE_WINDOW) return { paused: false, n: last.length, avgR: null, changed: Boolean(wasPaused) };
  const avgR = last.reduce((s, x) => s + resultR(x), 0) / last.length;
  const paused = wasPaused ? !(avgR > RESUME_ABOVE_R) : avgR < PAUSE_BELOW_R;
  return { paused, n: last.length, avgR, changed: paused !== Boolean(wasPaused) };
}

// The labels that are paused right now, from one query's worth of rows. rows: finished trades newest first with a label; latest: { label, paused } of each signal's newest trade.
export function pausedLabels(rows, latest) {
  const by = {};
  for (const r of rows) (by[r.label] ||= []).push(r);
  const out = [], changes = [];
  for (const [label, list] of Object.entries(by)) {
    const was = latest.some((x) => x.label === label && (x.paused === true || x.paused === "true"));
    const d = pauseDecision(list, was);
    if (d.paused) out.push(label);
    if (d.changed) changes.push({ label, paused: d.paused, avgR: d.avgR });
  }
  // a signal whose latest trade is marked paused but has no finished rows in the window stays paused until its record says otherwise
  for (const x of latest) if ((x.paused === true || x.paused === "true") && !by[x.label] && !out.includes(x.label)) out.push(x.label);
  return { paused: out, changes };
}

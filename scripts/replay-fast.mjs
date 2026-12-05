// Replay of the three fast signals (v27.7, Dec 4). BTC only. Usage: BTC_DIR=/tmp/btc2 node scripts/replay-fast.mjs [wash|slide|hush]
// Cost 0.20% a trade, stop checked before target on a bar that touches both, one trade at a time, resolved on 5 minute bars.
import fs from "fs";
const T = await import("../lib/trend.js"), F = await import("../lib/fast.js"), C = await import("../lib/calmRider.js"), BD = await import("../lib/breakdown.js");
const DIR = process.env.BTC_DIR || ".", which = process.argv[2] || "all";
const c5 = JSON.parse(fs.readFileSync(DIR + "/BTC_5m.json")), d1 = JSON.parse(fs.readFileSync(DIR + "/BTC_1d.json"));
const NOW = Date.now() + 1e12, COST = 0.2;
const h1 = T.splitBars(c5, 3600, 300, NOW).done, k15 = T.splitBars(c5, 900, 300, NOW).done;
const idx5 = new Map(c5.map((b, i) => [b.time, i]));
const first5 = (t) => { let lo = 0, hi = c5.length; while (lo < hi) { const m = (lo + hi) >> 1; if (c5[m].time < t) lo = m + 1; else hi = m; } return lo; };
function resolve(tr) { // tr: { t (entry time), entry, stop, target, dir, maxMs }
  const long = tr.dir === "bull";
  for (let i = first5(tr.t); i < c5.length; i++) {
    const b = c5[i]; if (b.time - tr.t > tr.maxMs) { const x = b.open; return fin(tr, x, b.time); }
    const hitS = long ? b.low <= tr.stop : b.high >= tr.stop, hitT = long ? b.high >= tr.target : b.low <= tr.target;
    if (hitS) return fin(tr, tr.stop, b.time); if (hitT) return fin(tr, tr.target, b.time);
  }
  return null;
}
const fin = (tr, x, end) => { const long = tr.dir === "bull", risk = Math.abs(tr.entry - tr.stop) / tr.entry * 100, g = (long ? x / tr.entry - 1 : 1 - x / tr.entry) * 100, net = g - COST; return { ...tr, end, net, r: net / risk }; };
function run(fires, pauseMs = 0) { // one at a time
  fires.sort((a, b) => a.t - b.t); const out = []; let free = 0;
  for (const f of fires) { if (f.t < free + pauseMs && free) continue; const r = resolve(f); if (!r) continue; out.push(r); free = r.end; }
  return out;
}
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN), f2 = (v) => (isNaN(v) ? "n/a" : (v >= 0 ? "+" : "") + v.toFixed(2));
function report(name, tr) {
  const n = tr.length; if (!n) { console.log(name, "no trades"); return; }
  const rs = tr.map((x) => x.r), sorted = rs.slice().sort((a, b) => b - a), cut = sorted.slice(Math.ceil(n * 0.05));
  const eras = [["20-21", 2020, 2021], ["22", 2022, 2022], ["23-24", 2023, 2024], ["25-26", 2025, 2026]].map(([l, a, b]) => { const e = tr.filter((x) => { const y = new Date(x.t).getUTCFullYear(); return y >= a && y <= b; }); return `${l}: ${e.length}t ${f2(avg(e.map((x) => x.r)))}R`; });
  const L0 = Date.UTC(2025, 10, 7), lock = tr.filter((x) => x.t >= L0);
  const half = n >> 1;
  console.log(`${name}: ${n} trades, win ${(rs.filter((v) => v > 0).length / n * 100).toFixed(0)}%, avg ${f2(avg(rs))}R (${f2(avg(tr.map((x) => x.net)))}% net), minus best 5% ${f2(avg(cut))}R, halves ${f2(avg(rs.slice(0, half)))}/${f2(avg(rs.slice(half)))}, locked exam ${lock.length}t ${f2(avg(lock.map((x) => x.r)))}R | ${eras.join(" | ")}`);
}
const SET = process.env.SET ? JSON.parse(process.env.SET) : {}; Object.assign(F.P, SET); // variants: SET='{"WASH_R_TARGET":3}'
const days = d1.map((d) => ({ time: Math.floor(d.time / 864e5) * 864e5, close: d.close }));
const bars = h1, atr = T.atrSeries(bars);
if (which === "all" || which === "wash") {
  const fires = []; const kk = k15;
  for (let i = 0; i < bars.length; i++) {
    const t = F.washoutTrigger(bars, atr, days, i); if (!t) continue;
    const end = bars[i].time + F.HOUR, k = F.washoutConfirm(kk, end, end + F.WASH_WAIT_MS); if (k == null) continue;
    let low = t.low; for (let j = k; j >= 0 && kk[j].time >= end; j--) low = Math.min(low, kk[j].low);
    const p = F.washoutPlan(kk[k].close, low, t.atr); if (!p) continue;
    fires.push({ t: kk[k].time + F.M15, dir: "bull", maxMs: F.WASH_MAX_HOLD_MS, ...p });
  }
  report("Washout Rider", run(fires, F.WASH_PAUSE_MS));
}
if (which === "all" || which === "slide") {
  const fires = [];
  for (let i = 0; i < bars.length; i++) {
    const t = F.slideTrigger(bars, atr, days, i); if (!t) continue;
    const nextOpen = bars[i].time + F.HOUR, nb = bars[i + 1]; if (!nb || nb.time !== nextOpen) continue;
    fires.push({ t: nextOpen, dir: "bear", maxMs: F.SLIDE_MAX_HOLD_MS, ...F.slidePlan(nb.open, t.atr) });
  }
  report("Slide Rider", run(fires, F.SLIDE_PAUSE_BARS * F.HOUR));
}
if (which === "all" || which === "hush") {
  for (const tf of ["1h", "30m"]) {
    const base = tf === "1h" ? 3600e3 : 1800e3, B = T.splitBars(c5, base / 1000, 300, NOW).done.map((b) => ({ ...b, volumeto: undefined }));
    const fires = []; let step = 0;
    for (let i = 300; i < B.length; i++) {
      const end = B[i].time + base, view = B.slice(Math.max(0, i - 319), i + 1);
      const hours = h1.filter((b) => b.time + F.HOUR <= end).slice(-120);
      const r = C.calmFires(tf, view, hours, end + 1, 1e9, "bear").filter((x) => x.barTime === B[i].time);
      for (const x of r) fires.push({ t: end, dir: "bear", maxMs: 30 * 864e5, entry: x.entry, stop: x.stop, target: x.target });
    }
    report("Hush Rider " + tf, run(fires));
  }
}

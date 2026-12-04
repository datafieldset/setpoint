// scripts/replay-flow-regime.mjs (study 23, Dec 3): Flow Rider split by regime (under/over the 200-week) and RSI side, and four policies.
// F=<BTC_15m_tb.json> DAYS=/tmp/days.json node scripts/replay-flow-regime.mjs
import fs from "fs";
const F = await import("../lib/flow.js"); const K = await import("../lib/crash.js");
const B = JSON.parse(fs.readFileSync(process.env.F)), N = B.length, COST = 0.2, days = JSON.parse(fs.readFileSync(process.env.DAYS || "/tmp/days.json"));
const dm = new Map(); for (const b of B) dm.set(Math.floor(b.time / 864e5) * 864e5, b.close); const d50 = [...dm.entries()].sort((a, b) => a[0] - b[0]).map(([time, close]) => ({ time, close }));
const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length, f = (v) => (v >= 0 ? "+" : "") + v.toFixed(2);
const series = F.flowSeries(B), rsi = F.rsiSeries(B);
const trig = []; // every trigger with the flow and 50-day gates, no RSI test
for (let i = F.FLOW_BASE_BARS + F.FLOW_WINDOW_BARS; i < N - 2; i++) {
  const z = F.flowZ(series, B, i); if (z == null || z > F.FLOW_Z) continue;
  const a = F.avg50At(d50, B[i].time); if (a == null || !(B[i].close < a)) continue;
  const w = K.avg200wAt(days, B[i].time); trig.push({ i, rsiUp: rsi[i] > F.FLOW_RSI_MIN, under200w: w == null ? null : B[i].close < w });
}
function trade(i) {
  const E = B[i + 1].open, p = F.flowPlan(E), dl = B[i + 1].time + F.FLOW_MAX_HOLD_MS; let px = null, end = i + 1;
  for (let j = i + 1; j < N; j++) { end = j; if (B[j].time >= dl) { px = B[j].open; break; } if (B[j].high >= p.stop) { px = p.stop; break; } if (B[j].low <= p.target) { px = p.target; break; } }
  return px == null ? null : { r: (E - px) / E * 100 - COST, t: B[i + 1].time, end };
}
const eras = [["2017-19", 2017, 2019], ["2020-21", 2020, 2021], ["2022", 2022, 2022], ["2023-24", 2023, 2024], ["2025-26", 2025, 2026]];
const sum = (name, T) => {
  if (!T.length) return console.log(`${name}: no trades`);
  const e = eras.map(([nm, a, b]) => { const x = T.filter((q) => { const y = new Date(q.t).getUTCFullYear(); return y >= a && y <= b; }); return x.length >= 8 ? `${nm} ${f(avg(x.map((q) => q.r)))}(${x.length})` : null; }).filter(Boolean).join(" ");
  console.log(`${name}: n=${T.length} win ${(100 * T.filter((q) => q.r > 0).length / T.length).toFixed(0)}% avg ${f(avg(T.map((q) => q.r)))}% | eras: ${e}`);
};
const run = (name, keep) => { const out = []; let free = 0; for (const t of trig) { if (t.i < free || !keep(t)) continue; const r = trade(t.i); if (!r) break; out.push(r); free = r.end + 1; } sum(name, out); return out; };
console.log("--- buckets (each trigger traded alone, overlaps allowed only to show the raw edge) ---");
for (const [nm, k] of [["under 200w, RSI above 50", (t) => t.under200w === true && t.rsiUp], ["under 200w, RSI 50 or below", (t) => t.under200w === true && !t.rsiUp], ["not under 200w, RSI above 50", (t) => t.under200w === false && t.rsiUp], ["not under 200w, RSI 50 or below", (t) => t.under200w === false && !t.rsiUp], ["200w unknown (before May 2019), RSI above 50", (t) => t.under200w === null && t.rsiUp], ["200w unknown, RSI 50 or below", (t) => t.under200w === null && !t.rsiUp]]) {
  const T = trig.filter(k).map((t) => trade(t.i)).filter(Boolean); sum(nm, T);
}
console.log("--- policies (one trade at a time) ---");
run("P0 current: RSI above 50 everywhere", (t) => t.rsiUp);
run("P1 no RSI anywhere", () => true);
run("P2 RSI above 50 unless under the 200-week", (t) => t.under200w === true || t.rsiUp);
run("P3 current rule, never short under the 200-week", (t) => t.under200w !== true && t.rsiUp);

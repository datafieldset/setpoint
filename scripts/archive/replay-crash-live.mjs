// scripts/replay-crash-live.mjs (v26.8): runs lib/crash.js's own event rules over the whole hourly history and trades each plan the way the study did
// (buy at the open of the plan hour, stop 10%, target 20%, 7 day cap, 0.20% cost, one trade at a time). Needs /tmp/h1.json and /tmp/days.json
// (dumped from the study's data: hourly bars and Coinbase daily closes). Expect about 24 trades, 58% win, +3.7% average (memory/overhaul-plan.md Dec 3).
import fs from "fs";
import { crashEvents, avg200wAt, CRASH_WAIT_BARS, CRASH_BAR_MS, CRASH_STOP_PCT, CRASH_TARGET_PCT } from "../../lib/crash.js";
const h1 = JSON.parse(fs.readFileSync("/tmp/h1.json")).h1, days = JSON.parse(fs.readFileSync("/tmp/days.json"));
const COST = 0.2, CAP = 168, out = []; let free = -1;
const ev = crashEvents(h1.filter((b, i) => i < h1.length));
for (const e of ev) {
  const avg = avg200wAt(days, h1[e.i].time); if (avg == null || !(h1[e.i].close < avg)) continue;
  const j = e.i + CRASH_WAIT_BARS; if (j >= h1.length || j < free) continue;
  const en = h1[j].open, stop = en * (1 - CRASH_STOP_PCT / 100), tgt = en * (1 + CRASH_TARGET_PCT / 100), last = Math.min(h1.length - 1, j + CAP - 1);
  let r = null, k = last;
  for (let q = j; q <= last; q++) { if (h1[q].low <= stop) { r = -CRASH_STOP_PCT - COST; k = q; break; } if (h1[q].high >= tgt) { r = CRASH_TARGET_PCT - COST; k = q; break; } }
  if (r == null) r = (h1[last].close / en - 1) * 100 - COST;
  free = k + 1; out.push({ t: new Date(h1[j].time).toISOString().slice(0, 10), r });
}
const rs = out.map((x) => x.r).sort((a, b) => a - b), n = rs.length, avg = rs.reduce((s, v) => s + v, 0) / n;
console.log(`${n} trades, ${(100 * rs.filter((v) => v > 0).length / n).toFixed(0)}% win, avg ${avg.toFixed(2)}%, median ${((rs[Math.floor((n - 1) / 2)] + rs[Math.floor(n / 2)]) / 2).toFixed(2)}%, worst ${rs[0].toFixed(1)}%, best ${rs[n - 1].toFixed(1)}%`);
console.log(out.map((x) => `${x.t} ${x.r.toFixed(1)}`).join(" | "));

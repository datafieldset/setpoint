// scripts/lab-replay.mjs
// REFERENCE ONLY (Na, Dec 13: backtests decide nothing). Replays every Lab candidate over old Bitcoin data with the same code and the same
// window the live run sees (last 300 one hour bars, or 75 four hour bars), so we can see how often each one fires and roughly how it behaves.
// Usage: node scripts/lab-replay.mjs /path/to/BTC_5m.json
import fs from "fs";
import { STRATEGIES } from "../lib/lab/strategies.js";
import { openTrade, resolveTrade, judge } from "../lib/lab/engine.js";

const file = process.argv[2];
if (!file) { console.error("usage: node scripts/lab-replay.mjs BTC_5m.json"); process.exit(1); }
const raw = JSON.parse(fs.readFileSync(file, "utf8"));
const bars5 = raw.map((k) => (Array.isArray(k) ? { time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volumeto: +k[5] } : k));

function agg(bars, ms) {
  const out = []; let cur = null;
  for (const b of bars) {
    const t = Math.floor(b.time / ms) * ms;
    if (!cur || cur.time !== t) { if (cur) out.push(cur); cur = { time: t, open: b.open, high: b.high, low: b.low, close: b.close, volumeto: b.volumeto }; }
    else { cur.high = Math.max(cur.high, b.high); cur.low = Math.min(cur.low, b.low); cur.close = b.close; cur.volumeto += b.volumeto; }
  }
  if (cur) out.push(cur);
  return out;
}
const h1 = agg(bars5, 3600e3), h4 = agg(h1, 4 * 3600e3);
const SPLIT = Date.UTC(2024, 0, 1);
const set = { "1h": { bars: h1, win: 300 }, "4h": { bars: h4, win: 75 } };

console.log("strategy".padEnd(20), "period".padEnd(6), "trades".padStart(6), "win%".padStart(6), "avgR".padStart(7), " per month");
for (const s of STRATEGIES) {
  const { bars, win } = set[s.tf];
  const trades = [];
  for (let i = win; i < bars.length - 1; i++) {
    const window = bars.slice(i - win + 1, i + 1);
    const t = openTrade(s, window);
    if (!t) continue;
    const res = resolveTrade(t, bars.slice(i + 1, i + 1 + t.maxBars));
    if (res) trades.push({ ...t, ...res });
    i += 1; // one trade at a time per candidate is close enough for a reference
  }
  for (const [label, part] of [["train", trades.filter((t) => t.barTime < SPLIT)], ["hold", trades.filter((t) => t.barTime >= SPLIT)]]) {
    const j = judge(part);
    const months = label === "train" ? 48 : 36;
    console.log(s.id.padEnd(20), label.padEnd(6), String(j.finished).padStart(6), (j.winRate * 100).toFixed(0).padStart(5) + "%", j.avgR.toFixed(2).padStart(7), " ", (j.finished / months).toFixed(1));
  }
}

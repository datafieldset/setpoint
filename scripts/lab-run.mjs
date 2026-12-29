// scripts/lab-run.mjs
// The Lab's hourly job (run by .github/workflows/lab.yml). Usage: node scripts/lab-run.mjs <folder holding trades.json>
// Reads the saved trades, fetches fresh Bitcoin candles from Coinbase, runs one pass, writes trades.json and scoreboard.md back.
// A feed hiccup is not a failure: the run is skipped and the next hour tries again.
import fs from "fs";
import path from "path";
import { fetchCandles } from "../lib/marketContext.js";
import { labPass, emptyData, migrate } from "../lib/lab/pass.js";
import { STRATEGIES } from "../lib/lab/strategies.js";
import { scoreboard } from "../lib/lab/scoreboard.js";

const dir = process.argv[2];
if (!dir) { console.error("usage: node scripts/lab-run.mjs <data folder>"); process.exit(2); }
const file = path.join(dir, "trades.json");
const data = migrate(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : emptyData(), STRATEGIES.map((x) => x.id));

// The Lab went live Dec 24 2026 at 20:00 UTC. A file that has no bar watermark yet catches up from that moment.
if (!data.lastBar && !data.startedAt) data.startedAt = Date.UTC(2026, 11, 24, 20, 0);

let candles;
try {
  candles = { "1h": await fetchCandles("BTC", "1h"), "4h": await fetchCandles("BTC", "4h") };
} catch (e) {
  console.log("feed problem, skipping this hour:", e.message);
  fs.writeFileSync(path.join(dir, "scoreboard.md"), scoreboard(data, "last attempt hit a feed problem: " + e.message));
  process.exit(0);
}

const { data: next, out } = labPass(data, candles, Date.now());
fs.writeFileSync(file, JSON.stringify(next, null, 1) + "\n");
fs.writeFileSync(path.join(dir, "scoreboard.md"), scoreboard(next));
console.log(JSON.stringify(out));

// scripts/weekly-receipt.mjs (v27.2, Dec 4, Na: "build the weekly receipt and tracker")
//
// Read-only. Run from the repo root: node scripts/weekly-receipt.mjs
//   1. Weekly receipt: for every live signal, what fired and finished in the last 7 days, what is open now, the live record so far, and a plain call.
//      Written to memory/receipts/<date>.md and printed.
//   2. Crash-setup tracker: every 5% one-day drop in the last ~20 days (the crash buy setup, with or without the 200-week gate), whether
//      Crash Rider took it, and what happened. New rows are appended to memory/watch-tracker.md (deduped by the drop bar's time).
// The call rule (written down so it is not a mood): under 15 live trades = "Too early"; from 15 on, average R above +0.10 = "Keep",
// between -0.10 and +0.10 = "Watch", below -0.10 = "Fix or drop (look at it)". R is the amount risked on one trade; +1R = a win as big as the risk.
// Only reads the public site and the Binance market-data mirror. Nothing is written to the database.
import fs from "fs";
import { ALL_SIGNALS, isSignalVisible } from "../lib/signals.js";
import { brandName } from "../lib/brand.js";
import { CRASH_LABEL, CRASH_FIRE_WINDOW_MS, CRASH_WAIT_BARS, CRASH_BAR_MS, crashEvents, avg200wAt } from "../lib/crash.js";
import { getCrashData } from "../lib/crashFeed.js";

const CRASH_RETIRED_AT = Date.UTC(2026, 11, 5); // Crash Buy was retired Dec 4 (v27.3); the setup is still logged here as a watch list
const CRASH_LIVE_FROM = Date.UTC(2026, 11, 3); // Crash Rider shipped in v26.8 on Dec 3; drops before its first buy time were never tradable by it
const BASE = process.env.SETPOINT_URL || "https://setpointalerts.com", KEY = process.env.SETPOINT_KEY || "verified2026";
const UA = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36" }; // the site's bot check blocks bare requests
const NOW = Date.now(), WEEK = 7 * 864e5, MIN_LIVE = 15;
const get = async (path) => { const r = await fetch(`${BASE}/api/${path}`, { headers: UA, cache: "no-store" }); if (!r.ok) throw new Error(`${path} ${r.status}`); return r.json(); };

const resolved = []; let before = null;
for (let p = 0; p < 50; p++) {
  const j = await get(`resolved-positions?key=${KEY}&coin=BTC&limit=2000${before ? `&before=${before}` : ""}`);
  if (!j.resolved?.length) break;
  resolved.push(...j.resolved); before = Math.min(...j.resolved.map((x) => x.resolvedAt));
  if (j.resolved.length < 2000) break;
}
const open = (await get(`open-positions?key=${KEY}&coins=BTC`)).positions || [];
const feed = await getCrashData(fetch, NOW).catch(() => null);
const price = feed ? feed.h1[feed.h1.length - 1].close : null;

const live = ALL_SIGNALS.filter((s) => isSignalVisible(s.name));
const day = (t) => new Date(t).toISOString().slice(0, 10), f1 = (v) => (v >= 0 ? "+" : "") + v.toFixed(2);
const lines = [`# Weekly receipt, ${day(NOW)}`, "", `Window: ${day(NOW - WEEK)} to ${day(NOW)} (UTC). R = the amount risked on one trade. Call rule: under ${MIN_LIVE} live trades = too early; then average R above +0.10 keep, -0.10 to +0.10 watch, below -0.10 fix or drop.`, ""];
for (const s of live) {
  const mine = resolved.filter((t) => t.label === s.name && !t.shadow), wk = mine.filter((t) => t.resolvedAt >= NOW - WEEK), op = open.filter((o) => o.label === s.name);
  const w = wk.filter((t) => t.r > 0).length, n = mine.length, wins = mine.filter((t) => t.r > 0).length, avgR = n ? mine.reduce((a, t) => a + t.r, 0) / n : 0;
  const call = n < MIN_LIVE ? `Too early (${n} of ${MIN_LIVE} live trades)` : avgR > 0.1 ? "Keep" : avgR >= -0.1 ? "Watch" : "Fix or drop (look at it)";
  lines.push(`## ${brandName(s.name)} (${s.name})`);
  lines.push(`- This week: ${wk.length} finished (${w} won, ${wk.length - w} lost${wk.length ? `, ${f1(wk.reduce((a, t) => a + t.r, 0) / wk.length)}R average` : ""}), ${op.length} open now.`);
  for (const o of op) lines.push(`  - Open since ${new Date(o.firedAt).toISOString().slice(0, 16).replace("T", " ")} UTC: ${o.dir === "bear" ? "short" : "buy"} at $${o.entry.toFixed(0)}, stop $${o.stop.toFixed(0)}, target $${o.target.toFixed(0)}${price ? `, price now $${price.toFixed(0)} (${f1(((o.dir === "bear" ? o.entry / price : price / o.entry) - 1) * 100)}%)` : ""}.`);
  lines.push(`- Live record so far: ${n} finished, ${n ? Math.round((wins / n) * 100) : 0}% won, ${f1(avgR)}R average.`);
  lines.push(`- Call: **${call}**`, "");
}

// Crash-setup tracker (watch list only since Dec 4)
const trk = ["", "## Crash setups this window", ""];
const rows = [];
if (feed) {
  const done = feed.h1.filter((b) => b.time + CRASH_BAR_MS <= NOW);
  const mineCrash = [...resolved, ...open].filter((t) => t.label === CRASH_LABEL);
  for (const e of crashEvents(done)) {
    const bar = done[e.i], a = avg200wAt(feed.days, bar.time), plan = bar.time + CRASH_WAIT_BARS * CRASH_BAR_MS;
    if (bar.time < NOW - 20 * 864e5) continue;
    const gate = a == null ? "200-week unknown" : bar.close < a ? "under the 200-week" : "above the 200-week (not taken by design)";
    const took = mineCrash.find((t) => t.firedAt >= plan && t.firedAt <= plan + CRASH_FIRE_WINDOW_MS + 6 * 3600e3);
    const status = plan < CRASH_LIVE_FROM ? "before Crash Rider existed" : plan >= CRASH_RETIRED_AT ? "watch only (Crash Buy retired Dec 4)" : took ? (took.resolvedAt ? `taken, finished ${f1(took.r)}R` : "taken, still open") : plan > NOW ? "waiting for its buy time" : a != null && bar.close < a ? "NOT taken (check the feed and the scheduler)" : "not taken, above the 200-week";
    rows.push({ bar: bar.time, text: `| ${new Date(bar.time).toISOString().slice(0, 16).replace("T", " ")} | ${f1(e.chg)}% | ${gate} | ${new Date(plan).toISOString().slice(0, 16).replace("T", " ")} | ${status} |` });
  }
  trk.push("| Drop bar (UTC) | 24h change | Where price was | Buy time | What happened |", "|---|---|---|---|---|", ...(rows.length ? rows.map((r) => r.text) : ["| none | | | | |"]));
} else trk.push("The Binance market-data mirror could not be reached, so the tracker was not updated this run.");
lines.push(...trk);
const out = lines.join("\n") + "\n";
fs.mkdirSync("memory/receipts", { recursive: true });
fs.writeFileSync(`memory/receipts/${day(NOW)}.md`, out);

// Running tracker: one row per drop bar, updated in place (status changes as the trade plays out).
const TF = "memory/watch-tracker.md", head = "# Crash setup tracker\n\nEvery 5% one-day drop in Bitcoin (the Crash Buy setup), with or without the 200-week gate, and what Crash Rider did with it. Written by scripts/weekly-receipt.mjs; rows are updated in place by drop time.\n\n| Drop bar (UTC) | 24h change | Where price was | Buy time | What happened |\n|---|---|---|---|---|\n";
const old = fs.existsSync(TF) ? fs.readFileSync(TF, "utf8").split("\n").filter((l) => /^\| \d{4}-/.test(l)) : [];
const map = new Map(old.map((l) => [l.split("|")[1].trim(), l]));
for (const r of rows) map.set(new Date(r.bar).toISOString().slice(0, 16).replace("T", " "), r.text);
if (feed) fs.writeFileSync(TF, head + [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, l]) => l).join("\n") + "\n");
console.log(out);

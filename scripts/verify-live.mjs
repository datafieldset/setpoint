// scripts/verify-live.mjs
//
// After a push: wait for the deploy to match the pushed commit, then check
// the live site. Run: node scripts/verify-live.mjs [commitSha] (default HEAD)
// Exits 1 on failure. See memory/review/README.md.
import { execSync } from "child_process";
import { meterMovesFrom, meterHeadline, checkMeter, meterFreshLine } from "../lib/meter.js";

const BASE = process.env.SETPOINT_URL || "https://setpointalerts.com";
const sha = process.argv[2] || execSync("git rev-parse HEAD").toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];

async function getJson(path) {
  const r = await fetch(BASE + path, { cache: "no-store" });
  return { status: r.status, body: await r.json().catch(() => null) };
}

// 1. deploy matches
let deployed = null;
for (let i = 0; i < 30; i++) {
  try { deployed = (await getJson("/api/version")).body?.id; } catch { /* retry */ }
  if (deployed === sha) break;
  await sleep(10000);
}
if (deployed !== sha) bad.push(`deploy not live yet: site is on ${String(deployed).slice(0, 7)}, expected ${sha.slice(0, 7)}`);

// 2. homepage (signed out it sends people to /watch), watch page, sign in page
for (const p of ["/", "/watch", "/?signin=1"]) {
  try { const r = await fetch(BASE + p); if (r.status !== 200) bad.push(`${p} returned ${r.status}`); } catch (e) { bad.push(`${p} unreachable: ${e.message}`); }
}

// 3. the Meter's data route answers with candles, the 200 day lines and the mood
try {
  const { status, body } = await getJson("/api/market?symbols=BTC&tf=5m");
  const cs = (body?.coins || []).find((c) => c.sym === "BTC")?.candles || [];
  if (status !== 200 || !body) bad.push(`/api/market status ${status}`);
  else {
    if (cs.length < 60) bad.push(`/api/market returned only ${cs.length} five minute candles`);
    if (!body.weekly200) bad.push("/api/market has no weekly200 (the Price vs averages card needs it)");
  }
} catch (e) { bad.push(`/api/market unreachable: ${e.message}`); }

// 3b. the Lab: its run route refuses strangers, its admin page loads, its scoreboard refuses non-admins
try {
  const r = await fetch(BASE + "/api/lab/run", { method: "POST" });
  if (r.status !== 403) bad.push(`/api/lab/run without the secret should be 403, got ${r.status}`);
  const sb = await fetch(BASE + "/api/lab/scoreboard");
  if (sb.status !== 403) bad.push(`/api/lab/scoreboard signed out should be 403, got ${sb.status}`);
  const pg = await fetch(BASE + "/lab");
  if (pg.status !== 200) bad.push(`/lab page returned ${pg.status}`);
} catch (e) { bad.push(`lab checks failed: ${e.message}`); }

// 4. the old signal routes are gone for good
for (const p of ["/api/public-stats", "/api/open-positions", "/api/ready-state"]) {
  try { const r = await fetch(BASE + p); if (r.status !== 404) bad.push(`${p} should be gone but returned ${r.status}`); } catch (e) { bad.push(`${p} check failed: ${e.message}`); }
}

// 5. the Market Meter sentence must agree with the real candles the page uses (added Nov 6 after "flat this week" with the week at -1.7%)
let meterNote = "meter not checked";
try {
  const { body } = await getJson("/api/market?symbols=BTC&tf=1h");
  const cs = (body?.coins || []).find((c) => c.sym === "BTC")?.candles || [];
  const mv = meterMovesFrom(cs);
  if (!mv) bad.push("meter: not enough 1 hour candles from /api/market");
  else {
    for (const stage of ["sideways-ranging", "bullish-trending", "bearish-trending"]) {
      const m = { stage, phase: "building", level: 3, label: stage === "bullish-trending" ? "Real uptrend, room left to run" : stage === "bearish-trending" ? "Real downtrend, room left to fall" : "No real direction yet" };
      for (const e of checkMeter(m, { ...mv, vs50: -7 })) bad.push("meter: " + e);
    }
    // freshness (v22.7): decide independently from the raw candles whether a flush happened in the last 6 hours, then compare with the meter
    const n = cs.length; let expect = false;
    for (let j = n - 1; j >= n - 7 && j >= 50; j--) { const b = cs[j]; if ((b.open - b.low) / b.open >= 0.025 && b.low < Math.min(...cs.slice(j - 48, j).map((x) => x.low))) { expect = true; break; } }
    if (expect !== !!mv.fresh) bad.push(`meter freshness: raw candles say flush=${expect}, meter says ${!!mv.fresh}`);
    meterNote = `meter fresh line: ${meterFreshLine(mv) || "(none, no flush in the last 6 hours)"} | meter reads: ${meterHeadline({ stage: "sideways-ranging", phase: "building", level: 1 }, { ...mv, vs50: -7 })}`;
  }
} catch (e) { bad.push(`meter check failed: ${e.message}`); }

if (bad.length) { console.error("LIVE CHECK FAILED\n" + bad.map((b) => " - " + b).join("\n")); process.exit(1); }
console.log(`live ok: deploy ${sha.slice(0, 7)} serving, homepage + watch up, meter data healthy, signal routes gone.\n${meterNote}`);

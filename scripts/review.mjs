// scripts/review.mjs
//
// Pre-reply check ("prove your work", see memory/review/README.md).
// Run from the repo root: node scripts/review.mjs
// Exits 1 if anything is wrong. Checks:
//   1. every .js/.jsx under app/, lib/, scripts/ parses
//   2. every named import from a relative file really exists there
//   3. the Market Meter sentence agrees with its numbers (lib/meter.js), the share image (lib/meterCard.js)
//   4. the version on the site matches memory/version-history.md
import fs from "fs";
import path from "path";
import os from "os";
import { execSync } from "child_process";
import { createRequire } from "module";

const root = process.cwd();
const problems = [];
const fail = (f, m) => problems.push(`${path.relative(root, f)}: ${m}`);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", ".git", "out"].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    e.isDirectory() ? walk(p, out) : /\.(m?js|jsx)$/.test(e.name) && out.push(p);
  }
  return out;
}

function loadBabel() {
  const tmp = path.join(os.tmpdir(), "setpoint-review-babel");
  const req = createRequire(path.join(tmp, "x.js"));
  try { return req("@babel/parser"); } catch { /* install below */ }
  fs.mkdirSync(tmp, { recursive: true });
  fs.writeFileSync(path.join(tmp, "package.json"), "{}");
  execSync("npm i @babel/parser --silent --no-audit --no-fund", { cwd: tmp, stdio: "ignore" });
  return req("@babel/parser");
}

const files = ["app", "lib", "scripts"].filter((d) => fs.existsSync(path.join(root, d))).flatMap((d) => walk(path.join(root, d)));
const babel = loadBabel();
const src = new Map();
for (const f of files) {
  const text = fs.readFileSync(f, "utf8");
  src.set(f, text);
  try { babel.parse(text, { sourceType: "module", plugins: ["jsx"] }); } catch (e) { fail(f, `does not parse: ${e.message}`); }
}

// exports of a file
const exportsOf = new Map();
function exportsFor(f) {
  if (exportsOf.has(f)) return exportsOf.get(f);
  const t = src.get(f) || "";
  const names = new Set();
  for (const m of t.matchAll(/export\s+(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of t.matchAll(/export\s*\{([^}]*)\}/g)) for (const part of m[1].split(",")) { const n = part.trim().split(/\s+as\s+/).pop(); if (n) names.add(n); }
  if (/export\s+default/.test(t)) names.add("default");
  exportsOf.set(f, names);
  return names;
}
function resolveRel(from, spec) {
  const base = path.resolve(path.dirname(from), spec);
  for (const c of [base, base + ".js", base + ".jsx", path.join(base, "index.js")]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  return null;
}
for (const [f, t] of src) {
  for (const m of t.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](\.[^"']+)["']/g)) {
    const target = resolveRel(f, m[2]);
    if (!target) { fail(f, `imports from missing file ${m[2]}`); continue; }
    if (!src.has(target)) continue; // not a JS file we track
    const have = exportsFor(target);
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/)[0].trim();
      if (name && !have.has(name)) fail(f, `imports "${name}" but ${path.relative(root, target)} does not export it`);
    }
  }
}

// The Market Meter sentence must agree with the numbers next to it (lib/meter.js, added Nov 6).
{
  const { checkMeter } = await import(new URL("../lib/meter.js", import.meta.url));
  const LAB = { "sideways-ranging": "No real direction yet", "bullish-trending": "Real uptrend, room left to run", "bearish-trending": "Real downtrend, room left to fall", "high-volatility": "Sharp swings", "low-volatility": "Quiet" };
  let bad = 0, n = 0;
  for (const stage of Object.keys(LAB)) for (const w1 of [-12, -5, -2, -1.7, -0.6, -0.5, -0.4, 0, 0.5, 1.7, 8]) for (const h24 of [-6, -1.4, -0.2, 0.3, 1.5, 4]) for (const vs50 of [-12, -7.4, -0.5, 0.5, 6]) for (const dd7 of [0, -4.9, -5, -9]) {
    n++;
    for (const e of checkMeter({ stage, phase: "building", level: 3, label: LAB[stage] }, { h1: 0.1, h24, w1, vs50, dd7, hiDay: "Wednesday", hiAgo: 3, hi7: 81100 })) { if (bad++ < 5) problems.push("meter: " + e); }
  }
  if (bad > 5) problems.push(`meter: ${bad} disagreements between headline and numbers in ${n} cases`);
  // v25.6: the headline names the long-term line price is closest to (Na, Nov 23). Expected phrases are written out, not read from the module.
  const { meterHeadline: mh } = await import(new URL("../lib/meter.js", import.meta.url));
  const { pickFocus: pf } = await import(new URL("../lib/lineFocus.js", import.meta.url));
  const mm = { stage: "bearish-trending", phase: "building", level: 3, label: LAB["bearish-trending"] };
  const base = { h1: -1.1, h24: -0.3, w1: -6, dd7: -1, hiDay: "Monday", hiAgo: 1, hi7: 61900, px: 61138, hi24: 61867, lo24: 60166 };
  const L = { d50: 76157.59, d200: 72230.14, w200: 68548.4 };
  const cases = [
    [61138, L, "10.8% under its weekly 200 ($68,548)"],
    [70000, L, "2.1% over its weekly 200 ($68,548)"],
    [72300, L, "testing its 200-day ($72,230)"],
    [80000, L, "5% over its 50-day ($76,158)"],
  ];
  for (const [px, lines, want] of cases) {
    const mv = { ...base, px, hi24: px * 1.01, lo24: px * 0.99, vs50: (px / lines.d50 - 1) * 100, focus: pf(px, lines) };
    const h = mh(mm, mv);
    if (!h.includes(want)) problems.push(`meter focus: wanted "${want}" in: ${h}`);
    for (const e of checkMeter(mm, mv)) problems.push("meter focus: " + e);
  }
  // the two spike-and-drop forms must name the line too (reviewer found the two sentence form skipped it)
  const spikeA = { ...base, dd7: -8, hi7: 66500, hiAt: 1, hiAgo: 1, hiDay: "Monday", lo7: 60900, loAt: 2, loAgo: 0, loDay: "Tuesday", runStart: 62000, vs50: -19.7, focus: pf(61138, L) };
  const spikeB = { ...spikeA, lo7: 0, loAt: 0 };
  for (const [nm, mv] of [["spike two sentences", spikeA], ["spike one sentence", spikeB]]) {
    const h = mh(mm, mv);
    if (!h.includes("10.8% under its weekly 200 ($68,548)")) problems.push(`meter focus: ${nm} must name the line: ${h}`);
    for (const e of checkMeter(mm, mv)) problems.push(`meter focus (${nm}): ` + e);
  }
  const noFocus = mh(mm, { ...base, vs50: -19.7 });
  if (!noFocus.includes("still below its 50-day")) problems.push("meter focus: without a focus line the old 50-day wording must stay: " + noFocus);
}

// Freshness (v22.7): the meter must name a flush that just happened, and stay silent when there was none. Independent of lib/meter.js:
// the flush is built by hand here, and the expected sentence parts are written out, not read from the module's constants.
{
  const { meterMovesFrom, meterFreshLine, checkMeter } = await import(new URL("../lib/meter.js", import.meta.url));
  const flat = () => Array.from({ length: 200 }, (_, i) => ({ time: i * 3600e3, open: 75000, high: 75100, low: 74900, close: 75000 }));
  const withFlush = (ago, lowPx = 73000) => { const cs = flat(); const j = 199 - ago; cs[j] = { time: j * 3600e3, open: 75000, high: 75050, low: lowPx, close: 74000 }; for (let i = j + 1; i < 200; i++) cs[i] = { time: i * 3600e3, open: 74000, high: 74300, low: 73900, close: 74200 }; return cs; };
  for (const ago of [0, 1, 3, 6]) {
    const line = meterFreshLine(meterMovesFrom(withFlush(ago)));
    if (!line) problems.push(`meter freshness: a flush ${ago} hours ago is not named`);
    else if (!line.includes("$73,000") || !line.includes("48-hour low")) problems.push(`meter freshness: line misses the low or the 48-hour wording: ${line}`);
  }
  for (const ago of [7, 20]) if (meterFreshLine(meterMovesFrom(withFlush(ago)))) problems.push(`meter freshness: a flush ${ago} hours ago is still named`);
  if (meterFreshLine(meterMovesFrom(withFlush(1, 73900)))) problems.push("meter freshness: a 1.5% dip was called a flush");
  const old = withFlush(2); old[150].low = 72000; if (meterFreshLine(meterMovesFrom(old))) problems.push("meter freshness: a drop that did not break the 48-hour low was called new");
  const m = { stage: "bearish-trending", phase: "building", level: 3, label: "Real downtrend, room left to fall" };
  for (const e of checkMeter(m, { ...meterMovesFrom(withFlush(2)), vs50: -5 })) problems.push("meter freshness: " + e);
}

// Meter headline, spike-then-drop form (v22.9, Na's wording): hand-built hourly candles, numbers written out.
{
  const { meterMovesFrom, meterHeadline, checkMeter } = await import(new URL("../lib/meter.js", import.meta.url));
  const H = 3600e3, t0 = Date.parse("2026-11-01T00:00:00Z"); // 200 bars end Nov 9 07:00 UTC = Nov 8 evening in Honolulu
  const m = { stage: "sideways-ranging", phase: "building", level: 3, label: "x" };
  // path: flat 100,000 to bar 110, run to 110,000 at bar 130 (the high), fall to `lowPx` at bar `lowAt`, then drift to `endPx` by the last bar
  const series = (lowPx, lowAt, endPx) => {
    const px = [];
    for (let i = 0; i < 200; i++) {
      let v;
      if (i < 110) v = 100000; else if (i <= 130) v = 100000 + (i - 110) * 500; else if (i <= lowAt) v = 110000 + (lowPx - 110000) * ((i - 130) / (lowAt - 130)); else v = lowPx + (endPx - lowPx) * ((i - lowAt) / (199 - lowAt));
      px.push(v);
    }
    return px.map((v, i) => ({ time: t0 + i * H, open: v, close: v, high: v + (i === 130 ? 10 : 0), low: v - 0 }));
  };
  const run = (name, cs, want, mustNot = []) => {
    const mv = { ...meterMovesFrom(cs), vs50: -5 };
    const h = meterHeadline(m, mv);
    for (const w of want) if (!h.includes(w)) problems.push(`meter spike: ${name}: wanted "${w}" in: ${h}`);
    for (const w of mustNot) if (h.includes(w)) problems.push(`meter spike: ${name}: did not want "${w}" in: ${h}`);
    for (const e of checkMeter(m, mv)) problems.push(`meter spike: ${name}: ${e}`);
  };
  // low at bar 195 (today in Honolulu), price back up to 97 from 95 (+2.1%), under where the run started (100)
  run("gave it all back", series(95000, 195, 97000), ["spiked to $110,000 on", "gave it all back, down 11.8% from the peak", "Today it dropped to $95,000 and has since bounced 2.1% off the low"]);
  // price ends at 101, above where the run started: no "gave it all back"
  run("not all back", series(95000, 195, 101000), ["then fell 8.2%", "has since bounced 6.3% off the low"], ["gave it all back"]);
  // price still at the low
  run("near the low", series(95000, 195, 95100), ["is still sitting near the low"], ["bounced"]);
  // low two days earlier: weekday name
  run("older low", series(95000, 120 + 25, 97000), ["it dropped to $95,000"], ["Today it dropped"]);
  // low BEFORE the high: old wording stays
    const pre = []; for (let i = 0; i < 200; i++) { const v = i < 20 ? 100000 : i < 60 ? 90000 : i < 130 ? 90000 + (i - 60) * (20000 / 70) : 110000 - (i - 130) * (14000 / 69); pre.push({ time: t0 + i * H, open: v, close: v, high: v, low: v }); }
  run("low before high", pre, ["Bitcoin hit its high of"], ["dropped to"]);
  // v23.5: the same spike and drop, but the high is now 5 days old: no story, no weekday, no old price. The headline describes the week only.
  const old = series(95000, 195, 97000); for (let i = 200; i < 248; i++) old.push({ time: t0 + i * H, open: 97000, close: 97000, high: 97000, low: 97000 });
  run("old high", old, ["Bitcoin $97,000,"], ["spiked", "$110,000", "gave it all back", "dropped to", "hit its high of", "Bitcoin is"]);
  // exactly 3 days old still tells the story (the base series ends 3 days after its high)
  // v24.4 (Na's wording): a quiet or sideways short term is replaced by where price sits in the last 24 hours, with the price up front.
  // Week: 100,000 flat for 140 bars, then a down week to 94,000; the last 24 bars wander so we can set where price ends inside them.
  const day = (endPx, loPx, hiPx) => { const cs = []; for (let i = 0; i < 200; i++) { const v = i < 160 ? 100000 : 100000 - (i - 160) * 100; cs.push({ time: t0 + i * H, open: v, close: v, high: v, low: v }); }
    for (let i = 176; i < 200; i++) { const b = cs[i]; b.open = 96000; b.close = 96000; b.high = 96000; b.low = 96000; }
    cs[180] = { ...cs[180], high: hiPx, low: hiPx, open: hiPx, close: hiPx }; cs[190] = { ...cs[190], high: loPx, low: loPx, open: loPx, close: loPx }; cs[199] = { ...cs[199], open: endPx, close: endPx, high: endPx, low: endPx }; return cs; };
  const wk = (cs) => ({ ...meterMovesFrom(cs), vs50: -5 });
  const lowDay = day(94300, 94000, 98000), midDay = day(96000, 94000, 98000), topDay = day(97800, 94000, 98000), flatDay = day(96000, 95800, 96100);
  const rr = (name, cs, want, mustNot = []) => { const mv = wk(cs); const h = meterHeadline(m, mv); for (const w of want) if (!h.includes(w)) problems.push(`meter range: ${name}: wanted "${w}" in: ${h}`); for (const w of mustNot) if (h.includes(w)) problems.push(`meter range: ${name}: did not want "${w}" in: ${h}`); for (const e of checkMeter(m, mv)) problems.push(`meter range: ${name}: ${e}`); };
  rr("bottom", lowDay, ["Bitcoin $94,300, down", "still near the bottom of today's range, low $94,000."], ["short term", "moving sideways"]);
  rr("middle", midDay, ["Bitcoin $96,000, down", "in the middle of today's range."], ["short term", "near the bottom"]);
  rr("top", topDay, ["near the top of today's range, high $98,000."], ["still near the top", "short term"]); // a down week, so no "still"
  rr("tiny range", flatDay, ["short term it's moving sideways"], ["today's range"]);   // 0.3% range: no position, old wording
  for (const stage of ["bearish-trending", "high-volatility", "bullish-trending", "low-volatility"]) { // v24.5: every short-term read ends with the range line
    const mv = wk(lowDay); const st = { stage, phase: "building", level: 3, label: "x" }; const h = meterHeadline(st, mv);
    if (!h.endsWith("still near the bottom of today's range, low $94,000.") || h.includes("short term")) problems.push(`meter range: ${stage} should end with the range line: ` + h);
    for (const e of checkMeter(st, mv)) problems.push(`meter range: ${stage}: ${e}`);
  }
  { // an up week near the top says "still"; hand-set numbers
    const mv = { h1: 0, h24: 0.2, w1: 5, dd7: -0.5, hiDay: "Monday", hiAgo: 1, hi7: 100500, hiAt: 0, lo7: 95000, loAt: 0, loAgo: 6, loDay: "Friday", runStart: 95000, px: 100000, hi24: 100500, lo24: 98000, vs50: 3, fresh: null };
    const h = meterHeadline(m, mv);
    if (!h.includes("Bitcoin $100,000, up 5% this week and holding above its 50-day, still near the top of today's range, high $100,500.")) problems.push("meter range: up-week wording: " + h);
    for (const e of checkMeter(m, mv)) problems.push("meter range: up-week: " + e);
  }
}

// The Market Meter's share image (v24.7): lib/meterCard.js builds every word and number on it from the same code the meter reads.
{
  const { buildMeterCard } = await import(new URL("../lib/meterCard.js", import.meta.url));
  const H = 3600e3, t0 = Date.parse("2026-11-01T00:00:00Z");
  const fall = []; for (let i = 0; i < 200; i++) { const p = 100000 - i * 60; fall.push({ time: t0 + i * H, open: p, close: p, high: p + 20, low: p - 20 }); } // ends 88,060
  const weekly = { daily50: 95000, daily200: 90000, sma: 70000 };
  const c = buildMeterCard({ candles1h: fall, candles5m: null, weekly, fng: { value: 28, label: "Fear" }, now: Date.parse("2026-11-12T20:14:00Z") });
  const bad = (msg) => problems.push("share card: " + msg);
  if (!c) bad("returned nothing for good data");
  else {
    if (c.verdict !== "BEARISH" || c.bull) bad("price under the 50-day should read BEARISH");
    if (c.price !== "$88,060") bad("price should be $88,060, got " + c.price);
    if (!c.sentence.startsWith("Down ") || !c.sentence.includes("2.2% under its 200-day ($90,000)") || !c.sentence.endsWith("near the bottom of today's range, low $88,040.") || c.sentence.includes("$88,060,")) bad("sentence: " + c.sentence);
    if (c.ladder.map((r) => r.name).join("|") !== "50-day|200-day|Current price|200-week") bad("ladder order: " + c.ladder.map((r) => r.name).join("|"));
    if (c.ladder[0].note !== "+7.9% to break" || c.ladder[1].note !== "+2.2% to reach" || c.ladder[3].note !== "+25.8% above") bad("ladder notes: " + c.ladder.map((r) => r.note).join(" | "));
    if (c.range.note !== "Near the low" || c.range.low !== "$88,040" || !(c.range.at >= 0 && c.range.at <= 0.25)) bad("range: " + JSON.stringify(c.range));
    if (c.moves.map((x) => x.k).join("|") !== "1h|1 day|1 week" || c.moves.some((x) => x.up !== false)) bad("moves: " + JSON.stringify(c.moves));
    if (!c.goldenCross || c.fng?.value !== 28) bad("golden cross or Fear & Greed wrong");
    if (c.flip.pre !== "Below the 200-day (" || c.flip.hi !== "$90,000" || c.flip.tone !== "red" || c.ladder.filter((r) => r.hi).map((r) => r.name).join() !== "200-day") bad("highlight should be the closest line (200-day, 2.2% under, red): " + JSON.stringify(c.flip));
    if (c.stamp !== "Nov 12, 10:14 AM HST") bad("time stamp (Honolulu): " + c.stamp);
    if (/Rider|Trend|Bounce|alert/i.test(JSON.stringify(c).replace(/Alerts?\b/g, "").replace(/Bitcoin trend/gi, ""))) bad("the card must not name our signals");
  }
  const up = fall.map((b, i) => { const p = 80000 + i * 60; return { ...b, open: p, close: p, high: p + 20, low: p - 20 }; }); // ends 91,940, above the 50-day
  const u = buildMeterCard({ candles1h: up, candles5m: null, weekly: { daily50: 90000, daily200: 85000, sma: 70000 }, fng: null, now: Date.now() });
  if (!u || u.verdict !== "BULLISH" || !u.flip.pre.startsWith("Above the 50-day (") || u.fng !== null) bad("price over the 50-day should read BULLISH with the stay-above line and no Fear & Greed when missing");
  // v24.8: the highlighted line follows the closest line, however far (v24.9) and its colour says danger or opportunity.
  const hl = (w) => { const r = buildMeterCard({ candles1h: fall, candles5m: null, weekly: w, fng: null }); const h = r && r.ladder.find((x) => x.hi); return r && h ? { line: h.name, tone: h.tone, flip: r.flip, hiCount: r.ladder.filter((x) => x.hi).length } : null; };
  const cases = [
    [{ daily50: 130000, daily200: 120000, sma: 87500 }, "200-week", "amber", "Holding above the 200-week ("],   // 0.6% above: being tested from above
    [{ daily50: 130000, daily200: 88500, sma: 60000 }, "200-day", "amber", "A close back above the 200-day ("],   // 0.5% below: being tested from below
    [{ daily50: 130000, daily200: 120000, sma: 85000 }, "200-week", "green", "Above the 200-week ("],             // 3.6% above: cushion
    [{ daily50: 91000, daily200: 120000, sma: 60000 }, "50-day", "red", "Flip the story with a daily close above"], // 3.2% below, within 5%, red
    [{ daily50: 100000, daily200: 120000, sma: 60000 }, "50-day", "red", "Flip the story with a daily close above"], // 11.9% below, still the closest
    [{ daily50: 130000, daily200: 100000, sma: 60000 }, "200-day", "red", "Below the 200-day ("],   // 11.9% below the 200-day, no 5% cutoff any more
    [{ daily50: 130000, daily200: 110000, sma: 94500 }, "200-week", "red", "Below the 200-week ("],  // 6.8% below the 200-week (Nov 14 case): not the far 50-day
  ];
  for (const [w, line, tone, text] of cases) {
    const r = hl(w);
    const want = text;
    if (!r || r.line !== line || r.tone !== tone || r.hiCount !== 1 || !r.flip.pre.startsWith(want) || r.flip.tone !== tone) bad("highlight " + JSON.stringify(w) + " expected " + line + " " + tone + " '" + want + "', got " + JSON.stringify(r));
  }
  if (buildMeterCard({ candles1h: fall.slice(0, 50), candles5m: null, weekly, fng: null }) !== null) bad("too few candles should return nothing, not a guess");
  if (buildMeterCard({ candles1h: fall, candles5m: null, weekly: null, fng: null }) !== null) bad("missing averages should return nothing, not a guess");
}

// The Lab: trade math, judging, the roster, and a full hourly pass on made-up candles (no database, no network).
{
  const { openTrade, resolveTrade, resultR, judge, COST_PER_SIDE, GRADUATE_AFTER } = await import("../lib/lab/engine.js");
  const { STRATEGIES } = await import("../lib/lab/strategies.js");
  const { labPass, emptyData } = await import("../lib/lab/pass.js");
  const { scoreboard } = await import("../lib/lab/scoreboard.js");
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const long = { dir: "long", entry: 100, stop: 98, target: 104, maxBars: 5 };
  const short = { dir: "short", entry: 100, stop: 102, target: 96, maxBars: 5 };
  const c = (time, low, high, close) => ({ time, open: close, low, high, close, volumeto: 1 });
  // 1R = 2. A win to 104 = +2R gross, minus costs 0.001*(100+104)/2 = 0.102R.
  if (!near(resultR(long, 104), 2 - COST_PER_SIDE * 204 / 2)) problems.push("lab: long win R is wrong");
  if (!near(resultR(short, 96), 2 - COST_PER_SIDE * 196 / 2)) problems.push("lab: short win R is wrong");
  if (!near(resultR(long, 98), -1 - COST_PER_SIDE * 198 / 2)) problems.push("lab: long stop R is wrong");
  // stop and target in the same bar counts the stop; target alone wins; nothing hit for maxBars expires at the close
  if (resolveTrade(long, [c(1, 97, 105, 100)])?.status !== "lost") problems.push("lab: a bar touching both must count the stop");
  if (resolveTrade(long, [c(1, 99, 104.5, 104)])?.status !== "won") problems.push("lab: target alone must win");
  if (resolveTrade(short, [c(1, 95, 101, 97)])?.status !== "won") problems.push("lab: short target must win");
  if (resolveTrade(long, [c(1, 99, 101, 100), c(2, 99, 101, 100)]) !== null) problems.push("lab: an unfinished trade must stay open");
  const five = [1, 2, 3, 4, 5].map((i) => c(i, 99, 101, 100.5));
  if (resolveTrade(long, five)?.status !== "expired") problems.push("lab: time stop must close at maxBars");
  // judging
  const mk = (n, r) => Array.from({ length: n }, () => ({ r }));
  if (judge(mk(GRADUATE_AFTER - 1, 1)).state !== "testing") problems.push("lab: under 30 trades must stay testing");
  if (judge(mk(GRADUATE_AFTER, 0.2)).state !== "graduated") problems.push("lab: 30 trades and a positive average must graduate");
  if (judge(mk(GRADUATE_AFTER, -0.2)).state !== "failed") problems.push("lab: 30 trades and a negative average must fail");
  if (judge([...mk(30, 0.5), ...mk(10, -0.5)]).state !== "paused") problems.push("lab: a graduate with a bad newest 10 must pause");
  // roster sanity: unique ids, a real timeframe, and no rule fires on a flat, empty market
  const ids = new Set(STRATEGIES.map((x) => x.id));
  if (ids.size !== STRATEGIES.length) problems.push("lab: duplicate strategy id");
  const flat = Array.from({ length: 300 }, (_, i) => ({ time: i * 3600e3, open: 100, high: 100.1, low: 99.9, close: 100, volumeto: 10 }));
  for (const st of STRATEGIES) {
    if (!["1h", "4h"].includes(st.tf)) problems.push(`lab: ${st.id} has timeframe ${st.tf}`);
    if (openTrade(st, flat)) problems.push(`lab: ${st.id} fired on a dead flat market`);
  }
  const win0 = (brk, base, bar) => bar(301, brk.close, brk.close + 50, brk.close, brk.close + 40, 5); // one huge up bar: any target above is hit
  // the new shapes fire when they should: a huge strong hour on double volume is a Thrust Up and a Thrust Down mirror, a 20 bar high on volume is Breakout 4h
  {
    const calm = Array.from({ length: 60 }, (_, i) => ({ time: i * 4 * 3600e3, open: 100, high: 100.6, low: 99.4, close: 100.1 + (i % 2) * 0.1, volumeto: 10 }));
    const last = calm[calm.length - 1];
    const up = [...calm, { time: 60 * 4 * 3600e3, open: last.close, high: last.close + 6, low: last.close, close: last.close + 5.8, volumeto: 40 }];
    const down = [...calm, { time: 60 * 4 * 3600e3, open: last.close, high: last.close, low: last.close - 6, close: last.close - 5.8, volumeto: 40 }];
    const byId = (id) => STRATEGIES.find((x) => x.id === id);
    const tu = openTrade(byId("thrust-up-1h"), up), td = openTrade(byId("thrust-down-1h"), down);
    if (!tu || !(tu.stop < tu.entry && tu.target > tu.entry)) problems.push("lab: Thrust Up should fire on a huge strong green bar");
    if (!td || !(td.stop > td.entry && td.target < td.entry)) problems.push("lab: Thrust Down should fire on a huge strong red bar");
    if (openTrade(byId("thrust-down-1h"), up) || openTrade(byId("thrust-up-1h"), down)) problems.push("lab: a thrust must not fire the wrong way");
    const trend = Array.from({ length: 60 }, (_, i) => ({ time: i * 4 * 3600e3, open: 100 + i * 0.2, high: 100.4 + i * 0.2, low: 99.8 + i * 0.2, close: 100.2 + i * 0.2, volumeto: 10 }));
    const lt = trend[59];
    const bo4 = [...trend, { time: 60 * 4 * 3600e3, open: lt.close, high: lt.close + 3, low: lt.close, close: lt.close + 2.8, volumeto: 20 }];
    if (!openTrade(byId("breakout-up-4h"), bo4)) problems.push("lab: Breakout 4h should fire on a 20 bar high with volume");
  }
  // two strategies on the SAME chart must both get their turn in one pass (Dec 29 bug: the first one advanced a shared watermark and starved the rest)
  {
    const { labPass: lp, emptyData: ed, migrate } = await import("../lib/lab/pass.js");
    const H4 = 4 * 3600e3, t0 = 1_700_000_000_000 - (1_700_000_000_000 % H4);
    const cs4 = [];
    for (let i = 0; i < 70; i++) { const p = 100 + i * 0.5; cs4.push({ time: t0 + i * H4, open: p, high: p + 0.4, low: p - 0.4, close: p + 0.2, volumeto: 10 }); }
    const ps = cs4[69].close; // dip to the 20 line on bar 70, close back above it, green, on bar 71
    cs4.push({ time: t0 + 70 * H4, open: ps, high: ps + 0.1, low: ps - 12, close: ps - 3, volumeto: 10 });
    cs4.push({ time: t0 + 71 * H4, open: ps - 3, high: ps + 6, low: ps - 3.5, close: ps + 5, volumeto: 10 });
    const ids = ["trend-touch-4h", "trend-touch-b-4h"];
    const fires = ids.map((id) => !!openTrade(STRATEGIES.find((x) => x.id === id), cs4));
    if (!fires[0] || !fires[1]) problems.push("lab test setup: Trend Touch and Trend Touch B should both fire on the made-up pullback, got " + fires);
    else {
      const r = lp(ed(), { "1h": [], "4h": cs4 }, t0 + 72 * H4 + 5 * 60e3);
      const got = r.out.opened.map((o) => o.strategy).sort();
      if (got.join() !== ids.slice().sort().join()) problems.push("lab pass: both strategies on the same chart must open, got " + JSON.stringify(got));
    }
    // migration from per-chart to per-strategy watermarks keeps the two that were working and puts the rest back to when they should have started
    const old = { trades: [], status: {}, lastRun: 1, lastBar: { "1h": 111, "4h": 222 } };
    const m = migrate(old, STRATEGIES.map((x) => x.id));
    if (m.lastBar["breakout-up-1h"] !== 111 || m.lastBar["trend-touch-4h"] !== 222) problems.push("lab migrate: the two working strategies must keep their watermark");
    if ("1h" in m.lastBar || "4h" in m.lastBar) problems.push("lab migrate: old per-chart keys must be removed");
    if (!(m.liveFrom["bounce-4h"] > 0) || !(m.liveFrom["breakdown-1h"] > 0) || "breakout-up-1h" in m.liveFrom) problems.push("lab migrate: the others need a liveFrom and the working two must not");
    if (migrate(m, STRATEGIES.map((x) => x.id)) !== m) problems.push("lab migrate: a second call must do nothing");
  }
  // a full pass on made-up candles: a volume breakout opens one Breakout Up trade, the same bar never opens a second,
  // the next bar closes it as a win, and a stopped feed opens nothing
  {
    const H = 3600e3, t0 = 1_700_000_000_000 - (1_700_000_000_000 % H);
    const bar = (i, o, h, l, cl, vol) => ({ time: t0 + i * H, open: o, high: h, low: l, close: cl, volumeto: vol });
    const base = Array.from({ length: 300 }, (_, i) => { const p = 100 + i * 0.1; return bar(i, p, p + 0.3, p - 0.3, p + 0.1, 10); });
    const lastC = base[299].close;
    const brk = bar(300, lastC, lastC + 4, lastC, lastC + 3.5, 40);
    const now1 = t0 + 301 * H + 5 * 60e3; // just after the breakout bar closed
    const bu = (arr) => arr.filter((x) => x.strategy === "breakout-up-1h"); // other ideas may fire on the same bar too, so look at one
    const p1 = labPass(emptyData(), { "1h": [...base, brk], "4h": [] }, now1);
    if (bu(p1.out.opened).length !== 1) problems.push("lab pass: expected exactly one Breakout Up trade, got " + JSON.stringify(p1.out.opened));
    const p1b = labPass(p1.data, { "1h": [...base, brk], "4h": [] }, now1);
    if (p1b.out.opened.length || p1b.data.trades.length !== p1.data.trades.length) problems.push("lab pass: the same bar must not open a second trade");
    const t = p1.data.trades.find((x) => x.strategy === "breakout-up-1h");
    const win = bar(301, brk.close, t.target + 1, brk.close, t.target, 20);
    const p2 = labPass(p1.data, { "1h": [...base, brk, win], "4h": [] }, t0 + 302 * H + 5 * 60e3);
    const c2 = bu(p2.out.closed);
    if (c2.length !== 1 || c2[0].status !== "won" || !(c2[0].r > 0)) problems.push("lab pass: the next bar should close the trade as a win, got " + JSON.stringify(p2.out.closed));
    if (p1.data.trades.find((x) => x.strategy === "breakout-up-1h").status !== "open") problems.push("lab pass: the old data must not be changed in place");
    const stale = labPass(emptyData(), { "1h": [...base, brk], "4h": [] }, t0 + 400 * H);
    if (stale.out.opened.length) problems.push("lab pass: a feed that stopped updating must not open trades");
    // catch-up: a run that wakes up hours late still finds the breakout and the win that happened while it slept
    {
      const seed = { ...emptyData(), startedAt: t0 + 300 * H }; // everything up to the end of bar 299 was already seen
      const w0 = win0(brk, base, bar);
      const quiet = [302, 303, 304, 305].map((i) => bar(i, w0.close, w0.close + 0.2, w0.close - 0.2, w0.close, 10)); // the feed is current, just nothing happens
      const feed = [...base, brk, w0, ...quiet];
      const gap = labPass(seed, { "1h": feed, "4h": [] }, t0 + 306 * H + 5 * 60e3);
      if (bu(gap.out.opened).length !== 1) problems.push("lab catch-up: a late run must still open the trade it slept through, got " + JSON.stringify(gap.out.opened));
      if (bu(gap.out.closed).length !== 1 || bu(gap.out.closed)[0].status !== "won") problems.push("lab catch-up: a late run must still close it, got " + JSON.stringify(gap.out.closed));
      const again = labPass(gap.data, { "1h": feed, "4h": [] }, t0 + 306 * H + 10 * 60e3);
      if (again.out.opened.length || again.out.closed.length || again.data.trades.length !== gap.data.trades.length) problems.push("lab catch-up: running again must change nothing");
      // a file with no watermark but a start time catches up from that start, and never before it
      const early = labPass({ ...emptyData(), startedAt: t0 + 100 * H }, { "1h": [...base, brk], "4h": [] }, now1);
      if (!early.data.trades.some((x) => x.strategy === "breakout-up-1h")) problems.push("lab catch-up: startedAt should still find the breakout after it");
    }
    const sb = scoreboard(p2.data);
    if (!sb.includes("Breakout Up") || !sb.includes("1 of 30")) problems.push("lab scoreboard: expected the Breakout Up line with 1 of 30");
  }
}

// v25.9: the version shown on the site (lib/version.js) must match the newest entry in memory/version-history.md.
{
  const { APP_VERSION } = await import("../lib/version.js");
  const hist = fs.readFileSync(path.join(root, "memory/version-history.md"), "utf8");
  const nums = [...hist.matchAll(/^v(\d+\.\d)\b/gm)].map((x) => x[1]);
  const newest = nums[nums.length - 1];
  if (newest !== APP_VERSION) problems.push(`lib/version.js says ${APP_VERSION} but the newest memory/version-history.md entry is v${newest}`);
}
if (problems.length) {
  console.error(`REVIEW FAILED (${problems.length})\n` + problems.map((p) => " - " + p).join("\n"));
  process.exit(1);
}
console.log(`review ok: ${files.length} files parse, imports resolve, no drift traps.`);

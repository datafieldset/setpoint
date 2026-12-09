// lib/trendRunner.js
//
// Server side of Trend Rider: for every coin on anyone's watchlist (Bitcoin always),
// fetches candles, opens a trade the moment price touches a breakout level on any
// of the six timeframes, and pushes to admins watching that coin when it does. The rules live in lib/trend.js. Trades are
// ordinary signal_track rows (label "Trend Rider", or "Swing Rider" on the 4 hour chart, see riderFor in lib/trend.js) with a stop and a target,
// so they are closed by the same resolver as every other signal
// (lib/resolve.js, called here and by close-alert) and every screen and API
// that shows the other signals shows this one too. Called from every
// check-signals run (about every 5 minutes) and never allowed to break it.
import { getDailySMA, fetchFng, HEADERS, peekBackdrop } from "./marketContext.js";
import { TREND_COIN, MAX_COINS, TREND_TFS, cfgFor, TREND_ORDER, FILTER_DAYS, splitBars, makeHtf, precompute, analyze, riderFor } from "./trend.js";
import { REBOUND_TFS, analyzeRebound, reboundEma } from "./rebound.js";
import { getBinance5m, gapAt } from "./binanceGap.js";
import { ensureSignalTrack } from "./schema.js";
import { resolveOpenTrades } from "./resolve.js";
import { brandName } from "./brand.js";
import { pausedLabels } from "./pause.js";
import { ALL_SIGNALS } from "./signals.js";
import { idle, makeDrySql } from "./idleState.js";
import { FLOW_LABEL, FLOW_TFS, FLOW_COIN, FLOW_BAR_MS, FLOW_MAX_HOLD_MS, FLOW_MAX_AGE_MS, flowFires } from "./flow.js";
import { getFlowData } from "./flowFeed.js";
import { CRASH_COIN } from "./crash.js";
import { BD_LABEL, BD_TFS, BD_COIN, BD_BAR_MS, BD_PAUSE_BARS, BD_MAX_HOLD_MS, breakdownFires } from "./breakdown.js";
import { getCrashData } from "./crashFeed.js";
import { FAST_COIN, WASH_LABEL, WASH_TFS, WASH_MAX_HOLD_MS, WASH_PAUSE_MS, SLIDE_LABEL, SLIDE_TFS, SLIDE_MAX_HOLD_MS, SLIDE_PAUSE_BARS, HOUR, washoutFires, slideFires } from "./fast.js";
import { HUSH_LABEL, CALM_LABEL, CALM_TFS, CALM_COIN, CALM_SRC, calmBars, calmFires } from "./calmRider.js";

export const TREND_LABEL = "Trend Rider";
export const REBOUND_LABEL = "Rebound Rider";
const SCAN_MS = 15 * 60 * 1000;

const COIN_OK = /^[A-Z0-9]{2,10}$/;
function parseList(raw, fallback = []) {
  try { const l = JSON.parse(raw); return Array.isArray(l) && l.length ? l.map((x) => String(x).toUpperCase()) : fallback; } catch { return fallback; }
}
// Bitcoin always, then every coin on anyone's watchlist (most-watched first), capped so a run stays fast.
async function trendCoins(sql, deps) {
  if (deps.coins) return deps.coins;
  const found = new Map([[TREND_COIN, Infinity]]);
  try {
    const rows = await sql`SELECT watchlist FROM users WHERE watchlist IS NOT NULL`;
    for (const r of rows) for (const c of parseList(r.watchlist)) if (COIN_OK.test(c)) found.set(c, (found.get(c) || 0) + 1);
  } catch { /* no list this run, Bitcoin still scanned */ }
  return [...found.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_COINS).map((e) => e[0]);
}

let stateReady = false;
// The run watermark: when the last fully successful run finished.
async function ensureTrendState(sql) {
  if (stateReady) return;
  await sql`CREATE TABLE IF NOT EXISTS trend_state (key TEXT PRIMARY KEY, val BIGINT NOT NULL)`;
  stateReady = true;
}

// Enough decimals to read small coins: $83,400 for Bitcoin, $0.1917 for XLM.
const price = (n) => { const a = Math.abs(n); const d = a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : a >= 0.1 ? 4 : 5; return "$" + n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); };

async function pushAdmins(sql, webpush, coin, title, body, tag) {
  const rows = await sql`
    SELECT DISTINCT ps.endpoint, ps.subscription, u.watchlist
    FROM push_subscriptions ps JOIN users u ON u.email = ps.email
    WHERE u.is_admin = true
  `;
  // only admins who follow this coin (an empty or missing watchlist means Bitcoin only, as before)
  const admins = rows.filter((r) => parseList(r.watchlist, [TREND_COIN]).includes(coin));
  const payload = JSON.stringify({ title, body, url: "/", tag });
  let sent = 0;
  for (const sub of admins) {
    try { await webpush.sendNotification(sub.subscription, payload); sent++; } catch { /* dead subscription, skip */ }
  }
  return sent;
}
// A failed push must never undo or abort trade bookkeeping.
// Customer names of the signals paused this run (set by executeRun from lib/pause.js). a = [coin, title, body, tag].
let PAUSED_BRANDS = new Set();
const safePush = async (sql, webpush, ...a) => { if (!webpush) return; if ([...PAUSED_BRANDS].some((b) => String(a[1]).endsWith(" " + b))) return; /* a paused signal never sends an alert */ try { await pushAdmins(sql, webpush, ...a); } catch { /* alerts are best effort */ } };

// ---------------------------------------------------------------- candles

const GRAN_CACHE = new Map();
const CACHE_MS = 25000;
const toCandle = (x) => ({ time: x[0] * 1000, low: x[1], high: x[2], open: x[3], close: x[4], volumeto: x[5] });

// Up to `pages` x 300 most recent candles of granularity `sec` (ascending).
async function fetchGran(coin, sec, pages = 1) {
  const key = `${coin}:${sec}:${pages}`;
  const hit = GRAN_CACHE.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  let all = [];
  let end = null;
  for (let p = 0; p < pages; p++) {
    let url = `https://api.exchange.coinbase.com/products/${coin}-USD/candles?granularity=${sec}`;
    if (end) url += `&start=${new Date(end - 300 * sec * 1000).toISOString()}&end=${new Date(end - 1000).toISOString()}`;
    const r = await fetch(url, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`feed ${r.status}`);
    const raw = await r.json();
    if (!Array.isArray(raw) || raw.length === 0) break;
    const chunk = raw.map(toCandle).filter((c) => c.close > 0).sort((a, b) => a.time - b.time);
    all = chunk.concat(all);
    end = chunk[0].time;
  }
  if (!all.length) throw new Error("no data");
  GRAN_CACHE.set(key, { data: all, at: Date.now() });
  return all;
}
// One feed hiccup should cost one timeframe at most: fall back to the last good copy (up to 10 minutes old) before giving up.
async function fetchGranSafe(coin, sec, pages) {
  try { return await fetchGran(coin, sec, pages); }
  catch (e) {
    const hit = GRAN_CACHE.get(`${coin}:${sec}:${pages}`);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.data;
    throw e;
  }
}

// What each timeframe's bars are built from: [candle size in seconds, pages of 300].
const SRC = { "4h": [3600, 2], "1h": [3600, 2], "30m": [900, 1], "15m": [900, 1], "5m": [300, 1], "1m": [60, 1] };

let fngCache = { at: 0, value: null };
async function crowd() {
  if (Date.now() - fngCache.at < 30 * 60 * 1000) return fngCache.value;
  const f = await fetchFng();
  fngCache = { at: Date.now(), value: f ? f.value : fngCache.value };
  return fngCache.value;
}

// Everything the engine needs, fetched once per run (shared by all six).
async function loadContext(coin, deps, now) {
  const get = deps.fetchGran || ((s, p, c) => fetchGranSafe(c, s, p));
  const need = new Map();
  // v23.4: a retired chart's candles are only fetched if something still reads that chart
  const used = new Set([...TREND_ORDER.filter((k) => !TREND_TFS[k].retired), "1h"]); // v27.3: 1 hour candles are still read by Calm Rider and the backdrop (Flush Rider, who used to need them, is retired)
  for (const k of TREND_ORDER) { if (!used.has(k)) continue; const [s, p] = SRC[k]; need.set(`${s}:${p}`, [s, p]); }
  need.set("3600:2", [3600, 2]); // the 1h and 4h charts every faster chart is checked against
  if (coin === FAST_COIN) need.set("900:2", [900, 2]); // v27.7: Washout Rider reads 600 fifteen minute candles for its buy-volume check
  if (coin === CALM_COIN) for (const [s, p] of Object.values(CALM_SRC)) need.set(`${s}:${p}`, [s, p]); // v25.2: Calm Rider reads 300 bars of the 1h and 30m charts
  const candles = {}, failed = {};
  await Promise.all([...need.entries()].map(async ([key, [s, p]]) => {
    try { candles[key] = await get(s, p, coin); } catch (e) { failed[key] = String(e.message || e).slice(0, 80); }
  }));
  let sma = null;
  try { sma = await (deps.getDailySMA || getDailySMA)(coin, FILTER_DAYS); } catch { /* no entries this run, open trades still managed */ }
  const hourly = candles["3600:2"];
  const htf = hourly ? makeHtf(splitBars(hourly, 3600, 3600, now).done, splitBars(hourly, 14400, 3600, now).done) : null;
  let fng = null;
  try { fng = await (deps.crowd || crowd)(); } catch { /* tag stays empty */ }
  let flowData = null; // v25.1: Binance 15 minute bars with taker volume for Flow Rider. A missing feed only means no Flow Rider trade this run, it never counts as a failed scan.
  if (coin === FLOW_COIN) { try { flowData = await (deps.getFlow || getFlowData)(); } catch { /* no Flow Rider this run */ } }
  let crashData = null; // Binance daily closes: Flow Rider needs them for its 200-week rule (v26.9; Crash Rider, who first used them, was retired v27.3). A missing feed means no Flow Rider short this run.
  if (coin === CRASH_COIN) { try { crashData = await (deps.getCrash || getCrashData)(); } catch { /* no Crash Rider this run */ } }
  return { coin, candles, failed, sma, htf, fng, now, binance5m: deps.binance5m, backdrop: peekBackdrop(coin), flowData, crashData };
}

// Bars, indicators and the forming bar for one timeframe.
function tfView(tf, ctx) {
  const cfg = cfgFor(tf, ctx.coin);
  const [s, p] = SRC[tf];
  const baseC = ctx.candles[`${s}:${p}`];
  if (!baseC || !ctx.htf) throw new Error(ctx.failed[`${s}:${p}`] || ctx.failed["3600:2"] || "feed unavailable");
  const { done, forming } = splitBars(baseC, cfg.baseSec, s, ctx.now);
  return { cfg, done, forming, pre: precompute(done) };
}

// When each direction's last trade finished for one signal on one coin and chart (0 if none).
async function shutTimes(sql, coin, tf, label) {
  const rows = await sql`
    SELECT dir, max(extract(epoch FROM resolved_at) * 1000)::bigint AS lh FROM signal_track
    WHERE coin = ${coin} AND tf = ${tf} AND label = ${label} AND outcome IN ('win', 'loss') GROUP BY dir
  `;
  const shutAt = { bull: 0, bear: 0 };
  for (const x of rows) shutAt[x.dir] = Number(x.lh);
  idle.setShut(coin, tf, label, shutAt); // remembered so a quiet run can skip the database (lib/idleState.js)
  return shutAt;
}

// Rebound Rider (lib/rebound.js): same bookkeeping as the breakout scan above, but it
// enters at the NEXT bar's open, so each finished bar is checked against the bar after it.
async function scanRebound(sql, webpush, coin, ctx, now, scanMs, out, result) {
  for (const tf of REBOUND_TFS) {
    const res = { opened: 0 };
    out.byTf[`rebound:${tf}`] = res;
    try {
      const { cfg, done, forming, pre } = tfView(tf, ctx);
      if (done.length < 60) { res.skipped = "not_enough_bars"; continue; }
      const ema = reboundEma(done);
      const baseMs = cfg.baseSec * 1000;
      const all = forming ? done.concat([forming]) : done;
      const shutAt = await shutTimes(sql, coin, tf, REBOUND_LABEL);
      // v20.1: Bitcoin 5 minute only. Fails open: no Binance prices means no gap rule this run.
      let gap = null;
      if (tf === "5m" && coin === TREND_COIN) {
        const binMap = ctx.binance5m !== undefined ? ctx.binance5m : await getBinance5m();
        res.gapFilter = binMap ? "on" : "unavailable";
        if (binMap) gap = (t) => gapAt(done, binMap, t, baseMs);
      }
      for (let j = 1; j < all.length; j++) { // all[j] is the entry bar, bar j-1 (always completed) holds the signal
        const next = all[j];
        if (next.time + baseMs <= now - scanMs) continue;
        if (all[j - 1].time !== next.time - baseMs) continue; // feed gap
        const a = analyzeRebound(done, pre, ema, j - 1, next, { sma: ctx.sma, htf: ctx.htf, tf, gap });
        if (!a) continue;
        for (const e of [a.bull, a.bear]) {
          if (!e.fire || next.time <= shutAt[e.dir]) continue;
          const ins = await sql`
            INSERT INTO signal_track (coin, tf, label, dir, fired_at, entry, stop, target, bar_time, verified_at_fire, meta)
            VALUES (${coin}, ${tf}, ${REBOUND_LABEL}, ${e.dir}, ${new Date(now)}, ${e.entry}, ${e.stop}, ${e.target}, ${next.time}, false,
                    ${JSON.stringify({ scanFrom: next.time, sma: ctx.sma, fng: ctx.fng, bd: ctx.backdrop, shadow: e.shadow })}::jsonb)
            ON CONFLICT DO NOTHING
            RETURNING id
          `;
          idle.markSeen(coin, tf, REBOUND_LABEL, e.dir, next.time);
          if (ins.length) {
            res.opened++; out.opened++; result.opened++;
            if (now - next.time < SCAN_MS) {
              await safePush(sql, webpush, coin, `${e.dir === "bull" ? "Buy" : "Sell"} ${brandName(REBOUND_LABEL)}`, `${coin} · ${tf}. Entry ${price(e.entry)} · Target ${price(e.target)} · Stop ${price(e.stop)}`, `rebound-rider:${coin}:${tf}:${e.dir}:${next.time}`);
            }
          }
        }
      }
    } catch (err) {
      res.error = String(err.message || err).slice(0, 120);
    }
  }
}

// Breakdown Rider (lib/breakdown.js): a short a 4 hour candle after a breakdown that closes under its 24 bar low while Bitcoin is in a crash. Bitcoin only. Same bookkeeping
// as Flow Rider: one trade at a time (plus the study's 12 bar pause), one trade per trigger bar (its time is the unique bar_time), closed by the shared resolver at its
// stop, target or after 30 days. The entry is the live price while the next bar is open, and the resolver only looks at candles from that moment on (meta.scanFrom).
async function scanBreakdown(sql, webpush, coin, ctx, now, scanMs, out, result) {
  if (coin !== BD_COIN) return;
  const tf = BD_TFS[0];
  const res = { opened: 0 };
  out.byTf[`breakdown:${tf}`] = res;
  try {
    if (!ctx.crashData) { res.skipped = "feed_unavailable"; return; }
    const fires = breakdownFires(ctx.crashData.h1, ctx.crashData.days, now);
    if (!fires.length) return;
    const shutAt = await shutTimes(sql, coin, tf, BD_LABEL);
    const open = await loadOpenRows(sql);
    for (const f of fires) {
      if (f.barTime < shutAt.bear + BD_PAUSE_BARS * BD_BAR_MS) continue; // a trade ended less than 12 bars before this trigger: the study's pause and "one at a time"
      if (open.some((o) => o.coin === coin && o.tf === tf && o.label === BD_LABEL)) continue;
      const ins = await sql`
        INSERT INTO signal_track (coin, tf, label, dir, fired_at, entry, stop, target, bar_time, verified_at_fire, meta)
        VALUES (${coin}, ${tf}, ${BD_LABEL}, ${"bear"}, ${new Date(now)}, ${f.entry}, ${f.stop}, ${f.target}, ${f.barTime}, false,
                ${JSON.stringify({ scanFrom: now, maxHoldMs: BD_MAX_HOLD_MS, sma: ctx.sma, fng: ctx.fng, bd: ctx.backdrop, breakdown: { dropPct: f.dropPct, a50: Math.round(f.a50), a200: Math.round(f.a200) } })}::jsonb)
        ON CONFLICT DO NOTHING
        RETURNING id
      `;
      idle.markSeen(coin, tf, BD_LABEL, "bear", f.barTime);
      if (ins.length) {
        res.opened++; out.opened++; result.opened++;
        open.push({ coin, tf, label: BD_LABEL, dir: "bear" });
        if (scanMs <= 2 * SCAN_MS) await safePush(sql, webpush, coin, `Sell ${brandName(BD_LABEL)}`, `${coin} · ${tf}. Entry ${price(f.entry)} · Target ${price(f.target)} · Stop ${price(f.stop)}`, `breakdown-rider:${coin}:${tf}:${f.barTime}`);
      }
    }
  } catch (err) {
    res.error = String(err.message || err).slice(0, 120);
  }
}

// Washout Rider and Slide Rider (lib/fast.js, v27.7): two fast Bitcoin tests on the hourly chart. Same pattern as Breakdown Rider: one trade at a time, one per trigger,
// closed by the shared resolver (meta.maxHoldMs). Washout reads the 15 minute candles for its buy-volume check; both need Binance's hourly and daily bars (ctx.crashData).
async function scanFast(sql, webpush, coin, ctx, now, scanMs, out, result) {
  if (coin !== FAST_COIN) return;
  const jobs = [
    { key: "washout", label: WASH_LABEL, tf: WASH_TFS[0], dir: "bull", hold: WASH_MAX_HOLD_MS, pauseMs: WASH_PAUSE_MS, word: "Buy",
      fires: () => { const k = ctx.candles["900:2"]; return k ? washoutFires(ctx.crashData.h1, splitBars(k, 900, 900, now).done, ctx.crashData.days, now) : null; }, scanFrom: (f) => f.barTime + 900e3 },
    { key: "slide", label: SLIDE_LABEL, tf: SLIDE_TFS[0], dir: "bear", hold: SLIDE_MAX_HOLD_MS, pauseMs: SLIDE_PAUSE_BARS * HOUR, word: "Sell",
      fires: () => slideFires(ctx.crashData.h1, ctx.crashData.days, now), scanFrom: () => now },
  ];
  for (const j of jobs) {
    const res = { opened: 0 };
    out.byTf[`${j.key}:${j.tf}`] = res;
    try {
      if (!ctx.crashData) { res.skipped = "feed_unavailable"; continue; }
      const fires = j.fires();
      if (!fires) { res.skipped = "feed_unavailable"; continue; }
      if (!fires.length) continue;
      const shutAt = await shutTimes(sql, coin, j.tf, j.label);
      const open = await loadOpenRows(sql);
      for (const f of fires) {
        if (f.barTime < shutAt[j.dir] + j.pauseMs) continue; // a trade ended too recently: the study's pause and "one at a time"
        if (open.some((o) => o.coin === coin && o.tf === j.tf && o.label === j.label)) continue;
        const ins = await sql`
          INSERT INTO signal_track (coin, tf, label, dir, fired_at, entry, stop, target, bar_time, verified_at_fire, meta)
          VALUES (${coin}, ${j.tf}, ${j.label}, ${j.dir}, ${new Date(now)}, ${f.entry}, ${f.stop}, ${f.target}, ${f.barTime}, false,
                  ${JSON.stringify({ scanFrom: j.scanFrom(f), maxHoldMs: j.hold, sma: ctx.sma, fng: ctx.fng, bd: ctx.backdrop, [j.key]: { dropPct: f.dropPct } })}::jsonb)
          ON CONFLICT DO NOTHING
          RETURNING id
        `;
        idle.markSeen(coin, j.tf, j.label, j.dir, f.barTime);
        if (ins.length) {
          res.opened++; out.opened++; result.opened++;
          open.push({ coin, tf: j.tf, label: j.label, dir: j.dir });
          if (scanMs <= 2 * SCAN_MS) await safePush(sql, webpush, coin, `${j.word} ${brandName(j.label)}`, `${coin} · ${j.tf}. Entry ${price(f.entry)} · Target ${price(f.target)} · Stop ${price(f.stop)}`, `${j.key}-rider:${coin}:${j.tf}:${f.barTime}`);
        }
      }
    } catch (err) {
      res.error = String(err.message || err).slice(0, 120);
    }
  }
}

// Flow Rider (lib/flow.js): a short logged the moment heavy selling shows up while price is under its 50-day average. Bitcoin only.
// One trade at a time, one trade per trigger bar (the bar's time is the unique bar_time), and only queries
// lib/idleState.js already answers from memory. The trade is closed by the shared resolver at its stop, its target or after 7 days (meta.maxHoldMs).
async function scanFlow(sql, webpush, coin, ctx, now, scanMs, out, result) {
  if (coin !== FLOW_COIN) return;
  const tf = FLOW_TFS[0];
  const res = { opened: 0 };
  out.byTf[`flow:${tf}`] = res;
  try {
    if (!ctx.flowData) { res.skipped = "feed_unavailable"; return; }
    const fires = flowFires(ctx.flowData.k15, ctx.flowData.days, now, Math.min(scanMs, FLOW_MAX_AGE_MS), ctx.crashData ? ctx.crashData.days : null); // v26.9: the 200-week line comes from Crash Rider's daily feed; none, no short
    if (!fires.length) return;
    const shutAt = await shutTimes(sql, coin, tf, FLOW_LABEL);
    const open = await loadOpenRows(sql);
    for (const f of fires) {
      if (f.barTime <= shutAt.bear) continue; // a trade that finished after this trigger bar: the study's "one at a time"
      if (open.some((o) => o.coin === coin && o.tf === tf && o.label === FLOW_LABEL)) continue;
      const ins = await sql`
        INSERT INTO signal_track (coin, tf, label, dir, fired_at, entry, stop, target, bar_time, verified_at_fire, meta)
        VALUES (${coin}, ${tf}, ${FLOW_LABEL}, ${"bear"}, ${new Date(now)}, ${f.entry}, ${f.stop}, ${f.target}, ${f.barTime}, false,
                ${JSON.stringify({ scanFrom: f.barTime + FLOW_BAR_MS, maxHoldMs: FLOW_MAX_HOLD_MS, sma: ctx.sma, fng: ctx.fng, bd: ctx.backdrop, flow: { z: f.z, avg50: Math.round(f.avg50), rsi: f.rsi } })}::jsonb)
        ON CONFLICT DO NOTHING
        RETURNING id
      `;
      idle.markSeen(coin, tf, FLOW_LABEL, "bear", f.barTime);
      if (ins.length) {
        res.opened++; out.opened++; result.opened++;
        open.push({ coin, tf, label: FLOW_LABEL, dir: "bear" });
        if (scanMs <= 2 * SCAN_MS) await safePush(sql, webpush, coin, `Sell ${brandName(FLOW_LABEL)}`, `${coin} · ${tf}. Entry ${price(f.entry)} · Target ${price(f.target)} · Stop ${price(f.stop)}`, `flow-rider:${coin}:${tf}:${f.barTime}`);
      }
    }
  } catch (err) {
    res.error = String(err.message || err).slice(0, 120);
  }
}

// Calm Rider (lib/calmRider.js): a buy after a strong up candle, only while the hourly swings are calm. Bitcoin only.
// One trade at a time per chart, one trade per candle (its time is the unique bar_time), and only queries
// lib/idleState.js already answers from memory. Entry is the candle's close; the shared resolver closes it at its stop or target.
async function scanCalm(sql, webpush, coin, ctx, now, scanMs, out, result) {
  if (coin !== CALM_COIN) return;
  // v27.7: Hush Rider is the same detector's calm-market SHORT, logged under its own label
  for (const [LABEL, dir, key] of [[CALM_LABEL, "bull", "calm"], [HUSH_LABEL, "bear", "hush"]])
  for (const tf of key === "hush" ? ["1h"] : CALM_TFS) { // Hush Rider runs on the 1 hour chart only: its 30 minute replay lost (182 trades, -0.13R)
    const res = { opened: 0 };
    out.byTf[`${key}:${tf}`] = res;
    try {
      const [s, p] = CALM_SRC[tf];
      const candles = ctx.candles[`${s}:${p}`], hourly = ctx.candles["3600:2"];
      if (!candles || !hourly) { res.skipped = "feed_unavailable"; continue; }
      const bars = calmBars(tf, candles, now), hours = calmBars("1h", hourly, now);
      const fires = calmFires(tf, bars, hours, now, scanMs, dir);
      if (!fires.length) continue;
      const shutAt = await shutTimes(sql, coin, tf, LABEL);
      const open = await loadOpenRows(sql);
      const baseMs = tf === "1h" ? 3600 * 1000 : 1800 * 1000;
      for (const f of fires) {
        if (f.barTime <= shutAt[dir]) continue; // a trade that finished after this candle began: "one at a time"
        if (open.some((o) => o.coin === coin && o.tf === tf && o.label === LABEL && o.dir === dir)) continue;
        const ins = await sql`
          INSERT INTO signal_track (coin, tf, label, dir, fired_at, entry, stop, target, bar_time, verified_at_fire, meta)
          VALUES (${coin}, ${tf}, ${LABEL}, ${dir}, ${new Date(now)}, ${f.entry}, ${f.stop}, ${f.target}, ${f.barTime}, false,
                  ${JSON.stringify({ scanFrom: f.barTime + baseMs, sma: ctx.sma, fng: ctx.fng, bd: ctx.backdrop, calm: { atrPct: f.atrPct } })}::jsonb)
          ON CONFLICT DO NOTHING
          RETURNING id
        `;
        idle.markSeen(coin, tf, LABEL, dir, f.barTime);
        if (ins.length) {
          res.opened++; out.opened++; result.opened++;
          open.push({ coin, tf, label: LABEL, dir });
          if (scanMs <= 2 * SCAN_MS) await safePush(sql, webpush, coin, `${dir === "bull" ? "Buy" : "Sell"} ${brandName(LABEL)}`, `${coin} · ${tf}. Entry ${price(f.entry)} · Target ${price(f.target)} · Stop ${price(f.stop)}`, `${key}-rider:${coin}:${tf}:${f.barTime}`);
        }
      }
    } catch (err) {
      res.error = String(err.message || err).slice(0, 120);
    }
  }
}

// ---------------------------------------------------------------- the run

// One coin, every timeframe. A feed problem on one coin never touches the others.
async function scanCoin(sql, webpush, coin, deps, now, result) {
  const out = { opened: 0, byTf: {} };
  result.byCoin[coin] = out;
  const ctx = await loadContext(coin, deps, now);
  // scan back to this coin's last successful run (at least 15 minutes, at most what the candles hold), so a late cron never skips touches
  const markKey = `last_run:${coin}`;
  const mark = await sql`SELECT val FROM trend_state WHERE key = ${markKey}`;
  const lastRun = mark.length ? Number(mark[0].val) : 0;
  const scanMs = Math.min(4 * 3600 * 1000, Math.max(SCAN_MS, lastRun ? now - lastRun + 2 * 60 * 1000 : 0));

  for (const tf of TREND_ORDER) {
    const res = { opened: 0 };
    out.byTf[tf] = res;
    try {
      if (cfgFor(tf, ctx.coin).retired) { res.skipped = "retired"; continue; } // v23.4: no new trades on a retired chart (open ones still close in the resolver)
      const v = tfView(tf, ctx);
      const { cfg, done, forming, pre } = v;
      if (done.length < cfg.N + 40) { res.skipped = "not_enough_bars"; continue; }

      // New entries. The cron looks every ~5 minutes, so scan every bar
      //    active in the last 15 minutes (the forming one and any that just
      //    finished). Fills are at the breakout level, as in the study, and
      //    a touch is only ever recorded once (unique index on the bar).
      const baseMs = cfg.baseSec * 1000;
      const all = forming ? done.concat([forming]) : done;
      // one trade at a time per direction: never enter on a bar that began
      // before the previous trade in that direction finished
      const label = riderFor(tf); // Trend Rider, or Swing Rider on the 4 hour chart
      const shutAt = await shutTimes(sql, coin, tf, label);
      if (label !== TREND_LABEL) { // the 4 hour chart used to log as Trend Rider: its finished trades count too, so deploy day cannot fire the same breakout twice
        const old = await shutTimes(sql, coin, tf, TREND_LABEL);
        shutAt.bull = Math.max(shutAt.bull, old.bull); shutAt.bear = Math.max(shutAt.bear, old.bear);
      }
      let j0 = all.length - 1;
      while (j0 > 1 && all[j0 - 1].time + baseMs > now - scanMs) j0--; // oldest bar still inside the scan window
      for (let j = Math.max(1, j0); j < all.length; j++) { // oldest first: the first touch wins
        const bar = all[j];
        if (bar.time + baseMs <= now - scanMs) continue; // older than the scan window
        if (all[j - 1].time !== bar.time - baseMs) continue; // feed gap, skip
        if (cfg.stateEntry && now - bar.time > SCAN_MS) continue; // an entry at the bar's open is only honest while the bar is new; a late run waits for the next bar
        const a = analyze(cfg, done, pre, j - 1, bar, { sma: ctx.sma, htf: ctx.htf });
        if (!a) continue;
        for (const e of [a.bull, a.bear]) {
          if (!e.fire || bar.time <= shutAt[e.dir]) continue;
          if (cfg.stateEntry && (bar.low <= e.stop || bar.high >= e.target)) continue; // price already ran through the stop or target before this run saw the bar
          // The resolver starts checking at the beginning of the entry bar (scanFrom), cautious like the study: the whole bar counts.
          const ins = await sql`
            INSERT INTO signal_track (coin, tf, label, dir, fired_at, entry, stop, target, bar_time, verified_at_fire, meta)
            VALUES (${coin}, ${tf}, ${label}, ${e.dir}, ${new Date(now)}, ${e.entry}, ${e.stop}, ${e.target}, ${bar.time}, false,
                    ${JSON.stringify({ scanFrom: bar.time, sma: ctx.sma, fng: ctx.fng, bd: ctx.backdrop, stretch: e.stretch, vol: e.vol, box: e.box })}::jsonb)
            ON CONFLICT DO NOTHING
            RETURNING id
          `;
          idle.markSeen(coin, tf, label, e.dir, bar.time);
          if (ins.length) {
            res.opened++; out.opened++; result.opened++;
            if (bar.time + baseMs > now - SCAN_MS) { // only alert on a fresh touch, not one found while catching up
              await safePush(sql, webpush, coin, `${e.dir === "bull" ? "Buy" : "Sell"} ${brandName(label)}`, `${coin} · ${tf}. Entry ${price(e.entry)} · Target ${price(e.target)} · Stop ${price(e.stop)}`, `trend-rider:${coin}:${tf}:${e.dir}:${bar.time}`);
            }
          }
        }
      }
    } catch (err) {
      res.error = String(err.message || err).slice(0, 120); // one timeframe failing never stops the others
    }
  }
  await scanRebound(sql, webpush, coin, ctx, now, scanMs, out, result);
  await scanFlow(sql, webpush, coin, ctx, now, scanMs, out, result);
  await scanBreakdown(sql, webpush, coin, ctx, now, scanMs, out, result);
  await scanFast(sql, webpush, coin, ctx, now, scanMs, out, result);
  await scanCalm(sql, webpush, coin, ctx, now, scanMs, out, result);
  if (!Object.keys(ctx.failed).length) { await sql`INSERT INTO trend_state (key, val) VALUES (${markKey}, ${now}) ON CONFLICT (key) DO UPDATE SET val = EXCLUDED.val`; idle.setMark(coin, now); }
  else out.feedFailed = ctx.failed;
}

// One scan of every coin. `dry` = the quiet-run check: the database is a stand-in answering
// from memory (lib/idleState.js), so nothing is written and no setup queries run.
async function executeRun(sql, webpush, deps, now, dry) {
  if (!dry) {
    await ensureSignalTrack(sql);
    await ensureTrendState(sql);
  }
  const started = Date.now();
  // close anything that has reached its stop or target first, so a finished trade never blocks the next one
  let closedInfo = { resolved: 0 };
  try { closedInfo = await Promise.race([resolveOpenTrades(sql, deps.resolveIo), new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 8000))]); } catch { /* close-alert also resolves, a hiccup here only delays closing */ }
  const coins = dry ? (deps.coins || idle.getCoins()) : await trendCoins(sql, deps);
  const result = { coins, opened: 0, closed: closedInfo.resolved, byCoin: {} };
  // v27.8 pause rule (lib/pause.js): a signal whose newest 10 finished trades average under -0.10R keeps trading on paper: its new trades are marked meta.paused,
  // send no alert and are left out of every customer page; it comes back when those 10 average above 0. A failure here never blocks the scan.
  let pausedNow = [];
  if (!dry) {
    try {
      const names = ALL_SIGNALS.map((x) => x.name);
      const fin = await sql`SELECT label, outcome, r FROM (SELECT label, outcome, r, resolved_at, row_number() OVER (PARTITION BY label ORDER BY resolved_at DESC) AS rn FROM signal_track WHERE outcome IN ('win', 'loss') AND label = ANY(${names})) t WHERE rn <= 10 ORDER BY label, resolved_at DESC`;
      const latest = await sql`SELECT DISTINCT ON (label) label, (meta->>'paused') AS paused FROM signal_track WHERE label = ANY(${names}) ORDER BY label, fired_at DESC`;
      const pl = pausedLabels(fin, latest);
      pausedNow = pl.paused; result.paused = pl.paused; result.pauseChanges = pl.changes;
      PAUSED_BRANDS = new Set(pl.paused.map((l) => brandName(l)));
      for (const c of pl.changes) await safePush(sql, webpush, "BTC", `${brandName(c.label)} ${c.paused ? "paused" : "back on"}`, `${brandName(c.label)} ${c.paused ? "now trades on paper only: its last 10 trades average " + c.avgR.toFixed(2) + "R" : "is back: its last 10 paper trades turned positive"}`, `pause:${c.label}:${c.paused}:${now}`);
    } catch { PAUSED_BRANDS = new Set(); }
  }
  // a few coins at a time (gentle on the candle feed); stop starting new ones when the run has used its time
  const queue = [...coins];
  const worker = async () => {
    while (queue.length) {
      const coin = queue.shift();
      if (Date.now() - started > 30000) { result.byCoin[coin] = { skipped: "out_of_time" }; continue; }
      try { await scanCoin(sql, webpush, coin, deps, now, result); }
      catch (err) { result.byCoin[coin] = { ...(result.byCoin[coin] || {}), error: String(err.message || err).slice(0, 120) }; }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (!dry && pausedNow.length) { try { await sql`UPDATE signal_track SET meta = COALESCE(meta, '{}'::jsonb) || '{"paused": true}'::jsonb WHERE outcome = 'open' AND label = ANY(${pausedNow}) AND fired_at = ${new Date(now)} AND (meta->>'paused') IS NULL`; } catch { /* marked on the next run's trades instead */ } }
  return result;
}

// The open trades as the database has them, kept for the next quiet-run check.
async function loadOpenRows(sql) {
  return sql`SELECT id, coin, tf, label, dir, fired_at, entry, stop, target, meta FROM signal_track WHERE outcome = 'open' AND target IS NOT NULL`;
}

export async function runTrend(sql, webpush, deps = {}) {
  const now = deps.now || Date.now();
  let reason = idle.coldReason(now) || "forced";
  // Quiet-run check first (no database). Only a warm instance, never when a caller forces a full run.
  if (!deps.forceFull && idle.warm(now)) {
    const dry = makeDrySql();
    try {
      const r = await executeRun(dry, null, deps, now, true);
      if (!dry.work.fires.length && !dry.work.updates && !dry.work.unknown) {
        idle.idleDone(now);
        return { ...r, idle: true, idleStats: idle.stats() };
      }
      reason = dry.work.unknown ? "unknown_query" : dry.work.updates ? "trade_finished" : "new_fire";
    } catch { reason = "dry_error"; }
  }
  const result = await executeRun(sql, webpush, deps, now, false);
  // Remember what the database now says. If that fails, forget everything so the next run starts clean.
  try { idle.fullDone(now, result.coins, await loadOpenRows(sql), reason); } catch { idle.reset(); }
  return { ...result, idle: false, idleStats: idle.stats() };
}

// lib/lab/run.js
// One pass of the Lab, called once an hour by the workflow (.github/workflows/lab.yml) through /api/lab/run:
//   1. read Bitcoin's closed 1h and 4h candles (Coinbase, no key)
//   2. close any open paper trade that hit its stop or target, or ran out of time
//   3. open a paper trade for every candidate whose rule just fired (one open trade per candidate at a time)
//   4. re-judge each candidate; email Na when one graduates, is paused, or when a graduate fires a new trade
// Quiet by design: one candle read, one query for open trades, and writes only when something happened, so the Lab database sleeps between runs.
import { fetchCandles } from "../marketContext.js";
import { barMs } from "../timeframes.js";
import { STRATEGIES, STRATEGY_BY_ID } from "./strategies.js";
import { openTrade, resolveTrade, judge } from "./engine.js";
import { labSql, ensureLabTables } from "./db.js";
import { sendEmail } from "../email.js";

let tablesReady = false;

// Coinbase's newest candle is still forming. Keep only candles whose bar has ended.
function closedOnly(candles, tf, now) {
  const ms = barMs(tf);
  return candles.filter((c) => c.time + ms <= now);
}

export async function runLab({ now = Date.now(), candlesByTf = null, notify = true, sql: injected = null } = {}) {
  const sql = injected || labSql(); // `injected` is for the review script's in-memory test database
  if (!sql) return { skipped: "no lab database yet (LAB_DATABASE_URL is not set)" };
  if (!injected && !tablesReady) { await ensureLabTables(sql); tablesReady = true; }

  const cs = {};
  for (const tf of ["1h", "4h"]) {
    const raw = candlesByTf ? candlesByTf[tf] : await fetchCandles("BTC", tf);
    cs[tf] = closedOnly(raw, tf, now);
  }

  const out = { closed: [], opened: [], changes: [] };
  const open = await sql`SELECT * FROM lab_trades WHERE status = 'open'`;

  // 2. resolve open trades
  const touched = new Set();
  const stillOpen = new Set();
  for (const t of open) {
    const trade = { dir: t.dir, entry: t.entry, stop: t.stop, target: t.target, maxBars: t.max_bars };
    const after = cs[t.tf].filter((c) => c.time > Number(t.bar_time));
    const res = resolveTrade(trade, after);
    if (!res) { stillOpen.add(t.strategy); continue; }
    await sql`UPDATE lab_trades SET status = ${res.status}, exit_price = ${res.exit}, exit_at = ${new Date(res.exitTime).toISOString()}, r = ${res.r} WHERE id = ${t.id}`;
    touched.add(t.strategy);
    out.closed.push({ strategy: t.strategy, status: res.status, r: Number(res.r.toFixed(2)) });
  }

  // 3. new trades (only off the newest closed bar, so a late run never backfills old setups)
  const fresh = [];
  for (const s of STRATEGIES) {
    if (stillOpen.has(s.id)) continue;
    const candles = cs[s.tf];
    if (!candles.length) continue;
    const last = candles[candles.length - 1];
    if (now - (last.time + barMs(s.tf)) > barMs(s.tf)) continue; // newest closed bar is more than one bar old: feed problem, skip
    const t = openTrade(s, candles);
    if (!t) continue;
    const rows = await sql`INSERT INTO lab_trades (strategy, tf, dir, bar_time, entry, stop, target, max_bars)
      VALUES (${t.strategy}, ${t.tf}, ${t.dir}, ${t.barTime}, ${t.entry}, ${t.stop}, ${t.target}, ${t.maxBars})
      ON CONFLICT (strategy, bar_time) DO NOTHING RETURNING id`;
    if (rows.length) { fresh.push(t); out.opened.push({ strategy: t.strategy, dir: t.dir, entry: Math.round(t.entry) }); }
  }

  // 4. judge whoever just finished a trade; ping on a change
  for (const id of touched) {
    const finished = await sql`SELECT r FROM lab_trades WHERE strategy = ${id} AND status <> 'open' ORDER BY exit_at, id`;
    const j = judge(finished.map((x) => ({ r: Number(x.r) })));
    const prev = (await sql`SELECT state FROM lab_status WHERE strategy = ${id}`)[0]?.state || "testing";
    if (j.state !== prev) {
      await sql`INSERT INTO lab_status (strategy, state) VALUES (${id}, ${j.state})
        ON CONFLICT (strategy) DO UPDATE SET state = ${j.state}, changed_at = now()`;
      out.changes.push({ strategy: id, from: prev, to: j.state });
      if (notify && (j.state === "graduated" || j.state === "paused")) await pingChange(id, j);
    }
  }
  if (notify) for (const t of fresh) {
    const row = (await sql`SELECT state FROM lab_status WHERE strategy = ${t.strategy}`)[0];
    if (row?.state === "graduated") await pingTrade(t);
  }
  return out;
}

const to = () => process.env.GMAIL_USER;
const wrap = (html) => `<div style="font-family:-apple-system,sans-serif;background:#0A0F0D;color:#EAF2EE;padding:28px;border-radius:12px;max-width:480px;margin:0 auto;font-size:15px;line-height:1.55">${html}</div>`;
const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");

async function pingChange(id, j) {
  const s = STRATEGY_BY_ID[id];
  const grad = j.state === "graduated";
  await sendEmail({
    to: to(),
    subject: grad ? `Lab: ${s.name} graduated` : `Lab: ${s.name} paused`,
    html: wrap(grad
      ? `<b>${s.name}</b> graduated. ${j.finished} paper trades, ${(j.winRate * 100).toFixed(0)}% won, average ${j.avgR.toFixed(2)}R after costs. From now on you get an email every time it fires.`
      : `<b>${s.name}</b> is paused. Its newest 10 trades average ${j.lastAvgR.toFixed(2)}R. No pings until it recovers.`),
  });
}

async function pingTrade(t) {
  const s = STRATEGY_BY_ID[t.strategy];
  await sendEmail({
    to: to(),
    subject: `Lab: ${s.name}, Bitcoin ${t.dir === "long" ? "buy" : "short"}`,
    html: wrap(`<b>${s.name}</b>: Bitcoin ${t.dir === "long" ? "buy" : "short"}.<br>Entry ${fmt(t.entry)}<br>Stop ${fmt(t.stop)}<br>Target ${fmt(t.target)}<br>Gives up after ${t.maxBars} ${t.tf} bars.`),
  });
}

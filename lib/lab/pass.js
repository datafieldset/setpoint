// lib/lab/pass.js
// One hourly pass of the Lab. Pure: takes the saved trades and fresh Bitcoin candles, returns the new saved trades. No database, no network.
//   1. close any open paper trade that hit its stop or target, or ran out of time
//   2. open a paper trade for every candidate whose rule just fired (one open trade per candidate at a time)
//   3. re-judge each candidate that just finished a trade and note any change of state
// The saved data is one small JSON file kept on the lab-data branch (see .github/workflows/lab.yml and scripts/lab-run.mjs).
import { barMs } from "../timeframes.js";
import { STRATEGIES } from "./strategies.js";
import { openTrade, resolveTrade, judge } from "./engine.js";

export const emptyData = () => ({ trades: [], status: {}, lastRun: null });

// Coinbase's newest candle is still forming. Keep only candles whose bar has ended.
export function closedOnly(candles, tf, now) {
  const ms = barMs(tf);
  return candles.filter((c) => c.time + ms <= now);
}

export function finishedFor(data, id) {
  return data.trades
    .filter((t) => t.strategy === id && t.status !== "open")
    .sort((a, b) => a.exitTime - b.exitTime);
}

export function labPass(prev, candlesByTf, now) {
  const data = { trades: prev.trades.map((t) => ({ ...t })), status: { ...prev.status }, lastRun: prev.lastRun };
  const cs = { "1h": closedOnly(candlesByTf["1h"] || [], "1h", now), "4h": closedOnly(candlesByTf["4h"] || [], "4h", now) };
  const out = { closed: [], opened: [], changes: [] };

  // 1. resolve open trades
  const touched = new Set();
  const stillOpen = new Set();
  for (const t of data.trades) {
    if (t.status !== "open") continue;
    const after = cs[t.tf].filter((c) => c.time > t.barTime);
    const res = resolveTrade(t, after);
    if (!res) { stillOpen.add(t.strategy); continue; }
    Object.assign(t, { status: res.status, exitPrice: res.exit, exitTime: res.exitTime, r: res.r });
    touched.add(t.strategy);
    out.closed.push({ strategy: t.strategy, status: res.status, r: Number(res.r.toFixed(2)) });
  }

  // 2. new trades, only off the newest closed bar, so a late run never backfills old setups
  for (const s of STRATEGIES) {
    if (stillOpen.has(s.id)) continue;
    const candles = cs[s.tf];
    if (!candles.length) continue;
    const last = candles[candles.length - 1];
    if (now - (last.time + barMs(s.tf)) > barMs(s.tf)) continue; // newest closed bar is over a bar old: feed problem, skip
    const t = openTrade(s, candles);
    if (!t) continue;
    if (data.trades.some((x) => x.strategy === t.strategy && x.barTime === t.barTime)) continue; // never the same bar twice
    data.trades.push({ ...t, status: "open", openedAt: now });
    out.opened.push({ strategy: t.strategy, dir: t.dir, entry: Math.round(t.entry) });
  }

  // 3. judge whoever just finished a trade
  for (const id of touched) {
    const j = judge(finishedFor(data, id));
    const was = data.status[id] || "testing";
    if (j.state !== was) { data.status[id] = j.state; out.changes.push({ strategy: id, from: was, to: j.state }); }
  }
  data.lastRun = now;
  return { data, out };
}

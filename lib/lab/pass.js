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

// Catch-up design (Dec 25): GitHub's scheduler runs this job far less often than hourly, so a pass does not just look at the newest bar.
// It replays every bar that closed since the last pass, oldest first, as if it had been watching: resolve the open trade against the bar,
// then (if none is open) test the candidate on the history up to that bar. A late or skipped run loses nothing.
// Where it starts: lastBar[tf] (end of the newest bar already processed), else startedAt (the day the Lab went live), else just the newest bar.
export function labPass(prev, candlesByTf, now) {
  const data = {
    ...prev,
    trades: prev.trades.map((t) => ({ ...t })),
    status: { ...prev.status },
    lastBar: { ...(prev.lastBar || {}) },
  };
  const cs = { "1h": closedOnly(candlesByTf["1h"] || [], "1h", now), "4h": closedOnly(candlesByTf["4h"] || [], "4h", now) };
  const out = { closed: [], opened: [], changes: [] };
  const touched = new Set();

  for (const s of STRATEGIES) {
    const candles = cs[s.tf];
    if (!candles.length) continue;
    const ms = barMs(s.tf);
    const since = data.lastBar[s.tf] ?? prev.startedAt ?? now - ms;
    const feedStale = now - (candles[candles.length - 1].time + ms) > ms; // newest closed bar is over a bar old: feed problem, open nothing
    for (let i = 0; i < candles.length; i++) {
      const end = candles[i].time + ms;
      if (end <= since) continue;
      // resolve the open trade against everything up to this bar
      const open = data.trades.find((t) => t.strategy === s.id && t.status === "open");
      if (open) {
        const after = candles.slice(0, i + 1).filter((c) => c.time > open.barTime);
        const res = resolveTrade(open, after);
        if (res) {
          Object.assign(open, { status: res.status, exitPrice: res.exit, exitTime: res.exitTime, r: res.r });
          touched.add(s.id);
          out.closed.push({ strategy: s.id, status: res.status, r: Number(res.r.toFixed(2)) });
        }
      }
      // then look for a new trade off this bar's close
      if (!feedStale && !data.trades.some((t) => t.strategy === s.id && t.status === "open")) {
        const t = openTrade(s, candles.slice(0, i + 1));
        if (t && !data.trades.some((x) => x.strategy === t.strategy && x.barTime === t.barTime)) {
          data.trades.push({ ...t, status: "open", openedAt: now });
          out.opened.push({ strategy: t.strategy, dir: t.dir, entry: Math.round(t.entry) });
        }
      }
    }
    data.lastBar[s.tf] = Math.max(data.lastBar[s.tf] ?? 0, candles[candles.length - 1].time + ms);
  }

  // judge whoever just finished a trade
  for (const id of touched) {
    const j = judge(finishedFor(data, id));
    const was = data.status[id] || "testing";
    if (j.state !== was) { data.status[id] = j.state; out.changes.push({ strategy: id, from: was, to: j.state }); }
  }
  data.lastRun = now;
  return { data, out };
}

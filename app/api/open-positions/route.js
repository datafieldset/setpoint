// app/api/open-positions/route.js
//
// Returns signals that fired and are still open (haven't hit target or
// stop yet), read from signal_track. The live dashboard's Opportunities
// feed only shows conditions that are true RIGHT NOW, the moment a
// signal's trigger condition stops being true, it disappears from that
// feed even though the trade itself is still live and unresolved.
// Paying members watching a paper trade need to see it stay visible until
// it actually resolves, that's what this route and the Open positions
// panel on the dashboard are for.
//
// Requires ?key=<the shared password>, called only by this app's own
// client-side fetch, see lib/access.js.
//
// This route only reads. Resolving trades against real price is a
// separate concern, handled by /api/close-alert, called on its own
// schedule from the main dashboard refresh and a GitHub Actions cron.
// Keeping this route to just a read means it stays fast regardless of
// how many open positions exist or how many Coinbase calls resolving
// them would take.
//
// signal_track never stored tier/win-rate at fire time, only the raw
// trade (coin, tf, label, dir, entry, stop, target). That's fine, tier is
// a pure lookup by label+timeframe+direction against the current
// SIGNAL_RATES table, so it's looked up fresh here instead, which also
// means it reflects the latest table data, not a stale snapshot from
// whenever the alert originally fired.
//
// Also returns a real, small "recently resolved" list (Aug 25) — a real
// position that leaves Open Alerts used to just vanish with no trace, if
// someone hadn't checked recently enough to catch it resolving live, it
// looked like it disappeared for no reason. This gives real, honest
// closure either way, win or loss, the next time the dashboard loads.
import { provenContext, getLiveVerifiedGate, KILLED_COMBOS, belowTargetFloor, isSignalVisible, focusSql, PUBLIC_TESTING } from "../../../lib/signals.js";
import { resultR, exitPrice } from "../../../lib/results.js";
import { ensureSignalTrack } from "../../../lib/schema.js";
import { checkKey } from "../../../lib/access.js";
import { withCache } from "../../../lib/cache.js";

export const dynamic = "force-dynamic";

// Real, direct fix (Oct 2, caching overhaul): this route used to run a
// fully fresh, uncached database query on every single call, despite
// being polled every 60 real seconds by every real, active customer's
// browser — the exact kind of real, redundant load the Neon incident
// came from. The real data here is identical for every customer
// asking (not personalized), so a short, shared cache directly cuts
// real database hits across every simultaneously-active customer,
// while staying well inside the client's own 60-second refresh
// cadence, so freshness isn't meaningfully affected.
const CACHE_MS = 30 * 1000;

export async function GET(req) {
  const noCache = { "cache-control": "no-store, no-cache, must-revalidate, max-age=0" };
  const authFail = checkKey(req);
  if (authFail) return authFail;

  const conn = process.env.DATABASE_URL;
  if (!conn) {
    return Response.json({ positions: [], recentlyResolved: [] }, { headers: noCache });
  }
  try {
    const result = await withCache("open-positions", CACHE_MS, async () => {
      const { neon } = await import("@neondatabase/serverless");
      const sql = neon(conn, { fetchOptions: { cache: "no-store" } });
      await ensureSignalTrack(sql);
      const { noFocus, focusLabels } = focusSql;
      const [rows, resolvedRows, liveGateResult] = await Promise.all([
        sql`
          SELECT coin, tf, label, dir, fired_at, entry, stop, target, regime
          FROM signal_track
          WHERE outcome = 'open' AND (${noFocus} OR label = ANY(${focusLabels})) AND COALESCE(meta->>'paused', '') <> 'true'
          ORDER BY fired_at DESC
          LIMIT 100
        `,
        sql`
          SELECT coin, tf, label, dir, fired_at, resolved_at, entry, stop, target, exit_price, r, outcome, regime
          FROM signal_track
          WHERE outcome IN ('win', 'loss') AND (${noFocus} OR label = ANY(${focusLabels})) AND COALESCE(meta->>'paused', '') <> 'true'
          ORDER BY resolved_at DESC
          LIMIT 30
        `,
        getLiveVerifiedGate(),
      ]);
      return { rows, resolvedRows, liveGateResult };
    });
    const { rows, resolvedRows, liveGateResult } = result;
    const { gate: liveGate, regimeGate } = liveGateResult;
    // Real, direct fix, found live (Oct 4) first in public-stats: a
    // killed combo's old, frozen history can still clear
    // provenContext, even though it can never fire again. The real
    // position or resolution itself still shows here (this isn't a
    // verified-only list), it just can never be mislabeled "proven".
    const killedPc = { tag: null, boost: 0, phrase: null, rate: null, isLive: false, verifiedVia: null };
    const positions = rows.filter((r) => isSignalVisible(r.label)).map((r) => {
      const pc = KILLED_COMBOS.includes(`${r.label}|${r.tf}|${r.dir}`) || (!PUBLIC_TESTING.includes(r.label) && belowTargetFloor(r.tf, r.entry, r.target)) ? killedPc : provenContext(r.label, r.tf, r.dir, liveGate, r.regime, regimeGate);
      return {
        coin: r.coin,
        tf: r.tf,
        label: r.label,
        dir: r.dir,
        firedAt: new Date(r.fired_at).getTime(),
        entry: parseFloat(r.entry),
        stop: parseFloat(r.stop),
        target: parseFloat(r.target),
        tier: pc.tag,
        tierRate: pc.rate,
        tierIsLive: pc.isLive,
        regimeStage: r.regime,
      };
    });
    const recentlyResolved = resolvedRows.filter((r) => isSignalVisible(r.label)).map((r) => {
      const pc = KILLED_COMBOS.includes(`${r.label}|${r.tf}|${r.dir}`) || (!PUBLIC_TESTING.includes(r.label) && belowTargetFloor(r.tf, r.entry, r.target)) ? killedPc : provenContext(r.label, r.tf, r.dir, liveGate, r.regime, regimeGate);
      const entry = parseFloat(r.entry);
      const exit = exitPrice(r);
      const pctMove = r.dir === "bull" ? ((exit - entry) / entry) * 100 : ((entry - exit) / entry) * 100;
      return {
        coin: r.coin,
        tf: r.tf,
        label: r.label,
        dir: r.dir,
        outcome: r.outcome,
        firedAt: new Date(r.fired_at).getTime(),
        resolvedAt: new Date(r.resolved_at).getTime(),
        entry, exit, pctMove, r: resultR(r),
        tier: pc.tag,
        tierRate: pc.rate,
        tierIsLive: pc.isLive,
        regimeStage: r.regime,
      };
    });
    return Response.json({ positions, recentlyResolved, generatedAt: new Date().toISOString(), dbRowCount: rows.length }, { headers: noCache });
  } catch (e) {
    return Response.json({ positions: [], recentlyResolved: [], error: String(e.message || e).slice(0, 150) }, { headers: noCache });
  }
}

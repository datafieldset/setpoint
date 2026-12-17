// app/api/lab/scoreboard/route.js
// Admin only. Every Lab candidate with its record, plus open and recent trades. Feeds /lab.
import { auth } from "../../../../auth.js";
import { labSql, ensureLabTables } from "../../../../lib/lab/db.js";
import { STRATEGIES } from "../../../../lib/lab/strategies.js";
import { judge, GRADUATE_AFTER } from "../../../../lib/lab/engine.js";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.isAdmin) return Response.json({ error: "not_admin" }, { status: 403 });
  const sql = labSql();
  if (!sql) return Response.json({ ready: false });
  await ensureLabTables(sql);
  const rows = await sql`SELECT id, strategy, tf, dir, fired_at, entry, stop, target, status, exit_price, exit_at, r FROM lab_trades ORDER BY fired_at, id`;
  const by = {};
  for (const t of rows) (by[t.strategy] ||= []).push(t);
  const strategies = STRATEGIES.map((s) => {
    const all = by[s.id] || [];
    const finished = all.filter((t) => t.status !== "open").sort((a, b) => new Date(a.exit_at) - new Date(b.exit_at)).map((t) => ({ r: Number(t.r) }));
    const open = all.find((t) => t.status === "open") || null;
    return { id: s.id, name: s.name, tf: s.tf, dir: s.dir, idea: s.idea, ...judge(finished), open };
  });
  const recent = rows.filter((t) => t.status !== "open").sort((a, b) => new Date(b.exit_at) - new Date(a.exit_at)).slice(0, 15);
  return Response.json({ ready: true, graduateAfter: GRADUATE_AFTER, strategies, recent });
}

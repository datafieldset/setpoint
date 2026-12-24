// lib/lab/scoreboard.js
// Turns the saved Lab data into a short plain-English page (scoreboard.md on the lab-data branch).
import { STRATEGIES } from "./strategies.js";
import { judge, GRADUATE_AFTER } from "./engine.js";
import { finishedFor } from "./pass.js";

const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
const pct = (n) => Math.round(n * 100) + "%";
const sign = (n) => (n >= 0 ? "+" : "") + n.toFixed(2) + "R";
const day = (ms) => new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";

export function scoreboard(data, note = "") {
  const lines = ["# Setpoint Lab", "", `Last run: ${data.lastRun ? day(data.lastRun) : "never"}${note ? " (" + note + ")" : ""}`, ""];
  lines.push(`A strategy graduates after ${GRADUATE_AFTER} finished paper trades with a positive average after costs. R is one stop-loss: +1R means it made what it risked.`, "");
  for (const s of STRATEGIES) {
    const fin = finishedFor(data, s.id);
    const j = judge(fin);
    const open = data.trades.find((t) => t.strategy === s.id && t.status === "open");
    lines.push(`## ${s.name} (${s.dir === "long" ? "buy" : "short"}, ${s.tf} chart)`, s.idea, "");
    lines.push(`- Status: ${data.status[s.id] || j.state}`);
    lines.push(`- Finished trades: ${j.finished} of ${GRADUATE_AFTER}` + (j.finished ? `, ${pct(j.winRate)} won, average ${sign(j.avgR)}` : ""));
    lines.push(`- Open now: ${open ? `${open.dir === "long" ? "buy" : "short"} at ${usd(open.entry)}, stop ${usd(open.stop)}, target ${usd(open.target)}` : "none"}`);
    const recent = fin.slice(-5).reverse();
    if (recent.length) { lines.push("- Latest:"); for (const t of recent) lines.push(`  - ${day(t.exitTime)}: ${t.status}, ${sign(t.r)}`); }
    lines.push("");
  }
  return lines.join("\n");
}

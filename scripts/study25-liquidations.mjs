// scripts/study25-liquidations.mjs (study 25, Dec 4): liquidation flush, selling dries up, buy side returns. Rules pre-registered in memory/overhaul-plan.md.
// DIR=/tmp/coll node scripts/study25-liquidations.mjs
import fs from "fs";
const DIR = process.env.DIR || "/tmp/coll", Q = 15 * 60e3, MIN = 60e3;
const lines = (re) => fs.readdirSync(DIR).filter((f) => re.test(f)).sort().flatMap((f) => fs.readFileSync(`${DIR}/${f}`, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean));
const seen = new Set(), liq = lines(/^liq-/).filter((x) => { const k = `${x.ts}|${x.px}|${x.sz}`; if (seen.has(k)) return false; seen.add(k); return true; });
const snaps = lines(/^market-/).filter((x) => x.cb && x.cb.mid).sort((a, b) => a.t - b.t);
console.log(`liquidations ${liq.length}, snapshots ${snaps.length}, ${new Date(snaps[0].t).toISOString().slice(0, 16)} to ${new Date(snaps.at(-1).t).toISOString().slice(0, 16)}`);
const bk = new Map(); for (const x of liq) { if (!(x.side === "sell" && x.pos === "long")) continue; const k = Math.floor(x.ts / Q) * Q; bk.set(k, (bk.get(k) || 0) + x.sz); }
const t0 = Math.floor(liq.reduce((m, x) => Math.min(m, x.ts), Infinity) / Q) * Q, t1 = Math.floor(snaps.at(-1).t / Q) * Q;
const L = (k) => bk.get(k) || 0, med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const near = (t) => { let lo = 0, hi = snaps.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (snaps[m].t < t) lo = m + 1; else hi = m; } let best = null; for (const i of [lo - 1, lo]) if (snaps[i] && Math.abs(snaps[i].t - t) <= 3 * MIN && (!best || Math.abs(snaps[i].t - t) < Math.abs(best.t - t))) best = snaps[i]; return best; };
const HOLDS = [15, 30, 60, 120], COST = 0.2, COST2 = 0.12, f = (v) => (v >= 0 ? "+" : "") + v.toFixed(2), avg = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
const events = []; let skipped = 0;
for (let k = t0 + 96 * Q; k <= t1 - 3 * Q; k += Q) {
  const v = L(k); if (!(v > 0)) continue;
  const prior = []; for (let j = k - 96 * Q; j < k; j += Q) prior.push(L(j)); if (v < 4 * med(prior)) continue;
  let big = true; for (let j = k - 24 * Q; j < k; j += Q) if (L(j) >= v) { big = false; break; } if (!big) continue;
  if (!(L(k + Q) < 0.5 * v && L(k + 2 * Q) < 0.5 * v)) continue;
  const chk = k + 3 * Q, s0 = near(chk); if (!s0) { skipped++; continue; }
  const bid = s0.cb["b0.25"], ask = s0.cb["a0.25"], buyBook = bid >= 1.1 * ask;
  events.push({ k, chk, p0: s0.cb.mid, buyBook, v });
}
console.log(`flush + exhaustion events: ${events.length} (skipped for no price: ${skipped}); with the buy-side book: ${events.filter((e) => e.buyBook).length}`);
const run = (name, E) => {
  for (const h of HOLDS) { const r = []; for (const e of E) { const s1 = near(e.chk + h * MIN); if (!s1) continue; r.push((s1.cb.mid / e.p0 - 1) * 100); }
    if (!r.length) { console.log(`${name} ${h}m: no usable events`); continue; }
    console.log(`${name} ${h}m: n=${r.length} gross avg ${f(avg(r))}% | net 0.20% ${f(avg(r) - COST)}% | net 0.12% ${f(avg(r) - COST2)}% | up ${Math.round(100 * r.filter((x) => x > 0).length / r.length)}% | median ${f(r.sort((a, b) => a - b)[Math.floor(r.length / 2)])}%`); }
};
run("L  ", events); run("L+B", events.filter((e) => e.buyBook));
console.log("--- baseline: every snapshot, same holds ---");
for (const h of HOLDS) { const r = []; for (let i = 0; i < snaps.length; i += 5) { const s1 = near(snaps[i].t + h * MIN); if (s1) r.push((s1.cb.mid / snaps[i].cb.mid - 1) * 100); } console.log(`base ${h}m: n=${r.length} gross avg ${f(avg(r))}% up ${Math.round(100 * r.filter((x) => x > 0).length / r.length)}%`); }
console.log("--- the events ---"); for (const e of events) console.log(new Date(e.chk).toISOString().slice(0, 16), "price", e.p0.toFixed(0), "book buy-side", e.buyBook, "flush size", e.v.toFixed(0));

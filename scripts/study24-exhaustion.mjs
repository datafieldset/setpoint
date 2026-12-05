// scripts/study24-exhaustion.mjs (study 24, Dec 4): Na's exhaustion reversal. Rules are pre-registered in memory/overhaul-plan.md.
// F=<BTC_15m_tb.json> DAYS=/tmp/days.json node scripts/study24-exhaustion.mjs
import fs from "fs";
const B = JSON.parse(fs.readFileSync(process.env.F)), days = JSON.parse(fs.readFileSync(process.env.DAYS || "/tmp/days.json")), N = B.length;
const COST = 0.2, H4 = 4 * 3600e3, Q = 15 * 60e3, D = 864e5, CAP = 7 * D;
const dayIdx = new Map(days.map((d, i) => [d.time, i]));
const avgAt = (k, t) => { // mean of the last k finished daily closes before the UTC day of t, or null
  const ds = Math.floor(t / D) * D; let i = dayIdx.get(ds - D); if (i == null || i + 1 < k) return null;
  let s = 0; for (let j = i - k + 1; j <= i; j++) s += days[j].close; return s / k;
};
// 4h bars from 15m
const bars4 = []; { let cur = null; for (let i = 0; i < N; i++) { const k = Math.floor(B[i].time / H4) * H4; if (!cur || cur.time !== k) { cur = { time: k, close: B[i].close, vol: 0, first: i, last: i }; bars4.push(cur); } cur.vol += B[i].vol; cur.close = B[i].close; cur.last = i; } }
const full = (b) => b.last - b.first === 15 && B[b.last].time + Q === b.time + H4; // all sixteen 15m bars present
const setups = []; // { t4: index, closeTime, S10, S15, r1, r2 }
for (let k = 30; k < bars4.length; k++) {
  const b = bars4[k]; if (!full(b)) continue;
  let low = true; for (let j = k - 30; j < k; j++) if (bars4[j].close <= b.close) { low = false; break; } if (!low) continue; // A: lowest close of the last 30 bars (this one included)
  let pv = 0; for (let j = k - 6; j < k; j++) pv = Math.max(pv, bars4[j].vol); if (!(b.vol < pv)) continue; // C
  const ct = b.time + H4, a50 = avgAt(50, ct), a200 = avgAt(200, ct), w = avgAt(1400, ct); if (a50 == null) continue;
  const under = (a50 - b.close) / a50 * 100; if (under < 10) continue; // B (S10 at least)
  setups.push({ k, ct, i15: b.last + 1, s15: under >= 15, r1: w != null && b.close < w, r2: w != null && b.close < w && a200 != null && a50 < a200, startIdx: b.first });
}
const share = (i) => (B[i].vol > 0 ? B[i].tb / B[i].vol : 0);
function trigger(s) { // first two-bar buy-share >= 55% inside 24h after the setup bar closes
  for (let i = s.i15 + 1; i < Math.min(N - 2, s.i15 + 96); i++) if (share(i - 1) >= 0.55 && share(i) >= 0.55 && B[i].close > B[i].open) return i;
  return -1;
}
function sim(i, lowFrom, E_mode) { // trigger bar i -> enter at open of i+1
  const e = i + 1; if (e >= N) return null; const E = B[e].open; let lo = Infinity; for (let j = lowFrom; j <= i; j++) lo = Math.min(lo, B[j].low);
  let stop = lo * 0.9975; const risk = E - stop, rp = risk / E * 100; if (!(rp >= 0.5 && rp <= 6)) return { skip: true, rp };
  const R = risk, tgt = E + 2 * R, dl = B[e].time + CAP; let hh = E, px = null, end = e;
  for (let j = e; j < N; j++) { end = j; if (B[j].time >= dl) { px = B[j].open; break; }
    if (B[j].low <= stop) { px = Math.min(stop, B[j].open); break; }
    if (E_mode === 3) { if (B[j].high >= tgt) { px = tgt; break; } } else { hh = Math.max(hh, B[j].high); if (hh >= E + R) stop = Math.max(stop, hh - (E_mode === 1 ? 1 : 1.5) * R); } }
  return px == null ? null : { r: (px - E) / E * 100 - COST, t: B[e].time, end, rp, e };
}
const avg = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1), f = (v) => (v >= 0 ? "+" : "") + v.toFixed(2);
const eras = [["17-19", 2017, 2019], ["20-21", 2020, 2021], ["22", 2022, 2022], ["23-24", 2023, 2024], ["25-26", 2025, 2026]];
const LOCK = Date.UTC(2025, 10, 7);
const trig = setups.map((s) => ({ ...s, ti: trigger(s) })).filter((s) => s.ti >= 0);
console.log(`setups ${setups.length}, with a trigger ${trig.length}`);
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
for (const S of [10, 15]) for (const Rg of [0, 1, 2]) for (const Ex of [1, 2, 3]) {
  const keep = (s) => (S === 15 ? s.s15 : true) && (Rg === 0 || (Rg === 1 ? s.r1 : s.r2));
  const T = []; let free = 0;
  for (const s of trig) { if (!keep(s) || s.ti < free) continue; const r = sim(s.ti, s.startIdx, Ex); if (!r || r.skip) continue; T.push(r); free = r.end; }
  const name = `S${S} R${Rg} E${Ex}`;
  if (T.length < 5) { console.log(`${name}: n=${T.length} (too few)`); continue; }
  const rs = T.map((t) => t.r).sort((a, b) => a - b), cut = Math.floor(rs.length * 0.05), wo = avg(rs.slice(0, rs.length - Math.max(1, cut)));
  const half = Math.floor(T.length / 2), h1 = avg(T.slice(0, half).map((t) => t.r)), h2 = avg(T.slice(half).map((t) => t.r));
  const ev = eras.map(([nm, a, b]) => { const x = T.filter((q) => { const y = new Date(q.t).getUTCFullYear(); return y >= a && y <= b; }); return x.length >= 8 ? `${nm} ${f(avg(x.map((q) => q.r)))}(${x.length})` : null; }).filter(Boolean).join(", ");
  const lock = T.filter((t) => t.t >= LOCK).map((t) => t.r);
  // luck: random entries from 15m bars with the same S and R gates, same stop distance (median risk), same exit
  const medRp = [...T.map((t) => t.rp)].sort((a, b) => a - b)[Math.floor(T.length / 2)];
  const pool = []; for (const s of setups) if (keep(s)) for (let i = s.i15; i < Math.min(N - 2, s.i15 + 96); i++) pool.push(i);
  let beat = 0, runs = 300; if (pool.length > T.length) for (let q = 0; q < runs; q++) { const v = []; for (let m = 0; m < T.length; m++) { const i = pool[Math.floor(rnd() * pool.length)]; const E = B[i + 1].open; const fake = { ...B[i] }; v.push(simRand(i, medRp, Ex)); } const vv = v.filter((x) => x != null); if (vv.length && avg(vv) < avg(T.map((t) => t.r))) beat++; }
  console.log(`${name}: n=${T.length} win ${Math.round(100 * T.filter((t) => t.r > 0).length / T.length)}% avg ${f(avg(rs))}% median ${f(rs[Math.floor(rs.length / 2)])}% w/o best5% ${f(wo)}% halves ${f(h1)}/${f(h2)} | eras ${ev || "none with 8+"} | lock ${lock.length ? f(avg(lock)) + "(" + lock.length + ")" : "none"} | luck beat ${pool.length > T.length ? Math.round(100 * beat / runs) + "%" : "n/a"}`);
}
function simRand(i, rp, Ex) { // random entry with a fixed stop distance of rp percent
  const e = i + 1; if (e >= N) return null; const E = B[e].open, R = E * rp / 100; let stop = E - R, hh = E; const tgt = E + 2 * R, dl = B[e].time + CAP;
  for (let j = e; j < N; j++) { if (B[j].time >= dl) return (B[j].open - E) / E * 100 - COST; if (B[j].low <= stop) return (Math.min(stop, B[j].open) - E) / E * 100 - COST;
    if (Ex === 3) { if (B[j].high >= tgt) return 2 * rp - COST; } else { hh = Math.max(hh, B[j].high); if (hh >= E + R) stop = Math.max(stop, hh - (Ex === 1 ? 1 : 1.5) * R); } }
  return null;
}

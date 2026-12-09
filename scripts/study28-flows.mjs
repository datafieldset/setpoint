// Study 28 (Dec 8): scheduled-money-flow clocks on BTC. Pre-registered in memory/overhaul-plan.md. Usage: BTC_DIR=/tmp/btc3 node scripts/study28-flows.mjs
import fs from "fs";
const DIR = process.env.BTC_DIR || ".", c5 = JSON.parse(fs.readFileSync(DIR + "/BTC_5m.json"));
const T0 = c5[0].time, M5 = 300e3, H = 3600e3, D = 864e5, SPLIT = Date.UTC(2024, 0, 1);
const pos = new Map(c5.map((b, i) => [b.time, i])); // the data has small gaps, so look bars up by time
const idx = (t) => (pos.has(t) ? pos.get(t) : -1);
// US daylight saving (second Sunday of March to first Sunday of November), used for New York and Chicago clock times
const nthSun = (y, m, n) => { const d = new Date(Date.UTC(y, m, 1)); const first = (7 - d.getUTCDay()) % 7; return Date.UTC(y, m, 1 + first + 7 * (n - 1)); };
const isDST = (t) => { const y = new Date(t).getUTCFullYear(); return t >= nthSun(y, 2, 2) + 7 * H && t < nthSun(y, 10, 1) + 6 * H; };
const utcOf = (dayStart, h, m, offHours) => dayStart + h * H + m * 60e3 - offHours * H; // local clock time on that UTC date -> UTC ms
// one trade. dir 1 long / -1 short. returns gross % or null
function trade(t, hold, dir, stopPct) {
  const i = idx(t), j = idx(t + hold); if (i < 0 || j < 0) return null;
  const e = c5[i].open, stop = dir > 0 ? e * (1 - stopPct / 100) : e * (1 + stopPct / 100);
  for (let k = i; k < j; k++) { const b = c5[k]; if (dir > 0 ? b.low <= stop : b.high >= stop) return -stopPct; }
  const x = c5[j].open; return (dir > 0 ? x / e - 1 : 1 - x / e) * 100;
}
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN), f2 = (v) => (isNaN(v) ? "n/a" : (v >= 0 ? "+" : "") + v.toFixed(3));
const days = []; for (let t = Math.floor(T0 / D) * D; t < c5.at(-1).time; t += D) days.push(t);
const split = (ev) => ({ train: ev.filter((x) => x.t < SPLIT), hold: ev.filter((x) => x.t >= SPLIT) });
const net = (arr, cost) => arr.map((x) => x.g - cost);
function evaluate(name, ev, note = "") {
  const { train, hold } = split(ev);
  const t4 = avg(net(train, 0.4)), h4 = avg(net(hold, 0.4)), t2 = avg(net(train, 0.2)), h2 = avg(net(hold, 0.2));
  const hn = net(hold, 0.4), srt = hn.slice().sort((a, b) => b - a), cut = avg(srt.slice(Math.ceil(hn.length * 0.05)));
  const half = hold.length >> 1, ha = avg(hn.slice(0, half)), hb = avg(hn.slice(half));
  const win = hold.length ? hn.filter((v) => v > 0).length / hn.length * 100 : NaN;
  return { name, note, nT: train.length, nH: hold.length, t2, t4, h2, h4, cut, ha, hb, win };
}
const pass = (r, thin = false) => r.t4 > 0 && r.h4 > 0 && r.ha > 0 && r.hb > 0 && r.cut > 0 && (thin ? r.nT + r.nH >= 30 : r.nT >= 100 && r.nH >= 30);
const show = (r) => `${r.name}: train ${r.nT}t ${f2(r.t4)}% (cost .4) / ${f2(r.t2)}% (.2) | hold ${r.nH}t ${f2(r.h4)}% (.4) / ${f2(r.h2)}% (.2), win ${isNaN(r.win) ? "n/a" : r.win.toFixed(0)}%, halves ${f2(r.ha)}/${f2(r.hb)}, no best 5% ${f2(r.cut)} ${pass(r) ? "PASS" : "fail"}`;
const persist = (rs) => { const k = rs.filter((r) => r.nT >= 50 && r.nH >= 20); const same = k.filter((r) => Math.sign(r.t4) === Math.sign(r.h4)).length; return `${same}/${k.length} (${(same / k.length * 100).toFixed(0)}%) kept their train sign in hold (about 50% = luck)`; };
const names = (a) => a.map((r) => r.name).join("; ");
let total = 0;
// A hour-of-day scan
{ const rs = []; for (let h = 0; h < 24; h++) for (const hold of [1, 4]) for (const dir of [1, -1]) {
    const ev = []; for (const d of days) { const t = d + h * H, g = trade(t, hold * H, dir, 1); if (g != null) ev.push({ t, g }); }
    rs.push(evaluate(`A ${String(h).padStart(2, "0")}:00 UTC hold ${hold}h ${dir > 0 ? "long" : "short"}`, ev)); }
  total += rs.length; const top = rs.filter((r) => r.nT >= 100).sort((a, b) => b.t4 - a.t4).slice(0, 3);
  console.log("== A hour-of-day scan (96 variants). " + persist(rs)); console.log("best 3 by train:"); top.forEach((r) => console.log("  " + show(r)));
  console.log("  variants positive in hold at .4 cost: " + rs.filter((r) => r.h4 > 0).length + " of " + rs.length + "; passing the full bar: " + rs.filter((r) => pass(r)).length);
  console.log("  funding clock check (00/08/16 UTC, +/-1h):"); rs.filter((r) => /^A (23|00|07|08|15|16):00/.test(r.name) && /hold 1h/.test(r.name)).forEach((r) => console.log("    " + show(r)));
}
// C US stock hours
{ const rs = [], defs = [["open 9:30 NY hold 60m", 9, 30, 60], ["open 9:30 NY hold 120m", 9, 30, 120], ["close 15:00 NY hold 60m", 15, 0, 60]];
  for (const [nm, hh, mm, mins] of defs) for (const dir of [1, -1]) { const ev = [];
    for (const d of days) { const wd = new Date(d).getUTCDay(); if (wd === 0 || wd === 6) continue; const off = isDST(d + 12 * H) ? -4 : -5, t = utcOf(d, hh, mm, off); const g = trade(t, mins * 60e3, dir, 1); if (g != null) ev.push({ t, g }); }
    rs.push(evaluate(`C ${nm} ${dir > 0 ? "long" : "short"}`, ev)); }
  total += rs.length; console.log("== C US stock hours (6 variants)"); rs.forEach((r) => console.log("  " + show(r)));
}
// D CME weekend gap proxy
{ const rs = []; for (const thr of [0.5, 1.0]) for (const hold of [12, 24]) { const ev = [];
    for (const d of days) { if (new Date(d).getUTCDay() !== 0) continue; const off = isDST(d + 12 * H) ? -5 : -6; // Chicago
      const tSun = utcOf(d, 17, 0, off), tFri = utcOf(d - 2 * D, 16, 0, off), i = idx(tSun), j = idx(tFri); if (i < 0 || j < 0) continue;
      const gap = (c5[i].open / c5[j].open - 1) * 100; if (Math.abs(gap) < thr) continue; const g = trade(tSun, hold * H, gap < 0 ? 1 : -1, 1.5); if (g != null) ev.push({ t: tSun, g }); }
    rs.push(evaluate(`D gap>=${thr}% hold ${hold}h`, ev)); }
  total += rs.length; console.log("== D CME weekend gap, spot proxy (4 variants)"); rs.forEach((r) => console.log("  " + show(r) + (pass(r) ? "" : "")));
}
// E day of the month
{ const rs = []; for (let dom = 1; dom <= 31; dom++) for (const dir of [1, -1]) { const ev = [];
    for (const d of days) { if (new Date(d).getUTCDate() !== dom) continue; const g = trade(d, 24 * H, dir, 1.5); if (g != null) ev.push({ t: d, g }); }
    rs.push(evaluate(`E day ${dom} ${dir > 0 ? "long" : "short"}`, ev)); }
  total += rs.length; const top = rs.filter((r) => r.nT >= 30).sort((a, b) => b.t4 - a.t4).slice(0, 3);
  console.log("== E day-of-month scan (62 variants), trades per variant are only ~48 train / ~35 hold, so the bar's 100-trade rule cannot be met. " + persist(rs.map((r) => ({ ...r, nT: 99, nH: 99 }))));
  console.log("best 3 by train:"); top.forEach((r) => console.log("  " + show(r)));
  console.log("  variants positive in hold at .4 cost: " + rs.filter((r) => r.h4 > 0).length + " of " + rs.length);
}
// F options expiry
{ const rs = [], last = [];
  for (let y = 2020; y <= 2026; y++) for (let m = 0; m < 12; m++) { let d = Date.UTC(y, m + 1, 0); while (new Date(d).getUTCDay() !== 5) d -= D; last.push(d); }
  for (const [nm, shift] of [["Thu08 to Fri08", -1], ["Fri08 to Sat08", 0]]) for (const dir of [1, -1]) { const ev = [];
    for (const d of last) { const t = d + shift * D + 8 * H, g = trade(t, D, dir, 1.5); if (g != null) ev.push({ t, g }); }
    rs.push(evaluate(`F expiry ${nm} ${dir > 0 ? "long" : "short"}`, ev)); }
  total += rs.length; console.log("== F monthly options expiry (4 variants, thin)"); rs.forEach((r) => console.log("  " + show(r).replace(/ (PASS|fail)$/, pass(r, true) ? " PASS(thin)" : " fail")));
}
console.log("total variants run: " + total);

// lib/crashFeed.js (v26.8)
//
// Crash Rider (lib/crash.js) reads Binance's market-data-only mirror (data-api.binance.vision; binance.com itself refuses US servers): about 400 hourly
// bars and 1400+ daily closes (two pages of 1000 days). If any page fails or the data has a hole the result is null and Crash Rider simply does not
// fire that run (fail closed: a missing feed must never invent a trade).
import { CRASH_NEED_BARS, CRASH_AVG_DAYS } from "./crash.js";

const BASE = "https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT";
const KEEP_MS = 60 * 1000;
let memo = { at: 0, data: null };

async function page(fetchFn, interval, limit, endTime) {
  const r = await fetchFn(`${BASE}&interval=${interval}&limit=${limit}&endTime=${endTime}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error("feed " + r.status);
  const raw = await r.json();
  if (!Array.isArray(raw)) throw new Error("bad feed");
  return raw;
}

// { h1: [{ time, open, high, low, close }], days: [{ time, close }] } (the last bar of each is still forming), or null.
export async function getCrashData(fetchFn = fetch, now = Date.now()) {
  if (memo.data && now - memo.at < KEEP_MS) return memo.data;
  try {
    const dayEnd = Math.floor(now / 864e5) * 864e5;
    const [h, d1, d2] = await Promise.all([page(fetchFn, "1h", 500, now), page(fetchFn, "1d", 1000, now), page(fetchFn, "1d", 1000, dayEnd - 1000 * 864e5)]);
    const map = new Map();
    for (const x of [...d2, ...d1]) map.set(Number(x[0]), { time: Number(x[0]), close: +x[4] });
    const days = [...map.values()].sort((a, b) => a.time - b.time);
    const h1 = h.map((x) => ({ time: Number(x[0]), open: +x[1], high: +x[2], low: +x[3], close: +x[4] }));
    if (h1.length < CRASH_NEED_BARS || days.length < CRASH_AVG_DAYS + 2) return null;
    memo = { at: now, data: { h1, days } };
    return memo.data;
  } catch {
    return null;
  }
}

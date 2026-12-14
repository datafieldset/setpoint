// app/api/market/route.js
// The Market Meter's data. Public, no account. Runs on the server (no CORS), Coinbase public market data, no key.
// GET /api/market?symbols=BTC&tf=5m  ->  { coins: [{ sym, candles }], fng, weekly200 }
// Rebuilt Dec 13: the old signal fields (signalBias, liveGate, regimeGate, risk, whale data) went with the signal system.

export const dynamic = "force-dynamic";
export const revalidate = 0;

import { isValidTf } from "../../../lib/timeframes.js";
import { fetchCandles, getWeekly200MA, fetchFng } from "../../../lib/marketContext.js";

function withTimeout(promise, ms, fallback) {
  return Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(fallback), ms))]);
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const symbols = (searchParams.get("symbols") || "BTC")
    .split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 6);
  const tfParam = searchParams.get("tf");
  const tf = isValidTf(tfParam) ? tfParam : "15m";

  const [coins, fng, weekly200] = await Promise.all([
    Promise.all(symbols.map(async (sym) => {
      try { return { sym, candles: await fetchCandles(sym, tf), error: null }; }
      catch (e) { return { sym, candles: [], error: e.message || "failed" }; }
    })),
    fetchFng(),
    withTimeout(getWeekly200MA().catch(() => null), 8000, null),
  ]);

  return Response.json(
    { coins, fng, weekly200 },
    { headers: { "cache-control": "no-store, no-cache, must-revalidate, max-age=0" } }
  );
}

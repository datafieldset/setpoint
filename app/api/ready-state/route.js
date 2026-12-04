// app/api/ready-state/route.js (v25.1)
//
// Extra live facts a signal's "How close is an alert" row needs that are not Coinbase candles. Today: Flow Rider's flow and 50-day state
// (lib/flow.js, from Binance's data-only mirror). GET returns { flow: { z, avg50, price, below } | null, crash: { chg24, price, avg200w, below, waiting } | null }. Cached for a minute by the feed
// itself (lib/flowFeed.js), so a burst of page loads does one set of requests. Nothing here writes to the database.
import { NextResponse } from "next/server";
import { getFlowData } from "../../../lib/flowFeed.js";
import { flowState } from "../../../lib/flow.js";
import { getCrashData } from "../../../lib/crashFeed.js";
import { crashState } from "../../../lib/crash.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let flow = null, crash = null, c = null;
  try { c = await getCrashData(); } catch { /* the rows are simply left out */ }
  try {
    const d = await getFlowData();
    if (d) flow = flowState(d.k15, d.days, Date.now(), c ? c.days : null); // v26.9: Flow Rider also reads the 200-week line
  } catch { /* the row is simply left out */ }
  try { // v26.8: Crash Rider's 24 hour change, 200-week line and any buy that is due (lib/crash.js)
    if (c) crash = crashState(c.h1, c.days, Date.now());
  } catch { /* the row is simply left out */ }
  return NextResponse.json({ flow, crash }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60" } });
}

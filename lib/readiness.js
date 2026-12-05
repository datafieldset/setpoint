// lib/readiness.js
//
// "How close is an alert" (v23.9, Nov 11, Na picked Option A of the Market Meter mockup). For each live signal that
// declares a `ready` kind in ALL_SIGNALS, say in plain words which of its checks are met right now and what it is
// still waiting for. Pure logic, no network or database. It reads the SAME rules the server runs (lib/trend.js
// analyze, lib/flush.js isFlushBar and flushPlan), so the meter cannot describe a rule the signal does not use.
//
// A new signal shows up in the meter by adding `ready: "<kind>"` to its ALL_SIGNALS entry. A new KIND of signal
// adds one function to READY below. The page never names a signal.
//
// Each function returns { badge, tone, lines: [{ ok, text }] }:
//   badge  short status on the right ("3 of 4 met", "Quiet", "Armed", "Ready")
//   tone   "wait" (amber), "quiet" (grey) or "go" (green)
//   lines  ok: true = a met check, false = the thing it is waiting on, null = plain information
import { TREND_TFS, precompute, analyze, RSI_BUY, ADX_MIN, STRETCH_MAX } from "./trend.js";
import { FLOW_Z, FLOW_RSI_MIN } from "./flow.js";
import { CALM_MAX_ATR_PCT } from "./calmRider.js";
import { P as FP } from "./fast.js";

const usd = (v) => "$" + Math.round(v).toLocaleString("en-US");
const pct = (v) => Math.abs(v).toFixed(1) + "%";

// Split exchange candles into finished bars and the one still forming.
function split(candles, baseMs, now) {
  const done = [], rest = [];
  for (const c of candles || []) (c.time + baseMs <= now ? done : rest).push(c);
  return { done, forming: rest.length ? rest[rest.length - 1] : null };
}

// Plain-English wording for each check analyze() can return. A key that is not listed falls back to the check's own label.
const TREND_WORDS = {
  avg200: (c, a) => {
    const d = a.sma ? (a.price / a.sma - 1) * 100 : null;
    if (d === null) return c.ok ? "Above its 200-day line" : "Waiting: price needs to be above its 200-day line";
    return c.ok ? `Above its 200-day line, by ${pct(d)}` : `Waiting: price needs to get back above its 200-day line (now ${pct(d)} under)`;
  },
  rsi: (c) => (c.ok ? "Buyers are in control" : `Waiting: buyers need to take control (momentum ${Math.round(c.value ?? 0)}, needs ${RSI_BUY})`),
  adx: (c) => (c.ok ? "The move has real strength (fast moves count, up or down)" : `Waiting: the trend needs to get stronger (strength ${Math.round(c.value ?? 0)}, needs ${ADX_MIN})`),
  stretch: (c, a) => {
    const d = a.sma ? (a.price / a.sma - 1) * 100 : null;
    if (c.ok && d !== null && d <= 0) return "Not stretched above the line (price is below the line)";
    return c.ok ? "Not stretched too far above the line" : `Waiting: price is stretched too far above its 200-day line (${d === null ? "over" : pct(d)}, limit ${Math.round(STRETCH_MAX * 100)}%)`;
  },
};

// Trend-style signals (buys on a TREND_TFS chart). ctx: { candles, sma, now }.
function trendReady(entry, ctx) {
  const tf = entry.tfs && entry.tfs[0];
  const cfg = TREND_TFS[tf];
  if (!cfg || cfg.retired || !ctx.candles || !(ctx.sma > 0)) return null;
  const { done } = split(ctx.candles, cfg.baseSec * 1000, ctx.now);
  if (done.length < cfg.N + 16) return null;
  const a = analyze(cfg, done, precompute(done), done.length - 1, null, { sma: ctx.sma, htf: null });
  if (!a) return null;
  const conds = a.bull.conds;
  const lines = conds.map((c) => ({ ok: !!c.ok, text: (TREND_WORDS[c.key] || ((x) => (x.ok ? x.label : `Waiting: ${x.label}`)))(c, a) }));
  lines.sort((x, y) => Number(y.ok) - Number(x.ok)); // met checks first, the waiting ones last
  const met = conds.filter((c) => c.ok).length;
  if (met === conds.length) {
    lines.push({ ok: null, text: `Every check is met. If they are still met when the next ${cfg.label} candle opens, it buys.` });
    return { badge: "Ready", tone: "go", lines };
  }
  return { badge: `${met} of ${conds.length} met`, tone: "wait", lines };
}

// Flow Rider (lib/flow.js): three checks, read from ctx.extra.flow (the page gets it from /api/ready-state). Same three tests the server runs (v26.0 added the RSI check).
function flowReady(entry, ctx) {
  const fl = ctx.extra && ctx.extra.flow;
  if (!fl || !(fl.avg50 > 0)) return null;
  const strength = Math.max(0, -fl.z), need = -FLOW_Z, heavy = fl.z <= FLOW_Z;
  const d = ((fl.price - fl.avg50) / fl.avg50) * 100;
  const lines = [
    { ok: heavy, text: heavy ? `Heavy selling over the last 24 hours (${strength.toFixed(1)} on a scale where ${need} or more counts)` : `Waiting: selling over the last 24 hours is only ${strength.toFixed(1)} on a scale where ${need} or more counts` },
    { ok: fl.below, text: fl.below ? `Price is under its 50-day line (${usd(fl.avg50)}, ${pct(d)} below)` : `Waiting: price needs to drop under its 50-day line (${usd(fl.avg50)}, ${pct(d)} above)` },
    ...(fl.rsi != null ? [{ ok: fl.rsi > FLOW_RSI_MIN, text: fl.rsi > FLOW_RSI_MIN ? `Momentum is not washed out yet (RSI ${fl.rsi.toFixed(0)}, it needs to be above ${FLOW_RSI_MIN})` : `Waiting: the drop already looks washed out (RSI ${fl.rsi.toFixed(0)}, it needs to be above ${FLOW_RSI_MIN})` }] : []),
  ];
  if (fl.avg200w > 0) { const d2 = ((fl.price - fl.avg200w) / fl.avg200w) * 100; lines.push({ ok: fl.price >= fl.avg200w, text: fl.price >= fl.avg200w ? `Price is not under its 200-week line (${usd(fl.avg200w)}, ${pct(d2)} above). This short has lost money there` : `Waiting: it does not sell short while price is under its 200-week line (${usd(fl.avg200w)}, ${pct(d2)} below). That is where bounces happen` }); }
  lines.sort((x, y) => Number(y.ok) - Number(x.ok));
  const met = lines.filter((l) => l.ok).length, total = lines.length;
  if (met === total) { lines.push({ ok: null, text: `${total === 4 ? "All four" : total === 3 ? "All three" : "Both"} checks are met. It sells short at the open of the next 15 minute candle.` }); return { badge: "Ready", tone: "go", lines }; }
  return { badge: met ? `${met} of ${total} met` : "Quiet", tone: met ? "wait" : "quiet", lines };
}

// Calm Rider (lib/calmRider.js): one check, read from the 1 hour candles. Same number the server's gate reads.
function calmReady(entry, ctx) {
  if (!ctx.candles) return null;
  const { done } = split(ctx.candles, 3600 * 1000, ctx.now);
  if (done.length < 30) return null;
  const atr = precompute(done).atr[done.length - 1];
  const last = done[done.length - 1];
  if (!(atr > 0) || !(last.close > 0)) return null;
  const ap = (atr / last.close) * 100, calm = ap < CALM_MAX_ATR_PCT;
  if (calm) return { badge: "Calm", tone: "wait", lines: [{ ok: true, text: `The market is calm (the normal 1 hour swing is ${ap.toFixed(2)}% of price, the limit is ${CALM_MAX_ATR_PCT}%)` }, { ok: null, text: "It buys when a 30 minute or 1 hour candle closes up by more than its usual amount." }] };
  return { badge: "Quiet", tone: "quiet", lines: [{ ok: false, text: `Waiting: the market is too swingy for this one (the normal 1 hour swing is ${ap.toFixed(2)}% of price, it needs to be under ${CALM_MAX_ATR_PCT}%)` }] };
}

// Breakdown Rider (lib/breakdown.js): three checks read from ctx.extra.breakdown (the page gets it from /api/ready-state).
function breakdownReady(entry, ctx) {
  const b = ctx.extra && ctx.extra.breakdown;
  if (!b || !(b.a200 > 0)) return null;
  const lines = [
    { ok: b.below, text: b.below ? `Price is under its 50-day (${usd(b.a50)}) and 200-day (${usd(b.a200)}) lines` : `Waiting: price needs to be under both its 50-day (${usd(b.a50)}) and 200-day (${usd(b.a200)}) lines` },
    { ok: b.dropPct >= 12, text: b.dropPct >= 12 ? `Price is ${b.dropPct.toFixed(0)}% under its 7-day high (${usd(b.hi7)}), a real crash (needs 12%)` : `Waiting: price is ${Math.max(0, b.dropPct).toFixed(0)}% under its 7-day high (${usd(b.hi7)}), a crash needs 12%` },
    { ok: b.broke, text: b.broke ? `The last 4 hour candle closed under the lowest low of the 24 before it (${usd(b.low24)})` : `Waiting: a 4 hour candle has to close under the lowest low of the last 24 candles (${usd(b.low24)})` },
  ];
  lines.sort((x, y) => Number(y.ok) - Number(x.ok));
  const met = lines.filter((l) => l.ok).length;
  if (met === 3) lines.push({ ok: null, text: "All three checks are met. It sells short while the next 4 hour candle is open." });
  return { badge: met ? `${met} of 3 met` : "Quiet", tone: met === 3 ? "go" : met ? "wait" : "quiet", lines };
}

// Hush Rider (lib/calmRider.js, dir "bear"): the same one calm check as Calm Rider, for the short side.
function hushReady(entry, ctx) {
  const r = calmReady(entry, ctx); if (!r) return null;
  if (r.tone === "wait") { r.lines[1] = { ok: null, text: "It sells short when a 1 hour candle closes down by more than its usual amount." }; }
  return r;
}

// Washout Rider (lib/fast.js): four checks read from ctx.extra.fast (the page gets it from /api/ready-state), then it waits for buy volume on the 15 minute chart.
function washoutReady(entry, ctx) {
  const f = ctx.extra && ctx.extra.fast;
  if (!f || !(f.price > 0)) return null;
  const lines = [
    { ok: f.below200 && f.cross, text: f.below200 && f.cross ? "Price is under its 200-day line and the 50-day is under the 200-day (a death cross)" : "Waiting: it needs price under its 200-day line and the 50-day under the 200-day (a death cross)" },
    { ok: f.dropPct >= FP.WASH_DROP_PCT, text: f.dropPct >= FP.WASH_DROP_PCT ? `Price is ${f.dropPct.toFixed(0)}% under its 7-day high (needs ${FP.WASH_DROP_PCT}%)` : `Waiting: price is ${Math.max(0, f.dropPct).toFixed(0)}% under its 7-day high, it needs ${FP.WASH_DROP_PCT}%` },
    { ok: f.newLow, text: f.newLow ? "The last 1 hour candle set the lowest low of the past 48 hours" : "Waiting: a 1 hour candle has to set the lowest low of the past 48 hours" },
    { ok: f.newLow && f.closeFrac >= FP.WASH_CLOSE_FRAC, text: f.newLow && f.closeFrac >= FP.WASH_CLOSE_FRAC ? "That candle closed well off its low (selling ran out of steam)" : "Waiting: that low candle has to close in the top part of its range, not at the bottom" },
  ];
  lines.sort((x, y) => Number(y.ok) - Number(x.ok));
  const met = lines.filter((l) => l.ok).length;
  if (met === 4) lines.push({ ok: null, text: "All four are met. It buys when a 15 minute candle closes up on a burst of buying volume, within 3 hours." });
  return { badge: met ? `${met} of 4 met` : "Quiet", tone: met === 4 ? "go" : met ? "wait" : "quiet", lines };
}

// Slide Rider (lib/fast.js): three checks read from ctx.extra.fast.
function slideReady(entry, ctx) {
  const f = ctx.extra && ctx.extra.fast;
  if (!f || !(f.price > 0)) return null;
  const lines = [
    { ok: f.below200 && f.below50, text: f.below200 && f.below50 ? "Price is under its 50-day and 200-day lines" : "Waiting: price needs to be under both its 50-day and 200-day lines" },
    { ok: f.dropPct >= FP.SLIDE_DROP_PCT, text: f.dropPct >= FP.SLIDE_DROP_PCT ? `Price is ${f.dropPct.toFixed(0)}% under its 7-day high, a real crash (needs ${FP.SLIDE_DROP_PCT}%)` : `Waiting: price is ${Math.max(0, f.dropPct).toFixed(0)}% under its 7-day high, a crash needs ${FP.SLIDE_DROP_PCT}%` },
    { ok: f.brokeLow, text: f.brokeLow ? "The last 1 hour candle closed under the lowest low of the 48 before it" : "Waiting: a 1 hour candle has to close under the lowest low of the last 48 hours" },
  ];
  lines.sort((x, y) => Number(y.ok) - Number(x.ok));
  const met = lines.filter((l) => l.ok).length;
  if (met === 3) lines.push({ ok: null, text: "All three checks are met. It sells short while the next 1 hour candle is open." });
  return { badge: met ? `${met} of 3 met` : "Quiet", tone: met === 3 ? "go" : met ? "wait" : "quiet", lines };
}

export const READY = { trend: trendReady, flow: flowReady, calm: calmReady, breakdown: breakdownReady, hush: hushReady, washout: washoutReady, slide: slideReady };
// Kinds whose row needs extra live facts beyond the chart candles (the page fetches /api/ready-state once for them).
export const READY_EXTRA = { flow: true, breakdown: true, washout: true, slide: true };

// Which chart a signal's readiness needs (the page fetches Bitcoin candles for these).
export const readyTf = (entry) => (entry && entry.ready && entry.tfs && entry.tfs[0]) || null;

// entry: an ALL_SIGNALS entry with `ready`. ctx: { candles, sma, now, open }. Returns null when it cannot be worked out (then the page shows nothing).
export function signalReadiness(entry, ctx) {
  if (!entry || !READY[entry.ready]) return null;
  if (ctx.open) return { badge: "Alert open", tone: "go", lines: [{ ok: null, text: `A Bitcoin trade is running on the ${ctx.tf || "same"} chart. See Open Alerts.` }] };
  try { return READY[entry.ready](entry, ctx); } catch { return null; }
}

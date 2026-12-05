// lib/brand.js
//
// Customer-facing names for each signal type. Internal labels ("RSI
// oversold", "Volume spike") point at specific, real technical concepts,
// which matters for us building and improving them, but customers aren't
// here to become signal experts, they're paying for the signal itself.
// This is the one, single place that translation happens, so the public
// Watch Live page and any future customer-facing surface stay consistent
// with each other automatically.
//
// Only the signal types that have actually earned a verified brand name
// so far are listed here. Anything not yet named falls back to its raw
// internal label, that's a real, visible gap, a signal showing up
// unnamed on the live page is a genuine prompt to go name it, not a bug
// to hide.
export const BRAND_NAMES = {
  "Volume spike": "Surge",
  "Quiet accumulation": "Quiet Build",
  "RSI oversold": "Snapback",
  "RSI overbought": "Fade",
  "Volume building early": "Early Push",
  "Whale Flow": "Undertow",
  "Breakdown": "Slide",
  "Breakout": "Launch",
  "Grind Up": "Climb",
  "Reversal watch": "Rebound",
  // v23.9 (Nov 11, Na: "Trend & Bounce"): customer-facing names for the two live signals. The rows in signal_track keep the internal labels.
  "Swing Rider": "Trend",
  "Flush Rider": "Bounce",
  "Breakdown Rider": "Breakdown",
  "Washout Rider": "Washout",
  "Slide Rider": "Slide",
  "Hush Rider": "Hush", // v27.6 (Dec 4): the crash-regime short
  "Flow Rider": "Pressure", // v25.1 (Nov 22): the heavy-selling short
  "Calm Rider": "Spark", // v25.2 (Nov 22): the calm-market momentum buy
  "Crash Rider": "Crash Buy", // v26.8 (Dec 3): the rare buy after a deep-fear drop
};

export function brandName(label) {
  return BRAND_NAMES[label] || label;
}

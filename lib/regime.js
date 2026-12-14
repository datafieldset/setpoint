// lib/regime.js
// The Market Meter's read of the market: trend vs range (ADX), how stretched or quiet price is (volatility), and the one combined stage.
// Moved out of lib/signals.js in the clean rebuild (Dec 13) so the Meter stands on its own. The math is unchanged.

function atrSeries(h, l, c, period = 14) {
  const n = c.length;
  const out = new Array(n).fill(null);
  if (n < period + 1) return out;
  const trs = new Array(n).fill(0);
  for (let i = 1; i < n; i++) trs[i] = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
  let a = trs.slice(1, period + 1).reduce((x, y) => x + y, 0) / period;
  out[period] = a;
  for (let i = period + 1; i < n; i++) {
    a = (a * (period - 1) + trs[i]) / period;
    out[i] = a;
  }
  return out;
}

export function volatilityMeter(candles, tfKey) {
  const n = candles.length;
  if (n < 60) return null; // needs real history for a 50-bar baseline plus lookback room
  const h = candles.map((c) => c.high), l = candles.map((c) => c.low), c = candles.map((c) => c.close);
  const atrS = atrSeries(h, l, c, 14);
  const i = n - 1;
  if (atrS[i] == null) return null;

  const baselineLen = 50;
  const start = Math.max(0, i - baselineLen + 1);
  const window = atrS.slice(start, i + 1).filter((v) => v != null);
  if (window.length < 20) return null;
  const baseline = window.reduce((a, b) => a + b, 0) / window.length;
  const ratio = baseline > 0 ? atrS[i] / baseline : 1;

  // Simple direction read: price relative to its own recent average, same
  // spirit as GainzAlgo's trend check, deliberately simple since this is
  // a supporting lean, not the main trend signal (that's the ADX-based
  // trendContext already used elsewhere in this file). Computed here,
  // before the exhaustion check below, since the real momentum-
  // deceleration check needs a real direction to check deceleration
  // against.
  const smaLen = Math.min(21, c.length);
  const sma = c.slice(-smaLen).reduce((a, b) => a + b, 0) / smaLen;
  const dir = c[i] > sma ? 1 : c[i] < sma ? -1 : 0;

  // Was the market in a real high-volatility stretch within the last 10
  // bars, and has ATR been declining for the last 5 bars straight since?
  let wasRecentlyHighVol = false;
  for (let j = Math.max(0, i - 10); j <= i; j++) {
    if (atrS[j] != null) {
      const localStart = Math.max(0, j - baselineLen + 1);
      const localWindow = atrS.slice(localStart, j + 1).filter((v) => v != null);
      const localBaseline = localWindow.length ? localWindow.reduce((a, b) => a + b, 0) / localWindow.length : baseline;
      if (localBaseline > 0 && atrS[j] / localBaseline >= 1.4) { wasRecentlyHighVol = true; break; }
    }
  }
  let declining = true;
  for (let j = i; j > i - 5 && j > 0; j--) {
    if (atrS[j] == null || atrS[j - 1] == null || atrS[j] > atrS[j - 1]) { declining = false; break; }
  }
  const volExhausted = wasRecentlyHighVol && declining;

  // Real, second read on exhaustion, reusing the exact same
  // momentum-deceleration check Reversal watch's confirmation logic
  // already relies on, not a new, separate implementation. Volatility
  // shrinking (above) and the actual directional push losing steam are
  // related but genuinely different things, a coin can still be posting
  // real, wide bars while each successive push gets smaller, or the
  // range can shrink while price keeps grinding the same direction at
  // the same real pace. Catching either one gives a fuller, more honest
  // "is this actually running out of steam" read than volatility alone.
  const lookback = tfKey === "5m" ? 24 : tfKey === "15m" ? 20 : tfKey === "30m" ? 16 : 14;
  const momentumExhausted = dir !== 0 && momentumDeceleration(c, dir > 0 ? "bull" : "bear", Math.min(lookback, n - 1));

  const exhausted = volExhausted || momentumExhausted;
  const regime = exhausted ? "exhaustion" : ratio >= 1.4 ? "expansion-strong" : ratio < 0.7 ? "compression" : "expansion-mild";

  let score = 50;
  if (regime === "exhaustion") score = dir > 0 ? 90 : dir < 0 ? 10 : 50;
  else if (regime !== "compression") {
    // v21.0 (Na, Nov 3): the lean used to be a fixed step (+10 or +25) for ANY gap above or below the 21-bar average, so price 0.03%
    // above it (a flat hour) showed the same +10 as price well above it. The lean now scales with the gap, measured in that coin's
    // own normal swing (baseline ATR) on that chart: a gap of 2x that swing or more is the full step, a tiny gap sits near the middle.
    // It is also cut in half unless the average itself is moving the same way (at least a quarter of a normal swing over the last 6
    // bars), because a bounce under a falling average, or a nudge over a flat one, is a weak lean. Exhaustion is unchanged.
    const maxStep = regime === "expansion-strong" ? 25 : 10;
    const gap = c[i] - sma;
    let frac = baseline > 0 ? Math.min(1, Math.abs(gap) / (2 * baseline)) : 0;
    if (c.length >= smaLen + 6) {
      const smaPrev = c.slice(-(smaLen + 6), -6).reduce((a2, b2) => a2 + b2, 0) / smaLen;
      const slope = sma - smaPrev;
      const sameWay = (slope > 0 && gap > 0) || (slope < 0 && gap < 0);
      if (!(sameWay && Math.abs(slope) >= 0.25 * baseline)) frac *= 0.5;
    }
    score = 50 + Math.sign(dir) * maxStep * frac;
  }
  // compression stays at the neutral 50, coiled, no lean either way

  const label = score >= 80 ? "Near top" : score >= 55 ? "Leaning high" : score <= 20 ? "Near bottom" : score <= 45 ? "Leaning low" : "Neutral";
  return { score: Math.round(score), regime, label, ratio, dir };
}

export function marketRegime(candles, tfKey) {
  const n = candles.length;
  if (n < 60) return null;
  const highs = candles.map((c) => c.high), lows = candles.map((c) => c.low), closes = candles.map((c) => c.close);
  const trend = adx(highs, lows, closes, 14);
  const vol = volatilityMeter(candles, tfKey);
  if (!trend || !vol) return null;

  let stage;
  if (trend.adx >= 20) {
    stage = trend.plusDI > trend.minusDI ? "bullish-trending" : "bearish-trending";
  } else if (vol.ratio >= 1.4) {
    stage = "high-volatility";
  } else if (vol.ratio < 0.7) {
    stage = "low-volatility";
  } else {
    stage = "sideways-ranging";
  }

  const phase = vol.regime === "exhaustion" ? "ending" : "building";

  // Real, direct, actionable language, the actual point of this whole
  // panel — not "what's the technical structure" but "is there a real
  // opportunity here, is this stretched enough to matter." Combines
  // stage and phase into one honest statement instead of two separate,
  // more technical lines that used to say the same thing twice.
  let label;
  if (stage === "bullish-trending") {
    label = phase === "ending" ? "Stretched to the upside, watch for a pullback" : "Real uptrend, room left to run";
  } else if (stage === "bearish-trending") {
    label = phase === "ending" ? "Stretched to the downside, watch for a bounce" : "Real downtrend, room left to fall";
  } else if (stage === "high-volatility") {
    label = phase === "ending" ? "Sharp swings may be fading" : "Sharp, choppy swings, no clear direction yet";
  } else if (stage === "low-volatility") {
    label = phase === "ending" ? "Exhausted and quiet, the last move has run out of steam" : "Genuinely quiet, could be setting up for a real move";
  } else {
    label = phase === "ending" ? "Squeezed tight, may be about to break" : "No real direction yet, waiting for a move";
  }

  // A real, graduated 1-5 stretch level, the actual improvement Na asked
  // for, built from the exact same trend and exhaustion read above, not
  // a second, separate approach. 1 is genuinely calm (real compression,
  // no trend), 5 is the meter's own strongest signal (real exhaustion),
  // with real trend strength (ADX) filling in the levels between.
  let level;
  if (vol.regime === "exhaustion") level = 5;
  else if (trend.adx >= 35) level = 4;
  else if (trend.adx >= 20) level = 3;
  else if (vol.regime === "compression") level = 1;
  else level = 2;

  return { stage, label, phase, level, adx: Math.round(trend.adx) };
}

export function adx(highs, lows, closes, period = 14) {
  const n = closes.length;
  if (n < period * 2 + 1) return null;
  const plusDM = [], minusDM = [], tr = [];
  for (let i = 1; i < n; i++) {
    const up = highs[i] - highs[i - 1];
    const down = lows[i - 1] - lows[i];
    plusDM.push(up > down && up > 0 ? up : 0);
    minusDM.push(down > up && down > 0 ? down : 0);
    tr.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1])));
  }
  const wilderSmooth = (arr) => {
    let s = arr.slice(0, period).reduce((a, b) => a + b, 0);
    const out = [s];
    for (let i = period; i < arr.length; i++) { s = s - s / period + arr[i]; out.push(s); }
    return out;
  };
  const sTR = wilderSmooth(tr), sPlus = wilderSmooth(plusDM), sMinus = wilderSmooth(minusDM);
  const plusDI = sPlus.map((v, i) => (sTR[i] > 0 ? 100 * v / sTR[i] : 0));
  const minusDI = sMinus.map((v, i) => (sTR[i] > 0 ? 100 * v / sTR[i] : 0));
  const dx = plusDI.map((v, i) => { const s = v + minusDI[i]; return s > 0 ? 100 * Math.abs(v - minusDI[i]) / s : 0; });
  if (dx.length < period) return null;
  let a = dx.slice(0, period).reduce((x, y) => x + y, 0) / period;
  for (let i = period; i < dx.length; i++) a = (a * (period - 1) + dx[i]) / period;
  return { adx: a, plusDI: plusDI[plusDI.length - 1], minusDI: minusDI[minusDI.length - 1] };
}

function momentumDeceleration(closes, dir, lookback) {
  const n = closes.length;
  if (n < lookback + 1 || lookback < 6) return false;
  const window = closes.slice(n - lookback, n);
  const step = Math.floor(lookback / 3);
  const seg1 = window[step] - window[0];
  const seg2 = window[step * 2] - window[step];
  const seg3 = window[window.length - 1] - window[step * 2];
  if (dir === "bull") return seg1 > 0 && seg2 > 0 && seg3 > 0 && seg3 < seg2 && seg2 < seg1;
  return seg1 < 0 && seg2 < 0 && seg3 < 0 && seg3 > seg2 && seg2 > seg1;
}

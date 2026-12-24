// lib/lab/indicators.js
// Small, plain indicator math for the Lab. Every function takes arrays (oldest first) and returns the value on the LAST bar.

export function sma(values, n) {
  if (values.length < n) return null;
  let s = 0;
  for (let i = values.length - n; i < values.length; i++) s += values[i];
  return s / n;
}

// Exponential average over the whole array, seeded with the first value. Returns the whole series.
export function emaSeries(values, n) {
  const k = 2 / (n + 1);
  const out = [];
  let prev = values[0];
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[0] : values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

export function ema(values, n) {
  if (values.length < n) return null;
  const s = emaSeries(values, n);
  return s[s.length - 1];
}


// Average true range on the last bar (simple average of the last n true ranges).
export function atr(candles, n = 14) {
  if (candles.length < n + 1) return null;
  let s = 0;
  for (let i = candles.length - n; i < candles.length; i++) {
    const c = candles[i], p = candles[i - 1];
    s += Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
  }
  return s / n;
}

export function highest(candles, n, offset = 0) {
  const end = candles.length - offset;
  if (end < n) return null;
  let h = -Infinity;
  for (let i = end - n; i < end; i++) h = Math.max(h, candles[i].high);
  return h;
}

export function lowest(candles, n, offset = 0) {
  const end = candles.length - offset;
  if (end < n) return null;
  let l = Infinity;
  for (let i = end - n; i < end; i++) l = Math.min(l, candles[i].low);
  return l;
}

export function stdev(values, n) {
  if (values.length < n) return null;
  const m = sma(values, n);
  let s = 0;
  for (let i = values.length - n; i < values.length; i++) s += (values[i] - m) ** 2;
  return Math.sqrt(s / n);
}

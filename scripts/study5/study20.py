# Study 20: crash-day entries (rules in memory/overhaul-plan.md, Dec 2). SD env needed.
import numpy as np, pandas as pd
from lib import *
s = load("k1h"); n = s.n; COST = 0.20
day = pd.Series(s.c, index=pd.to_datetime(s.t, unit="ms")).resample("1D").last().dropna()
sma200 = day.rolling(200).mean(); sma1400 = day.rolling(1400).mean()
d_of = lambda i: pd.Timestamp(s.t[i], unit="ms").floor("D") - pd.Timedelta(days=1)  # last finished day
def under(i, ma):
    v = ma.get(d_of(i)); return v is not None and not np.isnan(v) and s.c[i] < v
chg = np.full(n, np.nan); chg[24:] = (s.c[24:] / s.c[:-24] - 1) * 100
def events(thr):
    out, free = [], -1
    for i in range(24, n - 2):
        if i < free or chg[i] > -thr: continue
        out.append(i + 1); free = i + 72
    return out
gates = {"none": lambda i: True, "<200d": lambda i: under(i, sma200), "<200w": lambda i: under(i, sma1400)}
for thr in (5, 7):
    ev = events(thr); print(f"threshold {thr}%: {len(ev)} events, {len(set(pd.to_datetime(s.t[ev], unit='ms').strftime('%G-%V')))} separate weeks")
    for gname, g in gates.items():
        E = [i for i in ev if g(i - 1)]
        for dname, d in (("SHORT", -1), ("LONG", 1)):
            for exit_ in ("fix24", "fix72", "fix168", "br5/10"):
                T, R = [], []
                for i in E:
                    r = bracket(s, i, d, 5, 10, 168, COST) if exit_ == "br5/10" else fixed(s, i, d, int(exit_[3:]), COST)
                    if r is None: continue
                    T.append(s.t[i]); R.append(r[0] if isinstance(r, tuple) else r)
                def luck(rg, nn, d=d, exit_=exit_):
                    ii = rg.integers(24, n - 200, nn); out = []
                    for i in ii:
                        r = bracket(s, i, d, 5, 10, 168, COST) if exit_ == "br5/10" else fixed(s, i, d, int(exit_[3:]), COST)
                        if r is not None: out.append(r[0] if isinstance(r, tuple) else r)
                    return np.mean(out) if out else np.nan
                evaluate(f"P20 drop>{thr}% {dname} {exit_} gate {gname}", T, R, luck=luck, min_n=40)

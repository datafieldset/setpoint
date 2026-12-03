# Study 21: buy the drop under the 200-week (rules in memory/overhaul-plan.md, Dec 2). SD env needed.
import numpy as np, pandas as pd
from lib import *
s = load("k1h"); n = s.n; COST = 0.20
cbd = pd.read_pickle(f"{SD}/cbd.pkl"); dc = pd.Series(cbd.c.values, index=pd.DatetimeIndex(pd.to_datetime(cbd.t, unit="ms")).normalize())
sma = {"200w": dc.rolling(1400).mean(), "200d": dc.rolling(200).mean()}
def under(i, k):
    d = pd.Timestamp(s.t[i], unit="ms").normalize() - pd.Timedelta(days=1); v = sma[k].get(d)
    return v is not None and not np.isnan(v) and s.c[i] < v
ch24 = np.full(n, np.nan); ch24[24:] = (s.c[24:] / s.c[:-24] - 1) * 100
ch168 = np.full(n, np.nan); ch168[168:] = (s.c[168:] / s.c[:-168] - 1) * 100
trig = {"A24h-5": (ch24, -5, 72), "B7d-10": (ch168, -10, 168)}
def events(arr, thr, cd):
    out, free = [], -1
    for i in range(168, n - 2):
        if i < free or not arr[i] <= thr: continue
        out.append(i); free = i + cd
    return out
for tn, (arr, thr, cd) in trig.items():
    ev = events(arr, thr, cd)
    for gate in ("200w", "200d"):
        E = [i for i in ev if under(i, gate)]
        eps = sorted(set(pd.to_datetime(s.t[E], unit="ms").strftime("%Y-%m"))) if E else []
        print(f"\n{tn} gate<{gate}: {len(E)} events in {len(eps)} months")
        for delay in (0, 24, 48, 72):
            for hold in (72, 168):
                T, R = [], []
                for i in E:
                    e = i + 1 + delay; r = fixed(s, e, 1, hold, COST)
                    if r is None: continue
                    T.append(s.t[e]); R.append(r)
                def luck(rg, nn, hold=hold):
                    ii = rg.integers(24, n - 400, nn); return np.mean([fixed(s, i, 1, hold, COST) for i in ii])
                evaluate(f"P21 {tn} <{gate} wait{delay}h hold{hold//24}d", T, R, luck=luck, min_n=20)

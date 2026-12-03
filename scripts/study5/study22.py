# Study 22: stop for the crash buy (rules in memory/overhaul-plan.md, Dec 3). SD env needed.
import numpy as np, pandas as pd
from lib import *
exec(open("study21.py").read().split("for tn, (arr")[0].split("from lib import *")[1])
E = [i for i in events(ch24, -5, 72) if under(i, "200w")]
print("events", len(E))
for stop in (None, 8, 10, 12, 15):
    for tgt in (None, 20):
        R, T, M = [], [], []
        for i in E:
            e = i + 25
            r = bracket(s, e, 1, stop or 99, tgt or 999, 168, COST)
            if r is None: continue
            R.append(r[0]); T.append(s.t[e]); M.append(pd.Timestamp(s.t[e], unit="ms").strftime("%Y-%m"))
        R = np.array(R); worst = R.min(); mm = pd.Series(R).groupby(M).mean()
        print(f"stop {stop or 'none':>4} tgt {tgt or 'none':>4}: n={len(R)} win={(R>0).mean()*100:.0f}% avg={R.mean():+.2f}% median={np.median(R):+.2f}% worst={worst:+.1f}% stopped={(R<=-(stop or 99)-COST+0.01).sum()} avg without best month ({mm.idxmax()})={R[np.array(M)!=mm.idxmax()].mean():+.2f}%")

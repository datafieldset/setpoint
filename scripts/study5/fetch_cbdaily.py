# Daily BTC-USD closes from Coinbase back to 2015 (for a true 200-week average before 2021). Saves $SD/cbd.pkl. Usage: SD=... python3 fetch_cbdaily.py
import os, json, time, urllib.request, pandas as pd, datetime as D
SD = os.environ["SD"]; rows = []; end = D.datetime(2026, 12, 3)
while end > D.datetime(2015, 7, 1):
    start = end - D.timedelta(days=299)
    u = f"https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start={start.isoformat()}&end={end.isoformat()}"
    for k in range(4):
        try: rows += json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "x"}), timeout=30)); break
        except Exception: time.sleep(2)
    end = start; time.sleep(0.4)
df = pd.DataFrame(rows, columns=["t", "l", "h", "o", "c", "v"]).drop_duplicates("t").sort_values("t"); df["t"] *= 1000
df.to_pickle(f"{SD}/cbd.pkl"); print(len(df), pd.to_datetime(df.t.iloc[0], unit="ms"), pd.to_datetime(df.t.iloc[-1], unit="ms"))

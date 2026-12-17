"use client";
// app/lab/page.jsx
// The Lab, private to the admin. Every candidate strategy, how many live paper trades it has finished, and whether it has earned a place.
import { useEffect, useState } from "react";
import { METER_VARS } from "../components/meterCss.js";

const STATE = {
  testing: { label: "Testing", color: "var(--muted)" },
  graduated: { label: "Graduated", color: "var(--green)" },
  paused: { label: "Paused", color: "var(--amber)" },
  failed: { label: "Failed", color: "var(--red-soft)" },
};
const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
const r2 = (n) => (n >= 0 ? "+" : "") + n.toFixed(2) + "R";
const when = (iso) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function LabPage() {
  const [data, setData] = useState(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const res = await fetch("/api/lab/scoreboard", { cache: "no-store" });
        if (res.status === 403) { if (live) setDenied(true); return; }
        const json = await res.json();
        if (live) setData(json);
      } catch { /* try again on the next tick */ }
    };
    load();
    const t = setInterval(load, 60000);
    return () => { live = false; clearInterval(t); };
  }, []);

  return (
    <div className="lab">
      <style dangerouslySetInnerHTML={{ __html: METER_VARS + CSS }} />
      <div className="lab-wrap">
        <div className="lab-top">
          <a className="lab-back" href="/">← Setpoint</a>
          <span className="mono lab-tag">THE LAB · BITCOIN</span>
        </div>
        {denied ? (
          <div className="lab-card">Admin only.</div>
        ) : !data ? (
          <div className="lab-card">Loading…</div>
        ) : !data.ready ? (
          <div className="lab-card">The Lab database isn't connected yet. Add LAB_DATABASE_URL in Vercel (a separate Neon project) and this page comes alive.</div>
        ) : (
          <>
            <h1>Paper trades, real prices.</h1>
            <p className="lab-sub">A strategy graduates after {data.graduateAfter} finished trades with a positive average, after costs. You get an email the moment one does.</p>
            {data.strategies.map((s) => <Strategy key={s.id} s={s} need={data.graduateAfter} />)}
            {data.recent.length > 0 && (
              <section className="lab-card">
                <h2>Latest finished trades</h2>
                {data.recent.map((t) => (
                  <div key={t.id} className="lab-row">
                    <span>{data.strategies.find((x) => x.id === t.strategy)?.name}</span>
                    <span className="mono muted">{when(t.exit_at)}</span>
                    <span className={`mono ${t.r > 0 ? "up" : "down"}`}>{r2(Number(t.r))}</span>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Strategy({ s, need }) {
  const st = STATE[s.state];
  const pct = Math.min(100, (s.finished / need) * 100);
  return (
    <section className="lab-card">
      <div className="lab-head">
        <div>
          <h2>{s.name}</h2>
          <div className="muted">{s.idea}</div>
        </div>
        <span className="lab-state" style={{ color: st.color, borderColor: st.color }}>{st.label}</span>
      </div>
      <div className="lab-bar"><span style={{ width: `${pct}%` }} /></div>
      <div className="lab-stats">
        <div><span className="muted">Finished</span><b className="mono">{s.finished} / {need}</b></div>
        <div><span className="muted">Won</span><b className="mono">{s.finished ? (s.winRate * 100).toFixed(0) + "%" : "n/a"}</b></div>
        <div><span className="muted">Average</span><b className={`mono ${s.finished ? (s.avgR > 0 ? "up" : "down") : ""}`}>{s.finished ? r2(s.avgR) : "n/a"}</b></div>
      </div>
      {s.open && (
        <div className="lab-open">
          Open now: {s.open.dir === "long" ? "buy" : "short"} at <b className="mono">{usd(s.open.entry)}</b>, stop <span className="mono">{usd(s.open.stop)}</span>, target <span className="mono">{usd(s.open.target)}</span> <span className="muted">since {when(s.open.fired_at)}</span>
        </div>
      )}
    </section>
  );
}

const CSS = `
html,body{margin:0;background:#0A0F0D}
.lab{min-height:100vh;background:#0A0F0D;color:var(--text);font-family:'Inter',system-ui,sans-serif}
.lab-wrap{max-width:640px;margin:0 auto;padding:16px 16px 60px;display:flex;flex-direction:column;gap:12px}
.lab-top{display:flex;justify-content:space-between;align-items:center;padding:6px 0 10px}
.lab-back{color:var(--muted);text-decoration:none;font-size:14px}
.lab-tag{font-size:11px;letter-spacing:.14em;color:var(--green)}
.lab h1{font-size:30px;line-height:1.1;margin:4px 0 0;font-weight:800;letter-spacing:-.02em}
.lab-sub{color:var(--muted);margin:0 0 6px;font-size:14.5px;line-height:1.5}
.lab-card{background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:12px}
.lab-card h2{margin:0;font-size:17px}
.lab-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
.lab-state{font-size:12px;font-weight:700;border:1px solid;border-radius:999px;padding:3px 10px;white-space:nowrap}
.lab-bar{height:6px;border-radius:99px;background:var(--panel3);overflow:hidden}
.lab-bar span{display:block;height:100%;background:var(--green);border-radius:99px}
.lab-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.lab-stats div{display:flex;flex-direction:column;gap:2px;font-size:13px}
.lab-stats b{font-size:17px}
.lab-open{font-size:13.5px;line-height:1.5;border-top:1px solid var(--border);padding-top:10px}
.lab-row{display:grid;grid-template-columns:1fr auto auto;gap:12px;font-size:13.5px;align-items:center}
.muted{color:var(--muted);font-size:13px}
.up{color:var(--green-soft)}.down{color:var(--red-soft)}
`;

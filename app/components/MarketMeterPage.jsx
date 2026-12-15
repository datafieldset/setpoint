"use client";
// app/components/MarketMeterPage.jsx
//
// The public Market Meter page, shared by /watch (app/watch/page.jsx) and the dashboard (embedded inside the signed in account page, no second header).
// Rebuilt Dec 13: this page is now just the Meter. Bitcoin right now: the Market Meter card and the Price vs averages card.
// Signed out: Mood + Heavy volume and three of the four chart tabs are blurred behind "free account", and a sign-up card closes the page.
// Signed in: the same page with everything open.

import { useSession } from "next-auth/react";
import { APP_VERSION } from "../../lib/version.js";
import { LongTermLines, MeterCore } from "../components/MeterParts.jsx";
import { METER_VARS, METER_CSS, METER_LOCK_CSS } from "../components/meterCss.js";
import { useMarketMeter } from "../useMarketMeter.js";

const toUnlock = () => { try { document.getElementById("unlock")?.scrollIntoView({ behavior: "smooth", block: "start" }); } catch { /* ignore */ } };

export default function MarketMeterPage({ embedded = false, onBack }) {
  const { status } = useSession(); // "loading" | "authenticated" | "unauthenticated"
  const signedIn = embedded || status === "authenticated"; // inside the dashboard the viewer is always signed in
  const settled = embedded || status !== "loading"; // until the session answers, show neither the locked nor the open version
  const locked = !signedIn;
  const m = useMarketMeter();

  return (
    <div className="wm-page">
      {/* dangerouslySetInnerHTML: React escapes "&" in a style tag's text ("&amp;"), which breaks the font URL below and makes the server and browser HTML differ */}
      {[FONT_CSS, METER_VARS, METER_CSS, METER_LOCK_CSS, PAGE_CSS].map((css, i) => <style key={i} dangerouslySetInnerHTML={{ __html: css }} />)}

      <div className="wm-wrap">
        {embedded ? (
          onBack ? <div className="wm-top"><button type="button" className="wm-ghost" onClick={onBack}>← Back</button></div> : null
        ) : (
        <div className="wm-top">
          <a className="wm-brand" href="/"><span className="wm-logo" /><span className="wm-word">SETPOINT<b>ALERTS</b></span></a>
          <a className="wm-ghost" href={signedIn ? "/" : "/?signin=1"}>{signedIn ? "My account" : "Sign in"}</a>
        </div>
        )}

        <header className="wm-hero">
          <div className="wm-eyebrow mono"><span className="wm-dot" />MARKET METER · LIVE</div>
          <h1>The whole market, <span>one glance.</span></h1>
          <p>The lines, the pressure, and the swings, all in one place.</p>
          {!settled ? null : locked ? (
            <>
              <a className="wm-cta" href="/?signup=watch">Unlock the Meter, free</a>
              <div className="wm-fine">Free account. No card.</div>
            </>
          ) : embedded ? null : (
            <a className="wm-cta" href="/">Open your account</a>
          )}
        </header>

        {/* ---- Bitcoin right now ---- */}
        {m.loaded && settled ? (
          <>
            <div className="mm-panel">
              <div className="mm-head">
                <span className="mm-title">Market Meter</span>
                <span className="mm-sub wm-live"><span className="wm-dot" />Live · Bitcoin</span>
              </div>
              <MeterCore meter={m.meter} moves={m.moves} fng={m.fng} netFlow={m.netFlow} locked={locked} onLocked={toUnlock} />
            </div>
            <LongTermLines weekly200={m.weekly200} price={m.price} locked={locked} onLocked={toUnlock} />
            {m.fng && (
              <div className="wm-credit">Mood is the Fear &amp; Greed Index, via <a href="https://alternative.me/crypto/fear-and-greed-index/" target="_blank" rel="noopener noreferrer">Alternative.me</a></div>
            )}
          </>
        ) : (
          <div className="mm-panel wm-boot">{m.failed && !m.loaded ? "Couldn't read the market just now. It will try again in a minute." : "Reading the market…"}</div>
        )}

        {settled && locked ? (
          <section className="wm-unlock" id="unlock">
            <h2>Unlock the Meter. Free.</h2>
            <ul>
              <li><Tick />The four moves: 15m, 1h, 1d, 1w</li>
              <li><Tick />Mood and heavy volume, in full</li>
              <li><Tick />All four price-vs-averages charts</li>
            </ul>
            <a className="wm-cta" href="/?signup=watch">Create a free account</a>
            <a className="wm-alt" href="/?signin=1">Already have an account? Sign in →</a>
            <div className="wm-fine">No card.</div>
          </section>
        ) : null}

        <div className="wm-foot">Updates every minute. Context, not financial advice. <span className="mono">v{APP_VERSION}</span></div>
      </div>
    </div>
  );
}

function Tick() {
  return (
    <svg aria-hidden="true" className="wm-tick" width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="var(--green)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8.5l3.2 3L13 4.5" /></svg>
  );
}

const FONT_CSS = "@import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,800&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;700&display=swap');";

const PAGE_CSS = `
html,body{margin:0;background:#0A0F0D}
.wm-page{background:#0A0F0D;color:var(--text);font-family:Inter,system-ui,sans-serif;min-height:100vh;-webkit-font-smoothing:antialiased}
.wm-wrap{max-width:560px;margin:0 auto;padding:0 16px 48px;display:flex;flex-direction:column;gap:28px}
.wm-page h1,.wm-page h2{font-family:'Bricolage Grotesque',Inter,sans-serif;font-weight:800;margin:0;letter-spacing:-.02em}
.wm-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:16px}
.wm-brand{display:flex;align-items:center;gap:8px;text-decoration:none;color:var(--text)}
.wm-logo{width:22px;height:22px;border-radius:6px;background:var(--green);flex:none}
.wm-word{font-family:'Bricolage Grotesque',Inter,sans-serif;font-weight:800;font-size:17px;letter-spacing:.02em}
.wm-word b{color:var(--green);font-weight:800}
.wm-ghost{min-height:44px;padding:0 14px;display:flex;align-items:center;border:1px solid var(--border);border-radius:10px;font-size:14px;font-weight:500;color:var(--text);text-decoration:none}
.wm-ghost:hover{background:var(--panel2)}
.wm-hero{display:flex;flex-direction:column;gap:14px}
.wm-eyebrow{font-size:12px;letter-spacing:.14em;color:var(--green-soft);display:flex;align-items:center;gap:8px}
.wm-dot{width:7px;height:7px;border-radius:50%;background:var(--green);display:inline-block}
.wm-hero h1{font-size:42px;line-height:1.04}
.wm-hero h1 span{color:var(--green)}
.wm-hero p{margin:0;font-size:16px;line-height:1.5;color:var(--muted)}
.wm-cta{min-height:48px;display:flex;align-items:center;justify-content:center;background:var(--green);color:#04130C;border-radius:12px;font-weight:600;font-size:16px;text-decoration:none}
.wm-cta:hover{background:#2BE595}
.wm-fine{font-size:13px;line-height:1.45;color:var(--muted)}
.wm-live{display:flex;align-items:center;gap:6px;color:var(--green-soft)}
.wm-live .wm-dot{width:6px;height:6px}
.wm-page .mm-panel{margin-bottom:0}
.wm-page .w200-panel{margin-bottom:0}
.wm-boot{color:var(--muted);font-size:14px}
.wm-credit{font-size:12px;color:var(--dim);margin-top:-16px}
.wm-credit a{color:var(--muted)}
.up{color:var(--green)}
.down{color:var(--red)}
.wm-note{font-size:14px;line-height:1.5;color:var(--muted)}
.wm-unlock{background:var(--panel);border:1px solid var(--green);border-radius:18px;padding:22px 18px;display:flex;flex-direction:column;gap:16px;scroll-margin-top:16px}
.wm-unlock h2{font-size:28px;line-height:1.1}
.wm-unlock ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:10px;font-size:15px;line-height:1.4}
.wm-unlock li{display:flex;gap:10px}
.wm-tick{flex:none;margin-top:1px}
.wm-alt{font-size:14px;color:var(--muted);text-decoration:none;text-align:center;min-height:44px;display:flex;align-items:center;justify-content:center}
.wm-foot{font-size:13px;line-height:1.5;color:var(--muted);text-align:center}
@media(max-width:380px){.wm-hero h1{font-size:36px}}
`;

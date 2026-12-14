// app/appCss.js
// Styles for the signed in account page, the sign in screen and the admin page. Pruned in the Dec 13 rebuild to what those use.
// The Market Meter has its own styles (app/components/meterCss.js and the page styles inside MarketMeterPage.jsx).
export const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700;12..96,800&family=Montserrat:wght@800&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600;700&display=swap');
:root{
  --green:#00D179; --green-soft:#5EE9AE; --green-dim:rgba(0,209,121,.14);
  --red:#FF5C6C; --red-soft:#FF9AA3; --red-dim:rgba(255,92,108,.13);
  --amber:#F5B851; --amber-dim:rgba(245,184,81,.13);
  --ink:#080B0A; --panel:#0F1513; --panel2:#151E1A; --panel3:#1A2621;
  --border:#223029; --hair:rgba(255,255,255,.06);
  --text:#EAF2EE; --soft-text:#C5D3CC; --muted:#93A69D; --dim:#5E7168;
}
*{box-sizing:border-box}
.app{min-height:100vh;background:var(--ink);color:var(--text);font-family:'Inter',system-ui,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden;max-width:100vw}
.mono{font-family:'JetBrains Mono',monospace;font-variant-numeric:tabular-nums}
button{font-family:inherit;cursor:pointer;border:none;background:none;color:inherit}
h1,h2,h3{font-family:'Bricolage Grotesque',sans-serif;margin:0;letter-spacing:-.02em}
.brand{font-family:'Montserrat','Bricolage Grotesque',sans-serif;font-weight:800;font-size:24px;letter-spacing:-.02em;display:flex;align-items:center;gap:11px;white-space:nowrap}
.wm{line-height:1}
.wm b{color:var(--green);font-weight:800}
.brand.sm{font-size:18px}
@media(max-width:480px){.brand{font-size:17px;gap:8px}.brand .logo-dot{box-shadow:0 0 10px var(--green)}.nav{flex-wrap:wrap;row-gap:12px}.nav .nav-r{gap:6px}.nav-r .ghost,.nav-r .solid,.nav-r .watch-live-link{padding:8px 8px;font-size:12px;white-space:nowrap;gap:5px}.nav-r .live-dot{display:none}}
.logo-dot{width:.95em;height:.95em;border-radius:.26em;flex:none;background:var(--green);box-shadow:0 0 14px var(--green);display:inline-block}
.solid{background:var(--green);color:#03110B;font-weight:600;border-radius:9px;padding:9px 16px;font-size:14px;transition:filter .15s}
.solid:hover{filter:brightness(1.08)}
.solid.lg{padding:13px 22px;font-size:15px}
.solid.full{width:100%}
.ghost{background:transparent;color:var(--text);border:1px solid var(--border);border-radius:9px;padding:9px 16px;font-size:14px;transition:border-color .15s,background .15s}
.ghost:hover{border-color:var(--green);background:var(--green-dim)}
.ghost.lg{padding:13px 22px;font-size:15px}
.watch-live-link.lg{padding:13px 22px;font-size:15px}
@keyframes live-pulse{0%,100%{opacity:1;box-shadow:0 0 0 0 rgba(0,209,121,.5)}50%{opacity:.6;box-shadow:0 0 0 4px rgba(0,209,121,0)}}
.ghost.full{width:100%}
.ghost.sm{padding:6px 11px;font-size:12.5px}
:focus-visible{outline:2px solid var(--green);outline-offset:2px}

/* ---- landing ---- */

/* ---- auth ---- */
.auth-wrap{max-width:440px;margin:0 auto;padding:26px 22px;min-height:100vh;display:flex;flex-direction:column;justify-content:center}
.auth-back{color:var(--muted);font-size:13px;align-self:flex-start;margin-bottom:20px}
.auth-card{background:var(--panel);border:1px solid var(--border);border-radius:18px;padding:30px}
.auth-card h3{font-size:24px;font-weight:700;margin:20px 0 6px}
.fld{display:block;margin-top:16px}
.fld span{display:block;font-size:12.5px;color:var(--muted);margin-bottom:7px}
.fld input{width:100%;background:var(--ink);border:1px solid var(--border);border-radius:10px;padding:12px 14px;color:var(--text);font-size:15px;font-family:inherit}
.fld input:focus{border-color:var(--green);outline:none}
.auth-err{background:var(--red-dim);border:1px solid rgba(255,92,108,.3);color:var(--red-soft);font-size:12.5px;padding:10px 13px;border-radius:10px;margin-top:14px;line-height:1.5}
button:disabled{opacity:.6;cursor:not-allowed}
.boot-screen{min-height:100vh;display:flex;align-items:center;justify-content:center;gap:9px;font-family:'Montserrat','Bricolage Grotesque',sans-serif;font-weight:800;font-size:24px;color:var(--text)}
.version-banner{position:sticky;top:env(safe-area-inset-top,0px);z-index:200;display:flex;align-items:center;justify-content:center;gap:10px;padding:8px 14px;background:var(--amber);color:#1A1205;font-size:12.5px;font-weight:700}
.version-banner button{background:#1A1205;color:var(--amber);border:none;border-radius:6px;padding:4px 10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit}
.auth-card .solid{margin-top:20px}
.auth-alt{text-align:center;color:var(--dim);font-size:12.5px;margin-top:16px}
.auth-switch{display:block;width:100%;text-align:center;color:var(--green);font-size:13.5px;font-weight:600;margin-top:16px;padding:6px 0}
.auth-switch:hover{text-decoration:underline;text-underline-offset:2px}

/* ---- dashboard ---- */
.dash{max-width:1280px;margin:0 auto;padding:0 18px 40px;min-height:100vh}
.topbar{display:flex;align-items:center;gap:16px;padding:16px 0;border-bottom:1px solid var(--hair);position:sticky;top:0;background:var(--ink);z-index:20}
.top-r{margin-left:auto;display:flex;align-items:center;gap:14px}
.acct{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:9px}
.plan-badge{font-size:10.5px;font-weight:700;letter-spacing:.08em;color:var(--green);background:var(--green-dim);border:1px solid var(--green);padding:4px 9px;border-radius:6px}
.admin-badge{font-size:10.5px;font-weight:700;letter-spacing:.08em;color:var(--amber);background:var(--amber-dim);border:1px solid var(--amber);padding:4px 9px;border-radius:6px;cursor:pointer;font-family:inherit}

.banner{background:var(--red-dim);border:1px solid rgba(255,92,108,.3);color:var(--red-soft);font-size:13px;padding:11px 14px;border-radius:10px;margin-bottom:14px}
.banner.success{background:var(--green-dim);border-color:rgba(0,209,121,.3);color:var(--green)}
.banner.error{background:var(--red-dim);border-color:rgba(255,92,108,.3);color:var(--red-soft);display:flex;align-items:center;justify-content:space-between;gap:12px}

@media(max-width:640px){
  .topbar{flex-wrap:wrap;gap:10px;padding:12px 0;position:relative}
  .top-r{gap:10px}
  .dash{padding:0 12px 40px}
  .dash{overflow-x:hidden}
}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}

/* Guide view — reuses the same tokens as the rest of the dashboard on
   purpose, so recognizing something here means recognizing it for real. */
.guide-back{display:flex;align-items:center;gap:6px;background:none;border:none;color:var(--green-soft);font-size:13px;font-weight:600;cursor:pointer;padding:10px 4px;margin-bottom:6px}
.guide-hero{padding:20px 4px 26px;text-align:center;border-bottom:1px solid var(--border);margin-bottom:26px}
.guide-hero h1{font-size:21px;margin:8px 0 6px;letter-spacing:-.01em}
.guide-hero p{color:var(--muted);font-size:13.5px;margin:0 auto;max-width:400px}
.guide-mark{width:36px;height:36px;border-radius:10px;background:var(--green);margin:0 auto;display:flex;align-items:center;justify-content:center;font-weight:800;color:#03110B;font-size:17px}
.guide-section{padding:0 4px 32px;margin-bottom:28px;border-bottom:1px solid var(--border)}
.guide-section:last-of-type{border-bottom:none}
.guide-section h2{font-size:18px;margin:0 0 8px}
.guide-card{background:var(--panel2);border:1px solid var(--border);border-left:3px solid var(--green);border-radius:12px;padding:14px 16px;margin-bottom:10px}
.guide-card-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:6px}
.guide-card-name{font-weight:700;font-size:14px}
.guide-card-tier{font-size:11px;font-weight:700;color:var(--green-soft);white-space:nowrap}
.guide-card-desc{color:var(--muted);font-size:12.5px;line-height:1.5}
.admin-danger-link{background:none;border:none;color:var(--red-soft);font-size:12px;font-weight:600;cursor:pointer;padding:0}
.admin-plan-select{background:var(--panel2);color:var(--text);border:1px solid var(--border);border-radius:7px;padding:5px 8px;font-size:12px;font-family:inherit;cursor:pointer}
.admin-stat-row{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:16px}
.admin-stat{background:var(--panel2);border:1px solid var(--border);border-radius:10px;padding:14px}
.admin-stat-n{font-size:24px;font-weight:800;font-family:'Bricolage Grotesque'}
.admin-stat-k{font-size:11px;color:var(--muted);margin-top:2px}
.admin-plan-breakdown{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.admin-plan-chip{font-size:11.5px;color:var(--muted);background:var(--panel2);border:1px solid var(--border);padding:4px 10px;border-radius:20px}
.admin-conv-note{font-size:12px;color:var(--dim)}
@media(max-width:640px){.admin-stat-row{grid-template-columns:repeat(2,1fr)}}
.admin-plan-select:disabled{opacity:.5;cursor:default}
.admin-plan-saving{color:var(--muted);font-size:11.5px}
.admin-confirm-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.admin-confirm-text{color:var(--red-soft);font-size:12px}
.cancel-link{background:none;border:none;color:var(--dim);font-size:11px;cursor:pointer;padding:0;text-decoration:underline;text-underline-offset:2px}
.cancel-link:hover{color:var(--muted)}
.cancel-confirm-row{display:flex;align-items:center;gap:8px}
.cancel-confirm-text{color:var(--red-soft);font-size:11px}
.admin-danger-btn{background:var(--red-dim);border:1px solid var(--red);color:var(--red-soft);font-size:12px;font-weight:700;padding:6px 11px;border-radius:8px;cursor:pointer}
`;

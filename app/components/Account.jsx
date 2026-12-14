"use client";
// app/components/Account.jsx
// What a signed in person sees at "/": a top bar (plan, admin, contact, sign out) and the Market Meter, fully open.
// Rebuilt Dec 13. The old dashboard (coins, signals, alerts, settings, push toggle) is gone.
import { useState } from "react";
import MarketMeterPage from "./MarketMeterPage.jsx";
import AdminPanel from "./AdminPanel.jsx";

const PLAN_BADGE = { starter: "STARTER", watch: "FREE", trader: "TRADER", desk: "PRO" };

export default function Account({ account, onSignOut }) {
  const [showAdmin, setShowAdmin] = useState(false);
  const [cancelState, setCancelState] = useState("idle"); // idle | confirming | busy | done
  const [cancelInfo, setCancelInfo] = useState(null);

  const cancelSubscription = async () => {
    setCancelState("busy");
    try {
      const res = await fetch("/api/cancel-subscription", { method: "POST" });
      const json = await res.json();
      if (res.ok) { setCancelInfo({ endsAt: json.endsAt }); setCancelState("done"); }
      else setCancelState("confirming"); // a real failure: let them try again rather than silently drop it
    } catch { setCancelState("confirming"); }
  };

  if (showAdmin) return <AdminPanel onBack={() => setShowAdmin(false)} />;

  return (
    <div className="dash">
      <div className="topbar">
        <div className="brand"><span className="logo-dot" /><span className="wm">SETPOINT<b>ALERTS</b></span></div>
        <div className="top-r">
          <div className="acct">
            {account.isAdmin
              ? <button className="admin-badge" onClick={() => setShowAdmin(true)}>ADMIN</button>
              : <span className="plan-badge">{PLAN_BADGE[account.plan] || "FREE"}</span>}
            {!account.isAdmin && account.plan !== "watch" && cancelState !== "done" && (
              cancelState === "confirming" || cancelState === "busy" ? (
                <span className="cancel-confirm-row">
                  <span className="cancel-confirm-text">Cancel your plan?</span>
                  <button className="admin-danger-btn" onClick={cancelSubscription} disabled={cancelState === "busy"}>{cancelState === "busy" ? "…" : "Yes, cancel"}</button>
                  <button className="ghost sm" onClick={() => setCancelState("idle")}>Never mind</button>
                </span>
              ) : (
                <button className="cancel-link" onClick={() => setCancelState("confirming")}>Cancel subscription</button>
              )
            )}
            <a className="ghost sm" href="/contact" target="_blank" rel="noopener noreferrer">CONTACT</a>
            <button className="ghost sm" onClick={onSignOut}>Sign out</button>
          </div>
        </div>
      </div>
      {cancelState === "done" && cancelInfo && (
        <div className="banner success">
          Your subscription is canceled. You'll keep access through {new Date(cancelInfo.endsAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}, no charge after that.
        </div>
      )}
      <MarketMeterPage embedded />
    </div>
  );
}

"use client";
// app/page.jsx
// The front door, rebuilt Dec 13. Signed out: straight to the public Market Meter (/watch). The sign in / free sign up screen opens from there
// (/?signin=1 and /?signup=watch). Signed in: the account page, which is the Meter with a top bar.
import React, { useState, useEffect, useRef } from "react";
import { useSession, signOut } from "next-auth/react";
import Auth from "./components/Auth.jsx";
import Account from "./components/Account.jsx";
import VersionCheckBanner from "./components/VersionCheckBanner.jsx";
import { CSS } from "./appCss.js";

export default function App() {
  const { data: session, status } = useSession(); // "loading" | "authenticated" | "unauthenticated"
  const [authMode, setAuthMode] = useState(null); // null until the link is read, then "signin" | "signup"
  const isAuthed = status === "authenticated";
  const account = isAuthed ? { email: session.user.email, plan: session.user.plan, isAdmin: !!session.user.isAdmin } : null;

  // A signed out visitor with no sign in / sign up link goes to the Meter page.
  useEffect(() => {
    if (status !== "unauthenticated") return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("signup")) setAuthMode("signup");
    else if (params.has("signin")) setAuthMode("signin");
    else window.location.replace("/watch");
  }, [status]);

  // One history entry once signed in, so the browser's back button has somewhere of its own to land.
  const historyAnchored = useRef(false);
  useEffect(() => {
    if (isAuthed && !historyAnchored.current) {
      window.history.pushState({ setpointDashboardAnchor: true }, "");
      historyAnchored.current = true;
    }
    if (!isAuthed) historyAnchored.current = false;
  }, [isAuthed]);

  const handleSignOut = () => { signOut({ redirect: false }).then(() => { window.location.href = "/watch"; }); };

  return (
    <div className="app">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <VersionCheckBanner />
      {status === "loading" && <div className="boot-screen"><span className="logo-dot" /><span className="wm">SETPOINT<b>ALERTS</b></span></div>}
      {status === "unauthenticated" && authMode && (
        <Auth mode={authMode} onBack={() => { window.location.href = "/watch"; }} onSwitch={() => setAuthMode(authMode === "signin" ? "signup" : "signin")} />
      )}
      {account && <Account account={account} onSignOut={handleSignOut} />}
    </div>
  );
}

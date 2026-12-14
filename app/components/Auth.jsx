"use client";
// app/components/Auth.jsx
// Sign in, or create a free account. Moved out of app/page.jsx in the Dec 13 rebuild; paid plan checkout removed (nothing is for sale right now).
import { useState } from "react";
import { signIn } from "next-auth/react";

export default function Auth({ mode, onBack, onSwitch }) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const ERR_MSG = {
    email_taken: "That email already has an account. Try signing in instead.",
    weak_password: "Password needs to be at least 8 characters.",
    invalid_email: "That doesn't look like a valid email.",
    CredentialsSignin: "Wrong email or password.",
  };

  const go = async () => {
    setErr("");
    if (!email || !pw) { setErr("Enter an email and password."); return; }
    setBusy(true);
    try {
      if (mode !== "signin") {
        const res = await fetch("/api/register", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, password: pw }),
        });
        const json = await res.json();
        if (!res.ok) { setErr(ERR_MSG[json.error] || "Could not create the account. Try again."); setBusy(false); return; }
      }
      const result = await signIn("credentials", { email, password: pw, redirect: false });
      if (result?.error) { setErr(ERR_MSG[result.error] || "Wrong email or password."); setBusy(false); return; }

      // useSession() in the App root picks up the new session automatically.
    } catch {
      setErr("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <button className="auth-back" onClick={onBack}>← back</button>
      <div className="auth-card">
        <div className="brand"><span className="logo-dot" /><span className="wm">SETPOINT<b>ALERTS</b></span></div>
        <h3>{mode === "signin" ? "Welcome back" : "Create your account"}</h3>
        <label className="fld"><span>Email</span><input value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} placeholder="you@email.com" type="email" autoComplete="email" /></label>
        <label className="fld"><span>Password</span><input value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} placeholder="••••••••" type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} /></label>
        {err && <div className="auth-err">{err}</div>}
        <button className="solid full lg" onClick={go} disabled={busy}>{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account and continue"}</button>
        <button className="auth-switch" onClick={onSwitch}>{mode === "signin" ? "New here? Create a free account" : "Already have an account? Sign in"}</button>
        {mode !== "signin" && <div className="auth-alt">Your password is stored hashed, never in plain text.</div>}
      </div>
    </div>
  );
}

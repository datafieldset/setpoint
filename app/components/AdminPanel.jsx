"use client";
// app/components/AdminPanel.jsx
// Admin only: the registration list, plan changes, delete user, and the 30 day numbers. Moved out of app/page.jsx unchanged in the Dec 13 rebuild.
import { useState, useEffect } from "react";

export default function AdminPanel({ onBack }) {
  const [users, setUsers] = useState(null);
  const [error, setError] = useState(null);
  const [confirmingEmail, setConfirmingEmail] = useState(null);
  const [deletingEmail, setDeletingEmail] = useState(null);
  const [changingPlanEmail, setChangingPlanEmail] = useState(null);
  const [analytics, setAnalytics] = useState(null);

  const loadUsers = () => {
    fetch("/api/admin/users", { cache: "no-store" })
      .then((r) => r.ok ? r.json() : Promise.reject(new Error("failed")))
      .then((json) => setUsers(json.users || []))
      .catch(() => setError("Couldn't load the registration list."));
  };

  const loadAnalytics = () => {
    fetch("/api/admin/analytics", { cache: "no-store" })
      .then((r) => r.ok ? r.json() : Promise.reject(new Error("failed")))
      .then((json) => setAnalytics(json))
      .catch(() => {}); // real, secondary panel, a load failure here shouldn't block the rest of the admin page
  };

  useEffect(() => { loadUsers(); loadAnalytics(); }, []);

  const doDelete = async (email) => {
    setDeletingEmail(email);
    try {
      const res = await fetch("/api/admin/users", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
      if (res.ok) {
        setUsers((prev) => prev.filter((u) => u.email !== email));
      }
    } catch { /* leave the row as-is, they can try again */ }
    setDeletingEmail(null);
    setConfirmingEmail(null);
  };

  const changePlan = async (email, plan) => {
    setChangingPlanEmail(email);
    try {
      const res = await fetch("/api/admin/users", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, plan }) });
      if (res.ok) {
        setUsers((prev) => prev.map((u) => (u.email === email ? { ...u, plan } : u)));
      }
    } catch { /* leave the row as-is, they can try again */ }
    setChangingPlanEmail(null);
  };

  return (
    <div className="dash">
      <button className="guide-back" onClick={onBack}>← Back</button>

      <div className="guide-hero">
        <div className="guide-mark">S</div>
        <h1>Registrations</h1>
        <p>Everyone who's signed up, and what's actually captured today: email, plan, and signup date. Name and phone aren't collected yet, they're not asked for at signup.</p>
      </div>

      {analytics && (
        <div className="guide-section">
          <h2 style={{ fontSize: 15 }}>Real numbers, last 30 days</h2>
          <div className="admin-stat-row">
            <div className="admin-stat"><div className="admin-stat-n">{analytics.totalUsers}</div><div className="admin-stat-k">total accounts</div></div>
            <div className="admin-stat"><div className="admin-stat-n">{analytics.totalPaid}</div><div className="admin-stat-k">paying now</div></div>
            <div className="admin-stat"><div className="admin-stat-n">{analytics.viewsByDay.reduce((s, d) => s + d.n, 0)}</div><div className="admin-stat-k">real visits</div></div>
            <div className="admin-stat"><div className="admin-stat-n">{analytics.signupsByDay.reduce((s, d) => s + d.n, 0)}</div><div className="admin-stat-k">new signups</div></div>
          </div>
          <div className="admin-plan-breakdown">
            {analytics.planBreakdown.map((p) => (
              <span key={p.plan} className="admin-plan-chip">{{ starter: "Starter", trader: "Trader", desk: "Pro", watch: "Free" }[p.plan] || p.plan}: {p.n}</span>
            ))}
          </div>
          {analytics.totalUsers > 0 && (
            <div className="admin-conv-note">
              Real visit-to-signup rate: {analytics.viewsByDay.reduce((s, d) => s + d.n, 0) > 0
                ? `${Math.round((analytics.signupsByDay.reduce((s, d) => s + d.n, 0) / analytics.viewsByDay.reduce((s, d) => s + d.n, 0)) * 100)}%`
                : "not enough visit data yet"}
            </div>
          )}
        </div>
      )}

      <div className="guide-section">
        <div className="guide-card-top" style={{ marginBottom: 14 }}>
          <span className="guide-card-name">{users ? `${users.length} total` : "Loading…"}</span>
          <a className="ghost sm" href="/api/admin/users?csv=1">Download CSV</a>
        </div>

        {error && <div className="guide-card"><div className="guide-card-desc">{error}</div></div>}

        {users && users.map((u, i) => (
          <div className="guide-card" key={i}>
            <div className="guide-card-top">
              <span className="guide-card-name mono" style={{ fontSize: 13 }}>{u.email}</span>
              <span className="guide-card-tier">{u.plan}{u.isAdmin ? " · admin" : ""}</span>
            </div>
            <div className="guide-card-desc">Signed up {new Date(u.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</div>
            <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <select
                className="admin-plan-select"
                value={u.plan}
                disabled={changingPlanEmail === u.email}
                onChange={(e) => changePlan(u.email, e.target.value)}
              >
                <option value="watch">watch (free)</option>
                <option value="starter">starter</option>
                <option value="trader">trader</option>
                <option value="desk">pro</option>
              </select>
              {changingPlanEmail === u.email && <span className="admin-plan-saving">Saving…</span>}
              {confirmingEmail === u.email ? (
                <span className="admin-confirm-row">
                  <span className="admin-confirm-text">Delete this account? This can't be undone.</span>
                  <button className="admin-danger-btn" onClick={() => doDelete(u.email)} disabled={deletingEmail === u.email}>{deletingEmail === u.email ? "Deleting…" : "Yes, delete"}</button>
                  <button className="ghost sm" onClick={() => setConfirmingEmail(null)}>Cancel</button>
                </span>
              ) : (
                <button className="admin-danger-link" onClick={() => setConfirmingEmail(u.email)}>Delete user</button>
              )}
            </div>
          </div>
        ))}
      </div>

      <button className="guide-back" onClick={onBack}>← Back</button>
    </div>
  );
}

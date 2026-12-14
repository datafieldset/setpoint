"use client";
// app/components/VersionCheckBanner.jsx
// Shows "A new version is ready" when a newer deploy exists. Moved out of app/page.jsx unchanged in the Dec 13 rebuild.
import { useState, useEffect, useRef } from "react";

export default function VersionCheckBanner() {
  const [stale, setStale] = useState(false);
  const baseline = useRef(null);

  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { id } = await res.json();
        if (baseline.current === null) {
          baseline.current = id;
        } else if (id !== baseline.current) {
          setStale(true);
        }
      } catch {
        // a failed check here should never itself disrupt anything
      }
    };
    check();
    const interval = setInterval(check, 5 * 60 * 1000); // every real 5 minutes
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(interval); document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  if (!stale) return null;
  return (
    <div className="version-banner">
      <span>A new version is ready.</span>
      <button onClick={() => window.location.reload()}>Refresh</button>
    </div>
  );
}

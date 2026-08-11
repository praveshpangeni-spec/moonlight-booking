"use client";

import { useEffect, useRef } from "react";

// Re-runs `fn` when the tab / installed PWA becomes visible again.
//
// The admin is installed as a home-screen PWA, which iOS *resumes* rather than
// reloads. Pages that only fetch in a mount-effect therefore keep rendering
// whatever they loaded days ago — e.g. the dashboard still listing yesterday's
// client under "Today". Refetching on focus keeps the view honest, and the
// throttle stops a quick app-switch from re-querying needlessly.
export function useRefreshOnFocus(fn: () => void, minIntervalMs = 30_000) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const lastRun = useRef(Date.now());

  useEffect(() => {
    const maybeRefresh = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastRun.current < minIntervalMs) return;
      lastRun.current = Date.now();
      fnRef.current();
    };
    document.addEventListener("visibilitychange", maybeRefresh);
    window.addEventListener("focus", maybeRefresh);
    return () => {
      document.removeEventListener("visibilitychange", maybeRefresh);
      window.removeEventListener("focus", maybeRefresh);
    };
  }, [minIntervalMs]);
}

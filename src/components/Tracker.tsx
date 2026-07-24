"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

type WireEvent = {
  type: "view" | "click" | "ping";
  path: string;
  label?: string;
  href?: string;
  t: number;
};

function randomId(): string {
  try {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return `s${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`;
  }
}

/** Set when this device opened the admin dashboard — the owner's own browsing is never tracked. */
function optedOut(): boolean {
  try {
    return localStorage.getItem("hh:noTrack") === "1";
  } catch {
    return false;
  }
}

function getIds(): { sid: string; did: string } {
  let sid = "";
  let did = "";
  try {
    sid = sessionStorage.getItem("hh:sid") ?? "";
    if (!sid) {
      sid = randomId();
      sessionStorage.setItem("hh:sid", sid);
    }
  } catch {}
  try {
    did = localStorage.getItem("hh:deviceId") ?? "";
  } catch {}
  if (!sid) sid = randomId();
  return { sid, did };
}

/**
 * First-party analytics: pageviews, clicks on interactive elements, and a
 * visibility heartbeat so the admin dashboard can compute session durations.
 * Events are batched and flushed with sendBeacon so tab closes don't lose data.
 */
export default function Tracker() {
  const pathname = usePathname();
  const queue = useRef<WireEvent[]>([]);
  const ids = useRef<{ sid: string; did: string } | null>(null);

  const flush = (useBeacon: boolean) => {
    if (queue.current.length === 0 || optedOut()) return;
    if (!ids.current) ids.current = getIds();
    const payload = JSON.stringify({ ...ids.current, events: queue.current.splice(0, 100) });
    try {
      if (useBeacon && navigator.sendBeacon) {
        navigator.sendBeacon("/api/track", new Blob([payload], { type: "application/json" }));
      } else {
        void fetch("/api/track", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    } catch {}
  };

  // Pageview on every route change.
  useEffect(() => {
    if (pathname.startsWith("/admin") || optedOut()) return;
    queue.current.push({ type: "view", path: pathname, t: Date.now() });
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (window.location.pathname.startsWith("/admin") || optedOut()) return;
      const el = (e.target as Element | null)?.closest?.(
        "a,button,[role='button'],input[type='submit']"
      );
      if (!el) return;
      const label = (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName)
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 100);
      const href = el.getAttribute("href") ?? undefined;
      queue.current.push({
        type: "click",
        path: window.location.pathname,
        label: label || el.tagName.toLowerCase(),
        href,
        t: Date.now(),
      });
    };

    const heartbeat = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (window.location.pathname.startsWith("/admin") || optedOut()) return;
      queue.current.push({ type: "ping", path: window.location.pathname, t: Date.now() });
    }, 25000);

    const flusher = setInterval(() => flush(false), 10000);
    const onHide = () => {
      if (document.visibilityState === "hidden") flush(true);
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", () => flush(true));
    return () => {
      clearInterval(heartbeat);
      clearInterval(flusher);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  return null;
}

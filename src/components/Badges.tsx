"use client";

import { useEffect, useState } from "react";
import { formatCountdown, formatClock } from "@/lib/schedule";
import type { VenueStatus } from "@/lib/schedule";

/** Live/ending countdown pill. Ticks every second while the deal is close to ending. */
export function StatusBadge({ status, realtime }: { status: VenueStatus; realtime: boolean }) {
  const [now, setNow] = useState(() => new Date());

  const isLive = status.kind === "live";
  const endingSoon =
    isLive && realtime && status.end.getTime() - now.getTime() < 60 * 60000;

  useEffect(() => {
    if (!endingSoon) return;
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, [endingSoon]);

  if (status.kind === "live") {
    if (endingSoon) {
      return (
        <span className="rounded-full bg-ending px-3 py-1.5 text-xs font-bold text-white shadow-sm">
          Ends in {formatCountdown(status.end.getTime() - now.getTime())}
        </span>
      );
    }
    return (
      <span className="rounded-full bg-live px-3.5 py-1.5 text-xs font-bold text-white shadow-sm">
        Live
      </span>
    );
  }
  if (status.kind === "upcoming") {
    return (
      <span className="rounded-full bg-ink/5 px-3 py-1.5 text-xs font-semibold text-ink-soft">
        From {formatClock(status.start)}
      </span>
    );
  }
  return null;
}

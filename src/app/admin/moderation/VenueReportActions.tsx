"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function VenueReportActions({
  venueId,
  venueName,
}: {
  venueId: string;
  venueName: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"dismiss" | "delete" | null>(null);
  const [error, setError] = useState(false);

  const act = async (action: "dismiss" | "delete") => {
    if (action === "delete" && !confirm(`Delete “${venueName}” from the app for good?`)) return;
    setBusy(action);
    setError(false);
    try {
      const res = await fetch("/api/admin/venue-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ venueId, action }),
      });
      if (!res.ok) throw new Error();
      router.refresh();
    } catch {
      setError(true);
      setBusy(null);
    }
  };

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-[12px] font-medium text-ending">Failed — retry</span>}
      <button
        onClick={() => void act("delete")}
        disabled={busy !== null}
        className="rounded-full bg-ending px-4 py-2 text-[13px] font-bold text-white transition hover:opacity-90 disabled:opacity-50"
      >
        {busy === "delete" ? "Deleting…" : "Delete venue"}
      </button>
      <button
        onClick={() => void act("dismiss")}
        disabled={busy !== null}
        className="rounded-full bg-cream px-4 py-2 text-[13px] font-semibold text-ink ring-1 ring-black/[0.06] transition hover:bg-white disabled:opacity-50"
      >
        {busy === "dismiss" ? "Clearing…" : "Keep venue"}
      </button>
    </div>
  );
}

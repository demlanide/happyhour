"use client";

import { useState } from "react";
import { useApp } from "@/state/AppContext";

const REASONS = ["No longer offered", "Wrong details"];

/** Per-deal "report an issue" flow: pick a reason, optionally add details, send to moderation. */
export default function DealReportButton({
  venueId,
  dealId,
}: {
  venueId: string;
  dealId: string;
}) {
  const { deviceId, showToast } = useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <p className="mt-2 text-right text-[12px] font-semibold text-ink-soft">
        Sent for review ✓
      </p>
    );
  }

  const submit = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/venues/${venueId}/deal-report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId, dealId, reason, comment }),
      });
      if (!res.ok) throw new Error();
      setSent(true);
      setOpen(false);
      showToast("Thanks — sent for review");
    } catch {
      showToast("Couldn't send — try again");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2">
      {!open ? (
        <div className="flex justify-end">
          <button
            onClick={() => setOpen(true)}
            className="flex items-center gap-1 text-[12px] font-medium text-ink-soft/80 transition hover:text-ending"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 21V4" />
              <path d="M4 4h12l-2 4 2 4H4" />
            </svg>
            Report an issue
          </button>
        </div>
      ) : (
        <div className="mt-1 space-y-2 rounded-xl bg-white/70 p-3 ring-1 ring-black/[0.05]">
          <div className="flex flex-wrap gap-1.5">
            {REASONS.map((r) => (
              <button
                key={r}
                onClick={() => setReason(r)}
                className={`rounded-full px-3 py-1.5 text-[12px] font-semibold ring-1 transition ${
                  reason === r
                    ? "bg-ink text-white ring-ink"
                    : "bg-white text-ink ring-black/[0.08] hover:bg-cream"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <input
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={300}
            placeholder="Add details (optional)"
            className="w-full rounded-lg bg-white px-3 py-2 text-[13px] outline-none ring-1 ring-black/[0.08] placeholder:text-ink-soft/60 focus:ring-accent"
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setOpen(false)}
              className="rounded-full px-3 py-1.5 text-[12px] font-semibold text-ink-soft hover:text-ink"
            >
              Cancel
            </button>
            <button
              onClick={() => void submit()}
              disabled={busy}
              className="rounded-full bg-accent px-4 py-1.5 text-[12px] font-bold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {busy ? "Sending…" : "Send"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

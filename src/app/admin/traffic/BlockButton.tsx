"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function BlockButton({
  ip,
  blocked,
  note = "",
}: {
  ip: string;
  blocked: boolean;
  note?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const toggle = async () => {
    if (!blocked && !confirm(`Block ${ip}? Its past events are deleted from analytics too.`)) return;
    setBusy(true);
    setError(false);
    try {
      const res = await fetch("/api/admin/blocklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, block: !blocked, note }),
      });
      if (!res.ok) throw new Error();
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="flex items-center gap-2">
      {error && <span className="text-[12px] font-medium text-ending">failed</span>}
      <button
        onClick={() => void toggle()}
        disabled={busy}
        className={`rounded-full px-3.5 py-1.5 text-[12px] font-bold transition disabled:opacity-50 ${
          blocked
            ? "bg-cream text-ink ring-1 ring-black/[0.06] hover:bg-white"
            : "bg-ending text-white hover:opacity-90"
        }`}
      >
        {busy ? "…" : blocked ? "Unblock" : "Block"}
      </button>
    </span>
  );
}

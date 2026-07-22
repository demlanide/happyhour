"use client";

import { useState } from "react";
import { useApp, ymd } from "@/state/AppContext";
import Sheet from "./Sheet";

/** "Choose Happy Hour Time" — pick an exact date & time to browse, or jump back to now. */
export default function TimeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { when, setWhen, minuteTick } = useApp();
  const initial = when.type === "at" ? new Date(when.iso) : minuteTick;
  const [date, setDate] = useState(ymd(initial));
  const [time, setTime] = useState(
    `${String(initial.getHours()).padStart(2, "0")}:${String(initial.getMinutes()).padStart(2, "0")}`
  );

  const apply = () => {
    const d = new Date(`${date}T${time}:00`);
    if (!Number.isNaN(d.getTime())) setWhen({ type: "at", iso: d.toISOString() });
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Choose Happy Hour Time"
      action={
        <button onClick={apply} className="text-base font-semibold">
          Done
        </button>
      }
    >
      <div className="space-y-4 px-5 pb-6 pt-2">
        <div className="flex gap-3">
          <label className="flex-1">
            <span className="mb-1 block text-[13px] font-semibold text-ink-soft">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-12 w-full rounded-2xl bg-cream px-4 ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-ink/20"
            />
          </label>
          <label className="flex-1">
            <span className="mb-1 block text-[13px] font-semibold text-ink-soft">Time</span>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="h-12 w-full rounded-2xl bg-cream px-4 ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-ink/20"
            />
          </label>
        </div>
        <button
          onClick={() => {
            setWhen({ type: "now" });
            onClose();
          }}
          className="mx-auto block rounded-2xl bg-cream px-6 py-3.5 text-[15px] font-semibold ring-1 ring-black/[0.06] transition hover:bg-white"
        >
          Use current date &amp; time
        </button>
      </div>
    </Sheet>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { dayStart, formatHM } from "@/lib/schedule";
import { useApp } from "@/state/AppContext";
import Sheet from "./Sheet";

const SLOT_MIN = 30;
const ITEM_H = 40;
const DAYS_AHEAD = 14;

function dateLabel(d: Date, today: Date): string {
  const diff = Math.round((dayStart(d).getTime() - today.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export default function WhenPicker() {
  const { when, setWhen, minuteTick } = useApp();
  const [open, setOpen] = useState(false);
  const [dateIdx, setDateIdx] = useState(0);
  const [slotIdx, setSlotIdx] = useState(0);

  const today = dayStart(minuteTick);
  const dates = useMemo(
    () =>
      Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(today.getTime() + i * 86400000)),
    [today]
  );
  const dateItems = useMemo(() => dates.map((d) => dateLabel(d, today)), [dates, today]);
  const slotItems = useMemo(
    () => Array.from({ length: (24 * 60) / SLOT_MIN }, (_, i) => formatHM(i * SLOT_MIN)),
    []
  );

  const isNow = when.type === "now";
  const pillLabel = useMemo(() => {
    if (when.type === "now") return "Anytime — pick date & time";
    const d =
      when.type === "at" ? new Date(when.iso) : new Date(when.date + "T12:00:00");
    const time =
      when.type === "at" ? ` · ${formatHM(d.getHours() * 60 + d.getMinutes())}` : "";
    return `${dateLabel(d, today)}${time}`;
  }, [when, today]);

  const openPicker = () => {
    const at = when.type === "at" ? new Date(when.iso) : minuteTick;
    const diff = Math.round((dayStart(at).getTime() - today.getTime()) / 86400000);
    setDateIdx(Math.max(0, Math.min(DAYS_AHEAD - 1, diff)));
    const slot = Math.round((at.getHours() * 60 + at.getMinutes()) / SLOT_MIN);
    setSlotIdx(Math.max(0, Math.min(slotItems.length - 1, slot)));
    setOpen(true);
  };

  const apply = () => {
    const at = new Date(dates[dateIdx].getTime() + slotIdx * SLOT_MIN * 60000);
    setWhen({ type: "at", iso: at.toISOString() });
    setOpen(false);
  };

  return (
    <>
      <div className="flex gap-2">
        <button
          onClick={() => setWhen({ type: "now" })}
          aria-pressed={isNow}
          className={`flex h-12 shrink-0 items-center gap-2 rounded-full px-5 text-[15px] font-semibold transition ${
            isNow
              ? "bg-accent text-white"
              : "bg-card text-ink shadow-[0_1px_3px_rgba(31,33,36,0.05)] hover:bg-white"
          }`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="8" />
            <path d="M12 8v4l2.5 2.5" />
          </svg>
          Now
        </button>
        <button
          onClick={openPicker}
          className={`flex h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-full px-5 text-[15px] font-semibold transition ${
            !isNow
              ? "bg-accent text-white"
              : "bg-card text-ink shadow-[0_1px_3px_rgba(31,33,36,0.05)] hover:bg-white"
          }`}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <svg className="shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M8 3v4M16 3v4M3 10h18" />
            </svg>
            <span className={`truncate ${isNow ? "font-medium text-ink-soft" : ""}`}>
              {pillLabel}
            </span>
          </span>
          <svg className="shrink-0 opacity-60" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="When are you out?"
        action={
          <button onClick={() => setOpen(false)} aria-label="Close" className="text-ink-soft">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        }
      >
        <div className="px-5 pb-8 pt-1">
          <div className="flex gap-2">
            <Wheel
              items={dateItems}
              index={dateIdx}
              onChange={setDateIdx}
              className="flex-[1.4]"
            />
            <Wheel items={slotItems} index={slotIdx} onChange={setSlotIdx} className="flex-1" />
          </div>
          <div className="mt-5 space-y-2.5">
            <button
              onClick={apply}
              className="w-full rounded-full bg-accent py-3.5 text-[15px] font-bold text-white shadow-[0_4px_14px_rgba(74,125,251,0.35)] transition hover:opacity-90"
            >
              Show {dateItems[dateIdx] === "Today" ? "today" : dateItems[dateIdx]} ·{" "}
              {slotItems[slotIdx]}
            </button>
            <button
              onClick={() => {
                setWhen({ type: "now" });
                setOpen(false);
              }}
              className="w-full rounded-full bg-ink/[0.05] py-3.5 text-[15px] font-semibold text-ink transition hover:bg-ink/[0.08]"
            >
              Jump back to now
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

/** iOS-style scroll-snap wheel column. */
function Wheel({
  items,
  index,
  onChange,
  className,
}: {
  items: string[];
  index: number;
  onChange: (i: number) => void;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const indexRef = useRef(index);
  indexRef.current = index;

  // Position the wheel on mount (the sheet mounts fresh each time it opens).
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = indexRef.current * ITEM_H;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_H)));
    if (i !== indexRef.current) onChange(i);
  };

  return (
    <div className={`relative ${className ?? ""}`}>
      <div
        className="pointer-events-none absolute inset-x-0 top-1/2 h-10 -translate-y-1/2 rounded-2xl bg-ink/[0.05]"
        aria-hidden
      />
      <div
        ref={ref}
        onScroll={onScroll}
        className="no-scrollbar h-[200px] snap-y snap-mandatory overflow-y-auto py-20"
        style={{
          maskImage:
            "linear-gradient(to bottom, transparent, black 28%, black 72%, transparent)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent, black 28%, black 72%, transparent)",
        }}
      >
        {items.map((label, i) => (
          <div
            key={i}
            className={`flex h-10 snap-center items-center justify-center text-[17px] transition-colors ${
              i === index ? "font-bold text-ink" : "font-medium text-ink-soft/70"
            }`}
          >
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}

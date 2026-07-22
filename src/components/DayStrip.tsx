"use client";

import { useMemo, useState } from "react";
import { DAY_SHORT, dayStart } from "@/lib/schedule";
import { useApp, ymd } from "@/state/AppContext";
import TimeSheet from "./TimeSheet";

export default function DayStrip() {
  const { when, setWhen, minuteTick } = useApp();
  const [timeOpen, setTimeOpen] = useState(false);

  const days = useMemo(() => {
    const today = dayStart(minuteTick);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today.getTime() + i * 86400000);
      return { date: d, key: ymd(d) };
    });
  }, [minuteTick]);

  const selectedKey =
    when.type === "day"
      ? when.date
      : when.type === "at"
        ? ymd(new Date(when.iso))
        : ymd(minuteTick);

  return (
    <>
      <div className="flex items-center gap-2">
        <button
          onClick={() => setTimeOpen(true)}
          aria-label="Choose time"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ring-1 ring-black/[0.05] transition ${
            when.type === "at" ? "bg-ink text-white" : "bg-card hover:bg-white"
          }`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 8h10M18 8h2M4 16h2M10 16h10" />
            <circle cx="16" cy="8" r="2.2" />
            <circle cx="7" cy="16" r="2.2" />
          </svg>
        </button>
        <span className="h-8 w-px shrink-0 bg-line" aria-hidden />
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {days.map(({ date, key }, i) => {
            const selected = key === selectedKey;
            return (
              <button
                key={key}
                onClick={() => setWhen(i === 0 ? { type: "now" } : { type: "day", date: key })}
                className={`flex h-[68px] w-[62px] shrink-0 flex-col items-center justify-center rounded-2xl text-center ring-1 transition ${
                  selected
                    ? "bg-ink text-white ring-ink"
                    : "bg-card text-ink ring-black/[0.05] hover:bg-white"
                }`}
              >
                <span className={`text-[11px] font-bold tracking-widest ${selected ? "text-white/80" : "text-ink-soft"}`}>
                  {DAY_SHORT[date.getDay()].toUpperCase()}
                </span>
                <span className="text-xl font-bold">{date.getDate()}</span>
              </button>
            );
          })}
        </div>
      </div>
      <TimeSheet open={timeOpen} onClose={() => setTimeOpen(false)} />
    </>
  );
}

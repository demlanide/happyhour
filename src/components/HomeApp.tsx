"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import Header from "@/components/Header";
import WhenPicker from "@/components/WhenPicker";
import TagStrip from "@/components/TagStrip";
import VenueCard from "@/components/VenueCard";
import type { MapPin } from "@/components/MapView";
import { DAY_LONG, formatClock } from "@/lib/schedule";
import { useApp, type Row } from "@/state/AppContext";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false });

function pinsFrom(rows: Row[]): MapPin[] {
  return rows.map(({ venue, status }) => ({
    id: venue.id,
    lat: venue.lat,
    lng: venue.lng,
    name: venue.name,
    label: status.deal?.description?.slice(0, 32) ?? venue.name,
    live: status.kind === "live" || status.kind === "day",
  }));
}

export default function HomeApp() {
  const {
    ready,
    loading,
    liveRows,
    upcomingRows,
    when,
    isDayMode,
    userPos,
    openVenueId,
    setOpenVenueId,
    favoritesOnly,
  } = useApp();

  // Live-only filter: just venues with a happy hour on right now vs. everything.
  const [liveOnly, setLiveOnly] = useState(true);

  const dayLabel = useMemo(() => {
    if (when.type !== "day") return null;
    const d = new Date(when.date + "T12:00:00");
    return `${DAY_LONG[d.getDay()]}, ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
  }, [when]);

  const allRows = useMemo(
    () => (liveOnly ? liveRows : [...liveRows, ...upcomingRows]),
    [liveOnly, liveRows, upcomingRows]
  );
  const pins = useMemo(() => pinsFrom(allRows), [allRows]);

  if (!ready) return null;

  const list = (
    <div className="relative isolate space-y-4 overflow-x-clip px-4 pb-32 pt-3 sm:px-6">
      <div
        className="pointer-events-none absolute -top-16 left-1/2 -z-10 h-[420px] w-[560px] -translate-x-1/2 opacity-50 blur-3xl"
        style={{
          background:
            "radial-gradient(40% 45% at 30% 62%, #6c8cff 0%, transparent 70%), radial-gradient(46% 50% at 72% 38%, #f7b267 0%, transparent 70%), radial-gradient(34% 40% at 56% 74%, #f49cc8 0%, transparent 70%)",
        }}
        aria-hidden
      />
      <Header />
      <WhenPicker />
      <TagStrip />

      {!isDayMode && (
        <div className="flex rounded-2xl bg-ink/[0.06] p-1" role="tablist" aria-label="Filter venues">
          {([
            [true, "Happy hour now"],
            [false, "All spots"],
          ] as const).map(([value, label]) => (
            <button
              key={label}
              role="tab"
              aria-selected={liveOnly === value}
              onClick={() => setLiveOnly(value)}
              className={`flex-1 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${
                liveOnly === value
                  ? "bg-card text-ink shadow-[0_1px_4px_rgba(31,33,36,0.1)]"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {loading && (
        <div className="space-y-3 pt-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-3xl bg-ink/5" />
          ))}
        </div>
      )}

      {!loading && (
        <>
          <Section
            title={
              isDayMode
                ? (dayLabel ?? "That day")
                : when.type === "at"
                  ? `Live at ${formatClock(new Date(when.iso))}`
                  : "Happening now"
            }
            rows={liveRows}
          />
          {!isDayMode && !liveOnly && <Section title="Coming up" rows={upcomingRows} />}
          {liveRows.length === 0 && (liveOnly || upcomingRows.length === 0) && (
            <div className="rounded-3xl bg-card p-8 text-center ring-1 ring-black/[0.04]">
              <p className="text-4xl">🍸</p>
              <p className="font-serif mt-3 text-xl font-semibold">
                {favoritesOnly
                  ? "No saved spots yet"
                  : liveOnly
                    ? "No happy hours right now"
                    : "Nothing here yet"}
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                {favoritesOnly
                  ? "Tap ♥ on any venue to save it here."
                  : liveOnly
                    ? "Switch to “All spots” to see what's coming up."
                    : "Try another day or tag — or add a spot you know!"}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className="mx-auto lg:grid lg:max-w-none lg:grid-cols-[minmax(420px,520px)_1fr]">
      <div className="mx-auto w-full max-w-xl lg:mx-0 lg:h-screen lg:overflow-y-auto">{list}</div>
      <div className="hidden lg:block">
        <div className="sticky top-0 h-screen">
          <MapView
            pins={pins}
            selectedId={openVenueId}
            onSelect={setOpenVenueId}
            userPos={userPos}
            className="h-full w-full"
          />
        </div>
      </div>
    </div>
  );
}

function Section({ title, rows }: { title: string; rows: Row[] }) {
  if (rows.length === 0) return null;
  return (
    <section>
      <div className="flex items-baseline justify-between px-1 pb-2 pt-1">
        <h2 className="font-serif text-[17px] font-bold">{title}</h2>
        <span className="text-[13px] font-medium text-ink-soft">
          {rows.length} venue{rows.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="space-y-3">
        {rows.map((row) => (
          <VenueCard key={row.venue.id} row={row} />
        ))}
      </div>
    </section>
  );
}

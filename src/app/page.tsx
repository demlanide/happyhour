"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import Header from "@/components/Header";
import SearchBar from "@/components/SearchBar";
import DayStrip from "@/components/DayStrip";
import TagStrip from "@/components/TagStrip";
import VenueCard from "@/components/VenueCard";
import type { MapPin } from "@/components/MapView";
import { DAY_LONG } from "@/lib/schedule";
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

export default function Home() {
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

  const dayLabel = useMemo(() => {
    if (when.type !== "day") return null;
    const d = new Date(when.date + "T12:00:00");
    return `${DAY_LONG[d.getDay()]}, ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
  }, [when]);

  const allRows = useMemo(() => [...liveRows, ...upcomingRows], [liveRows, upcomingRows]);
  const pins = useMemo(() => pinsFrom(allRows), [allRows]);

  if (!ready) return null;

  const list = (
    <div className="space-y-4 px-4 pb-32 pt-3 sm:px-6">
      <Header />
      <SearchBar />
      <DayStrip />
      <TagStrip />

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
            title={isDayMode ? (dayLabel ?? "That day") : "Happening now"}
            rows={liveRows}
          />
          {!isDayMode && <Section title="Coming up" rows={upcomingRows} />}
          {liveRows.length === 0 && upcomingRows.length === 0 && (
            <div className="rounded-3xl bg-card p-8 text-center ring-1 ring-black/[0.04]">
              <p className="text-4xl">🍸</p>
              <p className="font-serif mt-3 text-xl font-semibold">
                {favoritesOnly ? "No favorites match" : "Nothing here yet"}
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                {favoritesOnly
                  ? "Try turning off the favorites filter."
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
        <h2 className="font-serif text-[15px] font-semibold uppercase tracking-[0.18em]">
          {title}
        </h2>
        <span className="text-[13px] text-ink-soft">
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

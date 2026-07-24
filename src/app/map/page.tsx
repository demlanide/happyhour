"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapArea, MapPin } from "@/components/MapView";
import Sheet from "@/components/Sheet";
import VenueCard from "@/components/VenueCard";
import { distanceKm } from "@/lib/geo";
import { TAGS } from "@/lib/tags";
import { useApp, type Row } from "@/state/AppContext";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false });

export default function MapPage() {
  const {
    ready,
    rows,
    liveRows,
    isDayMode,
    when,
    setWhen,
    selectedTags,
    toggleTag,
    userPos,
  } = useApp();
  // Map selection only highlights the pin and syncs the card rail;
  // tapping a card is what opens the full venue sheet.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [liveOnly, setLiveOnly] = useState(true);
  const [topRated, setTopRated] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);
  const programmaticScroll = useRef(false);

  // "Search this area" (à la Google Maps): after a pan, the card rail can be
  // re-anchored to the visible map area instead of the user's location.
  const [view, setView] = useState<MapArea | null>(null);
  const [area, setArea] = useState<MapArea | null>(null);
  const baselineRef = useRef<MapArea | null>(null);
  const onViewChange = useCallback((v: MapArea) => {
    if (!baselineRef.current) baselineRef.current = v;
    setView(v);
  }, []);

  const anchor = area ?? baselineRef.current;
  const movedAway = useMemo(() => {
    if (!view || !anchor) return false;
    // 73 km/deg lng at ~49°N; "moved" = center shifted >20% of the viewport or zoom changed
    const viewportKm = Math.max((view.east - view.west) * 73, 1);
    const shift = distanceKm(view.centerLat, view.centerLng, anchor.centerLat, anchor.centerLng);
    return shift > viewportKm * 0.2 || Math.abs(view.zoom - anchor.zoom) > 0.75;
  }, [view, anchor]);

  const visible = useMemo<Row[]>(() => {
    let list = liveOnly && !isDayMode ? liveRows : rows.filter((r) => r.status.kind !== "none");
    if (isDayMode) list = liveRows;
    if (topRated) {
      list = [...list].sort((a, b) => (b.venue.rating ?? 0) - (a.venue.rating ?? 0));
    }
    return list;
  }, [liveOnly, isDayMode, liveRows, rows, topRated]);

  /** What the card rail shows: the searched area's venues (nearest to its center first), or everything. */
  const shown = useMemo<Row[]>(() => {
    if (!area) return visible;
    return visible
      .filter(
        ({ venue }) =>
          venue.lng >= area.west &&
          venue.lng <= area.east &&
          venue.lat >= area.south &&
          venue.lat <= area.north
      )
      .sort(
        (a, b) =>
          distanceKm(area.centerLat, area.centerLng, a.venue.lat, a.venue.lng) -
          distanceKm(area.centerLat, area.centerLng, b.venue.lat, b.venue.lng)
      );
  }, [visible, area]);

  const pins = useMemo<MapPin[]>(
    () =>
      visible.map(({ venue, status }) => ({
        id: venue.id,
        lat: venue.lat,
        lng: venue.lng,
        name: venue.name,
        label: status.deal?.description?.slice(0, 32) ?? venue.name,
        live: status.kind === "live" || status.kind === "day",
      })),
    [visible]
  );

  // Keep the card rail in sync with pin selection.
  useEffect(() => {
    if (selectedId == null || !railRef.current) return;
    const idx = shown.findIndex((r) => r.venue.id === selectedId);
    if (idx < 0) return;
    const rail = railRef.current;
    const child = rail.children[idx] as HTMLElement | undefined;
    if (child) {
      programmaticScroll.current = true;
      rail.scrollTo({ left: child.offsetLeft - 16, behavior: "smooth" });
      setTimeout(() => (programmaticScroll.current = false), 450);
    }
  }, [selectedId, shown]);

  const onRailScroll = () => {
    if (programmaticScroll.current || !railRef.current) return;
    const rail = railRef.current;
    const idx = Math.round(rail.scrollLeft / (rail.clientWidth * 0.86));
    const row = shown[Math.max(0, Math.min(idx, shown.length - 1))];
    if (row && row.venue.id !== selectedId) setSelectedId(row.venue.id);
  };

  if (!ready) return null;

  return (
    <div className="relative h-dvh w-full overflow-hidden">
      <div className="absolute inset-0">
        <MapView
          pins={pins}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onViewChange={onViewChange}
          userPos={userPos}
          className="h-full w-full"
        />
      </div>

      {/* Search-this-area (appears after panning away, like Google Maps) */}
      <div className="pointer-events-none absolute inset-x-0 top-[72px] z-10 flex justify-center">
        {movedAway && view ? (
          <button
            onClick={() => setArea(view)}
            className="pointer-events-auto flex items-center gap-2 rounded-full bg-card px-4 py-2.5 text-[14px] font-bold text-ink shadow-lg ring-1 ring-black/[0.06] transition hover:shadow-xl"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            Search this area
          </button>
        ) : area ? (
          <button
            onClick={() => setArea(null)}
            className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-ink/80 px-3.5 py-2 text-[13px] font-semibold text-white shadow-lg backdrop-blur transition hover:bg-ink"
          >
            Showing this area · {shown.length} ✕
          </button>
        ) : null}
      </div>

      {/* Top controls */}
      <div className="absolute inset-x-0 top-0 z-10 space-y-2 px-4 pt-4">
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          <Chip
            active={liveOnly && !isDayMode}
            onClick={() => {
              if (isDayMode) setWhen({ type: "now" });
              setLiveOnly(!liveOnly || isDayMode);
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="8" />
              <path d="M12 8v4l2.5 2.5" />
            </svg>
            Now
          </Chip>
          <Chip active={selectedTags.length > 0} onClick={() => setTagsOpen(true)}>
            {selectedTags.length > 0 ? `Tags · ${selectedTags.length}` : "Select tag"}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </Chip>
          <Chip active={topRated} onClick={() => setTopRated(!topRated)}>
            Top rated
          </Chip>
          {when.type === "at" && (
            <Chip active onClick={() => setWhen({ type: "now" })}>
              Custom time ✕
            </Chip>
          )}
        </div>
      </div>

      {/* Bottom card rail */}
      {shown.length > 0 ? (
        <div
          ref={railRef}
          onScroll={onRailScroll}
          className="no-scrollbar absolute inset-x-0 bottom-[calc(8rem+env(safe-area-inset-bottom))] z-10 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 pb-1"
        >
          {shown.map((row) => (
            <div
              key={row.venue.id}
              className="w-[86%] max-w-md shrink-0 snap-start first:ml-4 last:mr-4"
            >
              <VenueCard row={row} compact />
            </div>
          ))}
        </div>
      ) : (
        <div className="absolute inset-x-0 bottom-[calc(9rem+env(safe-area-inset-bottom))] z-10 flex justify-center px-4">
          <div className="rounded-2xl bg-card/95 px-5 py-3 text-sm font-medium text-ink-soft shadow-lg ring-1 ring-black/[0.05] backdrop-blur">
            {area
              ? "No spots in this area — pan wider or clear the area filter"
              : "No spots match — try switching off “Now” or clearing tags"}
          </div>
        </div>
      )}

      {/* Tag sheet */}
      <Sheet open={tagsOpen} onClose={() => setTagsOpen(false)} title="Venue tags">
        <div className="flex flex-wrap gap-2.5 px-5 pb-8 pt-2">
          {TAGS.map((t) => {
            const selected = selectedTags.includes(t.name);
            return (
              <button
                key={t.name}
                onClick={() => toggleTag(t.name)}
                className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-[15px] font-medium ring-1 transition ${
                  selected ? "bg-accent text-white ring-accent" : "bg-cream text-ink ring-black/[0.06]"
                }`}
              >
                <span aria-hidden>{t.emoji}</span>
                {t.name}
              </button>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 rounded-2xl px-4 py-2.5 text-[14px] font-semibold shadow-md ring-1 backdrop-blur transition ${
        active ? "bg-accent text-white ring-accent" : "bg-card/95 text-ink ring-black/[0.05]"
      }`}
    >
      {children}
    </button>
  );
}

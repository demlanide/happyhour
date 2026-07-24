"use client";

import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { distanceKm } from "@/lib/geo";
import { venueStatusAt } from "@/lib/schedule";
import { useApp, type Row } from "@/state/AppContext";
import SearchBar from "./SearchBar";
import VenueCard from "./VenueCard";

/** Full-screen search: dimmed backdrop, the bar on top, matches right under it. */
export default function SearchOverlay({ onClose }: { onClose: () => void }) {
  const { venues, search, effectiveAt, userPos } = useApp();

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  const q = search.trim().toLowerCase();
  const results = useMemo<Row[]>(() => {
    if (!q) return [];
    const out: Row[] = [];
    for (const venue of venues) {
      const hay = [venue.name, venue.address, ...venue.tags, ...venue.deals.map((d) => d.description)]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) continue;
      out.push({
        venue,
        status: venueStatusAt(venue, effectiveAt),
        distance: userPos ? distanceKm(userPos.lat, userPos.lng, venue.lat, venue.lng) : null,
      });
    }
    const rank = (r: Row) => (r.status.kind === "live" ? 0 : r.status.kind === "upcoming" ? 1 : 2);
    out.sort((a, b) => rank(a) - rank(b) || (b.venue.rating ?? 0) - (a.venue.rating ?? 0));
    return out;
  }, [q, venues, effectiveAt, userPos]);

  // Portaled to <body>: the home list column is an isolated stacking context,
  // so a fixed overlay rendered inside it would paint underneath the map pane.
  return createPortal(
    <div className="fixed inset-0 z-40">
      {/* Desktop: dim only the list column and keep the map crisp; a transparent
          catcher over the map still closes the overlay on click. */}
      <div
        className="absolute inset-0 bg-ink/40 backdrop-blur-sm lg:w-[520px]"
        onClick={onClose}
        aria-hidden
      />
      <div
        className="absolute inset-y-0 left-[520px] right-0 hidden lg:block"
        onClick={onClose}
        aria-hidden
      />
      {/* On desktop the bar and results hug the list column instead of centering over the map. */}
      <div
        className="relative mx-auto flex h-full max-w-xl flex-col px-4 pt-4 sm:px-6 sm:pt-8 lg:mx-0 lg:max-w-[520px] lg:pt-4"
        onClick={(e) => {
          // A click on empty space (not on a card / the bar) closes the overlay.
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <SearchBar autoFocus onClose={onClose} />
        <div
          className="no-scrollbar mt-4 flex-1 space-y-3 overflow-y-auto pb-24"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          {q === "" ? (
            <p className="pt-10 text-center text-[15px] font-medium text-white/80">
              Search venues, deals or tags — “oysters”, “karaoke”, “$5”…
            </p>
          ) : results.length === 0 ? (
            <div className="rounded-[28px] bg-card p-8 text-center">
              <p className="text-3xl">🔍</p>
              <p className="mt-2 font-serif text-lg font-bold">Nothing found</p>
              <p className="mt-1 text-sm text-ink-soft">
                Try a different word — or add this spot yourself!
              </p>
            </div>
          ) : (
            <>
              <p className="px-1 text-[13px] font-semibold text-white/80">
                {results.length} match{results.length === 1 ? "" : "es"}
              </p>
              {results.map((row) => (
                <VenueCard key={row.venue.id} row={row} />
              ))}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

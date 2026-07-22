"use client";

import { useEffect, useMemo, useState } from "react";
import { distanceKm, formatDistance } from "@/lib/geo";
import {
  formatDealDays,
  formatTimeRange,
  liveWindowAt,
} from "@/lib/schedule";
import { useApp } from "@/state/AppContext";
import Sheet from "./Sheet";
import VenuePhoto from "./VenuePhoto";
import { tagEmoji } from "@/lib/tags";

const REPORT_REASONS = [
  "Deal is over / outdated",
  "Wrong information",
  "Venue closed permanently",
  "Spam or fake listing",
];

export default function VenueSheet() {
  const {
    venues,
    openVenueId,
    setOpenVenueId,
    favorites,
    toggleFavorite,
    like,
    report,
    userPos,
    effectiveAt,
    showToast,
  } = useApp();
  const [reportOpen, setReportOpen] = useState(false);

  const venue = useMemo(
    () => venues.find((v) => v.id === openVenueId) ?? null,
    [venues, openVenueId]
  );

  useEffect(() => setReportOpen(false), [openVenueId]);

  if (!venue) return null;

  const distance = userPos
    ? formatDistance(distanceKm(userPos.lat, userPos.lng, venue.lat, venue.lng))
    : null;

  const isFav = favorites.has(venue.id);
  const added = new Date(venue.createdAt);
  const addedLabel = Number.isNaN(added.getTime())
    ? ""
    : added.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  const share = async () => {
    const url = `${window.location.origin}/?venue=${venue.id}`;
    const text = `${venue.name} — ${venue.deals[0]?.description ?? "happy hour"}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: venue.name, text, url });
      } catch {}
    } else {
      try {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        showToast("Link copied");
      } catch {
        showToast(url);
      }
    }
  };

  return (
    <Sheet open={!!venue} onClose={() => setOpenVenueId(null)}>
      <div className="relative">
        <VenuePhoto venue={venue} className="h-44 w-full rounded-t-3xl sm:h-52" emojiClass="text-6xl" />
        <button
          onClick={() => setOpenVenueId(null)}
          aria-label="Close"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-ink/45 text-white backdrop-blur transition hover:bg-ink/60"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      <div className="space-y-5 px-5 pb-8 pt-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold leading-tight">{venue.name}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-ink-soft">
            {venue.rating != null ? (
              <>
                <span className="text-ending">★</span>
                <span className="font-medium text-ink">{venue.rating.toFixed(1)}</span>
              </>
            ) : (
              <span className="rounded-full bg-live-soft px-2 py-0.5 text-[11px] font-bold text-live">
                NEW
              </span>
            )}
            <span>·</span>
            <span>{"$".repeat(venue.priceLevel)}</span>
            {distance && (
              <>
                <span>·</span>
                <span>{distance}</span>
              </>
            )}
          </p>
        </div>

        {/* Actions: like / save / share / report */}
        <div className="flex gap-2">
          <button
            onClick={() => void like(venue.id)}
            aria-pressed={venue.likedByMe}
            className={`flex flex-1 items-center justify-center gap-2 rounded-2xl px-3 py-3 text-[15px] font-semibold ring-1 transition ${
              venue.likedByMe
                ? "bg-ending text-white ring-ending"
                : "bg-cream ring-black/[0.06] hover:bg-white"
            }`}
          >
            <span aria-hidden>{venue.likedByMe ? "♥" : "♡"}</span>
            {venue.likeCount}
          </button>
          <button
            onClick={() => {
              toggleFavorite(venue.id);
              showToast(isFav ? "Removed from favorites" : "Saved to favorites");
            }}
            aria-pressed={isFav}
            className={`flex flex-1 items-center justify-center gap-2 rounded-2xl px-3 py-3 text-[15px] font-semibold ring-1 transition ${
              isFav ? "bg-ink text-white ring-ink" : "bg-cream ring-black/[0.06] hover:bg-white"
            }`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill={isFav ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d="M6 3h12v18l-6-4.5L6 21V3Z" />
            </svg>
            Save
          </button>
          <button
            onClick={() => void share()}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-cream px-3 py-3 text-[15px] font-semibold ring-1 ring-black/[0.06] transition hover:bg-white"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v13M7 8l5-5 5 5" />
              <path d="M5 13v7h14v-7" />
            </svg>
            Share
          </button>
        </div>

        {/* Deals */}
        <div className="space-y-2.5">
          {venue.deals.map((deal) => {
            const live = liveWindowAt(deal, effectiveAt);
            return (
              <div key={deal.id} className="rounded-2xl bg-cream p-4 ring-1 ring-black/[0.04]">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[15px] font-medium leading-snug">{deal.description}</p>
                  {live && (
                    <span className="shrink-0 rounded-full bg-live px-2.5 py-1 text-[11px] font-bold text-white">
                      Live
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[13px] text-ink-soft">
                  {formatTimeRange(deal)} · {formatDealDays(deal.days)}
                </p>
              </div>
            );
          })}
        </div>

        {/* Tags */}
        {venue.tags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {venue.tags.map((t) => (
              <span
                key={t}
                className="rounded-full bg-cream px-3 py-1.5 text-[13px] font-medium ring-1 ring-black/[0.05]"
              >
                {tagEmoji(t)} {t}
              </span>
            ))}
          </div>
        )}

        {/* Address */}
        {venue.address && (
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${venue.lat},${venue.lng}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-2xl bg-cream p-4 ring-1 ring-black/[0.04] transition hover:bg-white"
          >
            <span className="text-[15px]">{venue.address}</span>
            <span className="text-[13px] font-semibold text-ink">Directions →</span>
          </a>
        )}

        {/* Provenance + report */}
        <div className="flex items-center justify-between border-t border-line pt-4 text-[13px] text-ink-soft">
          <span className="flex items-center gap-2">
            {venue.addedByImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={venue.addedByImage}
                alt=""
                referrerPolicy="no-referrer"
                className="h-5 w-5 rounded-full"
              />
            )}
            <span>
              Added by <span className="font-semibold text-ink">{venue.addedBy}</span>
              {addedLabel && ` · ${addedLabel}`}
            </span>
          </span>
          {venue.reportedByMe ? (
            <span className="font-medium">Reported ✓</span>
          ) : (
            <button
              onClick={() => setReportOpen((v) => !v)}
              className="font-semibold text-ending hover:underline"
            >
              Report
            </button>
          )}
        </div>
        {reportOpen && !venue.reportedByMe && (
          <div className="space-y-2 rounded-2xl bg-cream p-3 ring-1 ring-black/[0.05]">
            {REPORT_REASONS.map((r) => (
              <button
                key={r}
                onClick={() => {
                  void report(venue.id, r);
                  setReportOpen(false);
                }}
                className="block w-full rounded-xl bg-white px-4 py-3 text-left text-[14px] font-medium ring-1 ring-black/[0.04] transition hover:bg-ink hover:text-white"
              >
                {r}
              </button>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}

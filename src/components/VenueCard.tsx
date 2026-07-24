"use client";

import { formatDistance } from "@/lib/geo";
import { formatDealDays, formatTimeRange } from "@/lib/schedule";
import { useApp, type Row } from "@/state/AppContext";
import { StatusBadge } from "./Badges";
import VenuePhoto from "./VenuePhoto";

export default function VenueCard({ row, compact = false }: { row: Row; compact?: boolean }) {
  const { setOpenVenueId, when, like } = useApp();
  const { venue, status, distance } = row;
  const deal = status.deal;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => setOpenVenueId(venue.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setOpenVenueId(venue.id);
        }
      }}
      className={`relative w-full cursor-pointer rounded-[28px] bg-card p-3 text-left shadow-[0_1px_3px_rgba(31,33,36,0.04)] transition hover:shadow-[0_6px_20px_rgba(31,33,36,0.08)] ${
        compact ? "" : "sm:p-4"
      }`}
    >
      <button
        onClick={(e) => {
          e.stopPropagation();
          void like(venue.id);
        }}
        aria-label={venue.likedByMe ? `Unsave ${venue.name}` : `Save ${venue.name}`}
        aria-pressed={venue.likedByMe}
        className={`absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full ring-1 backdrop-blur transition ${
          venue.likedByMe
            ? "bg-ending text-white ring-ending"
            : "bg-cream/90 text-ink-soft ring-black/[0.05] hover:bg-white hover:text-ink"
        }`}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill={venue.likedByMe ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 21s-7.5-4.7-9.5-9C1 8.5 3 5 6.5 5c2.2 0 3.8 1.2 5.5 3.5C13.7 6.2 15.3 5 17.5 5 21 5 23 8.5 21.5 12c-2 4.3-9.5 9-9.5 9Z" />
        </svg>
      </button>
      <div className="flex gap-3.5">
        <VenuePhoto
          venue={venue}
          className={`shrink-0 rounded-[20px] ${compact ? "h-20 w-20" : "h-24 w-24 sm:h-28 sm:w-28"}`}
        />
        <div className="min-w-0 flex-1">
          <h3 className="font-serif truncate pr-9 text-lg leading-snug font-bold">{venue.name}</h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-soft">
            {venue.rating != null ? (
              <>
                <span className="text-gold">★</span>
                <span className="font-medium text-ink">{venue.rating.toFixed(1)}</span>
              </>
            ) : (
              <span className="rounded-full bg-live-soft px-1.5 py-0.5 text-[11px] font-bold text-live">
                NEW
              </span>
            )}
            <span>·</span>
            <span>{"$".repeat(venue.priceLevel)}</span>
            {distance != null && (
              <>
                <span>·</span>
                <span>{formatDistance(distance)}</span>
              </>
            )}
            {venue.likeCount > 0 && (
              <>
                <span>·</span>
                <span>♥ {venue.likeCount}</span>
              </>
            )}
          </p>
          {deal && (
            <p className={`mt-1.5 text-[15px] leading-snug ${compact ? "line-clamp-1" : "line-clamp-2"}`}>
              {deal.description}
            </p>
          )}
          <div className="mt-1.5 flex items-end justify-between gap-2">
            <div className="text-[13px] leading-5 text-ink-soft">
              {deal && <div>{formatTimeRange(deal)}</div>}
              {deal && <div>{formatDealDays(deal.days)}</div>}
            </div>
            <StatusBadge status={status} realtime={when.type === "now"} />
          </div>
        </div>
      </div>
    </div>
  );
}

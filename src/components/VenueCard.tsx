"use client";

import { formatDistance } from "@/lib/geo";
import { formatDealDays, formatTimeRange } from "@/lib/schedule";
import { useApp, type Row } from "@/state/AppContext";
import { StatusBadge } from "./Badges";
import VenuePhoto from "./VenuePhoto";

export default function VenueCard({ row, compact = false }: { row: Row; compact?: boolean }) {
  const { setOpenVenueId, when } = useApp();
  const { venue, status, distance } = row;
  const deal = status.deal;

  return (
    <button
      onClick={() => setOpenVenueId(venue.id)}
      className={`w-full rounded-[28px] bg-card p-3 text-left shadow-[0_1px_3px_rgba(31,33,36,0.04)] transition hover:shadow-[0_6px_20px_rgba(31,33,36,0.08)] ${
        compact ? "" : "sm:p-4"
      }`}
    >
      <div className="flex gap-3.5">
        <VenuePhoto
          venue={venue}
          className={`shrink-0 rounded-[20px] ${compact ? "h-20 w-20" : "h-24 w-24 sm:h-28 sm:w-28"}`}
        />
        <div className="min-w-0 flex-1">
          <h3 className="font-serif truncate text-lg leading-snug font-bold">{venue.name}</h3>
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
    </button>
  );
}

"use client";

import { tagEmoji } from "@/lib/tags";
import type { Venue } from "@/lib/types";

const GRADIENTS = [
  "linear-gradient(135deg, #f6d365 0%, #fda085 100%)",
  "linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)",
  "linear-gradient(135deg, #84fab0 0%, #8fd3f4 100%)",
  "linear-gradient(135deg, #fccb90 0%, #d57eeb 100%)",
  "linear-gradient(135deg, #e0c3fc 0%, #8ec5fc 100%)",
  "linear-gradient(135deg, #f5efe3 0%, #cdb490 100%)",
  "linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)",
  "linear-gradient(135deg, #96e6a1 0%, #d4fc79 100%)",
];

export default function VenuePhoto({
  venue,
  className,
  emojiClass = "text-3xl",
}: {
  venue: Venue;
  className?: string;
  emojiClass?: string;
}) {
  if (venue.photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={venue.photoUrl}
        alt={venue.name}
        className={`object-cover ${className ?? ""}`}
        loading="lazy"
      />
    );
  }
  let hash = 0;
  for (let i = 0; i < venue.id.length; i++) hash = (hash * 31 + venue.id.charCodeAt(i)) >>> 0;
  const g = GRADIENTS[hash % GRADIENTS.length];
  const emoji = venue.tags.length > 0 ? tagEmoji(venue.tags[0]) : "🍸";
  return (
    <div
      className={`flex items-center justify-center ${className ?? ""}`}
      style={{ background: g }}
      aria-hidden
    >
      <span className={emojiClass}>{emoji}</span>
    </div>
  );
}

import type { Venue } from "./types";
import { venuePath } from "./slug";

/**
 * Shares a venue via the native share sheet (mobile) or clipboard (desktop).
 * Uses the crawlable venue page URL so the link previews nicely and opens for
 * anyone. `onCopied` is called with a status message for the desktop path.
 */
export async function shareVenue(venue: Venue, onCopied: (msg: string) => void): Promise<void> {
  const url = `${window.location.origin}${venuePath(venue)}`;
  const deal = venue.deals[0]?.description ?? "happy hour deals";
  const text = `${venue.name} — ${deal}`;
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title: venue.name, text, url });
    } catch {
      // user cancelled the share sheet — nothing to do
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    onCopied("Link copied");
  } catch {
    onCopied(url);
  }
}

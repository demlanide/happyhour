import { TAG_NAMES } from "./tags";
import type { DealInput, VenueInput } from "./types";

const HM_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

function isStr(v: unknown, min: number, max: number): v is string {
  return typeof v === "string" && v.trim().length >= min && v.trim().length <= max;
}

/** Returns a sanitized VenueInput, or a string error message. */
export function parseVenueInput(body: unknown): VenueInput | string {
  if (typeof body !== "object" || body === null) return "Invalid request body";
  const b = body as Record<string, unknown>;

  if (!isStr(b.name, 2, 80)) return "Name must be 2–80 characters";
  if (b.address !== undefined && !isStr(b.address, 0, 200)) return "Address is too long";
  const lat = Number(b.lat);
  const lng = Number(b.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return "Pick a location on the map";
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) return "Pick a location on the map";

  const tags = Array.isArray(b.tags) ? b.tags.filter((t) => TAG_NAMES.includes(t as string)) : [];
  if (tags.length > 6) return "Pick at most 6 tags";

  const priceLevel = Number(b.priceLevel);
  if (![1, 2, 3].includes(priceLevel)) return "Invalid price level";

  let photoUrl: string | null = null;
  if (b.photoUrl) {
    if (!isStr(b.photoUrl, 8, 400) || !/^https?:\/\//.test(b.photoUrl as string))
      return "Photo must be a valid http(s) URL";
    photoUrl = (b.photoUrl as string).trim();
  }

  if (!isStr(b.nickname, 2, 30)) return "Your name must be 2–30 characters";
  if (!isStr(b.deviceId, 8, 64)) return "Missing device id";

  if (!Array.isArray(b.deals) || b.deals.length < 1) return "Add at least one deal";
  if (b.deals.length > 6) return "At most 6 deals";
  const deals: DealInput[] = [];
  for (const raw of b.deals) {
    const dl = raw as Record<string, unknown>;
    if (!isStr(dl.description, 3, 140)) return "Each deal needs a description (3–140 chars)";
    const days = Array.isArray(dl.days)
      ? [...new Set(dl.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))]
      : [];
    if (days.length === 0) return "Pick at least one day for each deal";
    const allDay = !!dl.allDay;
    const untilClose = !!dl.untilClose;
    let start: string | null = null;
    let end: string | null = null;
    if (!allDay) {
      if (!isStr(dl.start, 4, 5) || !HM_RE.test(dl.start as string))
        return "Each deal needs a valid start time";
      start = dl.start as string;
      if (!untilClose) {
        if (!isStr(dl.end, 4, 5) || !HM_RE.test(dl.end as string))
          return "Each deal needs a valid end time (or 'until close')";
        end = dl.end as string;
      }
    }
    deals.push({
      description: (dl.description as string).trim(),
      days,
      allDay,
      start,
      end,
      untilClose,
    });
  }

  return {
    name: (b.name as string).trim(),
    address: typeof b.address === "string" ? b.address.trim() : "",
    lat,
    lng,
    tags: tags as string[],
    priceLevel,
    photoUrl,
    deals,
    nickname: (b.nickname as string).trim(),
    deviceId: (b.deviceId as string).trim(),
  };
}

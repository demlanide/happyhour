import type { Deal, DealInput, Venue } from "./types";

export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * Current wall-clock time in Vancouver, as a Date whose local getters return
 * Vancouver time. Needed on the server, where the process timezone is UTC.
 */
export function vancouverNow(): Date {
  return new Date(new Date().toLocaleString("en-US", { timeZone: "America/Vancouver" }));
}

/** "Until close" is treated as 2:00 the next morning. */
const CLOSE_MIN = 26 * 60;
const DAY_MS = 86400000;

export function parseHM(s: string): number {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + (m || 0);
}

function windowMinutes(deal: Deal): { s: number; e: number } {
  if (deal.allDay) return { s: 0, e: 24 * 60 };
  const s = deal.start ? parseHM(deal.start) : 0;
  let e = deal.untilClose ? CLOSE_MIN : deal.end ? parseHM(deal.end) : 24 * 60;
  if (e <= s) e += 24 * 60;
  return { s, e };
}

export function dayStart(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export type Window = { start: Date; end: Date };

/** The live window containing `at`, if any. Checks windows opened today or yesterday (overnight deals). */
export function liveWindowAt(deal: Deal, at: Date): Window | null {
  const { s, e } = windowMinutes(deal);
  for (const back of [0, 1]) {
    const day = new Date(dayStart(at).getTime() - back * DAY_MS);
    if (!deal.days.includes(day.getDay())) continue;
    const start = new Date(day.getTime() + s * 60000);
    const end = new Date(day.getTime() + e * 60000);
    if (at >= start && at < end) return { start, end };
  }
  return null;
}

/** The next window starting strictly after `at`, within `withinDays` days. */
export function nextWindowAfter(deal: Deal, at: Date, withinDays = 8): Window | null {
  const { s, e } = windowMinutes(deal);
  for (let i = 0; i < withinDays; i++) {
    const day = new Date(dayStart(at).getTime() + i * DAY_MS);
    if (!deal.days.includes(day.getDay())) continue;
    const start = new Date(day.getTime() + s * 60000);
    if (start <= at) continue;
    return { start, end: new Date(day.getTime() + e * 60000) };
  }
  return null;
}

/** The window that starts on the same calendar day as `date`, if the deal runs that day. */
export function windowOnDay(deal: Deal, date: Date): Window | null {
  if (!deal.days.includes(date.getDay())) return null;
  const { s, e } = windowMinutes(deal);
  const day = dayStart(date);
  return {
    start: new Date(day.getTime() + s * 60000),
    end: new Date(day.getTime() + e * 60000),
  };
}

export function formatHM(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  const ampm = h24 >= 12 ? "pm" : "am";
  let h = h24 % 12;
  if (h === 0) h = 12;
  return mm ? `${h}:${String(mm).padStart(2, "0")}${ampm}` : `${h}${ampm}`;
}

export function formatTimeRange(deal: DealInput): string {
  if (deal.allDay) return "All day";
  const s = deal.start ? formatHM(parseHM(deal.start)) : "Open";
  const e = deal.untilClose ? "Close" : deal.end ? formatHM(parseHM(deal.end)) : "Close";
  return `${s} – ${e}`;
}

export function formatDealDays(days: number[]): string {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (d.length === 7) return "Every day";
  if (d.length === 1) return `Every ${DAY_SHORT[d[0]]}`;
  const contiguous = d.every((v, i) => i === 0 || v === d[i - 1] + 1);
  if (contiguous) return `${DAY_SHORT[d[0]]}–${DAY_SHORT[d[d.length - 1]]}`;
  return d.map((i) => DAY_SHORT[i]).join(", ");
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function formatClock(d: Date): string {
  return formatHM(d.getHours() * 60 + d.getMinutes());
}

export type VenueStatus =
  | { kind: "live"; deal: Deal; start: Date; end: Date }
  | { kind: "upcoming"; deal: Deal; start: Date; end: Date }
  | { kind: "day"; deal: Deal; start: Date; end: Date }
  | { kind: "none"; deal: Deal | null };

/** Status of a venue at a specific moment: live (latest-ending live deal) or next upcoming window. */
export function venueStatusAt(venue: Venue, at: Date): VenueStatus {
  let live: { deal: Deal; w: Window } | null = null;
  for (const deal of venue.deals) {
    const w = liveWindowAt(deal, at);
    if (w && (!live || w.end > live.w.end)) live = { deal, w };
  }
  if (live) return { kind: "live", deal: live.deal, start: live.w.start, end: live.w.end };

  let up: { deal: Deal; w: Window } | null = null;
  for (const deal of venue.deals) {
    const w = nextWindowAfter(deal, at);
    if (w && (!up || w.start < up.w.start)) up = { deal, w };
  }
  if (up) return { kind: "upcoming", deal: up.deal, start: up.w.start, end: up.w.end };
  return { kind: "none", deal: venue.deals[0] ?? null };
}

/** Earliest deal window on a given calendar day, or none. */
export function venueStatusOnDay(venue: Venue, date: Date): VenueStatus {
  let best: { deal: Deal; w: Window } | null = null;
  for (const deal of venue.deals) {
    const w = windowOnDay(deal, date);
    if (w && (!best || w.start < best.w.start)) best = { deal, w };
  }
  if (best) return { kind: "day", deal: best.deal, start: best.w.start, end: best.w.end };
  return { kind: "none", deal: venue.deals[0] ?? null };
}

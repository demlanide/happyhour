/** Shared formatting helpers for the admin dashboard (server components). */

const dt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Vancouver",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const timeOnly = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Vancouver",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});

export function fmtWhen(iso: string): string {
  return dt.format(new Date(iso));
}

export function fmtTime(iso: string): string {
  return timeOnly.format(new Date(iso));
}

export function fmtDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ${sec % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function deviceOf(ua: string): string {
  if (/iPhone|iPad|Android|Mobile/i.test(ua)) return "📱 Mobile";
  if (/bot|crawl|spider|preview/i.test(ua)) return "🤖 Bot";
  return "💻 Desktop";
}

export function shortActor(actor: string): string {
  if (actor.startsWith("google:")) return `Google user ·${actor.slice(-6)}`;
  return `Device ·${actor.slice(-6)}`;
}

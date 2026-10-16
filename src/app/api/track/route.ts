import { NextRequest, NextResponse } from "next/server";
import { ipFromHeaders } from "@/lib/client-ip";
import { recordEvents, type EventInput, type TrackType } from "@/lib/db";

const TYPES = new Set<string>(["view", "click", "ping"]);

/**
 * Approximate visitor location from the host's IP geo headers — Vercel sets
 * x-vercel-ip-city / -country-region / -country on every request (Cloudflare
 * and others use similar names). Null locally / when unavailable. City is
 * URL-encoded by Vercel. Formats as "Vancouver, BC".
 */
function geoFromHeaders(req: NextRequest): string | null {
  const h = req.headers;
  const raw =
    h.get("x-vercel-ip-city") ?? h.get("cf-ipcity") ?? h.get("x-geo-city") ?? "";
  let city = "";
  try {
    city = decodeURIComponent(raw).trim();
  } catch {
    city = raw.trim();
  }
  const region =
    h.get("x-vercel-ip-country-region") ?? h.get("x-geo-region") ?? "";
  const country = h.get("x-vercel-ip-country") ?? h.get("cf-ipcountry") ?? "";
  // Off Vercel (self-hosted behind Traefik) nobody sets those headers, so the IP itself is
  // placed in-process with geoip-lite's bundled GeoLite2 tables — no service called.
  if (!city && !region && !country) return geoFromIp(ipFromHeaders(req));
  const tail = (region || country).trim();
  return (city ? (tail ? `${city}, ${tail}` : city) : tail).slice(0, 80) || null;
}

// geoip-lite reads ~110 MB of tables into memory on first use, so it is required lazily and
// only when a request actually needs it. Same "City, REGION" shape as the header path.
function geoFromIp(ip: string | null): string | null {
  if (!ip) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const geoip = require("geoip-lite") as typeof import("geoip-lite");
    const g = geoip.lookup(ip);
    if (!g) return null;
    const tail = (g.region || g.country || "").trim();
    const city = (g.city || "").trim();
    return (city ? (tail ? `${city}, ${tail}` : city) : tail).slice(0, 80) || null;
  } catch {
    return null;
  }
}

type WireEvent = {
  type?: string;
  path?: string;
  label?: string;
  href?: string;
  t?: number;
};

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    sid?: string;
    did?: string;
    events?: WireEvent[];
  } | null;
  const sid = typeof body?.sid === "string" ? body.sid.trim().slice(0, 48) : "";
  const did = typeof body?.did === "string" ? body.did.trim().slice(0, 48) : "";
  if (sid.length < 8 || !Array.isArray(body?.events)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  const ua = (req.headers.get("user-agent") ?? "").slice(0, 240);
  const geo = geoFromHeaders(req);
  const ip = ipFromHeaders(req);
  const now = Date.now();
  const docs: EventInput[] = [];
  for (const e of body.events.slice(0, 100)) {
    if (!e || !TYPES.has(e.type ?? "") || typeof e.path !== "string") continue;
    const path = e.path.slice(0, 200);
    if (path.startsWith("/admin")) continue;
    // Trust the client timestamp only within an hour of server time.
    const t = typeof e.t === "number" && Math.abs(now - e.t) < 3600000 ? e.t : now;
    docs.push({
      sid,
      did,
      type: e.type as TrackType,
      path,
      label: typeof e.label === "string" ? e.label.slice(0, 120) : null,
      href: typeof e.href === "string" ? e.href.slice(0, 200) : null,
      ua,
      geo,
      ip,
      ts: new Date(t),
    });
  }
  if (docs.length > 0) await recordEvents(docs);
  return new NextResponse(null, { status: 204 });
}

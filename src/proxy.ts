import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ipFromHeaders } from "@/lib/client-ip";
import { blockedIpList } from "@/lib/db";

/**
 * Blocks abusive clients (scrapers hammering the venue pages) before they reach
 * the app. Runs on the Node.js runtime — the default for Proxy in Next 16 — so
 * it can read the blocklist straight from Mongo. The list is cached in module
 * memory for a minute; a new block takes effect within that window.
 */
const TTL_MS = 60_000;
const cache = globalThis as typeof globalThis & {
  _hhBlocked?: { at: number; ips: Set<string> };
};

async function blockedIps(): Promise<Set<string>> {
  const now = Date.now();
  if (cache._hhBlocked && now - cache._hhBlocked.at < TTL_MS) return cache._hhBlocked.ips;
  try {
    const ips = new Set(await blockedIpList());
    cache._hhBlocked = { at: now, ips };
    return ips;
  } catch {
    // DB hiccup must never take the site down — fail open.
    return cache._hhBlocked?.ips ?? new Set();
  }
}

export async function proxy(req: NextRequest) {
  const ip = ipFromHeaders(req);
  if (ip && (await blockedIps()).has(ip)) {
    return new NextResponse("Forbidden", {
      status: 403,
      headers: { "cache-control": "no-store" },
    });
  }
  return NextResponse.next();
}

export const config = {
  // Every page and API route, minus static assets and image optimisation.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|favicon.svg|robots.txt|sitemap.xml).*)"],
};

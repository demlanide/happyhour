import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { classifyUa, rateCheck, RATE_LIMIT } from "@/lib/bot-defence";
import { ipFromHeaders } from "@/lib/client-ip";
import { autoBlockIp, blockedIpList } from "@/lib/db";

/**
 * Front door for every request: drops known scrapers, rate-limits flooders and
 * escalates repeat offenders to a temporary block, before anything reaches the
 * app. Runs on the Node.js runtime — the default for Proxy in Next 16 — so it
 * can read the blocklist straight from Mongo.
 *
 * Search crawlers bypass all of it (see bot-defence). Any failure fails open:
 * the site staying up matters more than a bot getting through.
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
    return cache._hhBlocked?.ips ?? new Set();
  }
}

const deny = (status: number, body: string, retryAfter?: number) =>
  new NextResponse(body, {
    status,
    headers: {
      "cache-control": "no-store",
      ...(retryAfter ? { "retry-after": String(retryAfter) } : {}),
    },
  });

export async function proxy(req: NextRequest) {
  const ua = req.headers.get("user-agent") ?? "";
  const verdict = classifyUa(ua);
  // Search engines and link previews: never throttled, never blocked.
  if (verdict === "good-bot") return NextResponse.next();

  const ip = ipFromHeaders(req);

  // Scraper toolkits and SEO harvesters. Only enforced in production so local
  // testing (curl, Playwright) keeps working.
  if (verdict === "bad-bot" && process.env.NODE_ENV === "production") {
    return deny(403, "Forbidden");
  }

  if (!ip) return NextResponse.next();

  if ((await blockedIps()).has(ip)) return deny(403, "Forbidden");

  const rate = rateCheck(ip);
  if (rate.block) {
    // Escalate: persist so every instance blocks it, and clear the local cache
    // so this instance picks it up immediately.
    void autoBlockIp(ip, `auto: ${rate.hits} requests/min`, 24).catch(() => {});
    cache._hhBlocked = undefined;
    return deny(403, "Forbidden");
  }
  if (rate.limited) {
    return deny(429, "Too many requests", Math.ceil(RATE_LIMIT.windowMs / 1000));
  }

  return NextResponse.next();
}

export const config = {
  // Every page and API route, minus static assets and image optimisation.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|favicon.svg|robots.txt|sitemap.xml).*)"],
};

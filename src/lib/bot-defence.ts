/**
 * Automatic bot defence used by the Proxy: user-agent classification plus a
 * per-IP sliding-window rate limit that escalates to an auto-block.
 *
 * Deliberately conservative about search crawlers — this site lives on organic
 * traffic, so anything claiming to be Googlebot/Bingbot is let through
 * untouched. That is spoofable, but blocking a real crawler costs far more than
 * a spoofed one slipping past the limiter.
 */

/** Crawlers we always allow: search engines and link-preview fetchers. */
const GOOD_BOTS =
  /googlebot|google-inspectiontool|storebot-google|bingbot|applebot|duckduckbot|yandexbot|baiduspider|slurp|facebookexternalhit|twitterbot|slackbot|linkedinbot|telegrambot|whatsapp|discordbot|embedly|pinterest/i;

/**
 * Scrapers, SEO-data harvesters and raw HTTP clients. These bring no traffic
 * and only cost bandwidth, so they get a flat 403.
 */
const BAD_BOTS =
  /ahrefsbot|semrushbot|mj12bot|dotbot|blexbot|dataforseo|serpstat|megaindex|zoominfo|bytespider|petalbot|seekportbot|scrapy|python-requests|python-urllib|aiohttp|go-http-client|okhttp|java\/|libwww-perl|httpclient|node-fetch|axios\/|curl\/|wget\/|phantomjs|puppeteer|selenium|headlesschrome/i;

export type UaVerdict = "good-bot" | "bad-bot" | "normal";

export function classifyUa(ua: string): UaVerdict {
  if (!ua) return "bad-bot"; // real browsers always send one
  if (GOOD_BOTS.test(ua)) return "good-bot";
  if (BAD_BOTS.test(ua)) return "bad-bot";
  return "normal";
}

// ---------- per-IP rate limit ----------

const WINDOW_MS = 60_000;
/** Generous for a human browsing (page + prefetches + API), tight for a crawler. */
const MAX_HITS = 80;
/** Consecutive limit breaches before the IP is auto-blocked. */
const STRIKES_TO_BLOCK = 3;
const STRIKE_TTL_MS = 10 * 60_000;

type Bucket = { hits: number[]; strikes: number; lastStrike: number };

// Module memory: per serverless instance, so this throttles rather than
// perfectly counts. The escalation to an auto-block is stored in Mongo, which
// every instance shares.
const g = globalThis as typeof globalThis & { _hhBuckets?: Map<string, Bucket> };
const buckets = (g._hhBuckets ??= new Map<string, Bucket>());

export type RateVerdict = { limited: boolean; block: boolean; hits: number };

export function rateCheck(ip: string, now = Date.now()): RateVerdict {
  const bucket = buckets.get(ip) ?? { hits: [], strikes: 0, lastStrike: 0 };
  bucket.hits = bucket.hits.filter((t) => now - t < WINDOW_MS);
  bucket.hits.push(now);
  if (bucket.strikes > 0 && now - bucket.lastStrike > STRIKE_TTL_MS) bucket.strikes = 0;

  let limited = false;
  let block = false;
  if (bucket.hits.length > MAX_HITS) {
    limited = true;
    bucket.strikes++;
    bucket.lastStrike = now;
    if (bucket.strikes >= STRIKES_TO_BLOCK) block = true;
  }
  buckets.set(ip, bucket);

  // Keep the map from growing unbounded on a long-lived instance.
  if (buckets.size > 5000) {
    for (const [key, b] of buckets) {
      if (b.hits.length === 0 || now - b.hits[b.hits.length - 1] > WINDOW_MS * 5) {
        buckets.delete(key);
      }
    }
  }
  return { limited, block, hits: bucket.hits.length };
}

export const RATE_LIMIT = { windowMs: WINDOW_MS, maxHits: MAX_HITS, strikes: STRIKES_TO_BLOCK };

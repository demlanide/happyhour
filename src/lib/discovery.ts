import { ObjectId } from "mongodb";
import { cityFromAddress, cityFromComponents, type AddressComponent } from "./cities";
import { dismissedPlaceIds, venuesCollection } from "./db";
import {
  aiEnabled,
  aiExtractDeals,
  aiExtractDealsFromImages,
  aiExtractDealsFromPdf,
} from "./extract-ai";
import type { DealInput } from "./types";

/**
 * Admin-driven venue discovery: Google Places Text Search for candidates,
 * dedup against the DB, then per-candidate verification on the venue's own
 * website (locate the happy-hour/menu page, extract the schedule). A venue is
 * only imported when a schedule with explicit days was found — deal data always
 * comes from the venue site, never from Google.
 */

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

export type Candidate = {
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  website: string | null;
  /** Already in the DB (matched by place id, proximity, or street address). */
  existing: boolean;
  existingName: string | null;
  existingAddress: string | null;
  /** How the duplicate was detected — shown so the admin can sanity-check. */
  matchedBy: "place-id" | "address" | "name+distance" | null;
  /** Rejected in an earlier Discover session (manually or "no offers found"). */
  dismissed: boolean;
  /** Closing time per weekday (0=Sun…6=Sat) from Google opening hours — resolves "until close" deals. */
  closes: Record<number, string> | null;
  /** Municipality from Google address components (locality) — the parent city, not a neighborhood. */
  city: string | null;
};

export type Extraction = {
  deals: DealInput[];
  menuUrl: string | null;
  source: string;
  via: "ai" | "regex";
};

export type ExtractOutcome =
  | ({ ok: true } & Extraction)
  | { ok: false; reason: "no-website" | "site-unreachable" | "no-schedule" | "no-days" };

export type ImportOutcome =
  | { imported: true; deals: number; via: "ai" | "regex" }
  | { imported: false; reason: "duplicate" | "no-schedule" };

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const STREET_WORDS =
  /\b(street|st|avenue|ave|road|rd|drive|dr|boulevard|blvd|way|place|pl|highway|hwy|crescent|cres|court|ct|lane|ln|unit|suite|ste|floor|fl|no|#)\b/g;

/**
 * A comparable "civic number + street name" key, tolerant of formatting
 * differences ("2414 St Johns St, Port Moody, BC" ⇄ "2414 St. John's Street").
 * Returns null for neighborhood-only addresses (hpyhr's "Port Moody, BC").
 */
function streetKey(address: string): string | null {
  const firstPart = address.split(",")[0] ?? "";
  const num = firstPart.match(/\b(\d{2,6})\b/)?.[1];
  if (!num) return null;
  const street = firstPart
    .toLowerCase()
    .replace(/\b\d[\da-z]*\b/g, " ")
    .replace(STREET_WORDS, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .join(" ");
  return street ? `${num} ${street}` : null;
}

const NAME_STOPWORDS = new Set([
  "the", "and", "a", "of", "on", "at", "bar", "grill", "pub", "kitchen", "restaurant",
  "restaurants", "cafe", "co", "bistro", "lounge", "house", "eatery", "tavern", "pubs", "bar+kitchen",
]);

/**
 * Same-venue name test by shared distinctive words, NOT prefix — so
 * "Browns Socialhouse Newport" ⇄ "Browns Socialhouse Port Moody - Newport"
 * matches, while "Taps and Tacos" and "The Hard Bean" (a plaza neighbour) do
 * not. Proximity alone is never enough: different venues share a building.
 */
function nameSimilar(a: string, b: string): boolean {
  if (a === b) return true;
  const toks = (s: string) =>
    new Set(s.split(" ").filter((w) => w.length >= 3 && !NAME_STOPWORDS.has(w)));
  const ta = toks(a);
  const tb = toks(b);
  if (ta.size === 0 || tb.size === 0) return false;
  const shared = [...ta].filter((w) => tb.has(w)).length;
  // ≥2 shared distinctive words, or the shorter name is fully inside the longer.
  return shared >= 2 || shared === Math.min(ta.size, tb.size);
}

function distanceM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// ---------- Places Text Search ----------

/** A concrete city the admin picked when the typed name is ambiguous ("Vancouver"). */
export type CityOption = {
  name: string;
  /** Full label, e.g. "Vancouver, WA, USA" */
  label: string;
  /** Region code used to filter venue addresses, e.g. "BC", "WA" */
  region: string;
  country: string;
  lat: number;
  lng: number;
};

/** Localities matching the typed name — the admin picks one when there are several. */
export async function resolveCityOptions(query: string): Promise<CityOption[]> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new Error("GOOGLE_PLACES_API_KEY is not configured on the server");

  // Autocomplete returns every same-named locality; Text Search collapses to one.
  const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
    body: JSON.stringify({ input: query, includedPrimaryTypes: ["locality"] }),
  });
  if (!res.ok) throw new Error(`Places API: HTTP ${res.status} — ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as {
    suggestions?: { placePrediction?: { placeId?: string; text?: { text?: string } } }[];
  };

  const preds = (data.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((p): p is { placeId: string; text: { text: string } } => !!p?.placeId && !!p.text?.text)
    .slice(0, 6);

  const out: CityOption[] = [];
  for (const p of preds) {
    const parts = p.text.text.split(",").map((s) => s.trim());
    const name = parts[0];
    const region = (parts[1] ?? "").replace(/[\d ]+$/, "").trim();
    const country = parts[parts.length - 1] ?? "";
    if (!name || !region) continue;
    // one detail call each for coordinates
    const det = await fetch(`https://places.googleapis.com/v1/places/${p.placeId}`, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "location" },
    });
    if (!det.ok) continue;
    const loc = ((await det.json()) as { location?: { latitude: number; longitude: number } }).location;
    if (!loc) continue;
    out.push({ name, label: p.text.text, region, country, lat: loc.latitude, lng: loc.longitude });
  }
  return out;
}

// "happy hour" is also a salon/retail promo term, so Places returns beauty
// salons, stationery stores, etc. Keep only actual food-and-drink venues:
// their Google `types` always include one of these (cuisine restaurants carry
// a "…_restaurant" type plus the generic "restaurant"/"food").
const FOOD_DRINK_TYPES = new Set([
  "restaurant", "bar", "bar_and_grill", "sports_bar", "cocktail_bar", "wine_bar",
  "pub", "brewpub", "brewery", "night_club", "lounge_bar", "cafe", "coffee_shop",
  "bakery", "food", "meal_takeaway", "meal_delivery", "diner", "bistro", "food_court",
]);

function isFoodOrDrink(types: string[] | undefined): boolean {
  if (!types || types.length === 0) return false;
  return types.some((t) => FOOD_DRINK_TYPES.has(t) || t.endsWith("_restaurant"));
}

type FoundPlace = Omit<
  Candidate,
  "existing" | "existingName" | "existingAddress" | "matchedBy" | "dismissed"
>;

type OpeningPeriod = {
  open?: { day?: number; hour?: number; minute?: number };
  close?: { day?: number; hour?: number; minute?: number };
};

/** Closing time keyed by the day the business day STARTS on ("Fri 8pm–2am" → closes[5]="02:00"). */
export function closesFromPeriods(periods: OpeningPeriod[] | undefined): Record<number, string> | null {
  if (!periods?.length) return null;
  const closes: Record<number, string> = {};
  const spanMin = new Map<number, number>();
  for (const p of periods) {
    const day = p.open?.day;
    if (day == null || !p.close || p.close.hour == null) continue;
    // minutes from the opening day's midnight; +24h when closing crosses midnight
    const crossed = p.close.day != null && p.close.day !== day;
    const total = (crossed ? 24 * 60 : 0) + p.close.hour * 60 + (p.close.minute ?? 0);
    if ((spanMin.get(day) ?? -1) < total) {
      spanMin.set(day, total);
      closes[day] = `${String(p.close.hour).padStart(2, "0")}:${String(p.close.minute ?? 0).padStart(2, "0")}`;
    }
  }
  return Object.keys(closes).length > 0 ? closes : null;
}

/**
 * A hotlinkable Google Places photo URL (googleusercontent, no API key in it)
 * for a place, or null. Used to give freshly imported venues a listing photo.
 */
export async function fetchPlacePhoto(placeId: string): Promise<string | null> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) return null;
  try {
    const det = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "photos" },
    });
    if (!det.ok) return null;
    const photoName = ((await det.json()) as { photos?: { name?: string }[] }).photos?.[0]?.name;
    if (!photoName) return null;
    const media = await fetch(
      `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=800&skipHttpRedirect=true&key=${key}`
    );
    if (!media.ok) return null;
    return ((await media.json()) as { photoUri?: string }).photoUri ?? null;
  } catch {
    return null;
  }
}

/** Splits an until-close deal into concrete-end deals per distinct closing time. */
export function resolveUntilClose(deal: DealInput, closes: Record<number, string> | null): DealInput[] {
  if (!deal.untilClose || !closes) return [deal];
  const groups = new Map<string, number[]>();
  const unknown: number[] = [];
  for (const day of deal.days) {
    const end = closes[day];
    if (end && end !== deal.start) {
      if (!groups.has(end)) groups.set(end, []);
      groups.get(end)!.push(day);
    } else {
      unknown.push(day);
    }
  }
  const out: DealInput[] = [];
  for (const [end, days] of groups) {
    out.push({ ...deal, days, end, untilClose: false });
  }
  if (unknown.length > 0) out.push({ ...deal, days: unknown });
  return out;
}

async function placesTextSearch(
  key: string,
  textQuery: string,
  opt: CityOption
): Promise<FoundPlace[]> {
  const regionRe = new RegExp(`,\\s*${opt.region.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
  const found: FoundPlace[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 3; page++) {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.location,places.websiteUri,places.businessStatus,places.types,places.addressComponents,places.regularOpeningHours.periods,nextPageToken",
      },
      body: JSON.stringify({
        textQuery,
        pageSize: 20,
        locationBias: {
          circle: { center: { latitude: opt.lat, longitude: opt.lng }, radius: 25000 },
        },
        ...(pageToken ? { pageToken } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Places API: HTTP ${res.status} — ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as {
      places?: {
        id: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude: number; longitude: number };
        websiteUri?: string;
        businessStatus?: string;
        types?: string[];
        addressComponents?: AddressComponent[];
        regularOpeningHours?: { periods?: OpeningPeriod[] };
      }[];
      nextPageToken?: string;
    };
    for (const p of data.places ?? []) {
      if (!p.id || !p.displayName?.text || !p.location) continue;
      // Only the picked city's region — "Vancouver" alone would happily mix BC and WA.
      if (!regionRe.test(p.formattedAddress ?? "")) continue;
      // Drop salons / stores / other non-hospitality "happy hour" false positives.
      if (!isFoodOrDrink(p.types)) continue;
      // Google keeps ghost entries around — closed places and "(Old Listing)" duplicates.
      if (p.businessStatus && p.businessStatus !== "OPERATIONAL") continue;
      if (/old listing|\bclosed\b/i.test(p.displayName.text)) continue;
      found.push({
        placeId: p.id,
        name: p.displayName.text,
        address: (p.formattedAddress ?? opt.label).replace(/, (Canada|USA|United States)$/, ""),
        lat: p.location.latitude,
        lng: p.location.longitude,
        website: p.websiteUri ?? null,
        closes: closesFromPeriods(p.regularOpeningHours?.periods),
        city: cityFromComponents(p.addressComponents),
      });
    }
    pageToken = data.nextPageToken;
    if (!pageToken) break;
    await new Promise((r) => setTimeout(r, 350));
  }
  return found;
}

export async function searchCityForHappyHour(option: CityOption): Promise<Candidate[]> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new Error("GOOGLE_PLACES_API_KEY is not configured on the server");

  const where = `${option.name}, ${option.region}`;
  // Each text query caps out at ~60 results, so cast several nets and merge.
  const queries = [
    `happy hour in ${where}`,
    `happy hour bar in ${where}`,
    `happy hour restaurant in ${where}`,
    `pub with drink specials in ${where}`,
  ];
  const found: FoundPlace[] = [];
  for (const q of queries) {
    found.push(...(await placesTextSearch(key, q, option)));
    await new Promise((r) => setTimeout(r, 300));
  }

  // dedup against the DB: hpyhr venues share Google place ids in their sourceSlug
  const col = await venuesCollection();
  const [docs, dismissed] = await Promise.all([
    col.find({}, { projection: { name: 1, address: 1, lat: 1, lng: 1, sourceSlug: 1 } }).toArray(),
    dismissedPlaceIds(),
  ]);
  const known = new Map(
    docs.flatMap((d) => {
      const id = d.sourceSlug?.split(":").pop();
      return id ? [[id, d] as const] : [];
    })
  );

  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const c of found) {
    if (seen.has(c.placeId)) continue;
    seen.add(c.placeId);
    const n = normName(c.name);
    const cKey = streetKey(c.address);

    let dupe: (typeof docs)[number] | undefined;
    let matchedBy: Candidate["matchedBy"] = null;

    if (known.has(c.placeId)) {
      // Same Google place id → definitively the same venue.
      dupe = known.get(c.placeId);
      matchedBy = "place-id";
    } else {
      // A duplicate needs an identity signal (name or exact address) AND
      // proximity — never proximity alone (plaza neighbours sit metres apart).
      for (const d of docs) {
        if (!nameSimilar(normName(d.name), n)) continue;
        const dist = distanceM(d.lat, d.lng, c.lat, c.lng);
        if (dist < 200) {
          dupe = d;
          matchedBy = "name+distance";
          break;
        }
        if (cKey && streetKey(d.address ?? "") === cKey) {
          // Same civic address salvages a name match when coords disagree.
          dupe = d;
          matchedBy = "address";
          break;
        }
      }
    }

    out.push({
      ...c,
      existing: !!dupe,
      existingName: dupe?.name ?? null,
      existingAddress: dupe?.address ?? null,
      matchedBy,
      dismissed: !dupe && dismissed.has(c.placeId),
    });
  }
  return out;
}

// ---------- venue-site crawling ----------

async function fetchPage(url: string): Promise<{ html: string; finalUrl: string } | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "text/html,*/*;q=0.8" },
    });
    if (!res.ok || !/text\/html/.test(res.headers.get("content-type") ?? "")) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    return { html: (await res.text()).slice(0, 1_500_000), finalUrl: res.url };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Rendered fetch through headless Chromium — for sites whose menus (or the
 * location picker) only exist after JavaScript runs. Needs HEADLESS_CHROME
 * (path to a chromium binary) or an installed Chrome; silently unavailable
 * otherwise, in which case extraction stays plain-fetch only.
 */
async function renderPage(
  url: string
): Promise<{ html: string; text: string; finalUrl: string } | null> {
  try {
    const { chromium } = await import("playwright-core");
    const exe = process.env.HEADLESS_CHROME;
    const browser = exe
      ? await chromium.launch({ executablePath: exe })
      : await chromium.launch({ channel: "chrome" });
    try {
      const page = await (await browser.newContext({ userAgent: UA })).newPage();
      await page.goto(url, { timeout: 20000, waitUntil: "domcontentloaded" });
      await page.waitForTimeout(2500);
      const html = (await page.content()).slice(0, 1_500_000);
      const text = await page.evaluate(() => document.body?.innerText ?? "");
      return { html, text: text.slice(0, 300000), finalUrl: page.url() };
    } finally {
      await browser.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

const IMG_EXT = /\.(png|jpe?g|webp)(\?|$)/i;
// Happy-hour info is often a graphic — a "Happy Hour" or "Daily Specials" / menu
// image. Match these by filename or surrounding text; skip decorative assets.
const MENU_IMG_HINT = /happy|special|deal|menu|drink|feature/i;

/** Menu/specials-image candidates (for image-only menus → vision extraction). */
function findMenuImages(html: string, baseUrl: string): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    try {
      const u = new URL(raw.replace(/&amp;/g, "&"), baseUrl);
      if (!IMG_EXT.test(u.pathname + u.search) && !IMG_EXT.test(u.pathname)) return;
      if (/logo|icon|favicon|btn|button|arrow|sprite|avatar/i.test(u.pathname)) return;
      // request a legible size from Squarespace/CDN thumbnails
      if (/format=\d+w/.test(u.search)) u.search = u.search.replace(/format=\d+w/, "format=1500w");
      out.push(u.toString());
    } catch {}
  };
  // <img> whose filename or nearby markup mentions a menu/specials/happy hint
  for (const m of html.matchAll(/<img\b[^>]*src=["']([^"']+)["'][^>]*>/gi)) {
    const around = html.slice(Math.max(0, (m.index ?? 0) - 800), (m.index ?? 0) + m[0].length + 200);
    if (MENU_IMG_HINT.test(m[0]) || MENU_IMG_HINT.test(around)) add(m[1]);
  }
  // <a href> pointing straight at a menu/specials image file
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+\.(?:png|jpe?g|webp)[^"']*)["']/gi)) {
    if (MENU_IMG_HINT.test(m[1])) add(m[1]);
  }
  return [...new Set(out)].slice(0, 3);
}

/**
 * Menu-ish links on a page, best first. Chains put the real content on
 * location-specific pages ("/menu/burnaby-gilmore", "/ramen/menu/metrotown-menu"),
 * so links sharing tokens with the venue name or the website path outrank the
 * generic "/menu" that appears first in the nav.
 */
/**
 * Any PDF URL anywhere in the HTML — not just <a href>. Menus are often
 * embedded through a JS PDF viewer (Adobe/PDF.js) whose config carries the
 * file URL, so an anchor-only scan misses them. Menu/happy-looking names first.
 */
function findPdfUrls(html: string, baseUrl: string): string[] {
  const urls = new Set<string>();
  for (const m of html.matchAll(/https?:\\?\/\\?\/[^"'\s<>]+?\.pdf(?:\?[^"'\s<>]*)?/gi)) {
    try {
      urls.add(new URL(m[0].replace(/\\/g, "").replace(/&amp;/g, "&"), baseUrl).toString());
    } catch {}
  }
  // relative "/files/...menu.pdf"
  for (const m of html.matchAll(/["'](\/[^"'\s<>]+?\.pdf(?:\?[^"'\s<>]*)?)["']/gi)) {
    try {
      urls.add(new URL(m[1].replace(/&amp;/g, "&"), baseUrl).toString());
    } catch {}
  }
  return [...urls].sort(
    (a, b) => (/menu|happy|special|drink|hh/i.test(b) ? 1 : 0) - (/menu|happy|special|drink|hh/i.test(a) ? 1 : 0)
  );
}

// Restaurant/bar-specific words (generic nav "menu" deliberately excluded — an
// off-topic org site like mooseintl.org has "menu" 445× but none of these).
const VENUE_WORDS = [
  "cocktail", "appetizer", "entree", "entrée", "reservation", "brunch", "aperitivo",
  "wine list", "drink menu", "food menu", "draught", "draft beer", "tapas", "charcuterie",
  "raw bar", "small plates", "prix fixe", "oyster", "mimosa", "sangria", "dining",
  "nachos", "burger", "taco", "pizza", "wings", "poutine", "highball", "pint",
];
const DRINK_PRICE = /\$\s?\d+(?:[.¼½¾]\d*)?\s*(?:\/\s*)?(beer|wine|cocktail|draft|draught|highball|pint|glass|oz|lager|sangria|mimosa|caesar)/i;

/** Cheap check that a page is actually a restaurant/bar site worth deep-crawling. */
function venueSignal(html: string): boolean {
  const h = html.toLowerCase();
  if (/happy\s*-?\s*hour/.test(h)) return true;
  if (DRINK_PRICE.test(html)) return true;
  let hits = 0;
  for (const w of VENUE_WORDS) if (h.includes(w) && ++hits >= 2) return true;
  return false;
}

function findMenuLinks(
  html: string,
  baseUrl: string,
  venueName: string,
  website: string | null
): { url: string; score: number }[] {
  const nameTokens = venueName
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length >= 4);
  let siteSegs: string[] = [];
  try {
    if (website) {
      siteSegs = new URL(website).pathname.toLowerCase().split("/").filter((s) => s.length >= 4);
    }
  } catch {}

  const scores = new Map<string, number>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) {
    let u: URL;
    try {
      u = new URL(m[1].replace(/&amp;/g, "&"), baseUrl);
    } catch {
      continue;
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") continue;
    // Social/aggregator links share the venue's name in their path and would
    // otherwise outscore the real menu ("instagram.com/thesocialtavern").
    if (/(^|\.)(facebook|instagram|twitter|x|tiktok|youtube|linkedin|yelp|tripadvisor|opentable|doordash|ubereats|skipthedishes|google|maps)\./.test(u.hostname)) {
      continue;
    }
    const text = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const path = decodeURIComponent(u.pathname).toLowerCase();
    const hay = `${text} ${path}`.toLowerCase();
    if (/reserv|booking|order|cater|gift|career|contact|about|private/.test(hay)) continue;
    let s = 0;
    if (/happy\s*-?\s*hour/.test(hay)) s += 3;
    else if (/happy|(^|[/_-])hh(?=[^a-z]|$)/.test(path)) s += 2; // "happyhour.pdf", "hh-2026.pdf"
    if (/menu/.test(hay)) s += 2;
    if (/special|deal/.test(hay)) s += 1;
    const nameHit = nameTokens.some((t) => t.length >= 5 && path.includes(t));
    // A bare location link ("/brentwood") is worth following even without "menu" in it.
    if (s < 2 && nameHit) s = 2.5;
    if (s < 2) continue;
    if (nameTokens.some((t) => path.includes(t))) s += 1.5;
    if (siteSegs.some((seg) => path.includes(seg))) s += 1;
    u.hash = "";
    const key = u.toString();
    if ((scores.get(key) ?? 0) < s) scores.set(key, s);
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([url, score]) => ({ url, score }));
}

// ---------- schedule extraction ----------

const DAY_TOKENS: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

function toHM(t: string): string | null {
  const m = t.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return null;
  let h = Number(m[1]);
  if (h > 24) return null;
  if (m[3]?.toLowerCase() === "pm" && h !== 12) h += 12;
  if (m[3]?.toLowerCase() === "am" && h === 12) h = 0;
  // bare numbers on happy-hour pages mean afternoon/evening ("3 - 6" → 15:00-18:00)
  if (!m[3] && h >= 1 && h <= 11) h += 12;
  return `${String(h % 24).padStart(2, "0")}:${m[2] ?? "00"}`;
}

function parseDays(chunk: string): number[] | null {
  const c = chunk.toLowerCase();
  if (/every ?day|daily|7 days/.test(c)) return [0, 1, 2, 3, 4, 5, 6];
  if (/weekdays?/.test(c)) return [1, 2, 3, 4, 5];
  if (/weekends?/.test(c)) return [0, 6];
  const DAY = "(sun|mon|tue|wed|thu|fri|sat)";
  const range = c.match(new RegExp(`\\b${DAY}[a-z]*\\s*(?:-|–|to|through|thru)\\s*${DAY}[a-z]*\\b`));
  if (range) {
    const a = DAY_TOKENS[range[1]];
    const b = DAY_TOKENS[range[2]];
    const days: number[] = [];
    for (let d = a; ; d = (d + 1) % 7) {
      days.push(d);
      if (d === b || days.length > 7) break;
    }
    return days.length <= 7 ? days.sort((x, y) => x - y) : null;
  }
  const singles = [...c.matchAll(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/g)].map((m) => DAY_TOKENS[m[1]]);
  if (singles.length > 0) return [...new Set(singles)].sort((a, b) => a - b);
  return null;
}

const TIME_RANGE =
  /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|–|—|to|until|till)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)|close|closing|late)/i;

type ExtractedDeal = DealInput & { confident: boolean };

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ");
}

function extractDeals(html: string): ExtractedDeal[] {
  const text = htmlToText(html);
  const deals: ExtractedDeal[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const tm = lines[i].match(TIME_RANGE);
    if (!tm) continue;
    const ctx = lines.slice(Math.max(0, i - 2), i + 3).join(" · ").slice(0, 400);
    if (!/happy\s*-?\s*hour/i.test(ctx)) continue;
    const start = toHM(tm[1]);
    const untilClose = /close|closing|late/i.test(tm[2]);
    const end = untilClose ? null : toHM(tm[2]);
    if (!start || (!end && !untilClose)) continue;
    const days = parseDays(ctx);
    const key = `${start}-${end}-${days?.join()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deals.push({
      description: "Happy hour — drink & food specials",
      days: days ?? [0, 1, 2, 3, 4, 5, 6],
      allDay: false,
      start,
      end,
      untilClose,
      confident: days != null,
    });
  }
  return deals.slice(0, 4);
}

// ---------- extraction (no DB writes — powers the review step) ----------

export async function extractCandidate(c: Candidate): Promise<ExtractOutcome> {
  if (!c.website) return { ok: false, reason: "no-website" };

  const site = await fetchPage(c.website);
  if (!site) return { ok: false, reason: "site-unreachable" };

  // Two-level crawl: menu links from the site page, then links found ON those
  // menu pages (chains hide "/menu/burnaby-gilmore" behind a generic "/menu").
  // Location-specific pages outrank generic ones; the site page is the last resort.
  const siteHost = (() => {
    try {
      return new URL(site.finalUrl).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  const scored = new Map<string, number>();
  for (const { url, score } of findMenuLinks(site.html, site.finalUrl, c.name, c.website)) {
    scored.set(url, score);
  }
  const isPdf = (url: string) => /\.pdf(\?|$)/i.test(url);

  // Early relevance gate: if the homepage shows no restaurant signal AND offers
  // no genuine happy-hour / menu link to follow, this is an off-topic site
  // (national org directory, chain HQ, etc.) — bail before the slow crawl.
  // NB: check link PATHS for menu keywords, not the score — a venue name that
  // matches the domain (Moose Lodge ⇢ mooseintl.org) name-boosts every org link.
  const hasMenuishLink = [...scored.keys()].some((u) => {
    try {
      return /happy|menu|special|drink|hh|food/i.test(new URL(u).pathname);
    } catch {
      return false;
    }
  });
  const MENUISH = /menu|happy|special|drink|food|hh|feature/i;
  const menuPdfInHtml = findPdfUrls(site.html, site.finalUrl).some((u) => MENUISH.test(u));
  if (!venueSignal(site.html) && !hasMenuishLink && !menuPdfInHtml) {
    return { ok: false, reason: "no-schedule" };
  }
  const fetched = new Map<string, { html: string; finalUrl: string; score: number }>();
  const level1 = [...scored.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  for (const [url, score] of level1) {
    if (isPdf(url)) continue; // PDFs go to the model directly, later
    const pg = await fetchPage(url);
    if (!pg) continue;
    fetched.set(url, { ...pg, score });
    // discover deeper, same-host menu links (e.g. per-location menus inside "/menu")
    for (const l2 of findMenuLinks(pg.html, pg.finalUrl, c.name, c.website)) {
      try {
        if (new URL(l2.url).hostname.replace(/^www\./, "") !== siteHost) continue;
      } catch {
        continue;
      }
      if ((scored.get(l2.url) ?? 0) < l2.score) scored.set(l2.url, l2.score);
    }
  }
  // Pattern guess for chains: a "/locations/<slug>" website usually has its
  // menu at "/menu/<slug>" even when no crawlable link exists (JS pickers).
  try {
    const u = new URL(site.finalUrl);
    const segs = u.pathname
      .toLowerCase()
      .split("/")
      .filter((s) => s.length >= 4 && !["locations", "location", "menu"].includes(s));
    for (const seg of segs) {
      const guess = `${u.origin}/menu/${seg}`;
      if (!scored.has(guess)) scored.set(guess, 3.6);
    }
  } catch {}

  // fetch up to 2 strong deeper candidates (boosted location matches or happy links)
  const extra = [...scored.entries()]
    .filter(([url, score]) => !fetched.has(url) && score >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);
  for (const [url, score] of extra) {
    if (isPdf(url)) continue;
    const pg = await fetchPage(url);
    if (pg) fetched.set(url, { ...pg, score });
  }
  const pageList: { html: string; finalUrl: string }[] = [...fetched.values()]
    .sort((a, b) => b.score - a.score)
    .map(({ html, finalUrl }) => ({ html, finalUrl }));
  pageList.push(site);
  const links = [...scored.entries()].sort((a, b) => b[1] - a[1]).map(([url]) => url);

  let chosen: DealInput[] = [];
  let sourcePage = site.finalUrl;
  let via: "ai" | "regex" = "regex";
  let aiSaidNothing = false;

  // AI first: it also captures WHAT is offered ("$5 draft beer, half-price
  // apps") as the description.
  if (aiEnabled()) {
    let aiWorked = true;
    for (const page of pageList) {
      const ai = await aiExtractDeals(htmlToText(page.html), c.name);
      if (ai === null) {
        aiWorked = false;
        break;
      }
      if (ai.length > 0) {
        chosen = ai;
        sourcePage = page.finalUrl;
        via = "ai";
        break;
      }
    }
    if (aiWorked && chosen.length === 0) aiSaidNothing = true;
  }

  // Regex fallback (times + explicit days only) when AI is off or errored.
  let sawPartial = false;
  if (chosen.length === 0 && !aiSaidNothing) {
    for (const page of pageList) {
      const rx = extractDeals(page.html);
      if (rx.length > 0) sawPartial = true;
      const confident = rx.filter((d) => d.confident);
      if (confident.length > 0) {
        chosen = confident.map(({ confident: _c, ...d }) => d);
        sourcePage = page.finalUrl;
        break;
      }
    }
  }

  // PDF menus — extremely common for happy hour ("hh-2026.pdf"), often embedded
  // via a JS viewer (Adobe/PDF.js) rather than a plain link. Collect PDF URLs
  // from the scored links AND from anywhere in the fetched pages' HTML.
  if (chosen.length === 0 && aiEnabled()) {
    const pdfs = [
      ...[...scored.entries()].filter(([url]) => isPdf(url)).sort((a, b) => b[1] - a[1]).map(([url]) => url),
      ...pageList.flatMap((pg) => findPdfUrls(pg.html, pg.finalUrl)),
    ];
    const seenPdf = new Set<string>();
    // Menu-ish PDFs only — skip ritual handbooks, brochures, waivers, etc.
    const uniquePdfs = pdfs.filter(
      (u) => /menu|happy|special|drink|food|hh|feature/i.test(u) && !seenPdf.has(u) && seenPdf.add(u)
    );
    for (const pdf of uniquePdfs.slice(0, 3)) {
      const fromPdf = await aiExtractDealsFromPdf(pdf, c.name);
      if (fromPdf && fromPdf.length > 0) {
        chosen = fromPdf;
        sourcePage = pdf;
        via = "ai";
        break;
      }
    }
  }

  // Image menus: many venues put the happy-hour / daily-specials schedule in a
  // graphic linked from the plain HTML (no JS needed). Read it with vision.
  if (chosen.length === 0 && aiEnabled()) {
    for (const page of pageList) {
      const images = findMenuImages(page.html, page.finalUrl);
      if (images.length === 0) continue;
      const fromImages = await aiExtractDealsFromImages(images, c.name);
      if (fromImages && fromImages.length > 0) {
        chosen = fromImages;
        sourcePage = page.finalUrl;
        via = "ai";
        break;
      }
    }
  }

  // Headless-browser fallback: JS-rendered location pickers and image-only
  // menus are invisible to plain fetch. This is the slow path (browser launch +
  // page loads), so only spend it when a fetched page actually looks like a
  // restaurant/bar — off-topic sites already bailed at the early gate, but a
  // sparse-but-real venue site can still reach here.
  const relevant = pageList.some((pg) => venueSignal(pg.html));
  if (chosen.length === 0 && aiEnabled() && relevant) {
    const renderTargets = [
      ...[...fetched.entries()].sort((a, b) => b[1].score - a[1].score).map(([url]) => url),
      site.finalUrl,
    ].slice(0, 2);
    for (const target of renderTargets) {
      const rendered = await renderPage(target);
      if (!rendered) break; // no browser available — nothing more we can do
      const ai = await aiExtractDeals(rendered.text, c.name);
      if (ai && ai.length > 0) {
        chosen = ai;
        sourcePage = rendered.finalUrl;
        via = "ai";
        break;
      }
      // links that only exist after JS ran (e.g. White Spot's location picker)
      const newLinks = findMenuLinks(rendered.html, rendered.finalUrl, c.name, c.website)
        .filter(({ url, score }) => {
          try {
            return (
              score >= 3 &&
              !fetched.has(url) &&
              new URL(url).hostname.replace(/^www\./, "") === siteHost
            );
          } catch {
            return false;
          }
        })
        .slice(0, 2);
      for (const { url } of newLinks) {
        const pg = await fetchPage(url);
        if (!pg) continue;
        const deep = await aiExtractDeals(htmlToText(pg.html), c.name);
        if (deep && deep.length > 0) {
          chosen = deep;
          sourcePage = pg.finalUrl;
          via = "ai";
          break;
        }
      }
      if (chosen.length > 0) break;
      // image-only menus (menu scans) → vision
      const images = findMenuImages(rendered.html, rendered.finalUrl);
      if (images.length > 0) {
        const fromImages = await aiExtractDealsFromImages(images, c.name);
        if (fromImages && fromImages.length > 0) {
          chosen = fromImages;
          sourcePage = rendered.finalUrl;
          via = "ai";
          break;
        }
      }
    }
  }

  if (chosen.length === 0) {
    return { ok: false, reason: sawPartial ? "no-days" : "no-schedule" };
  }
  // "until close" → the venue's actual closing time from Google hours, per weekday.
  chosen = chosen.flatMap((d) => resolveUntilClose(d, c.closes)).slice(0, 6);
  // The Menu button should land exactly where the offers were found.
  const menuUrl = sourcePage !== site.finalUrl ? sourcePage : (links[0] ?? null);
  return { ok: true, deals: chosen, menuUrl, source: sourcePage, via };
}

// ---------- import (writes the reviewed extraction) ----------

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Trust boundary for deals echoed back from the admin client. */
export function sanitizeDeals(raw: DealInput[]): DealInput[] {
  if (!Array.isArray(raw)) return [];
  const out: DealInput[] = [];
  for (const d of raw.slice(0, 4)) {
    if (!d || typeof d.description !== "string") continue;
    const days = Array.isArray(d.days)
      ? [...new Set(d.days.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort(
          (a, b) => a - b
        )
      : [];
    if (days.length === 0) continue;
    const allDay = d.allDay === true;
    const untilClose = d.untilClose === true;
    const start = typeof d.start === "string" && HM.test(d.start) ? d.start : null;
    const end = typeof d.end === "string" && HM.test(d.end) ? d.end : null;
    if (!allDay && !start) continue;
    out.push({
      description: d.description.trim().slice(0, 140),
      days,
      allDay,
      start: allDay ? null : start,
      end: allDay || untilClose ? null : end,
      untilClose: allDay ? false : untilClose,
    });
  }
  return out;
}

export async function importCandidate(c: Candidate, ex: Extraction): Promise<ImportOutcome> {
  const col = await venuesCollection();
  if (await col.findOne({ sourceSlug: `places:${c.placeId}` })) {
    return { imported: false, reason: "duplicate" };
  }
  const deals = sanitizeDeals(ex.deals);
  if (deals.length === 0) return { imported: false, reason: "no-schedule" };

  const photoUrl = await fetchPlacePhoto(c.placeId);

  await col.insertOne({
    _id: new ObjectId(),
    name: c.name,
    address: c.address,
    city: c.city ?? cityFromAddress(c.address),
    lat: c.lat,
    lng: c.lng,
    tags: [],
    priceLevel: 2,
    photoUrl,
    rating: null,
    menuUrl: typeof ex.menuUrl === "string" ? ex.menuUrl.slice(0, 300) : null,
    websiteUrl: c.website,
    addedBy: "happyeverhour",
    addedByImage: null,
    actor: "import:places-discovery",
    createdAt: new Date(),
    deals,
    likes: [],
    reports: [],
    source: typeof ex.source === "string" ? ex.source.slice(0, 300) : c.website ?? "",
    sourceSlug: `places:${c.placeId}`,
  });

  return { imported: true, deals: deals.length, via: ex.via === "ai" ? "ai" : "regex" };
}

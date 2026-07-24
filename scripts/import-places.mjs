/**
 * Discovers happy-hour venues via Google Places API Text Search (New) and
 * imports the ones we can verify on the venue's own website.
 *
 * Pipeline per city: searchText("happy hour in <city>") → dedup against the DB
 * (by place id — hpyhr venues share Google place ids — and by name within
 * ~150 m) → fetch the venue website → locate its happy-hour/menu page →
 * extract the schedule. Venues whose schedule parses cleanly are inserted;
 * the rest go to a JSON report for a manual/LLM pass — we never import a
 * venue with zero deals.
 *
 * From Google we keep only: place id, name, address, coordinates, website.
 * Deal data comes from the venue's own site.
 *
 * Usage: node scripts/import-places.mjs [reportPath]
 * Env:   GOOGLE_PLACES_API_KEY (required)
 *        MONGODB_URI (default mongodb://localhost:27017), MONGODB_DB (default happyhour)
 */
import { writeFileSync } from "node:fs";
import { MongoClient, ObjectId } from "mongodb";

const KEY = process.env.GOOGLE_PLACES_API_KEY;
if (!KEY) {
  console.error("GOOGLE_PLACES_API_KEY is not set (add it to .env.local and run:");
  console.error("  set -a && source .env.local && set +a && node scripts/import-places.mjs)");
  process.exit(1);
}
const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";
const REPORT = process.argv[2] ?? "places-import-report.json";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const CITIES = [
  "Vancouver", "Burnaby", "Surrey", "Richmond", "North Vancouver", "West Vancouver",
  "Langley", "New Westminster", "Maple Ridge", "Port Moody", "Coquitlam",
  "Port Coquitlam", "Delta", "Pitt Meadows", "White Rock",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const normName = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const KNOWN_CITIES = [
  "North Vancouver", "West Vancouver", "New Westminster", "Port Coquitlam", "Port Moody",
  "Maple Ridge", "Pitt Meadows", "White Rock", "Vancouver", "Burnaby", "Richmond",
  "Surrey", "Langley", "Coquitlam", "Delta",
];

/** Mirrors src/lib/cities.ts cityFromAddress. */
function cityFromAddress(address) {
  const a = address.toLowerCase();
  const known = KNOWN_CITIES.find((n) => a.includes(n.toLowerCase()));
  if (known) return known;
  const m = address.match(/,\s*([A-Za-zÀ-ſ'. -]{2,40}),\s*BC\b/);
  if (m) return m[1].trim();
  return null;
}

function distanceM(aLat, aLng, bLat, bLng) {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// ---------- Places Text Search ----------

async function searchCity(city) {
  const out = [];
  let pageToken;
  for (let page = 0; page < 3; page++) {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": KEY,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.location,places.websiteUri,nextPageToken",
      },
      body: JSON.stringify({
        textQuery: `happy hour in ${city}, BC, Canada`,
        pageSize: 20,
        ...(pageToken ? { pageToken } : {}),
      }),
    });
    if (!res.ok) {
      console.error(`  ! places ${city}: HTTP ${res.status} ${await res.text()}`);
      break;
    }
    const data = await res.json();
    for (const p of data.places ?? []) {
      // BC only — "Vancouver" also matches Vancouver, WA.
      if (!/,\s*BC\b/.test(p.formattedAddress ?? "")) continue;
      out.push({
        placeId: p.id,
        name: p.displayName?.text ?? "",
        address: p.formattedAddress ?? `${city}, BC`,
        lat: p.location?.latitude,
        lng: p.location?.longitude,
        website: p.websiteUri ?? null,
      });
    }
    pageToken = data.nextPageToken;
    if (!pageToken) break;
    await sleep(400);
  }
  return out;
}

// ---------- website crawling ----------

async function fetchText(url) {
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

/** Best happy-hour-ish link on a page (same scoring family as verify-menu-links). */
function findHappyHourLink(html, baseUrl) {
  let best = null;
  let bestScore = 0;
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) {
    let u;
    try {
      u = new URL(m[1].replace(/&amp;/g, "&"), baseUrl);
    } catch {
      continue;
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") continue;
    const text = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const hay = `${text} ${decodeURIComponent(u.pathname)}`.toLowerCase();
    if (/reserv|booking|order|cater|gift|career|contact|about|private/.test(hay)) continue;
    let s = 0;
    if (/happy\s*-?\s*hour/.test(hay)) s += 3;
    if (/menu/.test(hay)) s += 2;
    if (/special|deal/.test(hay)) s += 1;
    if (s > bestScore) {
      bestScore = s;
      u.hash = "";
      best = u.toString();
    }
  }
  return bestScore >= 2 ? best : null;
}

// ---------- schedule extraction ----------

const DAY_TOKENS = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, wed: 3,
  thursday: 4, thurs: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
};

function toHM(t) {
  const m = t.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3]?.toLowerCase() === "pm" && h !== 12) h += 12;
  if (m[3]?.toLowerCase() === "am" && h === 12) h = 0;
  // bare numbers on happy-hour pages are afternoon/evening ("3 - 6" means 15-18)
  if (!m[3] && h >= 1 && h <= 11) h += 12;
  return `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
}

function parseDays(chunk) {
  const c = chunk.toLowerCase();
  if (/every ?day|daily|7 days/.test(c)) return [0, 1, 2, 3, 4, 5, 6];
  if (/weekdays?/.test(c)) return [1, 2, 3, 4, 5];
  if (/weekends?/.test(c)) return [0, 6];
  const range = c.match(
    /\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?)\s*(?:-|–|to|through|thru)\s*(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/
  );
  if (range) {
    const a = DAY_TOKENS[range[1].replace(/day$|sday$|nesday$|rsday$|urday$/, "").slice(0, 3)];
    const b = DAY_TOKENS[range[2].replace(/day$|sday$|nesday$|rsday$|urday$/, "").slice(0, 3)];
    if (a != null && b != null) {
      const days = [];
      for (let d = a; ; d = (d + 1) % 7) {
        days.push(d);
        if (d === b) break;
        if (days.length > 7) return null;
      }
      return days.sort((x, y) => x - y);
    }
  }
  const singles = [...c.matchAll(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/g)].map((m) => DAY_TOKENS[m[1]]);
  if (singles.length > 0) return [...new Set(singles)].sort((a, b) => a - b);
  return null;
}

const TIME_RANGE =
  /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|–|—|to|until|till)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)|close|closing|late)/i;

/** Deals extracted from page text; `confident` only when a day spec was found near the time. */
function extractDeals(html) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ");
  const deals = [];
  const seen = new Set();
  // examine windows of a few lines around every time range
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
      context: ctx,
    });
  }
  return deals.slice(0, 4);
}

// ---------- main ----------

const client = await new MongoClient(URI).connect();
const col = client.db(DB_NAME).collection("app");

const existingIds = new Set(
  (await col.find({ sourceSlug: /:(.+)$/ }).project({ sourceSlug: 1 }).toArray())
    .map((d) => d.sourceSlug.split(":").pop())
);
const existing = (await col.find({}).project({ name: 1, lat: 1, lng: 1 }).toArray()).map((d) => ({
  name: normName(d.name),
  lat: d.lat,
  lng: d.lng,
}));

const candidates = new Map();
for (const city of CITIES) {
  const found = await searchCity(city);
  let fresh = 0;
  for (const p of found) {
    if (!p.placeId || !p.name || p.lat == null) continue;
    if (existingIds.has(p.placeId) || candidates.has(p.placeId)) continue;
    const n = normName(p.name);
    if (existing.some((e) => distanceM(e.lat, e.lng, p.lat, p.lng) < 150 && (e.name === n || e.name.startsWith(n) || n.startsWith(e.name)))) continue;
    candidates.set(p.placeId, p);
    fresh++;
  }
  console.log(`${city}: ${found.length} results, ${fresh} new candidates`);
  await sleep(300);
}
console.log(`\ntotal new candidates: ${candidates.size}\n`);

let imported = 0;
const review = [];
for (const p of candidates.values()) {
  if (!p.website) {
    review.push({ ...p, reason: "no-website" });
    continue;
  }
  const site = await fetchText(p.website);
  if (!site) {
    review.push({ ...p, reason: "site-unreachable" });
    continue;
  }
  const hhLink = findHappyHourLink(site.html, site.finalUrl);
  let deals = extractDeals(site.html);
  let sourcePage = site.finalUrl;
  if (deals.length === 0 && hhLink) {
    const hhPage = await fetchText(hhLink);
    if (hhPage) {
      deals = extractDeals(hhPage.html);
      sourcePage = hhPage.finalUrl;
    }
  }
  const confident = deals.filter((d) => d.confident);
  if (confident.length > 0) {
    await col.insertOne({
      _id: new ObjectId(),
      name: p.name,
      address: p.address.replace(/, Canada$/, ""),
      city: cityFromAddress(p.address),
      lat: p.lat,
      lng: p.lng,
      tags: [],
      priceLevel: 2,
      photoUrl: null,
      rating: null,
      menuUrl: hhLink ?? null,
      websiteUrl: p.website,
      addedBy: "happyeverhour",
      addedByImage: null,
      actor: "import:places-discovery",
      createdAt: new Date(),
      deals: confident.map(({ confident: _c, context: _ctx, ...d }) => d),
      likes: [],
      reports: [],
      source: sourcePage,
      sourceSlug: `places:${p.placeId}`,
    });
    imported++;
    console.log(`+ ${p.name} (${confident.length} deals) — ${sourcePage}`);
  } else {
    review.push({ ...p, reason: deals.length > 0 ? "no-days-found" : "no-schedule-found", hhLink, partial: deals });
  }
  await sleep(400);
}

console.log(`\nimported: ${imported}; for review: ${review.length}`);
writeFileSync(REPORT, JSON.stringify(review, null, 1));
console.log(`report: ${REPORT}`);
await client.close();

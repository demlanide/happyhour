/**
 * Import venues from hpyhr.ca (Lower Mainland cities) into MongoDB.
 *
 * Each city page embeds machine-readable venue cards: Google Place ID, exact
 * coordinates, and per-deal attributes (type, days, time windows, headline).
 * Re-running is safe: venues are keyed by sourceSlug (hpyhr:<place id>), and
 * venues that already exist from another source (same name within ~150 m) are
 * skipped.
 *
 * Usage: node scripts/import-hpyhr.mjs [citySlug ...]   (default: Lower Mainland set)
 * Env:   MONGODB_URI (default mongodb://localhost:27017), MONGODB_DB (default happyhour)
 */
import { MongoClient, ObjectId } from "mongodb";

const BASE = "https://hpyhr.ca";
const UA = "happyhour-community-importer (personal project; contact: gorb.nikolay@gmail.com)";
const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";
const DELAY_MS = 500;

const DEFAULT_CITIES = [
  "vancouver", "burnaby", "surrey", "richmond", "north-vancouver", "west-vancouver",
  "langley", "langley-city", "new-westminster", "maple-ridge", "port-moody",
  "coquitlam", "port-coquitlam", "delta", "pitt-meadows", "white-rock",
];

const DAY_IDX = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

const TYPE_LABEL = {
  happy_hour: "Happy hour",
  daily_special: "Daily special",
  late_night: "Late night deals",
  wing_special: "Wing night",
  event_night: "Event night",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function decode(s) {
  return s
    .replace(/&#8217;|&rsquo;/g, "’")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&amp;/g, "&")
    .replace(/&#038;/g, "&")
    .replace(/&quot;|&#034;/g, '"')
    .replace(/&#039;/g, "'")
    .trim();
}

function normName(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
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

function attr(block, name) {
  const m = block.match(new RegExp(`${name}="([^"]*)"`));
  return m ? decode(m[1]) : "";
}

/** "exact,15:00,18:00;close,21:00," → deal window objects */
function parseWindows(spec) {
  const out = [];
  for (const part of spec.split(";")) {
    const [kind, start, end] = part.split(",");
    if (kind === "exact" && start && end) {
      out.push({ allDay: false, start, end, untilClose: false });
    } else if (kind === "close" && start) {
      out.push({ allDay: false, start, end: null, untilClose: true });
    } else if (kind === "open_close") {
      out.push({ allDay: true, start: null, end: null, untilClose: false });
    } else if (kind === "unknown") {
      out.push({ allDay: true, start: null, end: null, untilClose: false });
    }
  }
  return out;
}

function tagsFor(deals) {
  const text = deals.map((d) => d.description).join(" ").toLowerCase();
  const tags = [];
  if (deals.some((d) => d.specialType === "wing_special") || /wing/.test(text)) tags.push("Wings");
  if (/trivia/.test(text)) tags.push("Trivia");
  if (/karaoke/.test(text)) tags.push("Karaoke");
  if (/live music|live band/.test(text)) tags.push("Live Music");
  return tags;
}

function parseCity(html) {
  const venues = [];
  const blocks = html.split(/<article [^>]*?id="v-/).slice(1);
  for (const block of blocks) {
    const placeId = attr(block, "data-place-id");
    const name = attr(block, "data-venue-label");
    const lat = Number(attr(block, "data-venue-lat"));
    const lng = Number(attr(block, "data-venue-lng"));
    // Articles without a real place id carry lat/lng "0" — skip rather than
    // store venues in the Gulf of Guinea (they break the map's fitBounds).
    if (!placeId || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat === 0 && lng === 0) continue;

    const deals = [];
    for (const dealTag of block.match(/<div class="deal-hook"[^>]*>/g) ?? []) {
      const specialType = attr(dealTag, "data-special-type");
      if (!(specialType in TYPE_LABEL)) continue;
      // one-off dated events don't fit the recurring weekly model
      if (attr(dealTag, "data-specific-date")) continue;
      const days = attr(dealTag, "data-days")
        .split(",")
        .map((d) => DAY_IDX[d.trim()])
        .filter((n) => n !== undefined);
      if (days.length === 0) continue;
      const windows = parseWindows(attr(dealTag, "data-time-windows"));
      if (windows.length === 0) continue;
      const description = (
        attr(dealTag, "data-headline") ||
        attr(dealTag, "data-example") ||
        TYPE_LABEL[specialType]
      ).slice(0, 140);
      for (const w of windows) {
        deals.push({ description, days: [...days].sort((a, b) => a - b), ...w, specialType });
      }
    }

    // collapse exact duplicates (same description + schedule)
    const seen = new Set();
    const unique = deals.filter((d) => {
      const key = JSON.stringify([d.description, d.days, d.start, d.end, d.allDay, d.untilClose]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (unique.length > 0) venues.push({ placeId, name, lat, lng, deals: unique });
  }
  return venues;
}

const client = await new MongoClient(URI).connect();
const col = client.db(DB_NAME).collection("app");

// existing venues for cross-source dedup
const existing = await col
  .find({}, { projection: { name: 1, lat: 1, lng: 1 } })
  .toArray()
  .then((docs) => docs.map((d) => ({ name: normName(d.name), lat: d.lat, lng: d.lng })));

const cities = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_CITIES;
let imported = 0, dupSource = 0, dupCross = 0;

for (const city of cities) {
  const res = await fetch(`${BASE}/bc/${city}/`, { headers: { "User-Agent": UA } });
  if (!res.ok) {
    console.log(`! ${city}: HTTP ${res.status}`);
    continue;
  }
  const cityName = city
    .split("-")
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ")
    .replace("Langley City", "Langley");
  const venues = parseCity(await res.text());
  let cityImported = 0;

  for (const v of venues) {
    if (await col.findOne({ sourceSlug: `hpyhr:${v.placeId}` })) {
      dupSource++;
      continue;
    }
    const n = normName(v.name);
    if (existing.some((e) => distanceM(e.lat, e.lng, v.lat, v.lng) < 150 && (e.name === n || e.name.startsWith(n) || n.startsWith(e.name)))) {
      dupCross++;
      continue;
    }
    const deals = v.deals.map(({ specialType: _ignored, ...deal }) => deal).slice(0, 6);
    await col.insertOne({
      _id: new ObjectId(),
      name: v.name,
      address: `${cityName}, BC`,
      lat: v.lat,
      lng: v.lng,
      tags: tagsFor(v.deals),
      priceLevel: 2,
      photoUrl: null,
      rating: null,
      addedBy: "hpyhr.ca",
      addedByImage: null,
      actor: "import:hpyhr.ca",
      createdAt: new Date(),
      deals,
      likes: [],
      reports: [],
      source: BASE,
      sourceSlug: `hpyhr:${v.placeId}`,
    });
    existing.push({ name: n, lat: v.lat, lng: v.lng });
    imported++;
    cityImported++;
  }
  console.log(`${cityName}: ${venues.length} venues on page, ${cityImported} imported`);
  await sleep(DELAY_MS);
}

console.log(`Done: ${imported} imported, ${dupSource} already imported, ${dupCross} matched existing venues`);
await client.close();

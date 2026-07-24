/**
 * Replaces "until close" deal windows with the venue's actual closing time,
 * fetched from Google Place Details (regularOpeningHours) by the place id in
 * sourceSlug. Deals split per weekday group when closing times differ
 * (e.g. Sun–Thu until 23:00, Fri–Sat until 01:00). Venues without hours on
 * Google keep untilClose. Idempotent.
 *
 * Places responses are cached in HOURS_CACHE (default .places-hours-cache.json)
 * so the prod run reuses the local run's lookups.
 *
 * Usage: node scripts/fix-until-close.mjs
 * Env:   GOOGLE_PLACES_API_KEY (required), MONGODB_URI, MONGODB_DB, HOURS_CACHE
 */
import { readFileSync, writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";

const KEY = process.env.GOOGLE_PLACES_API_KEY;
if (!KEY) throw new Error("GOOGLE_PLACES_API_KEY is not set");
const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";
const CACHE_PATH = process.env.HOURS_CACHE ?? ".places-hours-cache.json";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function closesFromPeriods(periods) {
  if (!periods?.length) return null;
  const closes = {};
  const spanMin = new Map();
  for (const p of periods) {
    const day = p.open?.day;
    if (day == null || !p.close || p.close.hour == null) continue;
    const crossed = p.close.day != null && p.close.day !== day;
    const total = (crossed ? 24 * 60 : 0) + p.close.hour * 60 + (p.close.minute ?? 0);
    if ((spanMin.get(day) ?? -1) < total) {
      spanMin.set(day, total);
      closes[day] = `${String(p.close.hour).padStart(2, "0")}:${String(p.close.minute ?? 0).padStart(2, "0")}`;
    }
  }
  return Object.keys(closes).length > 0 ? closes : null;
}

function resolveUntilClose(deal, closes) {
  if (!deal.untilClose || !closes) return [deal];
  const groups = new Map();
  const unknown = [];
  for (const day of deal.days) {
    const end = closes[day];
    if (end && end !== deal.start) {
      if (!groups.has(end)) groups.set(end, []);
      groups.get(end).push(day);
    } else {
      unknown.push(day);
    }
  }
  const out = [];
  for (const [end, days] of groups) out.push({ ...deal, days, end, untilClose: false });
  if (unknown.length > 0) out.push({ ...deal, days: unknown });
  return out;
}

let cache = {};
try {
  cache = JSON.parse(readFileSync(CACHE_PATH, "utf8"));
} catch {}

function distanceM(aLat, aLng, bLat, bLng) {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** hpyhr "site_*" ids aren't Google place ids — find the venue by name near its coords. */
async function hoursViaSearch(venue) {
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": KEY,
      "X-Goog-FieldMask": "places.location,places.regularOpeningHours.periods",
    },
    body: JSON.stringify({
      textQuery: `${venue.name}, ${venue.address}`,
      pageSize: 1,
      locationBias: {
        circle: { center: { latitude: venue.lat, longitude: venue.lng }, radius: 2000 },
      },
    }),
  });
  await sleep(120);
  if (!res.ok) return null;
  const p = (await res.json()).places?.[0];
  if (!p?.location) return null;
  // only trust an exact-location match
  if (distanceM(venue.lat, venue.lng, p.location.latitude, p.location.longitude) > 150) return null;
  return closesFromPeriods(p.regularOpeningHours?.periods);
}

async function hoursFor(placeId, venue) {
  if (placeId in cache) return cache[placeId];
  let closes = null;
  if (placeId.startsWith("site_")) {
    closes = await hoursViaSearch(venue);
  } else {
    const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
      headers: { "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": "regularOpeningHours.periods" },
    });
    await sleep(120);
    if (res.ok) {
      closes = closesFromPeriods((await res.json()).regularOpeningHours?.periods);
    } else {
      console.log(`  ! ${placeId}: HTTP ${res.status}`);
    }
  }
  cache[placeId] = closes;
  return closes;
}

const client = await new MongoClient(URI).connect();
const col = client.db(DB_NAME).collection("app");
const venues = await col
  .find({ "deals.untilClose": true, sourceSlug: /^(hpyhr|places):/ })
  .toArray();
console.log(`venues with until-close deals: ${venues.length}`);

let updated = 0;
let noHours = 0;
for (const v of venues) {
  const placeId = v.sourceSlug.split(":").pop();
  const closes = await hoursFor(placeId, v);
  if (!closes) {
    noHours++;
    continue;
  }
  const newDeals = v.deals.flatMap((d) => (d.untilClose ? resolveUntilClose(d, closes) : [d]));
  if (JSON.stringify(newDeals) !== JSON.stringify(v.deals)) {
    await col.updateOne({ _id: v._id }, { $set: { deals: newDeals } });
    updated++;
  }
}
writeFileSync(CACHE_PATH, JSON.stringify(cache));
console.log(`updated: ${updated}, kept "Close" (no hours on Google): ${noHours}`);
console.log(`still until-close deals: ${await col.countDocuments({ "deals.untilClose": true })}`);
await client.close();

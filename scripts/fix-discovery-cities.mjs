/**
 * Re-derives the `city` of Google-Places-discovered venues from Google address
 * COMPONENTS (the `locality` = municipality) instead of the formattedAddress,
 * which often carries a smaller neighborhood ("Ladner"→Delta, "Steveston"→
 * Richmond). Works worldwide, no hardcoded lists. Fetches by the Google place
 * id in each venue's sourceSlug (`places:<id>` / `hpyhr:<id>`).
 *
 * Convention (matches src/lib/cities.ts): bare name for BC/Canada, "City, ST"
 * elsewhere. Cached in CITY_CACHE for reuse across the local + prod runs.
 *
 * Usage: node scripts/fix-discovery-cities.mjs
 * Env:   GOOGLE_PLACES_API_KEY (required), MONGODB_URI, MONGODB_DB, CITY_CACHE
 */
import { readFileSync, writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";

const KEY = process.env.GOOGLE_PLACES_API_KEY;
if (!KEY) throw new Error("GOOGLE_PLACES_API_KEY is not set");
const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";
const CACHE_PATH = process.env.CITY_CACHE ?? ".places-city-cache.json";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const KNOWN_CITIES = [
  "North Vancouver", "West Vancouver", "New Westminster", "Port Coquitlam", "Port Moody",
  "Maple Ridge", "Pitt Meadows", "White Rock", "Vancouver", "Burnaby", "Richmond",
  "Surrey", "Langley", "Coquitlam", "Delta",
];
const normalizeBcCity = (name) =>
  KNOWN_CITIES.find((n) =>
    new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(name)
  ) ?? name;

function cityFromComponents(components) {
  if (!components?.length) return null;
  const pick = (t) => components.find((c) => (c.types ?? []).includes(t));
  const locality =
    pick("locality")?.longText ??
    pick("postal_town")?.longText ??
    pick("administrative_area_level_3")?.longText;
  if (!locality) return null;
  const region = pick("administrative_area_level_1")?.shortText ?? "";
  const country = pick("country")?.shortText ?? "";
  return country === "CA" && region === "BC"
    ? normalizeBcCity(locality)
    : `${locality}, ${region}`.trim();
}

let cache = {};
try {
  cache = JSON.parse(readFileSync(CACHE_PATH, "utf8"));
} catch {}

async function cityFor(placeId) {
  if (placeId in cache) return cache[placeId];
  const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
    headers: { "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": "addressComponents" },
  });
  await sleep(90);
  const city = res.ok ? cityFromComponents((await res.json()).addressComponents) : null;
  cache[placeId] = city;
  return city;
}

const client = await new MongoClient(URI).connect();
const col = client.db(DB_NAME).collection("app");
// Only Places-discovered venues — hpyhr addresses already carry the municipality.
const venues = await col
  .find({ sourceSlug: /^places:/ })
  .project({ name: 1, city: 1, sourceSlug: 1 })
  .toArray();
console.log(`venues to check: ${venues.length}`);

let changed = 0;
for (const v of venues) {
  const placeId = v.sourceSlug.split(":").pop();
  const city = await cityFor(placeId);
  if (city && city !== v.city) {
    await col.updateOne({ _id: v._id }, { $set: { city } });
    console.log(`  ${v.name}: ${JSON.stringify(v.city)} -> ${JSON.stringify(city)}`);
    changed++;
  }
}
writeFileSync(CACHE_PATH, JSON.stringify(cache));

const counts = await col
  .aggregate([
    { $match: { city: { $type: "string", $ne: "" } } },
    { $group: { _id: "$city", n: { $sum: 1 } } },
    { $sort: { n: -1 } },
  ])
  .toArray();
console.log(`\nchanged: ${changed}; cities now: ${counts.length}`);
counts.filter((c) => c.n <= 3).forEach((c) => console.log(`  small: ${c._id} (${c.n})`));
await client.close();

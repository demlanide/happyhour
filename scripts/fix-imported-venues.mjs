/**
 * Repairs artifacts of the hpyhr.ca import:
 *  1. decodes HTML entities left in venue names ("El Camino&#x27;s");
 *  2. geocodes venues stored with lat/lng (0,0) — articles without a Google
 *     place id — via Nominatim; a result only counts if it lands inside the
 *     city named in the venue's address;
 *  3. re-validates previously geocoded no-place-id venues (sourceSlug
 *     "hpyhr:site_*") the same way, resetting mismatches to (0,0) so the map
 *     hides them instead of showing them in the wrong city.
 *
 * Idempotent. Run against prod with: MONGODB_URI=$MONGODB_URI_PROD node scripts/fix-imported-venues.mjs
 */
import { MongoClient } from "mongodb";

const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";
const BOX = { minLat: 48.9, maxLat: 49.7, minLng: -123.6, maxLng: -121.9 };
const UA = "HappyEverHour/1.0 (https://happyeverhour.com; data repair script)";

/** Approximate city centroids + acceptance radius (km). Order: specific names first. */
const CITY_AREAS = [
  ["North Vancouver", 49.32, -123.07, 6],
  ["West Vancouver", 49.335, -123.16, 8],
  ["New Westminster", 49.207, -122.911, 4],
  ["Port Coquitlam", 49.262, -122.78, 5],
  ["Port Moody", 49.283, -122.83, 5],
  ["Maple Ridge", 49.22, -122.6, 8],
  ["Pitt Meadows", 49.22, -122.69, 5],
  ["White Rock", 49.025, -122.8, 4],
  // 11km reaches UBC, which hpyhr labels "Vancouver, BC"
  ["Vancouver", 49.25, -123.12, 11],
  ["Burnaby", 49.245, -122.98, 7],
  ["Richmond", 49.165, -123.135, 8],
  // 16km reaches the White Rock waterfront, which hpyhr labels "Surrey, BC"
  ["Surrey", 49.13, -122.83, 16],
  ["Langley", 49.1, -122.63, 10],
  ["Coquitlam", 49.28, -122.79, 7],
  ["Delta", 49.09, -123.0, 12],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function cityArea(address) {
  const a = (address ?? "").toLowerCase();
  return CITY_AREAS.find(([name]) => a.includes(name.toLowerCase())) ?? null;
}

/** True when coords are plausible for the venue: inside the region and, when the address names a city, inside that city. */
function accepts(address, lat, lng) {
  if (lat < BOX.minLat || lat > BOX.maxLat || lng < BOX.minLng || lng > BOX.maxLng) return false;
  const area = cityArea(address);
  if (!area) return true;
  const [, cLat, cLng, radius] = area;
  return distanceKm(lat, lng, cLat, cLng) <= radius;
}

async function nominatim(params) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&${params}`;
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  await sleep(1100); // Nominatim: max 1 req/s
  if (!res.ok) return null;
  const hit = (await res.json())[0];
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
}

async function geocodeVenue(name, address) {
  const cityHint = address && address.trim() ? address : "Vancouver, BC";
  const cityName = cityArea(address)?.[0] ?? "Vancouver";
  const simplified = name.replace(/\s*\(.*\)\s*/g, " ").trim();
  const freeform = [...new Set([`${name}, ${cityHint}`, `${simplified}, ${cityHint}`])];
  for (const q of freeform) {
    const hit = await nominatim(`q=${encodeURIComponent(q)}`);
    if (hit && accepts(address, hit.lat, hit.lng)) return hit;
  }
  // Structured amenity search pins the city, which free-form often ignores for chains.
  const hit = await nominatim(
    `amenity=${encodeURIComponent(simplified)}&city=${encodeURIComponent(cityName)}` +
      `&state=${encodeURIComponent("British Columbia")}&country=Canada`
  );
  if (hit && accepts(address, hit.lat, hit.lng)) return hit;
  return null;
}

const client = await new MongoClient(URI).connect();
const col = client.db(DB_NAME).collection("app");

// --- 1) entity-encoded names ---
const withEntities = await col.find({ name: /&(#x?[0-9a-f]+|amp|quot|apos|nbsp);/i }).toArray();
for (const v of withEntities) {
  const fixed = decodeEntities(v.name);
  if (fixed !== v.name) {
    await col.updateOne({ _id: v._id }, { $set: { name: fixed } });
    console.log(`name: "${v.name}" -> "${fixed}"`);
  }
}
console.log(`names fixed: ${withEntities.length}\n`);

// --- 2) re-validate earlier geocodes of no-place-id venues ---
const suspect = await col
  .find({ sourceSlug: /^hpyhr:site_/, $nor: [{ lat: 0, lng: 0 }] })
  .toArray();
let reset = 0;
for (const v of suspect) {
  if (accepts(v.address, v.lat, v.lng)) continue;
  console.log(`mismatch: ${v.name} (${v.address}) at ${v.lat.toFixed(4)}, ${v.lng.toFixed(4)} — resetting`);
  await col.updateOne({ _id: v._id }, { $set: { lat: 0, lng: 0 } });
  reset++;
}
console.log(`coords reset for re-geocoding: ${reset}\n`);

// --- 3) geocode everything at (0,0) ---
const zeros = await col.find({ lat: 0, lng: 0 }).toArray();
console.log(`venues at (0,0): ${zeros.length}`);
let fixed = 0;
const failed = [];
for (const v of zeros) {
  const hit = await geocodeVenue(v.name, v.address);
  if (hit) {
    await col.updateOne({ _id: v._id }, { $set: { lat: hit.lat, lng: hit.lng } });
    fixed++;
    console.log(`ok: ${v.name} -> ${hit.lat.toFixed(5)}, ${hit.lng.toFixed(5)}`);
  } else {
    failed.push(`${v.name} (${v.address})`);
    console.log(`FAILED: ${v.name}`);
  }
}
console.log(`\ngeocoded: ${fixed}/${zeros.length}`);
if (failed.length) console.log("still at (0,0) — hidden from the map:\n  " + failed.join("\n  "));
await client.close();

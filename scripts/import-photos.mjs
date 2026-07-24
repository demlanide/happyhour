/**
 * Backfills venue photos from the Google Places Photos API into `photoUrl`.
 * Place-id venues (sourceSlug hpyhr:/places:<id>) resolve directly; others
 * (happyhourvancouver) are matched by a name+address Text Search first. The
 * stored URL is Google's hotlinkable googleusercontent link (no API key in it),
 * obtained via the media endpoint with skipHttpRedirect=true.
 *
 * Idempotent: venues that already have a photoUrl are skipped. Resolved photos
 * are cached (PHOTO_CACHE) so the prod run reuses the local run's lookups.
 *
 * Usage: node scripts/import-photos.mjs
 * Env:   GOOGLE_PLACES_API_KEY (required), MONGODB_URI, MONGODB_DB, PHOTO_CACHE,
 *        PHOTO_WIDTH (default 800)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";

const KEY = process.env.GOOGLE_PLACES_API_KEY;
if (!KEY) throw new Error("GOOGLE_PLACES_API_KEY is not set");
const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";
const CACHE_PATH = process.env.PHOTO_CACHE ?? ".places-photo-cache.json";
const WIDTH = Number(process.env.PHOTO_WIDTH ?? 800);
const CONCURRENCY = 5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let cache = {};
try {
  cache = JSON.parse(readFileSync(CACHE_PATH, "utf8"));
} catch {}

async function get(url, headers) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    // undici throws on `headers: null` — omit the field entirely when absent.
    const res = await fetch(url, headers ? { headers, signal: ctrl.signal } : { signal: ctrl.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Fresh place id via name+location Text Search (fallback for stale/missing ids). */
async function searchPlaceId(v) {
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": KEY,
      "X-Goog-FieldMask": "places.id,places.location",
    },
    body: JSON.stringify({
      textQuery: `${v.name}, ${v.address}`,
      pageSize: 1,
      locationBias: { circle: { center: { latitude: v.lat, longitude: v.lng }, radius: 500 } },
    }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const p = (await res.json()).places?.[0];
  if (!p?.location) return null;
  const dLat = (p.location.latitude - v.lat) * 111000;
  const dLng = (p.location.longitude - v.lng) * 73000;
  return Math.hypot(dLat, dLng) < 200 ? p.id : null;
}

async function photoForPlace(placeId) {
  if (placeId in cache) return cache[placeId];
  const details = await get(`https://places.googleapis.com/v1/places/${placeId}`, {
    "X-Goog-Api-Key": KEY,
    "X-Goog-FieldMask": "photos",
  });
  const photoName = details?.photos?.[0]?.name;
  let uri = null;
  if (photoName) {
    const media = await get(
      `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=${WIDTH}&skipHttpRedirect=true&key=${KEY}`,
      null
    );
    uri = media?.photoUri ?? null;
  }
  cache[placeId] = uri;
  return uri;
}

const client = await new MongoClient(URI).connect();
const col = client.db(DB_NAME).collection("app");
const venues = await col
  .find({ $or: [{ photoUrl: null }, { photoUrl: { $exists: false } }] })
  .project({ name: 1, address: 1, lat: 1, lng: 1, sourceSlug: 1 })
  .toArray();
console.log(`venues without a photo: ${venues.length}`);

let done = 0;
let set = 0;
let noPhoto = 0;
const queue = [...venues];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length > 0) {
      const v = queue.shift();
      const slugId = v.sourceSlug?.match(/^(?:hpyhr|places):(.+)$/)?.[1] ?? null;
      let uri = slugId ? await photoForPlace(slugId) : null;
      // Stale/missing/photoless place id → re-find the place by name+location.
      if (!uri) {
        const fresh = await searchPlaceId(v);
        if (fresh && fresh !== slugId) uri = await photoForPlace(fresh);
      }
      if (uri) {
        await col.updateOne({ _id: v._id }, { $set: { photoUrl: uri } });
        set++;
      } else {
        noPhoto++;
      }
      if (++done % 50 === 0) {
        writeFileSync(CACHE_PATH, JSON.stringify(cache));
        console.log(`  …${done}/${venues.length} (${set} set)`);
      }
      await sleep(60);
    }
  })
);
writeFileSync(CACHE_PATH, JSON.stringify(cache));
console.log(`\ndone: ${set} photos set, ${noPhoto} without a usable photo`);
console.log(`venues with a photo now: ${await col.countDocuments({ photoUrl: { $ne: null } })}`);
await client.close();

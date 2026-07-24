/**
 * Backfills the `city` field on every venue from its address (mirrors
 * src/lib/cities.ts cityFromAddress). Idempotent.
 *
 * Usage: node scripts/backfill-city.mjs
 * Env:   MONGODB_URI (default mongodb://localhost:27017), MONGODB_DB (default happyhour)
 */
import { MongoClient } from "mongodb";

const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";

const KNOWN_CITIES = [
  "North Vancouver", "West Vancouver", "New Westminster", "Port Coquitlam", "Port Moody",
  "Maple Ridge", "Pitt Meadows", "White Rock", "Vancouver", "Burnaby", "Richmond",
  "Surrey", "Langley", "Coquitlam", "Delta",
];

function normalizeBcCity(name) {
  const known = KNOWN_CITIES.find((n) =>
    new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(name)
  );
  return known ?? name;
}

function cityFromAddress(address) {
  const m = address.match(/,\s*([A-Za-zÀ-ſ'. -]{2,40}),\s*([A-Z]{2})(?=[\s,]|$)/);
  if (m) {
    const city = m[1].trim();
    return m[2] === "BC" ? normalizeBcCity(city) : `${city}, ${m[2]}`;
  }
  const a = address.toLowerCase();
  const known = KNOWN_CITIES.find((n) => a.includes(n.toLowerCase()));
  if (known) return known;
  return null;
}

const client = await new MongoClient(URI).connect();
const col = client.db(DB_NAME).collection("app");

const docs = await col.find({}).project({ address: 1, city: 1 }).toArray();
let updated = 0;
const unmatched = [];
for (const d of docs) {
  const city = cityFromAddress(d.address ?? "");
  if ((d.city ?? null) !== city) {
    await col.updateOne({ _id: d._id }, { $set: { city } });
    updated++;
  }
  if (!city) unmatched.push(d.address);
}

const counts = await col
  .aggregate([
    { $match: { city: { $type: "string" } } },
    { $group: { _id: "$city", n: { $sum: 1 } } },
    { $sort: { n: -1 } },
  ])
  .toArray();
console.log(`updated: ${updated}/${docs.length}`);
for (const c of counts) console.log(`  ${c._id}: ${c.n}`);
if (unmatched.length) console.log(`no city derived (${unmatched.length}):\n  ` + unmatched.join("\n  "));
await client.close();

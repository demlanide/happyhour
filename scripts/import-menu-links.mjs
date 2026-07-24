/**
 * Backfills menuUrl / websiteUrl on imported venues from their source sites:
 *  - hpyhr.ca city pages: data-primary-url (venue website) and each deal's
 *    data-source-url when it looks like a menu page;
 *  - happyhourvancouver.ca venue pages: the "Full Menu" link.
 *
 * Venues are matched by sourceSlug; only found values are written, so re-running
 * is safe and never clears existing links.
 *
 * Usage: node scripts/import-menu-links.mjs
 * Env:   MONGODB_URI (default mongodb://localhost:27017), MONGODB_DB (default happyhour)
 */
import { MongoClient } from "mongodb";

const UA = "happyhour-community-importer (personal project; contact: gorb.nikolay@gmail.com)";
const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";
const DELAY_MS = 400;

const HPYHR_BASE = "https://hpyhr.ca";
const HPYHR_CITIES = [
  "vancouver", "burnaby", "surrey", "richmond", "north-vancouver", "west-vancouver",
  "langley", "langley-city", "new-westminster", "maple-ridge", "port-moody",
  "coquitlam", "port-coquitlam", "delta", "pitt-meadows", "white-rock",
];
const HHV_BASE = "https://happyhourvancouver.ca";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Normalizes a scraped URL: decodes &amp;, drops utm_* params, rejects non-http. */
function cleanUrl(raw) {
  if (!raw) return null;
  try {
    const u = new URL(raw.replace(/&amp;/g, "&"));
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    for (const k of [...u.searchParams.keys()]) {
      if (k.startsWith("utm_")) u.searchParams.delete(k);
    }
    return u.toString().slice(0, 300);
  } catch {
    return null;
  }
}

function attr(block, name) {
  const m = block.match(new RegExp(`${name}="([^"]*)"`));
  return m ? m[1] : "";
}

async function get(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

const client = await new MongoClient(URI).connect();
const col = client.db(DB_NAME).collection("app");

// ---------- hpyhr.ca ----------
let hpyhrUpdated = 0;
for (const city of HPYHR_CITIES) {
  let html;
  try {
    html = await (await get(`${HPYHR_BASE}/bc/${city}/`)).text();
  } catch (e) {
    console.log(`! ${city}: ${e.message}`);
    continue;
  }
  for (const block of html.split(/<article [^>]*?id="v-/).slice(1)) {
    const placeId = attr(block, "data-place-id");
    if (!placeId) continue;
    const websiteUrl = cleanUrl(attr(block, "data-primary-url"));

    // Deals carry an evidence link in data-source-url; keep it only when it
    // plainly points at a menu-ish page (it can also be a social/news post).
    let menuUrl = null;
    for (const m of block.matchAll(/data-source-url="([^"]+)"/g)) {
      const url = cleanUrl(m[1]);
      if (!url) continue;
      const u = new URL(url);
      if (/(^|\.)(google|facebook|instagram|yelp|tripadvisor)\./.test(u.hostname)) continue;
      if (!/menu|happy|special|drink|food|deal/i.test(u.pathname)) continue;
      menuUrl = url;
      break;
    }

    const set = {};
    if (menuUrl) set.menuUrl = menuUrl;
    if (websiteUrl) set.websiteUrl = websiteUrl;
    if (Object.keys(set).length === 0) continue;
    const r = await col.updateOne({ sourceSlug: `hpyhr:${placeId}` }, { $set: set });
    if (r.matchedCount > 0) hpyhrUpdated++;
  }
  console.log(`hpyhr/${city}: done`);
  await sleep(DELAY_MS);
}
console.log(`hpyhr venues updated: ${hpyhrUpdated}\n`);

// ---------- happyhourvancouver.ca ----------
const posts = [];
for (let page = 1; ; page++) {
  const res = await get(`${HHV_BASE}/wp-json/wp/v2/happyhour?per_page=100&page=${page}&_fields=slug,link`);
  const batch = await res.json();
  posts.push(...batch);
  if (batch.length < 100) break;
  await sleep(DELAY_MS);
}
console.log(`hhv posts: ${posts.length}`);

let hhvUpdated = 0, hhvSkipped = 0;
for (const post of posts) {
  const doc = await col.findOne({ sourceSlug: post.slug }, { projection: { menuUrl: 1 } });
  if (!doc) continue;
  if (doc.menuUrl) {
    hhvSkipped++;
    continue;
  }
  try {
    const html = await (await get(post.link)).text();
    const m =
      html.match(/class="menu-link"[^>]*href="([^"]+)"/) ??
      html.match(/href="([^"]+)"[^>]*class="menu-link"/);
    const menuUrl = cleanUrl(m?.[1]);
    if (menuUrl) {
      const websiteUrl = new URL(menuUrl).origin + "/";
      await col.updateOne({ _id: doc._id }, { $set: { menuUrl, websiteUrl } });
      hhvUpdated++;
    }
  } catch (e) {
    console.log(`  ! ${post.slug}: ${e.message}`);
  }
  await sleep(DELAY_MS);
}
console.log(`hhv venues updated: ${hhvUpdated} (${hhvSkipped} already had links)`);

const withMenu = await col.countDocuments({ menuUrl: { $exists: true, $nin: [null, ""] } });
const withSite = await col.countDocuments({ websiteUrl: { $exists: true, $nin: [null, ""] } });
const total = await col.countDocuments({});
console.log(`\ntotals: ${withMenu}/${total} have a menu link, ${withSite}/${total} have a website`);
await client.close();

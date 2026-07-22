/**
 * Import venues from happyhourvancouver.ca into the local MongoDB.
 *
 * The site exposes its venues via the WordPress REST API (custom post type
 * `happyhour`); per-day hours, drink/food pricing and exact coordinates are
 * parsed from each venue page. Re-running is safe: venues already imported
 * (matched by sourceSlug) are skipped.
 *
 * Usage: node scripts/import-happyhourvancouver.mjs
 * Env:   MONGODB_URI (default mongodb://localhost:27017), MONGODB_DB (default happyhour)
 */
import { MongoClient, ObjectId } from "mongodb";

const BASE = "https://happyhourvancouver.ca";
const UA = "happyhour-community-importer (personal project; contact: gorb.nikolay@gmail.com)";
const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";
const DELAY_MS = 400;

const DAY_IDX = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

// site taxonomy slug → our tag
const TAG_MAP = new Map(Object.entries({
  "drink-beer": "Beer",
  "drink-wine": "Wine",
  "drink-cocktails": "Cocktails",
  "drink-margarita": "Cocktails",
  "drink-negroni": "Cocktails",
  "drink-old-fashioned": "Cocktails",
  "drink-spritz": "Cocktails",
  "drink-sangria": "Cocktails",
  "drink-caesar": "Cocktails",
  "food-burger": "Burgers",
  "food-burgers": "Burgers",
  "food-oysters": "Oysters",
  "food-oyster": "Oysters",
  "food-tacos": "Tacos",
  "food-taco": "Tacos",
  "food-wings": "Wings",
  "food-pizza": "Pizza",
  "food-sushi": "Sushi",
  "food-sashimi": "Sushi",
  "food-prawns": "Seafood",
  "food-calamari": "Seafood",
  "food-seafood": "Seafood",
  "food-fish-tacos": "Seafood",
  "food-salad": "Salads",
  "food-salads": "Salads",
  "food-fries": "Appetizers",
  "food-appetizers": "Appetizers",
  "food-nachos": "Appetizers",
  "food-steak": "Steaks",
}));
const TAG_PRIORITY = ["Cocktails", "Beer", "Wine", "Sushi", "Oysters", "Tacos", "Burgers", "Pizza", "Wings", "Seafood", "Steaks", "Salads", "Appetizers"];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function decodeEntities(s) {
  return s
    .replace(/&#8217;|&rsquo;/g, "’")
    .replace(/&#8216;/g, "‘")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&amp;/g, "&")
    .replace(/&#038;/g, "&")
    .replace(/&quot;|&#034;/g, '"')
    .replace(/&#039;/g, "'")
    .trim();
}

async function get(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

async function fetchAllPosts() {
  const posts = [];
  for (let page = 1; ; page++) {
    const res = await get(`${BASE}/wp-json/wp/v2/happyhour?per_page=100&page=${page}&_fields=slug,link,title,class_list`);
    const batch = await res.json();
    posts.push(...batch);
    if (batch.length < 100) break;
    await sleep(DELAY_MS);
  }
  return posts;
}

/** "2:00pm" → "14:00" */
function toHM(t) {
  const m = t.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toLowerCase() === "pm") h += 12;
  return `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
}

function parseHoursCell(text) {
  const t = text.trim();
  if (/no happy hour/i.test(t) || t === "") return null;
  if (/all day/i.test(t)) return { allDay: true, start: null, end: null, untilClose: false };
  const parts = t.split(/\s*[-–]\s*/);
  const start = toHM(parts[0] ?? "");
  if (!start) return { unparsed: t };
  if (parts[1] && /close|late/i.test(parts[1])) {
    return { allDay: false, start, end: null, untilClose: true };
  }
  const end = toHM(parts[1] ?? "");
  if (!end) return { unparsed: t };
  return { allDay: false, start, end, untilClose: false };
}

function parseVenuePage(html) {
  const coords =
    html.match(/destination=([\d.-]+)%2C([\d.-]+)/) ?? html.match(/maps\?q=([\d.-]+),([\d.-]+)/);
  const lat = coords ? Number(coords[1]) : null;
  const lng = coords ? Number(coords[2]) : null;

  const hours = {};
  const unparsed = [];
  const hoursBlock = html.match(/daily-hours[\s\S]*?<\/table>/);
  if (hoursBlock) {
    for (const m of hoursBlock[0].matchAll(/<td>(sun|mon|tue|wed|thu|fri|sat)<\/td><td>([^<]*)<\/td>/g)) {
      const slot = parseHoursCell(m[2]);
      if (slot?.unparsed) unparsed.push(`${m[1]}: ${slot.unparsed}`);
      else if (slot) hours[DAY_IDX[m[1]]] = slot;
    }
  }

  const items = (section) => {
    const block = html.match(new RegExp(`${section}:[\\s\\S]*?<\\/table>`));
    if (!block) return [];
    const out = [];
    for (const m of block[0].matchAll(/<td>([^<]+?)(?:\s*<span class="units">\(([^)]+)\)<\/span>)?<\/td><td>\$([\d.]+)<\/td>/g)) {
      out.push({ name: decodeEntities(m[1]), units: m[2] ?? null, price: Number(m[3]) });
    }
    return out;
  };

  return { lat, lng, hours, unparsed, drinks: items("Drinks"), food: items("Food") };
}

function money(n) {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

function buildDescription(drinks, food) {
  const d = [...drinks].sort((a, b) => a.price - b.price).slice(0, 4)
    .map((i) => `${money(i.price)} ${i.name}${i.units ? ` (${i.units})` : ""}`);
  const f = [...food].sort((a, b) => a.price - b.price).slice(0, 2)
    .map((i) => `${money(i.price)} ${i.name}`);
  return [...d, ...f].join(", ").slice(0, 140);
}

function buildDeals(hours, description) {
  // group identical windows into one deal with a days array
  const groups = new Map();
  for (const [day, slot] of Object.entries(hours)) {
    const key = JSON.stringify([slot.allDay, slot.start, slot.end, slot.untilClose]);
    if (!groups.has(key)) groups.set(key, { slot, days: [] });
    groups.get(key).days.push(Number(day));
  }
  return [...groups.values()].map(({ slot, days }) => ({
    description,
    days: days.sort((a, b) => a - b),
    allDay: slot.allDay,
    start: slot.start,
    end: slot.end,
    untilClose: slot.untilClose,
  }));
}

function neighbourhoodFrom(classList) {
  const slug = classList.find((c) => c.startsWith("neighbourhood-"));
  if (!slug) return "";
  return slug.replace("neighbourhood-", "").split("-")
    .map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

function tagsFrom(classList) {
  const found = new Set();
  for (const c of classList) {
    const tag = TAG_MAP.get(c);
    if (tag) found.add(tag);
  }
  return TAG_PRIORITY.filter((t) => found.has(t)).slice(0, 6);
}

function priceLevel(drinks) {
  if (drinks.length === 0) return 2;
  const avg = drinks.reduce((s, d) => s + d.price, 0) / drinks.length;
  return avg < 7 ? 1 : avg <= 11 ? 2 : 3;
}

const client = await new MongoClient(URI).connect();
const col = client.db(DB_NAME).collection("app");

const posts = await fetchAllPosts();
console.log(`Found ${posts.length} venues on ${BASE}`);

let imported = 0, skippedExisting = 0, skippedNoData = 0, failed = 0;
for (const [i, post] of posts.entries()) {
  const name = decodeEntities(post.title.rendered);
  try {
    if (await col.findOne({ sourceSlug: post.slug })) {
      skippedExisting++;
      continue;
    }
    const res = await get(post.link);
    const page = parseVenuePage(await res.text());
    if (page.unparsed.length) console.log(`  ? ${name}: unparsed hours — ${page.unparsed.join("; ")}`);
    const description = buildDescription(page.drinks, page.food);
    const deals = buildDeals(page.hours, description || "Happy hour pricing — see venue");
    if (!page.lat || !page.lng || deals.length === 0) {
      console.log(`  - ${name}: skipped (coords: ${!!page.lat}, deals: ${deals.length})`);
      skippedNoData++;
      continue;
    }
    const hood = neighbourhoodFrom(post.class_list);
    await col.insertOne({
      _id: new ObjectId(),
      name,
      address: hood ? `${hood}, Vancouver` : "Vancouver",
      lat: page.lat,
      lng: page.lng,
      tags: tagsFrom(post.class_list),
      priceLevel: priceLevel(page.drinks),
      photoUrl: null,
      rating: null,
      addedBy: "happyhourvancouver.ca",
      addedByImage: null,
      actor: "import:happyhourvancouver.ca",
      createdAt: new Date(),
      deals,
      likes: [],
      reports: [],
      source: BASE,
      sourceSlug: post.slug,
    });
    imported++;
    if ((i + 1) % 25 === 0) console.log(`  …${i + 1}/${posts.length}`);
  } catch (e) {
    failed++;
    console.log(`  ! ${name}: ${e.message}`);
  }
  await sleep(DELAY_MS);
}

console.log(`Done: ${imported} imported, ${skippedExisting} already present, ${skippedNoData} without data, ${failed} failed`);
await client.close();

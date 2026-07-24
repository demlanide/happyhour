/**
 * Verifies every venue's menuUrl / websiteUrl and upgrades menu links:
 *  - checks that stored links still resolve (dead 404/410 menu links are cleared);
 *  - crawls each venue's website for a better menu link, preferring dedicated
 *    happy-hour pages over generic menus over the bare homepage;
 *  - only replaces a link when the new one verifiably loads (HTTP 200).
 *
 * Sites behind bot protection (403) or timing out are left untouched.
 * Writes a JSON report next to the summary for follow-up passes.
 *
 * Usage: node scripts/verify-menu-links.mjs [reportPath]
 * Env:   MONGODB_URI (default mongodb://localhost:27017), MONGODB_DB (default happyhour)
 */
import { writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";

const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";
const REPORT = process.argv[2] ?? "menu-verify-report.json";
const TIMEOUT_MS = 12000;
const CONCURRENCY = 8;
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const BAD_HOSTS =
  /(^|\.)(facebook|instagram|twitter|x|tiktok|youtube|linkedin|google|gstatic|yelp|tripadvisor|opentable|doordash|ubereats|skipthedishes|pinterest|apple|maps)\.(com|ca|net)$/i;

async function fetchSafe(url, method = "GET") {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      method,
      redirect: "follow",
      signal: ctrl.signal,
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/pdf,*/*;q=0.8",
        "Accept-Language": "en-CA,en;q=0.9",
      },
    });
  } finally {
    clearTimeout(t);
  }
}

/** GET url → { status, finalUrl, html } (html only for OK text/html responses). */
async function probe(url, wantHtml) {
  try {
    const res = await fetchSafe(url);
    const type = res.headers.get("content-type") ?? "";
    let html = null;
    if (wantHtml && res.ok && /text\/html/.test(type)) {
      html = (await res.text()).slice(0, 1_500_000);
    } else {
      await res.body?.cancel().catch(() => {});
    }
    return { status: res.status, finalUrl: res.url, html };
  } catch {
    return { status: 0, finalUrl: url, html: null };
  }
}

function stripTags(s) {
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/** Score how "menu-like" a link is; 0 = not a candidate. */
function scoreLink(u, text) {
  const hay = `${text} ${decodeURIComponent(u.pathname)}`.toLowerCase();
  // "Happy Hour — book now" banners and ordering/catering pages are not menus.
  if (/reserv|booking|book now|order|cater|gift|career|contact|about|private/.test(hay)) return 0;
  let score = 0;
  if (/happy\s*-?\s*hour/.test(hay)) score += 3;
  if (/menu/.test(hay)) score += 2;
  if (/special|deal/.test(hay)) score += 1;
  if (/drink|beverage|cocktail|wine list|beer/.test(hay)) score += 0.5;
  if (u.pathname === "/" || u.pathname === "") score = 0;
  return score;
}

/** Extract verified-looking menu candidates from a page, best first. */
function extractCandidates(html, baseUrl) {
  const out = new Map();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,400}?)<\/a>/gi)) {
    let u;
    try {
      u = new URL(m[1].replace(/&amp;/g, "&"), baseUrl);
    } catch {
      continue;
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") continue;
    if (BAD_HOSTS.test(u.hostname)) continue;
    const text = stripTags(m[2]).slice(0, 120);
    const score = scoreLink(u, text);
    if (score < 2) continue;
    u.hash = "";
    const key = u.toString();
    if (!out.has(key) || out.get(key) < score) out.set(key, score);
  }
  return [...out.entries()].sort((a, b) => b[1] - a[1]).map(([url, score]) => ({ url, score }));
}

const isHomepage = (finalUrl) => {
  try {
    const u = new URL(finalUrl);
    return (u.pathname === "/" || u.pathname === "") && !u.search;
  } catch {
    return false;
  }
};

async function processVenue(v) {
  const row = {
    id: v._id.toHexString(),
    name: v.name,
    websiteUrl: v.websiteUrl,
    menuUrl: v.menuUrl ?? null,
    action: "kept",
    siteStatus: null,
    menuStatus: null,
  };

  // 1) current menu link health
  let menuOk = false;
  let menuIsHomepage = false;
  let menuIsHappy = v.menuUrl ? /happy/i.test(v.menuUrl) : false;
  if (v.menuUrl) {
    const r = await probe(v.menuUrl, false);
    row.menuStatus = r.status;
    menuOk = r.status >= 200 && r.status < 300;
    menuIsHomepage = menuOk && isHomepage(r.finalUrl);
  }

  // 2) crawl the website for candidates
  let candidates = [];
  if (v.websiteUrl) {
    const site = await probe(v.websiteUrl, true);
    row.siteStatus = site.status;
    if (site.html) candidates = extractCandidates(site.html, site.finalUrl).slice(0, 6);
  }

  // 3) pick a verified replacement when it's an actual improvement
  const wantBetter =
    !v.menuUrl || !menuOk || menuIsHomepage || (!menuIsHappy && candidates[0]?.score >= 3);
  if (wantBetter) {
    for (const c of candidates) {
      if (c.url === v.menuUrl) {
        if (menuOk) break; // current link re-found on the site; keep it
        continue;
      }
      // only upgrade a live non-happy link to a *happy-hour* page
      if (v.menuUrl && menuOk && !menuIsHomepage && c.score < 3) break;
      const r = await probe(c.url, false);
      if (r.status >= 200 && r.status < 300 && !isHomepage(r.finalUrl)) {
        row.action = v.menuUrl ? "replaced" : "added";
        row.newMenuUrl = c.url;
        break;
      }
    }
  }

  // 4) clear links that are definitively gone and had no replacement
  if (!row.newMenuUrl && v.menuUrl && (row.menuStatus === 404 || row.menuStatus === 410)) {
    row.action = "cleared-dead";
  }
  return row;
}

const client = await new MongoClient(URI).connect();
const col = client.db(DB_NAME).collection("app");
const venues = await col
  .find({ websiteUrl: { $exists: true, $ne: null } })
  .project({ name: 1, menuUrl: 1, websiteUrl: 1 })
  .toArray();
console.log(`checking ${venues.length} venues…`);

const rows = [];
let done = 0;
const queue = [...venues];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length > 0) {
      const v = queue.shift();
      const row = await processVenue(v);
      rows.push(row);
      if (row.action === "replaced" || row.action === "added") {
        await col.updateOne({ _id: v._id }, { $set: { menuUrl: row.newMenuUrl } });
      } else if (row.action === "cleared-dead") {
        await col.updateOne({ _id: v._id }, { $set: { menuUrl: null } });
      }
      if (++done % 50 === 0) console.log(`  …${done}/${venues.length}`);
    }
  })
);

const by = (a) => rows.filter((r) => r.action === a).length;
const siteDead = rows.filter((r) => r.siteStatus === 0 || (r.siteStatus >= 400 && r.siteStatus !== 403));
const blocked = rows.filter((r) => r.siteStatus === 403);
console.log(`\nadded: ${by("added")}, replaced: ${by("replaced")}, cleared dead: ${by("cleared-dead")}, kept: ${by("kept")}`);
console.log(`websites unreachable: ${siteDead.length}, bot-blocked (403): ${blocked.length}`);
writeFileSync(REPORT, JSON.stringify(rows, null, 1));
console.log(`report: ${REPORT}`);
await client.close();

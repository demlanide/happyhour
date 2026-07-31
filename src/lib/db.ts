import { MongoClient, ObjectId, type Collection, type Db } from "mongodb";
import { cityFromAddress } from "./cities";
import { slugify } from "./slug";
import type { Deal, DealInput, Venue, VenueInput } from "./types";

/** Venues with at least this many reports are hidden from listings (except from their author). */
export const REPORT_HIDE_THRESHOLD = 3;

const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";

type VenueDoc = {
  _id: ObjectId;
  name: string;
  address: string;
  /** Display name of the city, derived from the address (see cityFromAddress). */
  city?: string | null;
  lat: number;
  lng: number;
  tags: string[];
  priceLevel: number;
  photoUrl: string | null;
  rating: number | null;
  menuUrl?: string | null;
  websiteUrl?: string | null;
  addedBy: string;
  addedByImage: string | null;
  /** `google:<account id>` when added signed-in, otherwise the anonymous device id */
  actor: string;
  createdAt: Date;
  deals: DealInput[];
  likes: string[];
  reports: { actor: string; reason: string; at: Date }[];
  /** Set on imported venues: origin site and stable per-source key (e.g. "hpyhr:<place id>"). */
  source?: string;
  sourceSlug?: string;
};

// Cache the client across dev hot-reloads to avoid piling up connections.
const g = globalThis as typeof globalThis & { _hhMongo?: Promise<Db> };

async function getDb(): Promise<Db> {
  if (!g._hhMongo) {
    g._hhMongo = (async () => {
      const client = await new MongoClient(URI).connect();
      return client.db(DB_NAME);
    })();
    g._hhMongo.catch(() => {
      g._hhMongo = undefined;
    });
  }
  return g._hhMongo;
}

async function venuesCol(): Promise<Collection<VenueDoc>> {
  return (await getDb()).collection<VenueDoc>("app");
}

/** Low-level access for server-side import/discovery tooling. */
export async function venuesCollection(): Promise<Collection<VenueDoc>> {
  return venuesCol();
}
export type { VenueDoc };

function toVenue(doc: VenueDoc, actor: string): Venue {
  const id = doc._id.toHexString();
  const deals: Deal[] = doc.deals.map((d, i) => ({ ...d, id: `${id}-${i}`, venueId: id }));
  return {
    id,
    name: doc.name,
    address: doc.address,
    city: doc.city ?? null,
    lat: doc.lat,
    lng: doc.lng,
    tags: doc.tags,
    priceLevel: doc.priceLevel,
    photoUrl: doc.photoUrl,
    rating: doc.rating,
    menuUrl: doc.menuUrl ?? null,
    websiteUrl: doc.websiteUrl ?? null,
    addedBy: doc.addedBy,
    addedByImage: doc.addedByImage,
    createdAt: doc.createdAt.toISOString(),
    deals,
    likeCount: doc.likes.length,
    reportCount: doc.reports.length,
    likedByMe: actor !== "" && doc.likes.includes(actor),
    reportedByMe: actor !== "" && doc.reports.some((r) => r.actor === actor),
    mine: actor !== "" && doc.actor === actor,
  };
}

/** `actor` is either `google:<account id>` (signed in) or the anonymous device id. */
export async function listVenues(actor: string): Promise<Venue[]> {
  const col = await venuesCol();
  const docs = await col
    .find({
      $or: [
        { [`reports.${REPORT_HIDE_THRESHOLD - 1}`]: { $exists: false } },
        { actor },
      ],
    })
    .sort({ createdAt: 1 })
    .toArray();
  return docs.map((d) => toVenue(d, actor));
}

// ---------- dismissed discovery candidates ----------

type DismissedPlaceDoc = { _id: string; name: string; reason: string; at: Date };

async function dismissedCol(): Promise<Collection<DismissedPlaceDoc>> {
  return (await getDb()).collection<DismissedPlaceDoc>("dismissed_places");
}

/** Hides a Places candidate from future Discover searches ("manual" reject or "no-offers"). */
export async function dismissPlace(placeId: string, name: string, reason: string): Promise<void> {
  await (await dismissedCol()).updateOne(
    { _id: placeId },
    { $set: { name, reason, at: new Date() } },
    { upsert: true }
  );
}

export async function undismissPlace(placeId: string): Promise<void> {
  await (await dismissedCol()).deleteOne({ _id: placeId });
}

export async function dismissedPlaceIds(): Promise<Set<string>> {
  const docs = await (await dismissedCol()).find({}).project({ _id: 1 }).toArray();
  return new Set(docs.map((d) => d._id as string));
}

// ---------- city indexing tracker (admin SEO tab) ----------

type CityIndexDoc = { _id: string; name: string; submitted: boolean; at: Date };

async function cityIndexCol(): Promise<Collection<CityIndexDoc>> {
  return (await getDb()).collection<CityIndexDoc>("city_index");
}

/** slug → whether the admin marked the city page as submitted to Search Console. */
export async function cityIndexStatuses(): Promise<Record<string, boolean>> {
  const docs = await (await cityIndexCol()).find({}).toArray();
  return Object.fromEntries(docs.map((d) => [d._id, d.submitted]));
}

export async function setCityIndexStatus(
  slug: string,
  name: string,
  submitted: boolean
): Promise<void> {
  await (await cityIndexCol()).updateOne(
    { _id: slug },
    { $set: { name, submitted, at: new Date() } },
    { upsert: true }
  );
}

export type CityCount = { name: string; slug: string; count: number };

/** Cities that actually have (non-hidden) venues, busiest first — drives the dynamic /[city] pages. */
export async function listCityCounts(): Promise<CityCount[]> {
  const col = await venuesCol();
  const rows = await col
    .aggregate<{ _id: string; count: number }>([
      {
        $match: {
          city: { $type: "string", $ne: "" },
          [`reports.${REPORT_HIDE_THRESHOLD - 1}`]: { $exists: false },
        },
      },
      { $group: { _id: "$city", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ])
    .toArray();
  return rows.map((r) => ({ name: r._id, slug: slugify(r._id), count: r.count }));
}

export async function cityBySlug(slug: string): Promise<CityCount | null> {
  return (await listCityCounts()).find((c) => c.slug === slug) ?? null;
}

export async function countRecentSubmissions(actor: string): Promise<number> {
  const col = await venuesCol();
  return col.countDocuments({
    actor,
    createdAt: { $gt: new Date(Date.now() - 24 * 3600000) },
  });
}

export async function createVenue(
  input: VenueInput,
  actor: string,
  addedByImage: string | null
): Promise<string> {
  const col = await venuesCol();
  const doc: VenueDoc = {
    _id: new ObjectId(),
    name: input.name,
    address: input.address,
    city: cityFromAddress(input.address),
    lat: input.lat,
    lng: input.lng,
    tags: input.tags,
    priceLevel: input.priceLevel,
    photoUrl: input.photoUrl,
    rating: null,
    addedBy: input.nickname,
    addedByImage,
    actor,
    createdAt: new Date(),
    deals: input.deals,
    likes: [],
    reports: [],
  };
  await col.insertOne(doc);
  return doc._id.toHexString();
}

export async function getVenue(id: string, actor: string): Promise<Venue | null> {
  if (!ObjectId.isValid(id)) return null;
  const col = await venuesCol();
  const doc = await col.findOne({ _id: new ObjectId(id) });
  return doc ? toVenue(doc, actor) : null;
}

/** Returns null when the venue doesn't exist. */
export async function toggleLike(
  venueId: string,
  actor: string
): Promise<{ liked: boolean; likeCount: number } | null> {
  if (!ObjectId.isValid(venueId)) return null;
  const col = await venuesCol();
  const _id = new ObjectId(venueId);
  const doc = await col.findOne({ _id }, { projection: { likes: 1 } });
  if (!doc) return null;
  const already = doc.likes.includes(actor);
  await col.updateOne({ _id }, already ? { $pull: { likes: actor } } : { $addToSet: { likes: actor } });
  return { liked: !already, likeCount: doc.likes.length + (already ? -1 : 1) };
}

// ---------- Deal reports (moderation queue) ----------

export type DealReportResolution = "deal-removed" | "dismissed";

type DealReportDoc = {
  _id: ObjectId;
  venueId: ObjectId;
  venueName: string;
  dealIndex: number;
  dealDescription: string;
  reason: string;
  comment: string;
  actor: string;
  createdAt: Date;
  status: "open" | "resolved";
  resolution: DealReportResolution | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
};

export type DealReport = Omit<DealReportDoc, "_id" | "venueId" | "createdAt" | "resolvedAt"> & {
  id: string;
  venueId: string;
  createdAt: string;
  resolvedAt: string | null;
};

async function dealReportsCol(): Promise<Collection<DealReportDoc>> {
  return (await getDb()).collection<DealReportDoc>("deal_reports");
}

function toDealReport(doc: DealReportDoc): DealReport {
  return {
    ...doc,
    id: doc._id.toHexString(),
    venueId: doc.venueId.toHexString(),
    createdAt: doc.createdAt.toISOString(),
    resolvedAt: doc.resolvedAt?.toISOString() ?? null,
  };
}

/**
 * Files a moderation request against one deal (`dealId` = `<venueId>-<index>`).
 * One open report per actor+deal; a repeat updates it. Returns false when the
 * venue or deal doesn't exist.
 */
export async function createDealReport(
  venueId: string,
  dealId: string,
  reason: string,
  comment: string,
  actor: string
): Promise<boolean> {
  if (!ObjectId.isValid(venueId)) return false;
  const dealIndex = Number(dealId.slice(venueId.length + 1));
  if (!dealId.startsWith(`${venueId}-`) || !Number.isInteger(dealIndex) || dealIndex < 0) {
    return false;
  }
  const venue = await (await venuesCol()).findOne(
    { _id: new ObjectId(venueId) },
    { projection: { name: 1, deals: 1 } }
  );
  const deal = venue?.deals[dealIndex];
  if (!venue || !deal) return false;

  const col = await dealReportsCol();
  await col.updateOne(
    { venueId: venue._id, dealIndex, actor, status: "open" },
    {
      $set: {
        venueName: venue.name,
        dealDescription: deal.description,
        reason,
        comment,
        createdAt: new Date(),
      },
      $setOnInsert: { resolution: null, resolvedBy: null, resolvedAt: null },
    },
    { upsert: true }
  );
  return true;
}

export async function listDealReports(): Promise<{ open: DealReport[]; resolved: DealReport[] }> {
  const col = await dealReportsCol();
  const [open, resolved] = await Promise.all([
    col.find({ status: "open" }).sort({ createdAt: -1 }).limit(200).toArray(),
    col.find({ status: "resolved" }).sort({ resolvedAt: -1 }).limit(30).toArray(),
  ]);
  return { open: open.map(toDealReport), resolved: resolved.map(toDealReport) };
}

export async function countOpenDealReports(): Promise<number> {
  const [deals, venues] = await Promise.all([
    (await dealReportsCol()).countDocuments({ status: "open" }),
    (await venuesCol()).countDocuments({ "reports.0": { $exists: true } }),
  ]);
  return deals + venues;
}

// ---------- venue-level reports ("Something off about this listing?") ----------

export type VenueReport = {
  venueId: string;
  venueName: string;
  address: string;
  /** Auto-hidden from listings because it hit REPORT_HIDE_THRESHOLD. */
  hidden: boolean;
  reports: { actor: string; reason: string; at: string }[];
};

/** Venues flagged by the listing-level report button, most-reported first. */
export async function listVenueReports(): Promise<VenueReport[]> {
  const docs = await (await venuesCol())
    .find({ "reports.0": { $exists: true } })
    .project<Pick<VenueDoc, "_id" | "name" | "address" | "reports">>({
      name: 1,
      address: 1,
      reports: 1,
    })
    .toArray();
  return docs
    .map((d) => ({
      venueId: d._id.toHexString(),
      venueName: d.name,
      address: d.address,
      hidden: d.reports.length >= REPORT_HIDE_THRESHOLD,
      reports: d.reports
        .map((r) => ({ actor: r.actor, reason: r.reason, at: r.at.toISOString() }))
        .sort((a, b) => b.at.localeCompare(a.at)),
    }))
    .sort((a, b) => b.reports.length - a.reports.length);
}

/** "dismiss" clears the flags (venue reappears); "delete" removes the venue entirely. */
export async function resolveVenueReport(
  venueId: string,
  action: "dismiss" | "delete"
): Promise<boolean> {
  if (!ObjectId.isValid(venueId)) return false;
  const col = await venuesCol();
  const _id = new ObjectId(venueId);
  const res =
    action === "delete"
      ? await col.deleteOne({ _id })
      : await col.updateOne({ _id }, { $set: { reports: [] } });
  return ("deletedCount" in res ? res.deletedCount : res.matchedCount) > 0;
}

/**
 * Closes a report. "remove-deal" also deletes the reported deal from the venue —
 * matched by index, falling back to the description snapshot if deals shifted.
 */
export async function resolveDealReport(
  id: string,
  action: "remove-deal" | "dismiss",
  adminEmail: string
): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const col = await dealReportsCol();
  const report = await col.findOne({ _id: new ObjectId(id), status: "open" });
  if (!report) return false;

  if (action === "remove-deal") {
    const venues = await venuesCol();
    const venue = await venues.findOne({ _id: report.venueId }, { projection: { deals: 1 } });
    if (venue) {
      let idx = report.dealIndex;
      if (venue.deals[idx]?.description !== report.dealDescription) {
        idx = venue.deals.findIndex((d) => d.description === report.dealDescription);
      }
      if (idx >= 0) {
        const deals = venue.deals.filter((_, i) => i !== idx);
        await venues.updateOne({ _id: report.venueId }, { $set: { deals } });
      }
    }
  }

  await col.updateOne(
    { _id: report._id },
    {
      $set: {
        status: "resolved",
        resolution: action === "remove-deal" ? "deal-removed" : "dismissed",
        resolvedBy: adminEmail,
        resolvedAt: new Date(),
      },
    }
  );
  return true;
}

// ---------- Analytics events ----------

export type TrackType = "view" | "click" | "ping";

export type EventInput = {
  sid: string;
  did: string;
  type: TrackType;
  path: string;
  label: string | null;
  href: string | null;
  ua: string;
  /** Approximate visitor location from the host's IP geo headers, e.g. "Vancouver, BC". */
  geo: string | null;
  /** Client IP — kept so abusive scrapers can be identified and blocked. */
  ip: string | null;
  ts: Date;
};

type EventDoc = EventInput & { _id?: ObjectId };

let eventIndexesEnsured = false;

async function eventsCol(): Promise<Collection<EventDoc>> {
  const col = (await getDb()).collection<EventDoc>("events");
  if (!eventIndexesEnsured) {
    eventIndexesEnsured = true;
    void Promise.all([col.createIndex({ sid: 1, ts: 1 }), col.createIndex({ ts: -1 })]).catch(
      () => {}
    );
  }
  return col;
}

export async function recordEvents(events: EventInput[]): Promise<void> {
  if (events.length === 0) return;
  await (await eventsCol()).insertMany(events, { ordered: false });
}

// Admin devices are excluded from analytics: the dashboard would otherwise be
// dominated by the owner's own clicks.

async function excludedCol(): Promise<Collection<{ _id: string; at: Date }>> {
  return (await getDb()).collection<{ _id: string; at: Date }>("excluded_devices");
}

/** Marks a device as excluded and purges everything it already recorded. Returns purged event count. */
export async function excludeDevice(did: string): Promise<number> {
  await (await excludedCol()).updateOne(
    { _id: did },
    { $set: { at: new Date() } },
    { upsert: true }
  );
  const r = await (await eventsCol()).deleteMany({ did });
  return r.deletedCount;
}

async function excludedDids(): Promise<string[]> {
  const docs = await (await excludedCol()).find({}).toArray();
  return docs.map((d) => d._id);
}

/** Interactive app routes — everything else (/[city], /venue/…) is a crawlable SEO page. */
const APP_PATHS = new Set(["/", "/map", "/add", "/profile"]);

// ---------- IP blocklist (scraper / bot defence) ----------

type BlockedIpDoc = {
  _id: string;
  note: string;
  at: Date;
  /** Set by the rate limiter rather than by hand. */
  auto?: boolean;
  /** Auto-blocks lapse; a manual block has no expiry. */
  until?: Date | null;
};

async function blockedIpsCol(): Promise<Collection<BlockedIpDoc>> {
  return (await getDb()).collection<BlockedIpDoc>("blocked_ips");
}

/** Matches blocks that are still in force (manual, or an auto-block yet to lapse). */
function activeBlockFilter() {
  return {
    $or: [{ until: null }, { until: { $exists: false } }, { until: { $gt: new Date() } }],
  };
}

export type BlockedIp = {
  ip: string;
  note: string;
  at: string;
  auto: boolean;
  until: string | null;
};

export async function listBlockedIps(): Promise<BlockedIp[]> {
  const docs = await (await blockedIpsCol())
    .find(activeBlockFilter())
    .sort({ at: -1 })
    .toArray();
  return docs.map((d) => ({
    ip: d._id,
    note: d.note,
    at: d.at.toISOString(),
    auto: !!d.auto,
    until: d.until ? d.until.toISOString() : null,
  }));
}

/** Blocks an IP for good and purges the events it already recorded. */
export async function blockIp(ip: string, note: string): Promise<number> {
  await (await blockedIpsCol()).updateOne(
    { _id: ip },
    { $set: { note, at: new Date(), auto: false, until: null } },
    { upsert: true }
  );
  const r = await (await eventsCol()).deleteMany({ ip });
  return r.deletedCount;
}

/**
 * Temporary block raised by the rate limiter. Never downgrades an existing
 * manual block, and never extends an auto-block that is already running.
 */
export async function autoBlockIp(ip: string, note: string, hours = 24): Promise<void> {
  const until = new Date(Date.now() + hours * 3600_000);
  await (await blockedIpsCol()).updateOne(
    { _id: ip, ...activeBlockFilter() },
    { $setOnInsert: { note, at: new Date(), auto: true, until } },
    { upsert: true }
  );
}

export async function unblockIp(ip: string): Promise<void> {
  await (await blockedIpsCol()).deleteOne({ _id: ip });
}

/** Just the addresses in force — used by the proxy on every request (cached there). */
export async function blockedIpList(): Promise<string[]> {
  const docs = await (await blockedIpsCol())
    .find(activeBlockFilter())
    .project({ _id: 1 })
    .toArray();
  return docs.map((d) => d._id as string);
}

export type IpStat = {
  ip: string;
  events: number;
  sessions: number;
  views: number;
  geo: string | null;
  ua: string;
  firstAt: string;
  lastAt: string;
  blocked: boolean;
};

/** Busiest client IPs in a window — the admin's tool for spotting a scraper. */
export async function topIps(since: Date, limit = 25): Promise<IpStat[]> {
  const rows = await (await eventsCol())
    .aggregate<{
      _id: string;
      events: number;
      sessions: string[];
      views: number;
      geo: string | null;
      ua: string;
      firstAt: Date;
      lastAt: Date;
    }>([
      { $match: { ts: { $gte: since }, ip: { $type: "string", $ne: "" } } },
      {
        $group: {
          _id: "$ip",
          events: { $sum: 1 },
          sessions: { $addToSet: "$sid" },
          views: { $sum: { $cond: [{ $eq: ["$type", "view"] }, 1, 0] } },
          geo: { $first: "$geo" },
          ua: { $first: "$ua" },
          firstAt: { $min: "$ts" },
          lastAt: { $max: "$ts" },
        },
      },
      { $sort: { events: -1 } },
      { $limit: limit },
    ])
    .toArray();
  const blocked = new Set(await blockedIpList());
  return rows.map((r) => ({
    ip: r._id,
    events: r.events,
    sessions: r.sessions.length,
    views: r.views,
    geo: r.geo ?? null,
    ua: r.ua,
    firstAt: r.firstAt.toISOString(),
    lastAt: r.lastAt.toISOString(),
    blocked: blocked.has(r._id),
  }));
}

export type SessionSummary = {
  sid: string;
  did: string;
  startedAt: string;
  lastAt: string;
  durationSec: number;
  views: number;
  clicks: number;
  entryPath: string;
  ua: string;
  geo: string | null;
  /** Landed on an SEO page (city/venue) rather than the app itself. */
  fromSeo: boolean;
  /** Reached the interactive app at some point in the session. */
  enteredApp: boolean;
  /** This device was seen before this session started. */
  returning: boolean;
};

export async function listSessions(since: Date, limit = 200): Promise<SessionSummary[]> {
  const col = await eventsCol();
  const rows = await col
    .aggregate<{
      _id: string;
      did: string;
      startedAt: Date;
      lastAt: Date;
      views: number;
      clicks: number;
      entryPath: string;
      ua: string;
      geo: string | null;
      paths: string[];
    }>([
      { $match: { ts: { $gte: since }, did: { $nin: await excludedDids() } } },
      { $sort: { ts: 1 } },
      {
        $group: {
          _id: "$sid",
          did: { $first: "$did" },
          startedAt: { $min: "$ts" },
          lastAt: { $max: "$ts" },
          views: { $sum: { $cond: [{ $eq: ["$type", "view"] }, 1, 0] } },
          clicks: { $sum: { $cond: [{ $eq: ["$type", "click"] }, 1, 0] } },
          entryPath: { $first: "$path" },
          ua: { $first: "$ua" },
          // first non-null geo seen in the session
          geo: { $first: { $ifNull: ["$geo", null] } },
          paths: { $addToSet: "$path" },
        },
      },
      { $sort: { lastAt: -1 } },
      { $limit: limit },
    ])
    .toArray();

  // "Returning" = this device produced events before the session began. One
  // extra pass over all history (not just `since`) keyed by device id.
  const dids = [...new Set(rows.map((r) => r.did).filter(Boolean))];
  const firstSeen = new Map<string, Date>();
  if (dids.length > 0) {
    const seen = await col
      .aggregate<{ _id: string; first: Date }>([
        { $match: { did: { $in: dids } } },
        { $group: { _id: "$did", first: { $min: "$ts" } } },
      ])
      .toArray();
    for (const s of seen) firstSeen.set(s._id, s.first);
  }

  return rows.map((r) => {
    const first = r.did ? firstSeen.get(r.did) : undefined;
    return {
      sid: r._id,
      did: r.did,
      startedAt: r.startedAt.toISOString(),
      lastAt: r.lastAt.toISOString(),
      durationSec: Math.round((r.lastAt.getTime() - r.startedAt.getTime()) / 1000),
      views: r.views,
      clicks: r.clicks,
      entryPath: r.entryPath,
      ua: r.ua,
      geo: r.geo ?? null,
      fromSeo: !APP_PATHS.has(r.entryPath),
      enteredApp: (r.paths ?? []).some((p) => APP_PATHS.has(p)),
      // 60s of slack so the session's own first event doesn't count as history
      returning: !!first && r.startedAt.getTime() - first.getTime() > 60000,
    };
  });
}

export async function countEvents(since: Date, type: TrackType): Promise<number> {
  return (await eventsCol()).countDocuments({
    ts: { $gte: since },
    type,
    did: { $nin: await excludedDids() },
  });
}

export async function countSessions(since: Date): Promise<number> {
  const ids = await (await eventsCol()).distinct("sid", {
    ts: { $gte: since },
    did: { $nin: await excludedDids() },
  });
  return ids.length;
}

export type CountedRow = { key: string; count: number };

export async function topPaths(since: Date, limit = 10): Promise<CountedRow[]> {
  const rows = await (await eventsCol())
    .aggregate<{ _id: string; count: number }>([
      { $match: { ts: { $gte: since }, type: "view", did: { $nin: await excludedDids() } } },
      { $group: { _id: "$path", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: limit },
    ])
    .toArray();
  return rows.map((r) => ({ key: r._id, count: r.count }));
}

export async function topClicks(since: Date, limit = 15): Promise<CountedRow[]> {
  const rows = await (await eventsCol())
    .aggregate<{ _id: { label: string | null; path: string }; count: number }>([
      { $match: { ts: { $gte: since }, type: "click", did: { $nin: await excludedDids() } } },
      { $group: { _id: { label: "$label", path: "$path" }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: limit },
    ])
    .toArray();
  return rows.map((r) => ({
    key: `${r._id.label ?? "(unlabeled)"} — ${r._id.path}`,
    count: r.count,
  }));
}

export type SessionEvent = {
  type: TrackType;
  path: string;
  label: string | null;
  href: string | null;
  ts: string;
};

export async function getSessionEvents(
  sid: string
): Promise<{ events: SessionEvent[]; ua: string; did: string; geo: string | null } | null> {
  const docs = await (await eventsCol()).find({ sid }).sort({ ts: 1 }).limit(2000).toArray();
  if (docs.length === 0) return null;
  return {
    ua: docs[0].ua,
    did: docs[0].did,
    geo: docs.find((d) => d.geo)?.geo ?? null,
    events: docs.map((d) => ({
      type: d.type,
      path: d.path,
      label: d.label,
      href: d.href,
      ts: d.ts.toISOString(),
    })),
  };
}

/** Returns null when the venue doesn't exist. One report per actor; a repeat updates the reason. */
export async function addReport(
  venueId: string,
  actor: string,
  reason: string
): Promise<{ reportCount: number } | null> {
  if (!ObjectId.isValid(venueId)) return null;
  const col = await venuesCol();
  const _id = new ObjectId(venueId);
  const doc = await col.findOne({ _id }, { projection: { reports: 1 } });
  if (!doc) return null;
  const already = doc.reports.some((r) => r.actor === actor);
  if (already) {
    await col.updateOne(
      { _id, "reports.actor": actor },
      { $set: { "reports.$.reason": reason, "reports.$.at": new Date() } }
    );
  } else {
    await col.updateOne({ _id }, { $push: { reports: { actor, reason, at: new Date() } } });
  }
  return { reportCount: doc.reports.length + (already ? 0 : 1) };
}

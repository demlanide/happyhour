import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { SEED_VENUES } from "./seed";
import type { Deal, Venue, VenueInput } from "./types";

/** Venues with at least this many reports are hidden from listings. */
export const REPORT_HIDE_THRESHOLD = 3;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS venues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  price_level INTEGER NOT NULL DEFAULT 2,
  photo_url TEXT,
  rating REAL,
  added_by TEXT NOT NULL,
  added_by_image TEXT,
  device_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS deals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  days TEXT NOT NULL,
  all_day INTEGER NOT NULL DEFAULT 0,
  start_time TEXT,
  end_time TEXT,
  until_close INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS likes (
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (venue_id, device_id)
);
CREATE TABLE IF NOT EXISTS reports (
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (venue_id, device_id)
);
CREATE INDEX IF NOT EXISTS idx_deals_venue ON deals(venue_id);
`;

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  const dir = path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  db = new Database(path.join(dir, "happyhour.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  migrate(db);
  seedIfEmpty(db);
  return db;
}

/** Additive migrations for databases created before a column existed. */
function migrate(d: Database.Database) {
  const cols = (d.prepare("PRAGMA table_info(venues)").all() as { name: string }[]).map(
    (c) => c.name
  );
  if (!cols.includes("added_by_image")) {
    d.exec("ALTER TABLE venues ADD COLUMN added_by_image TEXT");
  }
}

function seedIfEmpty(d: Database.Database) {
  const row = d.prepare("SELECT COUNT(*) AS n FROM venues").get() as { n: number };
  if (row.n > 0) return;
  const insertVenue = d.prepare(
    `INSERT INTO venues (name, address, lat, lng, tags, price_level, rating, added_by, device_id)
     VALUES (@name, @address, @lat, @lng, @tags, @priceLevel, @rating, 'happyhour team', 'seed')`
  );
  const insertDeal = d.prepare(
    `INSERT INTO deals (venue_id, description, days, all_day, start_time, end_time, until_close)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const tx = d.transaction(() => {
    for (const v of SEED_VENUES) {
      const res = insertVenue.run({
        name: v.name,
        address: v.address,
        lat: v.lat,
        lng: v.lng,
        tags: JSON.stringify(v.tags),
        priceLevel: v.priceLevel,
        rating: v.rating,
      });
      for (const dl of v.deals) {
        insertDeal.run(
          res.lastInsertRowid,
          dl.description,
          JSON.stringify(dl.days),
          dl.allDay ? 1 : 0,
          dl.start,
          dl.end,
          dl.untilClose ? 1 : 0
        );
      }
    }
  });
  tx();
}

type VenueRow = {
  id: number;
  name: string;
  address: string;
  lat: number;
  lng: number;
  tags: string;
  price_level: number;
  photo_url: string | null;
  rating: number | null;
  added_by: string;
  added_by_image: string | null;
  created_at: string;
  like_count: number;
  report_count: number;
  liked_by_me: number;
  reported_by_me: number;
  mine: number;
};

type DealRow = {
  id: number;
  venue_id: number;
  description: string;
  days: string;
  all_day: number;
  start_time: string | null;
  end_time: string | null;
  until_close: number;
};

function toDeal(r: DealRow): Deal {
  return {
    id: r.id,
    venueId: r.venue_id,
    description: r.description,
    days: JSON.parse(r.days) as number[],
    allDay: !!r.all_day,
    start: r.start_time,
    end: r.end_time,
    untilClose: !!r.until_close,
  };
}

function toVenue(r: VenueRow, deals: Deal[]): Venue {
  return {
    id: r.id,
    name: r.name,
    address: r.address,
    lat: r.lat,
    lng: r.lng,
    tags: JSON.parse(r.tags) as string[],
    priceLevel: r.price_level,
    photoUrl: r.photo_url,
    rating: r.rating,
    addedBy: r.added_by,
    addedByImage: r.added_by_image,
    createdAt: r.created_at,
    deals,
    likeCount: r.like_count,
    reportCount: r.report_count,
    likedByMe: !!r.liked_by_me,
    reportedByMe: !!r.reported_by_me,
    mine: r.mine === 1,
  };
}

/** `actor` is either `google:<account id>` (signed in) or the anonymous device id. */
export function listVenues(actor: string): Venue[] {
  const d = getDb();
  const rows = d
    .prepare(
      `SELECT v.id, v.name, v.address, v.lat, v.lng, v.tags, v.price_level, v.photo_url,
              v.rating, v.added_by, v.added_by_image, v.created_at,
              (SELECT COUNT(*) FROM likes l WHERE l.venue_id = v.id) AS like_count,
              (SELECT COUNT(*) FROM reports r WHERE r.venue_id = v.id) AS report_count,
              EXISTS(SELECT 1 FROM likes l WHERE l.venue_id = v.id AND l.device_id = ?) AS liked_by_me,
              EXISTS(SELECT 1 FROM reports r WHERE r.venue_id = v.id AND r.device_id = ?) AS reported_by_me,
              (v.device_id = ?) AS mine
       FROM venues v
       WHERE (SELECT COUNT(*) FROM reports r WHERE r.venue_id = v.id) < ?
          OR v.device_id = ?
       ORDER BY v.id`
    )
    .all(actor, actor, actor, REPORT_HIDE_THRESHOLD, actor) as VenueRow[];

  const dealRows = d.prepare("SELECT * FROM deals ORDER BY id").all() as DealRow[];
  const dealsByVenue = new Map<number, Deal[]>();
  for (const r of dealRows) {
    const list = dealsByVenue.get(r.venue_id) ?? [];
    list.push(toDeal(r));
    dealsByVenue.set(r.venue_id, list);
  }
  return rows.map((r) => toVenue(r, dealsByVenue.get(r.id) ?? []));
}

export function countRecentSubmissions(actor: string): number {
  const d = getDb();
  const row = d
    .prepare(
      `SELECT COUNT(*) AS n FROM venues
       WHERE device_id = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')`
    )
    .get(actor) as { n: number };
  return row.n;
}

export function createVenue(
  input: VenueInput,
  actor: string,
  addedByImage: string | null
): number {
  const d = getDb();
  const insertVenue = d.prepare(
    `INSERT INTO venues (name, address, lat, lng, tags, price_level, photo_url, added_by, added_by_image, device_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertDeal = d.prepare(
    `INSERT INTO deals (venue_id, description, days, all_day, start_time, end_time, until_close)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const tx = d.transaction(() => {
    const res = insertVenue.run(
      input.name,
      input.address,
      input.lat,
      input.lng,
      JSON.stringify(input.tags),
      input.priceLevel,
      input.photoUrl,
      input.nickname,
      addedByImage,
      actor
    );
    const venueId = Number(res.lastInsertRowid);
    for (const dl of input.deals) {
      insertDeal.run(
        venueId,
        dl.description,
        JSON.stringify(dl.days),
        dl.allDay ? 1 : 0,
        dl.start,
        dl.end,
        dl.untilClose ? 1 : 0
      );
    }
    return venueId;
  });
  return tx();
}

export function venueExists(venueId: number): boolean {
  const d = getDb();
  return !!d.prepare("SELECT 1 FROM venues WHERE id = ?").get(venueId);
}

export function toggleLike(venueId: number, deviceId: string): { liked: boolean; likeCount: number } {
  const d = getDb();
  const existing = d
    .prepare("SELECT 1 FROM likes WHERE venue_id = ? AND device_id = ?")
    .get(venueId, deviceId);
  if (existing) {
    d.prepare("DELETE FROM likes WHERE venue_id = ? AND device_id = ?").run(venueId, deviceId);
  } else {
    d.prepare("INSERT INTO likes (venue_id, device_id) VALUES (?, ?)").run(venueId, deviceId);
  }
  const row = d
    .prepare("SELECT COUNT(*) AS n FROM likes WHERE venue_id = ?")
    .get(venueId) as { n: number };
  return { liked: !existing, likeCount: row.n };
}

export function addReport(
  venueId: number,
  deviceId: string,
  reason: string
): { reportCount: number } {
  const d = getDb();
  d.prepare(
    "INSERT OR REPLACE INTO reports (venue_id, device_id, reason) VALUES (?, ?, ?)"
  ).run(venueId, deviceId, reason);
  const row = d
    .prepare("SELECT COUNT(*) AS n FROM reports WHERE venue_id = ?")
    .get(venueId) as { n: number };
  return { reportCount: row.n };
}

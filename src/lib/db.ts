import { MongoClient, ObjectId, type Collection, type Db } from "mongodb";
import { SEED_VENUES } from "./seed";
import type { Deal, DealInput, Venue, VenueInput } from "./types";

/** Venues with at least this many reports are hidden from listings (except from their author). */
export const REPORT_HIDE_THRESHOLD = 3;

const URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017";
const DB_NAME = process.env.MONGODB_DB ?? "happyhour";

type VenueDoc = {
  _id: ObjectId;
  name: string;
  address: string;
  lat: number;
  lng: number;
  tags: string[];
  priceLevel: number;
  photoUrl: string | null;
  rating: number | null;
  addedBy: string;
  addedByImage: string | null;
  /** `google:<account id>` when added signed-in, otherwise the anonymous device id */
  actor: string;
  createdAt: Date;
  deals: DealInput[];
  likes: string[];
  reports: { actor: string; reason: string; at: Date }[];
};

// Cache the client across dev hot-reloads to avoid piling up connections.
const g = globalThis as typeof globalThis & { _hhMongo?: Promise<Db> };

async function getDb(): Promise<Db> {
  if (!g._hhMongo) {
    g._hhMongo = (async () => {
      const client = await new MongoClient(URI).connect();
      const db = client.db(DB_NAME);
      await seedIfEmpty(db.collection<VenueDoc>("app"));
      return db;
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

async function seedIfEmpty(col: Collection<VenueDoc>) {
  if ((await col.estimatedDocumentCount()) > 0) return;
  await col.insertMany(
    SEED_VENUES.map((v) => ({
      _id: new ObjectId(),
      name: v.name,
      address: v.address,
      lat: v.lat,
      lng: v.lng,
      tags: v.tags,
      priceLevel: v.priceLevel,
      photoUrl: null,
      rating: v.rating,
      addedBy: "happyhour team",
      addedByImage: null,
      actor: "seed",
      createdAt: new Date(),
      deals: v.deals,
      likes: [],
      reports: [],
    }))
  );
}

function toVenue(doc: VenueDoc, actor: string): Venue {
  const id = doc._id.toHexString();
  const deals: Deal[] = doc.deals.map((d, i) => ({ ...d, id: `${id}-${i}`, venueId: id }));
  return {
    id,
    name: doc.name,
    address: doc.address,
    lat: doc.lat,
    lng: doc.lng,
    tags: doc.tags,
    priceLevel: doc.priceLevel,
    photoUrl: doc.photoUrl,
    rating: doc.rating,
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

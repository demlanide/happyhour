import { NextRequest, NextResponse } from "next/server";
import { recordEvents, type EventInput, type TrackType } from "@/lib/db";

const TYPES = new Set<string>(["view", "click", "ping"]);

type WireEvent = {
  type?: string;
  path?: string;
  label?: string;
  href?: string;
  t?: number;
};

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    sid?: string;
    did?: string;
    events?: WireEvent[];
  } | null;
  const sid = typeof body?.sid === "string" ? body.sid.trim().slice(0, 48) : "";
  const did = typeof body?.did === "string" ? body.did.trim().slice(0, 48) : "";
  if (sid.length < 8 || !Array.isArray(body?.events)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  const ua = (req.headers.get("user-agent") ?? "").slice(0, 240);
  const now = Date.now();
  const docs: EventInput[] = [];
  for (const e of body.events.slice(0, 100)) {
    if (!e || !TYPES.has(e.type ?? "") || typeof e.path !== "string") continue;
    const path = e.path.slice(0, 200);
    if (path.startsWith("/admin")) continue;
    // Trust the client timestamp only within an hour of server time.
    const t = typeof e.t === "number" && Math.abs(now - e.t) < 3600000 ? e.t : now;
    docs.push({
      sid,
      did,
      type: e.type as TrackType,
      path,
      label: typeof e.label === "string" ? e.label.slice(0, 120) : null,
      href: typeof e.href === "string" ? e.href.slice(0, 200) : null,
      ua,
      ts: new Date(t),
    });
  }
  if (docs.length > 0) await recordEvents(docs);
  return new NextResponse(null, { status: 204 });
}

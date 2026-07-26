import { NextRequest, NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin";
import { resolveVenueReport } from "@/lib/db";

export async function POST(req: NextRequest) {
  const admin = await adminEmail();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as {
    venueId?: string;
    action?: string;
  } | null;
  const action = body?.action;
  if (typeof body?.venueId !== "string" || (action !== "dismiss" && action !== "delete")) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const ok = await resolveVenueReport(body.venueId, action);
  if (!ok) {
    return NextResponse.json({ error: "Venue not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

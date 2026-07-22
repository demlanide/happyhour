import { NextRequest, NextResponse } from "next/server";
import { resolveActor } from "@/auth";
import { addReport, venueExists } from "@/lib/db";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const venueId = Number(id);
  if (!Number.isInteger(venueId) || !venueExists(venueId)) {
    return NextResponse.json({ error: "Venue not found" }, { status: 404 });
  }
  const body = (await req.json().catch(() => null)) as {
    deviceId?: string;
    reason?: string;
  } | null;
  const { actor } = await resolveActor(body?.deviceId);
  if (actor.length < 8 || actor.length > 80) {
    return NextResponse.json({ error: "Missing device id" }, { status: 400 });
  }
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 200) : "";
  return NextResponse.json(addReport(venueId, actor, reason));
}

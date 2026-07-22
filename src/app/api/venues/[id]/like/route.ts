import { NextRequest, NextResponse } from "next/server";
import { resolveActor } from "@/auth";
import { toggleLike } from "@/lib/db";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { deviceId?: string } | null;
  const { actor } = await resolveActor(body?.deviceId);
  if (actor.length < 8 || actor.length > 80) {
    return NextResponse.json({ error: "Missing device id" }, { status: 400 });
  }
  const result = await toggleLike(id, actor);
  if (!result) {
    return NextResponse.json({ error: "Venue not found" }, { status: 404 });
  }
  return NextResponse.json(result);
}

import { NextRequest, NextResponse } from "next/server";
import { resolveActor } from "@/auth";
import { createDealReport } from "@/lib/db";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as {
    deviceId?: string;
    dealId?: string;
    reason?: string;
    comment?: string;
  } | null;
  const { actor } = await resolveActor(body?.deviceId);
  if (actor.length < 8 || actor.length > 80) {
    return NextResponse.json({ error: "Missing device id" }, { status: 400 });
  }
  const dealId = typeof body?.dealId === "string" ? body.dealId.slice(0, 40) : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 80) : "";
  const comment = typeof body?.comment === "string" ? body.comment.trim().slice(0, 300) : "";
  if (!reason) {
    return NextResponse.json({ error: "Missing reason" }, { status: 400 });
  }
  const ok = await createDealReport(id, dealId, reason, comment, actor);
  if (!ok) {
    return NextResponse.json({ error: "Deal not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

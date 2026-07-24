import { NextRequest, NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin";
import { excludeDevice } from "@/lib/db";

export async function POST(req: NextRequest) {
  const admin = await adminEmail();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as { deviceId?: string } | null;
  const did = typeof body?.deviceId === "string" ? body.deviceId.trim().slice(0, 48) : "";
  if (did.length < 8) {
    return NextResponse.json({ error: "Missing device id" }, { status: 400 });
  }
  const removed = await excludeDevice(did);
  return NextResponse.json({ ok: true, removedEvents: removed });
}

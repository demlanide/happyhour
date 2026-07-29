import { NextRequest, NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin";
import { blockIp, unblockIp } from "@/lib/db";

export async function POST(req: NextRequest) {
  const admin = await adminEmail();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as {
    ip?: string;
    note?: string;
    block?: boolean;
  } | null;
  const ip = typeof body?.ip === "string" ? body.ip.trim().slice(0, 45) : "";
  if (!ip) {
    return NextResponse.json({ error: "Missing ip" }, { status: 400 });
  }
  if (body?.block === false) {
    await unblockIp(ip);
    return NextResponse.json({ ok: true, blocked: false });
  }
  const purged = await blockIp(ip, typeof body?.note === "string" ? body.note.slice(0, 120) : "");
  return NextResponse.json({ ok: true, blocked: true, purgedEvents: purged });
}

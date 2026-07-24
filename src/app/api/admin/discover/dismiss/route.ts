import { NextRequest, NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin";
import { dismissPlace, undismissPlace } from "@/lib/db";

export async function POST(req: NextRequest) {
  const admin = await adminEmail();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as {
    placeId?: string;
    name?: string;
    dismiss?: boolean;
    reason?: string;
  } | null;
  const placeId = typeof body?.placeId === "string" ? body.placeId.slice(0, 100) : "";
  if (!placeId) {
    return NextResponse.json({ error: "Missing placeId" }, { status: 400 });
  }
  if (body?.dismiss === false) {
    await undismissPlace(placeId);
  } else {
    await dismissPlace(
      placeId,
      typeof body?.name === "string" ? body.name.slice(0, 120) : "",
      body?.reason === "no-offers" ? "no-offers" : "manual"
    );
  }
  return NextResponse.json({ ok: true });
}

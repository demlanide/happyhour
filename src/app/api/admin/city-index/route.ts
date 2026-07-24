import { NextRequest, NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin";
import { setCityIndexStatus } from "@/lib/db";

export async function POST(req: NextRequest) {
  const admin = await adminEmail();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as {
    slug?: string;
    name?: string;
    submitted?: boolean;
  } | null;
  const slug = typeof body?.slug === "string" ? body.slug.trim().slice(0, 80) : "";
  if (!slug || typeof body?.submitted !== "boolean") {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  await setCityIndexStatus(
    slug,
    typeof body?.name === "string" ? body.name.slice(0, 80) : slug,
    body.submitted
  );
  return NextResponse.json({ ok: true });
}

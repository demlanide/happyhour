import { NextRequest, NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin";
import { resolveDealReport } from "@/lib/db";

export async function POST(req: NextRequest) {
  const admin = await adminEmail();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as {
    id?: string;
    action?: string;
  } | null;
  const action = body?.action;
  if (typeof body?.id !== "string" || (action !== "remove-deal" && action !== "dismiss")) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const ok = await resolveDealReport(body.id, action, admin);
  if (!ok) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

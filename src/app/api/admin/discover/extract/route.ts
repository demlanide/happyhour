import { NextRequest, NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin";
import { extractCandidate, type Candidate } from "@/lib/discovery";

export async function POST(req: NextRequest) {
  const admin = await adminEmail();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as { candidate?: Candidate } | null;
  const c = body?.candidate;
  if (!c || typeof c.placeId !== "string" || typeof c.name !== "string") {
    return NextResponse.json({ error: "Bad candidate" }, { status: 400 });
  }
  try {
    const outcome = await extractCandidate({
      ...c,
      website: typeof c.website === "string" ? c.website.slice(0, 300) : null,
      city: typeof c.city === "string" ? c.city.slice(0, 60) : null,
      existingAddress: null,
      matchedBy: null,
      dismissed: false,
      closes: c.closes && typeof c.closes === "object" ? c.closes : null,
    });
    return NextResponse.json(outcome);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Extraction failed" },
      { status: 500 }
    );
  }
}

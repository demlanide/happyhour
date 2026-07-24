import { NextRequest, NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin";
import { importCandidate, type Candidate, type Extraction } from "@/lib/discovery";

export async function POST(req: NextRequest) {
  const admin = await adminEmail();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as {
    candidate?: Candidate;
    extraction?: Extraction;
  } | null;
  const c = body?.candidate;
  const ex = body?.extraction;
  if (
    !c ||
    !ex ||
    typeof c.placeId !== "string" ||
    typeof c.name !== "string" ||
    typeof c.lat !== "number" ||
    typeof c.lng !== "number" ||
    !Array.isArray(ex.deals)
  ) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  try {
    const outcome = await importCandidate(
      {
        placeId: c.placeId.slice(0, 100),
        name: c.name.slice(0, 120),
        address: String(c.address ?? "").slice(0, 200),
        lat: c.lat,
        lng: c.lng,
        website: typeof c.website === "string" ? c.website.slice(0, 300) : null,
        city: typeof c.city === "string" ? c.city.slice(0, 60) : null,
        existing: false,
        existingName: null,
        existingAddress: null,
        matchedBy: null,
        dismissed: false,
        closes: null,
      },
      ex
    );
    return NextResponse.json(outcome);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Import failed" },
      { status: 500 }
    );
  }
}

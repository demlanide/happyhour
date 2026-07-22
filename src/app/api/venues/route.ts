import { NextRequest, NextResponse } from "next/server";
import { authEnabled, resolveActor } from "@/auth";
import { countRecentSubmissions, createVenue, listVenues } from "@/lib/db";
import { parseVenueInput } from "@/lib/validate";

export async function GET(req: NextRequest) {
  const { actor } = await resolveActor(req.nextUrl.searchParams.get("deviceId"));
  return NextResponse.json({ venues: listVenues(actor) });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = parseVenueInput(body);
  if (typeof parsed === "string") {
    return NextResponse.json({ error: parsed }, { status: 400 });
  }
  const { actor, user } = await resolveActor(parsed.deviceId);
  if (authEnabled && !user) {
    return NextResponse.json({ error: "Sign in with Google to add spots" }, { status: 401 });
  }
  if (countRecentSubmissions(actor) >= 10) {
    return NextResponse.json(
      { error: "Submission limit reached, try again tomorrow" },
      { status: 429 }
    );
  }
  const id = createVenue(parsed, actor, user?.image ?? null);
  const venue = listVenues(actor).find((v) => v.id === id);
  return NextResponse.json({ venue }, { status: 201 });
}

import { NextRequest, NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin";
import { resolveCityOptions, searchCityForHappyHour, type CityOption } from "@/lib/discovery";

export async function POST(req: NextRequest) {
  const admin = await adminEmail();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as {
    city?: string;
    option?: CityOption;
  } | null;

  try {
    // Step 2: a concrete city was picked — search venues in it.
    const o = body?.option;
    if (o && typeof o.name === "string" && typeof o.region === "string") {
      if (typeof o.lat !== "number" || typeof o.lng !== "number") {
        return NextResponse.json({ error: "Bad city option" }, { status: 400 });
      }
      const candidates = await searchCityForHappyHour({
        name: o.name.slice(0, 60),
        label: String(o.label ?? "").slice(0, 120),
        region: o.region.slice(0, 30),
        country: String(o.country ?? "").slice(0, 40),
        lat: o.lat,
        lng: o.lng,
      });
      return NextResponse.json({ candidates });
    }

    // Step 1: resolve the typed name to concrete cities (may be several).
    const city = typeof body?.city === "string" ? body.city.trim().slice(0, 60) : "";
    if (city.length < 2) {
      return NextResponse.json({ error: "Enter a city name" }, { status: 400 });
    }
    const options = await resolveCityOptions(city);
    if (options.length === 0) {
      return NextResponse.json({ error: `No city found for “${city}”` }, { status: 404 });
    }
    return NextResponse.json({ options });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Search failed" },
      { status: 502 }
    );
  }
}

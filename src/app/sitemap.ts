import type { MetadataRoute } from "next";
import { CITIES, cityOfAddress } from "@/lib/cities";
import { listVenues } from "@/lib/db";
import { SITE_URL } from "@/lib/site";
import { venuePath } from "@/lib/slug";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const venues = await listVenues("");
  const citySlugsWithVenues = new Set(
    venues.map((v) => cityOfAddress(v.address)?.slug).filter(Boolean)
  );

  return [
    { url: `${SITE_URL}/`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/map`, changeFrequency: "daily", priority: 0.8 },
    ...CITIES.filter((c) => citySlugsWithVenues.has(c.slug)).map((c) => ({
      url: `${SITE_URL}/${c.slug}`,
      changeFrequency: "daily" as const,
      priority: 0.9,
    })),
    ...venues.map((v) => ({
      url: `${SITE_URL}${venuePath(v)}`,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];
}

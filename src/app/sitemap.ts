import type { MetadataRoute } from "next";
import { listCityCounts, listVenues } from "@/lib/db";
import { SITE_URL } from "@/lib/site";
import { venuePath } from "@/lib/slug";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [venues, cities] = await Promise.all([listVenues(""), listCityCounts()]);

  return [
    { url: `${SITE_URL}/`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/map`, changeFrequency: "daily", priority: 0.8 },
    ...cities.map((c) => ({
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

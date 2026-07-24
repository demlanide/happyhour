import { cityFullLabel } from "@/lib/cities";
import { cityIndexStatuses, listCityCounts } from "@/lib/db";
import { SITE_URL } from "@/lib/site";
import CityIndexClient from "./CityIndexClient";

export const dynamic = "force-dynamic";

export default async function SeoPage() {
  const [cities, statuses] = await Promise.all([listCityCounts(), cityIndexStatuses()]);
  return (
    <div>
      <h2 className="font-serif mt-6 text-xl font-bold">City pages · indexing</h2>
      <CityIndexClient
        rows={cities.map((c) => ({
          ...c,
          label: cityFullLabel(c.name),
          submitted: !!statuses[c.slug],
        }))}
        siteUrl={SITE_URL}
      />
    </div>
  );
}

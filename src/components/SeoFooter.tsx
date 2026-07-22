import Link from "next/link";
import { CITIES, cityOfAddress } from "@/lib/cities";
import { listVenues } from "@/lib/db";
import { venuePath } from "@/lib/slug";

/**
 * Server-rendered, crawlable content below the interactive app: intro copy,
 * city hub links and popular venue links. This is what search engines index —
 * the app itself renders client-side.
 */
export default async function SeoFooter() {
  let venues: Awaited<ReturnType<typeof listVenues>> = [];
  try {
    venues = await listVenues("");
  } catch {
    return null;
  }

  const counts = new Map<string, number>();
  for (const v of venues) {
    const city = cityOfAddress(v.address);
    if (city) counts.set(city.slug, (counts.get(city.slug) ?? 0) + 1);
  }
  const popular = [...venues]
    .sort((a, b) => b.likeCount - a.likeCount || (b.rating ?? 0) - (a.rating ?? 0))
    .slice(0, 12);

  return (
    <footer className="mx-auto max-w-5xl px-4 pb-36 pt-16 text-[14px] leading-6 text-ink-soft sm:px-6">
      <section className="max-w-3xl">
        <h2 className="font-serif text-xl font-bold text-ink">
          Every happy hour in Metro Vancouver, live on one map
        </h2>
        <p className="mt-3">
          HappyEverHour tracks {venues.length}+ bars and restaurants with happy hour specials
          across Vancouver, Burnaby, Richmond, Surrey, North Vancouver and the rest of the Lower
          Mainland. Open the map, and you&apos;ll see exactly which drink and food deals are live
          near you right now — $5 beers, half-price appetizers, oyster specials, late-night deals
          and more — with start and end times for every day of the week.
        </p>
        <p className="mt-3">
          Looking for a specific plan? Browse happy hours by city below, pick a date and time in
          the app to see what will be pouring when you&apos;re out, or add a spot the community is
          missing — every listing is checked and reportable by locals.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-lg font-bold text-ink">Happy hour by city</h2>
        <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3 lg:grid-cols-4">
          {CITIES.filter((c) => (counts.get(c.slug) ?? 0) > 0)
            .sort((a, b) => (counts.get(b.slug) ?? 0) - (counts.get(a.slug) ?? 0))
            .map((c) => (
              <li key={c.slug}>
                <Link href={`/${c.slug}`} className="text-ink underline-offset-2 hover:underline">
                  Happy hour in {c.name}
                </Link>{" "}
                <span className="text-ink-soft/70">({counts.get(c.slug)})</span>
              </li>
            ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-lg font-bold text-ink">Popular right now</h2>
        <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {popular.map((v) => (
            <li key={v.id}>
              <Link href={venuePath(v)} className="text-ink underline-offset-2 hover:underline">
                {v.name}
              </Link>{" "}
              <span className="text-ink-soft/70">
                — {cityOfAddress(v.address)?.name ?? "Vancouver"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-12 text-[12px] text-ink-soft/70">
        Deal details change often — always confirm times and prices with the venue.
        HappyEverHour is a community project: listings are added and kept honest by locals.
      </p>
    </footer>
  );
}

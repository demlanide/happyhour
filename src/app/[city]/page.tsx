import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CITIES, cityBySlug, cityOfAddress } from "@/lib/cities";
import { listVenues } from "@/lib/db";
import { formatDealDays, formatTimeRange } from "@/lib/schedule";
import { SITE_URL } from "@/lib/site";
import { venuePath } from "@/lib/slug";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ city: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  const city = cityBySlug(slug);
  if (!city) return {};
  return {
    title: `Happy Hour ${city.name} — Bars & Restaurants With Deals Today`,
    description: `Every happy hour in ${city.name}, BC with times and drink & food specials — $5 beers, cheap cocktails, half-price appetizers. See what's live near you right now.`,
    alternates: { canonical: `/${city.slug}` },
  };
}

export default async function CityPage({ params }: Props) {
  const { city: slug } = await params;
  const city = cityBySlug(slug);
  if (!city) notFound();

  const venues = (await listVenues("")).filter(
    (v) => cityOfAddress(v.address)?.slug === city.slug
  );
  if (venues.length === 0) notFound();
  venues.sort((a, b) => b.likeCount - a.likeCount || a.name.localeCompare(b.name));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `Happy hours in ${city.name}, BC`,
    url: `${SITE_URL}/${city.slug}`,
    numberOfItems: venues.length,
    itemListElement: venues.slice(0, 50).map((v, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: v.name,
      url: `${SITE_URL}${venuePath(v)}`,
    })),
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-36 pt-6 sm:px-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <nav className="text-[13px] text-ink-soft">
        <Link href="/" className="hover:underline">
          HappyEverHour
        </Link>{" "}
        / {city.name}
      </nav>
      <h1 className="font-serif mt-2 text-3xl font-bold">Happy hour in {city.name}</h1>
      <p className="mt-3 text-[15px] leading-7 text-ink-soft">
        {venues.length} bar{venues.length === 1 ? "" : "s"} and restaurant
        {venues.length === 1 ? "" : "s"} in {city.name} with happy hour specials — with exact
        times for every day of the week.{" "}
        <Link href="/" className="font-semibold text-accent hover:underline">
          Open the live map
        </Link>{" "}
        to see what&apos;s pouring near you right now.
      </p>

      <ul className="mt-6 space-y-3">
        {venues.map((v) => {
          const deal = v.deals[0];
          return (
            <li key={v.id}>
              <Link
                href={venuePath(v)}
                className="block rounded-[24px] bg-card p-4 shadow-[0_1px_3px_rgba(31,33,36,0.05)] transition hover:shadow-[0_6px_20px_rgba(31,33,36,0.08)]"
              >
                <span className="font-serif block text-lg font-bold text-ink">{v.name}</span>
                {deal && (
                  <span className="mt-1 block text-[14px] leading-6 text-ink-soft">
                    {deal.description}
                    <span className="text-ink-soft/70">
                      {" "}
                      · {formatTimeRange(deal)} · {formatDealDays(deal.days)}
                    </span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      <section className="mt-12 text-[14px] text-ink-soft">
        <h2 className="font-serif text-lg font-bold text-ink">Nearby cities</h2>
        <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3">
          {CITIES.filter((c) => c.slug !== city.slug).map((c) => (
            <li key={c.slug}>
              <Link href={`/${c.slug}`} className="text-ink underline-offset-2 hover:underline">
                Happy hour in {c.name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

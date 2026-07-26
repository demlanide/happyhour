import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cityBySlug, listCityCounts, listVenues } from "@/lib/db";
import {
  formatDealDays,
  formatTimeRange,
  vancouverNow,
  venueStatusAt,
} from "@/lib/schedule";
import { SITE_URL } from "@/lib/site";
import { venuePath } from "@/lib/slug";
import MapTeaser from "@/components/MapTeaser";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ city: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  const city = await cityBySlug(slug);
  if (!city) return {};
  return {
    title: `Happy Hour ${city.name} — Bars & Restaurants With Deals Today`,
    description: `Every happy hour in ${city.name}, BC with times and drink & food specials — $5 beers, cheap cocktails, half-price appetizers. See what's live near you right now.`,
    alternates: { canonical: `/${city.slug}` },
  };
}

export default async function CityPage({ params }: Props) {
  const { city: slug } = await params;
  const city = await cityBySlug(slug);
  if (!city) notFound();

  const venues = (await listVenues("")).filter((v) => v.city === city.name);
  if (venues.length === 0) notFound();
  venues.sort((a, b) => b.likeCount - a.likeCount || a.name.localeCompare(b.name));

  const now = vancouverNow();
  const liveCount = venues.filter((v) => venueStatusAt(v, now).kind === "live").length;
  // A few imported venues never got coordinates; they'd drag the map centre to (0,0).
  const mapped = venues.filter((v) => v.lat !== 0 || v.lng !== 0);
  const otherCities = (await listCityCounts()).filter((c) => c.slug !== city.slug).slice(0, 18);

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
        times for every day of the week.
      </p>

      <h2 className="font-serif mt-8 text-xl font-bold">
        All happy hour restaurants &amp; bars in {city.name}
      </h2>
      <ul className="mt-4 space-y-3">
        {venues.map((v, i) => {
          const deal = v.deals[0];
          return (
            <Fragment key={v.id}>
              <li>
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
              {/* The app CTA sits after a few real listings — visitors see the
                  content they searched for before being asked to jump apps. */}
              {i === 2 && (
                <li className="list-none pt-2">
                  <Link
                    href="/"
                    className="group block rounded-[28px] bg-accent p-5 text-white shadow-[0_8px_28px_rgba(74,125,251,0.4)] transition hover:opacity-95 sm:p-6"
                  >
                    <span className="block text-xl font-bold leading-snug sm:text-2xl">
                      {liveCount > 0
                        ? `🍸 ${liveCount} happy hour${liveCount === 1 ? " is" : "s are"} live in ${city.name} right now`
                        : `🍸 Find happy hours near you in ${city.name}`}
                    </span>
                    <span className="mt-1.5 block text-[15px] font-medium text-white/85">
                      Deals near you, sorted by distance, with live countdowns.
                    </span>
                    {mapped.length > 0 && (
                      <MapTeaser
                        lat={mapped.reduce((s, v2) => s + v2.lat, 0) / mapped.length}
                        lng={mapped.reduce((s, v2) => s + v2.lng, 0) / mapped.length}
                        zoom={12}
                        className="mt-4 h-36 sm:h-44"
                        pins={mapped.slice(0, 20).map((v2) => ({
                          lat: v2.lat,
                          lng: v2.lng,
                          live: venueStatusAt(v2, now).kind === "live",
                        }))}
                      />
                    )}
                    <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[14px] font-bold text-accent shadow-sm transition group-hover:shadow-md">
                      Open the live map
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </span>
                  </Link>
                </li>
              )}
            </Fragment>
          );
        })}
      </ul>

      {otherCities.length > 0 && (
        <section className="mt-12 text-[14px] text-ink-soft">
          <h2 className="font-serif text-lg font-bold text-ink">Nearby cities</h2>
          <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3">
            {otherCities.map((c) => (
              <li key={c.slug}>
                <Link href={`/${c.slug}`} className="text-ink underline-offset-2 hover:underline">
                  Happy hour in {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

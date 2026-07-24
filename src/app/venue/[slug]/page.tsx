import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getVenue, listVenues } from "@/lib/db";
import { distanceKm } from "@/lib/geo";
import {
  formatDealDays,
  formatTimeRange,
  liveWindowAt,
  vancouverNow,
} from "@/lib/schedule";
import { SITE_URL } from "@/lib/site";
import { idFromSlug, slugify, venuePath } from "@/lib/slug";
import DealReportButton from "@/components/DealReportButton";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const id = idFromSlug(slug);
  if (!id) return {};
  const venue = await getVenue(id, "");
  if (!venue) return {};
  const city = venue.city ?? "Vancouver";
  const deal = venue.deals[0];
  return {
    title: `${venue.name} Happy Hour — Times & Deals (${city})`,
    description: deal
      ? `Happy hour at ${venue.name} in ${city}: ${deal.description.slice(0, 110)} — ${formatTimeRange(deal)}, ${formatDealDays(deal.days)}. See it live on the map.`
      : `Happy hour times and specials at ${venue.name} in ${city}, BC.`,
    alternates: { canonical: venuePath(venue) },
  };
}

export default async function VenuePage({ params }: Props) {
  const { slug } = await params;
  const id = idFromSlug(slug);
  if (!id) notFound();
  const venue = await getVenue(id, "");
  if (!venue) notFound();
  const canonical = venuePath(venue);
  if (`/venue/${slug}` !== canonical) redirect(canonical);

  const city = venue.city;
  const nearby = (await listVenues(""))
    .filter((v) => v.id !== venue.id)
    .map((v) => ({ v, d: distanceKm(venue.lat, venue.lng, v.lat, v.lng) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 5);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BarOrPub",
    name: venue.name,
    url: `${SITE_URL}${canonical}`,
    address: {
      "@type": "PostalAddress",
      streetAddress: venue.address,
      addressLocality: city ?? "Vancouver",
      addressRegion: "BC",
      addressCountry: "CA",
    },
    geo: { "@type": "GeoCoordinates", latitude: venue.lat, longitude: venue.lng },
    priceRange: "$".repeat(venue.priceLevel),
    ...(venue.menuUrl && { hasMenu: venue.menuUrl }),
    ...(venue.websiteUrl && { sameAs: venue.websiteUrl }),
    makesOffer: venue.deals.map((d) => ({
      "@type": "Offer",
      name: d.description,
      description: `${formatTimeRange(d)} · ${formatDealDays(d.days)}`,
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
        /{" "}
        {city ? (
          <Link href={`/${slugify(city)}`} className="hover:underline">
            {city}
          </Link>
        ) : (
          "Vancouver"
        )}{" "}
        / {venue.name}
      </nav>

      <h1 className="font-serif mt-2 text-3xl font-bold">{venue.name} happy hour</h1>
      <p className="mt-2 text-[15px] text-ink-soft">
        {venue.rating != null && <>★ {venue.rating.toFixed(1)} · </>}
        {"$".repeat(venue.priceLevel)} · {venue.address}
      </p>

      <section className="mt-6">
        <h2 className="font-serif text-lg font-bold">Deals & times</h2>
        <ul className="mt-3 space-y-3">
          {venue.deals.map((deal) => {
            const live = liveWindowAt(deal, vancouverNow());
            return (
              <li key={deal.id} className="rounded-[24px] bg-card p-4 shadow-[0_1px_3px_rgba(31,33,36,0.05)]">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[15px] font-medium text-ink">{deal.description}</p>
                  {live && (
                    <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-live-soft px-2.5 py-1 text-[11px] font-bold text-live">
                      <span className="h-1.5 w-1.5 rounded-full bg-live" aria-hidden />
                      Live now
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[13px] text-ink-soft">
                  {formatTimeRange(deal)} · {formatDealDays(deal.days)}
                </p>
                <DealReportButton venueId={venue.id} dealId={deal.id} />
              </li>
            );
          })}
        </ul>
      </section>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/"
          className="rounded-full bg-accent px-5 py-3 text-[14px] font-bold text-white shadow-[0_4px_14px_rgba(74,125,251,0.35)] transition hover:opacity-90"
        >
          See what&apos;s live near you →
        </Link>
        {(venue.menuUrl ?? venue.websiteUrl) && (
          <a
            href={venue.menuUrl ?? venue.websiteUrl ?? undefined}
            target="_blank"
            rel="noreferrer"
            className="rounded-full bg-card px-5 py-3 text-[14px] font-semibold text-ink shadow-[0_1px_3px_rgba(31,33,36,0.06)] transition hover:shadow-md"
          >
            {venue.menuUrl ? "View menu" : "Website"}
          </a>
        )}
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${venue.lat},${venue.lng}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-full bg-card px-5 py-3 text-[14px] font-semibold text-ink shadow-[0_1px_3px_rgba(31,33,36,0.06)] transition hover:shadow-md"
        >
          Directions
        </a>
      </div>

      <section className="mt-12 text-[14px] text-ink-soft">
        <h2 className="font-serif text-lg font-bold text-ink">Happy hours nearby</h2>
        <ul className="mt-3 space-y-1.5">
          {nearby.map(({ v, d }) => (
            <li key={v.id}>
              <Link href={venuePath(v)} className="text-ink underline-offset-2 hover:underline">
                {v.name}
              </Link>{" "}
              <span className="text-ink-soft/70">
                — {d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`} away
              </span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-10 text-[12px] text-ink-soft/70">
        Deal details change often — always confirm times and prices with the venue.
      </p>
    </div>
  );
}

import Link from "next/link";
import { listDealReports, listVenueReports, type DealReport } from "@/lib/db";
import { slugify } from "@/lib/slug";
import { fmtWhen, shortActor } from "../format";
import ModerationActions from "./ModerationActions";
import VenueReportActions from "./VenueReportActions";

export const dynamic = "force-dynamic";

function venueHref(r: DealReport): string {
  return `/venue/${slugify(r.venueName)}-${r.venueId}`;
}

export default async function ModerationPage() {
  const [{ open, resolved }, venueReports] = await Promise.all([
    listDealReports(),
    listVenueReports(),
  ]);

  return (
    <div className="mt-6 space-y-8">
      {venueReports.length > 0 && (
        <section>
          <h2 className="font-serif text-lg font-bold">
            Reported listings <span className="text-ink-soft">· {venueReports.length}</span>
          </h2>
          <p className="mt-1 text-[13px] text-ink-soft">
            Flagged with “Something off about this listing?”. A venue is auto-hidden from the app
            after 3 reports.
          </p>
          <ul className="mt-3 space-y-3">
            {venueReports.map((v) => (
              <li
                key={v.venueId}
                className="rounded-[20px] bg-card p-4 shadow-[0_1px_3px_rgba(31,33,36,0.05)] sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/venue/${slugify(v.venueName)}-${v.venueId}`}
                      className="font-serif text-[17px] font-bold text-ink hover:underline"
                    >
                      {v.venueName}
                    </Link>
                    {v.hidden && (
                      <span className="ml-2 rounded-full bg-ending/10 px-2.5 py-1 text-[11px] font-bold text-ending">
                        hidden from app
                      </span>
                    )}
                    <p className="mt-0.5 text-[13px] text-ink-soft">{v.address}</p>
                    <ul className="mt-2 space-y-1">
                      {v.reports.map((r, i) => (
                        <li key={i} className="text-[12px] text-ink-soft">
                          <span className="rounded-full bg-ending/10 px-2 py-0.5 font-bold text-ending">
                            {r.reason || "no reason given"}
                          </span>{" "}
                          {fmtWhen(r.at)} · {shortActor(r.actor)}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <VenueReportActions venueId={v.venueId} venueName={v.venueName} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="font-serif text-lg font-bold">
          Open reports {open.length > 0 && <span className="text-ink-soft">· {open.length}</span>}
        </h2>
        {open.length === 0 ? (
          <p className="mt-3 rounded-[20px] bg-card p-5 text-[14px] text-ink-soft shadow-[0_1px_3px_rgba(31,33,36,0.05)]">
            All clear — nothing waiting for review. 🎉
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {open.map((r) => (
              <li
                key={r.id}
                className="rounded-[20px] bg-card p-4 shadow-[0_1px_3px_rgba(31,33,36,0.05)] sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={venueHref(r)}
                      className="font-serif text-[17px] font-bold text-ink hover:underline"
                    >
                      {r.venueName}
                    </Link>
                    <p className="mt-1 rounded-xl bg-cream px-3 py-2 text-[14px] text-ink">
                      “{r.dealDescription}”
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-ink-soft">
                      <span className="rounded-full bg-ending/10 px-2.5 py-1 font-bold text-ending">
                        {r.reason}
                      </span>
                      {r.comment && <span className="italic">“{r.comment}”</span>}
                    </p>
                    <p className="mt-1.5 text-[12px] text-ink-soft/80">
                      {fmtWhen(r.createdAt)} · {shortActor(r.actor)}
                    </p>
                  </div>
                  <ModerationActions id={r.id} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {resolved.length > 0 && (
        <section>
          <h2 className="font-serif text-lg font-bold text-ink-soft">Recently resolved</h2>
          <ul className="mt-3 space-y-2">
            {resolved.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-card/70 px-4 py-3 text-[13px] text-ink-soft"
              >
                <span className="min-w-0 truncate">
                  <span className="font-semibold text-ink">{r.venueName}</span> — “
                  {r.dealDescription}”
                </span>
                <span className="shrink-0">
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      r.resolution === "deal-removed"
                        ? "bg-ending/10 text-ending"
                        : "bg-black/[0.05] text-ink-soft"
                    }`}
                  >
                    {r.resolution === "deal-removed" ? "deal removed" : "dismissed"}
                  </span>{" "}
                  · {r.resolvedAt ? fmtWhen(r.resolvedAt) : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

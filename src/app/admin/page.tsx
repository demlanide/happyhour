import Link from "next/link";
import {
  countEvents,
  countOpenDealReports,
  countSessions,
  listSessions,
  topClicks,
  topPaths,
  type CountedRow,
} from "@/lib/db";
import { SITE_URL } from "@/lib/site";
import { deviceOf, fmtDuration, fmtWhen } from "./format";

export const dynamic = "force-dynamic";

const DAY = 24 * 3600000;

export default async function AdminOverview() {
  const now = Date.now();
  const day = new Date(now - DAY);
  const week = new Date(now - 7 * DAY);

  const [views24, views7, sessions24, sessions, pages, clicks, openReports] = await Promise.all([
    countEvents(day, "view"),
    countEvents(week, "view"),
    countSessions(day),
    listSessions(week, 100),
    topPaths(week, 10),
    topClicks(week, 15),
    countOpenDealReports(),
  ]);

  const avgSec =
    sessions.length > 0
      ? Math.round(sessions.reduce((s, x) => s + x.durationSec, 0) / sessions.length)
      : 0;
  // How well SEO landings funnel into the interactive app, and repeat visits.
  const seoSessions = sessions.filter((s) => s.fromSeo);
  const seoToApp = seoSessions.filter((s) => s.enteredApp).length;
  const seoRate = seoSessions.length > 0 ? Math.round((seoToApp / seoSessions.length) * 100) : 0;
  const returning = sessions.filter((s) => s.returning).length;
  const returningRate =
    sessions.length > 0 ? Math.round((returning / sessions.length) * 100) : 0;

  return (
    <div className="mt-6 space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Page views · 24h" value={String(views24)} sub={`${views7} in 7 days`} />
        <StatCard
          label="Sessions · 24h"
          value={String(sessions24)}
          sub={`${sessions.length} in 7 days`}
        />
        <StatCard label="Avg session · 7d" value={fmtDuration(avgSec)} sub="first to last event" />
        <StatCard
          label="SEO → app · 7d"
          value={seoSessions.length > 0 ? `${seoRate}%` : "—"}
          sub={`${seoToApp} of ${seoSessions.length} SEO landings`}
        />
        <StatCard
          label="Returning · 7d"
          value={sessions.length > 0 ? `${returningRate}%` : "—"}
          sub={`${returning} of ${sessions.length} sessions`}
        />
        <Link href="/admin/moderation" className="block">
          <StatCard
            label="Open reports"
            value={String(openReports)}
            sub="go to moderation →"
            highlight={openReports > 0}
          />
        </Link>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <RankedList title="Top pages · 7d" rows={pages} empty="No page views yet" />
        <RankedList title="Top clicks · 7d" rows={clicks} empty="No clicks yet" />
      </div>

      <section>
        <h2 className="font-serif text-lg font-bold">Sessions · last 7 days</h2>
        <div className="mt-3 overflow-x-auto rounded-[20px] bg-card shadow-[0_1px_3px_rgba(31,33,36,0.05)]">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-line text-[12px] uppercase tracking-wide text-ink-soft">
                <th className="px-4 py-3 font-semibold">Started</th>
                <th className="px-4 py-3 font-semibold">Duration</th>
                <th className="px-4 py-3 font-semibold">Views</th>
                <th className="px-4 py-3 font-semibold">Clicks</th>
                <th className="px-4 py-3 font-semibold">Location</th>
                <th className="px-4 py-3 font-semibold">Visitor</th>
                <th className="px-4 py-3 font-semibold">Entry page</th>
                <th className="px-4 py-3 font-semibold">Went to app</th>
                <th className="px-4 py-3 font-semibold">Device</th>
              </tr>
            </thead>
            <tbody>
              {sessions.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-ink-soft">
                    No visits recorded yet — open the site in another tab and refresh.
                  </td>
                </tr>
              )}
              {sessions.map((s) => (
                <tr key={s.sid} className="border-b border-line/60 last:border-0 hover:bg-cream/60">
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/session/${s.sid}`} className="font-medium text-accent hover:underline">
                      {fmtWhen(s.startedAt)}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">{fmtDuration(s.durationSec)}</td>
                  <td className="px-4 py-2.5">{s.views}</td>
                  <td className="px-4 py-2.5">{s.clicks}</td>
                  <td className="px-4 py-2.5">
                    {s.geo ? `📍 ${s.geo}` : <span className="text-ink-soft/50">—</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    {s.returning ? (
                      <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[12px] font-bold text-accent">
                        returning
                      </span>
                    ) : (
                      <span className="text-[12px] text-ink-soft">new</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <a
                      href={`${SITE_URL}${s.entryPath}`}
                      target="_blank"
                      rel="noreferrer"
                      title={`${SITE_URL}${s.entryPath}`}
                      className="block max-w-[220px] truncate text-ink-soft underline-offset-2 transition hover:text-accent hover:underline"
                    >
                      {s.entryPath}
                    </a>
                  </td>
                  <td className="px-4 py-2.5">
                    {!s.fromSeo ? (
                      <span className="text-[12px] text-ink-soft/60">started in app</span>
                    ) : s.enteredApp ? (
                      <span className="rounded-full bg-live-soft px-2 py-0.5 text-[12px] font-bold text-live">
                        ✓ yes
                      </span>
                    ) : (
                      <span className="text-[12px] font-semibold text-ending">no</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">{deviceOf(s.ua)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[12px] text-ink-soft">
          Times in Vancouver time. Click the start time for the full click path, or an entry page to
          open it. “Went to app” tracks whether an SEO landing (city / venue page) made it into the
          map or list.
        </p>
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-[20px] p-4 shadow-[0_1px_3px_rgba(31,33,36,0.05)] ${
        highlight ? "bg-ending text-white" : "bg-card"
      }`}
    >
      <p className={`text-[12px] font-semibold ${highlight ? "text-white/80" : "text-ink-soft"}`}>
        {label}
      </p>
      <p className="font-serif mt-1 text-2xl font-bold">{value}</p>
      <p className={`mt-0.5 text-[12px] ${highlight ? "text-white/80" : "text-ink-soft"}`}>{sub}</p>
    </div>
  );
}

function RankedList({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: CountedRow[];
  empty: string;
}) {
  const max = rows[0]?.count ?? 1;
  return (
    <section>
      <h2 className="font-serif text-lg font-bold">{title}</h2>
      <div className="mt-3 space-y-1.5 rounded-[20px] bg-card p-4 shadow-[0_1px_3px_rgba(31,33,36,0.05)]">
        {rows.length === 0 && <p className="text-[13px] text-ink-soft">{empty}</p>}
        {rows.map((r) => (
          <div key={r.key} className="relative overflow-hidden rounded-lg">
            <div
              className="absolute inset-y-0 left-0 bg-accent/10"
              style={{ width: `${Math.max(4, (r.count / max) * 100)}%` }}
              aria-hidden
            />
            <div className="relative flex items-center justify-between gap-3 px-2.5 py-1.5 text-[13px]">
              <span className="truncate">{r.key}</span>
              <span className="shrink-0 font-bold">{r.count}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

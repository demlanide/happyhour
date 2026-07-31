import { RATE_LIMIT } from "@/lib/bot-defence";
import { listBlockedIps, topIps } from "@/lib/db";
import { deviceOf, fmtWhen } from "../format";
import BlockButton from "./BlockButton";

export const dynamic = "force-dynamic";

const DAY = 24 * 3600000;

/** Rough scraper tell: many views spread over few sessions, or a non-browser agent. */
function looksAutomated(s: { views: number; sessions: number; ua: string }): boolean {
  if (/bot|crawl|spider|scrapy|python|curl|wget|http-client|headless/i.test(s.ua)) return true;
  return s.views >= 40 && s.views / Math.max(s.sessions, 1) >= 15;
}

export default async function TrafficPage() {
  const [ips, blocked] = await Promise.all([topIps(new Date(Date.now() - DAY), 30), listBlockedIps()]);

  return (
    <div className="mt-6 space-y-8">
      <section className="rounded-[20px] bg-card p-4 shadow-[0_1px_3px_rgba(31,33,36,0.05)]">
        <h2 className="font-serif text-[15px] font-bold">Automatic defences · always on</h2>
        <ul className="mt-2 space-y-1 text-[13px] text-ink-soft">
          <li>
            · Scraper toolkits and SEO harvesters (Ahrefs, Semrush, Bytespider, python-requests,
            curl…) get a flat <b className="text-ink">403</b>.
          </li>
          <li>
            · Any IP over <b className="text-ink">{RATE_LIMIT.maxHits} requests/minute</b> gets a{" "}
            <b className="text-ink">429</b>; after {RATE_LIMIT.strikes} strikes it is auto-blocked
            for 24h.
          </li>
          <li>
            · Googlebot, Bingbot and link-preview bots are never throttled — organic traffic comes
            first.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="font-serif text-xl font-bold">Traffic by IP · last 24h</h2>
        <p className="mt-1 text-[13px] text-ink-soft">
          Blocking an IP returns 403 for every page and API route (takes effect within a minute)
          and deletes its events from analytics. Suspected bots are flagged.
        </p>
        <div className="mt-3 overflow-x-auto rounded-[20px] bg-card shadow-[0_1px_3px_rgba(31,33,36,0.05)]">
          <table className="w-full min-w-[760px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-line text-[12px] uppercase tracking-wide text-ink-soft">
                <th className="px-4 py-3 font-semibold">IP</th>
                <th className="px-4 py-3 font-semibold">Location</th>
                <th className="px-4 py-3 font-semibold">Views</th>
                <th className="px-4 py-3 font-semibold">Sessions</th>
                <th className="px-4 py-3 font-semibold">Last seen</th>
                <th className="px-4 py-3 font-semibold">Device / agent</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {ips.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-ink-soft">
                    No IP-tagged traffic yet (events recorded before this feature have no IP).
                  </td>
                </tr>
              )}
              {ips.map((s) => {
                const bot = looksAutomated(s);
                return (
                  <tr
                    key={s.ip}
                    className={`border-b border-line/60 last:border-0 ${bot ? "bg-ending/[0.04]" : ""}`}
                  >
                    <td className="px-4 py-2.5 font-mono text-[12px]">
                      {s.ip}
                      {bot && (
                        <span className="ml-2 rounded-full bg-ending/10 px-2 py-0.5 text-[10px] font-bold text-ending">
                          likely bot
                        </span>
                      )}
                      {s.blocked && (
                        <span className="ml-2 rounded-full bg-ink/[0.06] px-2 py-0.5 text-[10px] font-bold text-ink-soft">
                          blocked
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">{s.geo ? `📍 ${s.geo}` : "—"}</td>
                    <td className="px-4 py-2.5 font-semibold">{s.views}</td>
                    <td className="px-4 py-2.5">{s.sessions}</td>
                    <td className="px-4 py-2.5 text-ink-soft">{fmtWhen(s.lastAt)}</td>
                    <td className="max-w-[220px] truncate px-4 py-2.5 text-ink-soft" title={s.ua}>
                      {deviceOf(s.ua)} · {s.ua.slice(0, 40)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <BlockButton ip={s.ip} blocked={s.blocked} note={s.geo ?? ""} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="font-serif text-lg font-bold">
          Blocked {blocked.length > 0 && <span className="text-ink-soft">· {blocked.length}</span>}
        </h2>
        {blocked.length === 0 ? (
          <p className="mt-3 rounded-[20px] bg-card p-5 text-[14px] text-ink-soft shadow-[0_1px_3px_rgba(31,33,36,0.05)]">
            Nothing blocked.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {blocked.map((b) => (
              <li
                key={b.ip}
                className="flex items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 shadow-[0_1px_3px_rgba(31,33,36,0.05)]"
              >
                <span className="min-w-0">
                  <span className="font-mono text-[13px]">{b.ip}</span>
                  {b.auto && (
                    <span className="ml-2 rounded-full bg-ending/10 px-2 py-0.5 text-[10px] font-bold text-ending">
                      auto
                    </span>
                  )}
                  <span className="ml-2 text-[12px] text-ink-soft">
                    {b.note && `${b.note} · `}
                    blocked {fmtWhen(b.at)}
                    {b.until && ` · expires ${fmtWhen(b.until)}`}
                  </span>
                </span>
                <BlockButton ip={b.ip} blocked />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

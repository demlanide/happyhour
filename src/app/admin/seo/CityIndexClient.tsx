"use client";

import { useState } from "react";

type Row = { slug: string; name: string; label: string; count: number; submitted: boolean };

export default function CityIndexClient({ rows, siteUrl }: { rows: Row[]; siteUrl: string }) {
  const [state, setState] = useState<Record<string, boolean>>(
    Object.fromEntries(rows.map((r) => [r.slug, r.submitted]))
  );

  const toggle = (r: Row) => {
    const next = !state[r.slug];
    setState((prev) => ({ ...prev, [r.slug]: next }));
    void fetch("/api/admin/city-index", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: r.slug, name: r.name, submitted: next }),
    }).catch(() => setState((prev) => ({ ...prev, [r.slug]: !next })));
  };

  const done = rows.filter((r) => state[r.slug]).length;

  return (
    <div className="mt-4">
      <p className="text-[13px] text-ink-soft">
        {done} of {rows.length} city pages marked as submitted. Paste a URL into Search Console&apos;s
        URL Inspection → Request indexing, then tick it here.
      </p>
      <div className="mt-3 overflow-hidden rounded-[20px] bg-card shadow-[0_1px_3px_rgba(31,33,36,0.05)]">
        <table className="w-full text-left text-[14px]">
          <thead>
            <tr className="border-b border-line text-[12px] uppercase tracking-wide text-ink-soft">
              <th className="px-4 py-3 font-semibold">Submitted</th>
              <th className="px-4 py-3 font-semibold">City</th>
              <th className="px-4 py-3 font-semibold">Venues</th>
              <th className="px-4 py-3 font-semibold">Page</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.slug}
                className="cursor-pointer border-b border-line/60 last:border-0 hover:bg-cream/60"
                onClick={() => toggle(r)}
              >
                <td className="px-4 py-2.5">
                  <input
                    type="checkbox"
                    checked={!!state[r.slug]}
                    onChange={() => toggle(r)}
                    onClick={(e) => e.stopPropagation()}
                    className="h-4 w-4 accent-accent"
                  />
                </td>
                <td className="px-4 py-2.5 font-semibold">{r.label}</td>
                <td className="px-4 py-2.5 text-ink-soft">{r.count}</td>
                <td className="px-4 py-2.5">
                  <a
                    href={`${siteUrl}/${r.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="text-accent underline-offset-2 hover:underline"
                  >
                    /{r.slug}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12px] text-ink-soft/80">
        Sitemap (submit once in Search Console → Sitemaps): {siteUrl}/sitemap.xml — new city pages
        get picked up from it automatically; manual requests just speed things up.
      </p>
    </div>
  );
}

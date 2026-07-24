"use client";

import { useState } from "react";
import type {
  Candidate,
  CityOption,
  ExtractOutcome,
  Extraction,
  ImportOutcome,
} from "@/lib/discovery";
import { formatDealDays, formatTimeRange } from "@/lib/schedule";

type RowState =
  | { status: "extracting" }
  | { status: "offers"; ex: Extraction }
  | { status: "no-offers"; reason: string }
  | { status: "importing" }
  | { status: "imported"; deals: number; via: "ai" | "regex" }
  | { status: "failed"; reason: string };

type Phase = "review" | "extracting" | "extracted" | "importing" | "done";

const MATCH_LABEL: Record<string, string> = {
  "place-id": "same Google place",
  address: "same address",
  "name+distance": "name + nearby",
};

const REASON_LABEL: Record<string, string> = {
  duplicate: "already in the DB",
  "no-website": "venue has no website",
  "site-unreachable": "website unreachable",
  "no-schedule": "no happy-hour info found on the site",
  "no-days": "found times but not the days — needs a manual look",
};

export default function DiscoverClient() {
  const [city, setCity] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<CityOption[] | null>(null);
  const [picked, setPicked] = useState<CityOption | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [phase, setPhase] = useState<Phase>("review");

  const reset = () => {
    setError(null);
    setOptions(null);
    setPicked(null);
    setCandidates(null);
    setRows({});
    setRemoved(new Set());
    setPhase("review");
  };

  /** Step 2: search venues in the picked city. */
  const pickCity = async (o: CityOption) => {
    setPicked(o);
    setOptions(null);
    setSearching(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ option: o }),
      });
      const data = (await res.json()) as { candidates?: Candidate[]; error?: string };
      if (!res.ok || !data.candidates) throw new Error(data.error ?? "Search failed");
      setCandidates(data.candidates);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setSearching(false);
    }
  };

  /** Step 1: resolve the typed name — several same-named cities may match. */
  const search = async () => {
    setSearching(true);
    reset();
    try {
      const res = await fetch("/api/admin/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city }),
      });
      const data = (await res.json()) as { options?: CityOption[]; error?: string };
      if (!res.ok || !data.options) throw new Error(data.error ?? "Search failed");
      if (data.options.length === 1) {
        await pickCity(data.options[0]);
      } else {
        setOptions(data.options);
        setSearching(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
      setSearching(false);
    }
  };

  const fresh = (candidates ?? []).filter((c) => !c.existing && !c.dismissed);
  const dupes = (candidates ?? []).filter((c) => c.existing);
  const dismissedList = (candidates ?? []).filter((c) => c.dismissed);
  const kept = fresh.filter((c) => !removed.has(c.placeId));
  const importable = kept.filter((c) => rows[c.placeId]?.status === "offers");

  /** Remove/Restore also persists, so rejected candidates stay out of future searches. */
  const setDismissed = (c: Candidate, dismiss: boolean, reason: "manual" | "no-offers") => {
    void fetch("/api/admin/discover/dismiss", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ placeId: c.placeId, name: c.name, dismiss, reason }),
    }).catch(() => {});
  };

  const restoreDismissed = (c: Candidate) => {
    setDismissed(c, false, "manual");
    setCandidates((prev) =>
      (prev ?? []).map((x) => (x.placeId === c.placeId ? { ...x, dismissed: false } : x))
    );
  };

  // Candidates whose extraction found nothing usable — the "remove all" target.
  const noOffers = kept.filter((c) => {
    const s = rows[c.placeId]?.status;
    return s === "no-offers" || s === "failed";
  });

  const removeAllNoOffers = () => {
    setRemoved((prev) => {
      const next = new Set(prev);
      for (const c of noOffers) {
        next.add(c.placeId);
        setDismissed(c, true, "no-offers");
      }
      return next;
    });
  };

  const runExtract = async () => {
    setPhase("extracting");
    for (const c of kept) {
      setRows((prev) => ({ ...prev, [c.placeId]: { status: "extracting" } }));
      try {
        const res = await fetch("/api/admin/discover/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ candidate: c }),
        });
        const out = (await res.json()) as ExtractOutcome & { error?: string };
        if (!res.ok) throw new Error(out.error ?? "failed");
        setRows((prev) => ({
          ...prev,
          [c.placeId]: out.ok
            ? { status: "offers", ex: { deals: out.deals, menuUrl: out.menuUrl, source: out.source, via: out.via } }
            : { status: "no-offers", reason: REASON_LABEL[out.reason] ?? out.reason },
        }));
        // A confirmed "no happy hour on their site" shouldn't resurface next search.
        if (!out.ok && out.reason === "no-schedule") setDismissed(c, true, "no-offers");
      } catch (e) {
        setRows((prev) => ({
          ...prev,
          [c.placeId]: { status: "failed", reason: e instanceof Error ? e.message : "failed" },
        }));
      }
    }
    setPhase("extracted");
  };

  const runImport = async () => {
    setPhase("importing");
    for (const c of kept) {
      const row = rows[c.placeId];
      if (row?.status !== "offers") continue;
      setRows((prev) => ({ ...prev, [c.placeId]: { status: "importing" } }));
      try {
        const res = await fetch("/api/admin/discover/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ candidate: c, extraction: row.ex }),
        });
        const out = (await res.json()) as ImportOutcome & { error?: string };
        if (!res.ok) throw new Error(out.error ?? "failed");
        setRows((prev) => ({
          ...prev,
          [c.placeId]: out.imported
            ? { status: "imported", deals: out.deals, via: out.via }
            : { status: "failed", reason: REASON_LABEL[out.reason] ?? out.reason },
        }));
      } catch (e) {
        setRows((prev) => ({
          ...prev,
          [c.placeId]: { status: "failed", reason: e instanceof Error ? e.message : "failed" },
        }));
      }
    }
    setPhase("done");
  };

  const importedCount = Object.values(rows).filter((r) => r.status === "imported").length;
  const extractProgress = Object.values(rows).filter(
    (r) => r.status !== "extracting" && r.status !== "importing"
  ).length;

  const actionButton = () => {
    if (kept.length === 0 || phase === "done") return null;
    if (phase === "review") {
      return (
        <button
          onClick={() => void runExtract()}
          className="rounded-full bg-accent px-5 py-2.5 text-[14px] font-bold text-white transition hover:opacity-90"
        >
          Find offers ({kept.length})
        </button>
      );
    }
    if (phase === "extracting") {
      return (
        <button disabled className="rounded-full bg-accent px-5 py-2.5 text-[14px] font-bold text-white opacity-60">
          Reading venue sites… {extractProgress}/{kept.length}
        </button>
      );
    }
    if (phase === "extracted") {
      return (
        <button
          onClick={() => void runImport()}
          disabled={importable.length === 0}
          className="rounded-full bg-accent px-5 py-2.5 text-[14px] font-bold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          Import {importable.length} venue{importable.length === 1 ? "" : "s"}
        </button>
      );
    }
    return (
      <button disabled className="rounded-full bg-accent px-5 py-2.5 text-[14px] font-bold text-white opacity-60">
        Importing…
      </button>
    );
  };

  return (
    <div className="mt-6 space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!searching && city.trim().length >= 2) void search();
        }}
        className="flex gap-2"
      >
        <input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="City — e.g. Victoria, BC or Abbotsford"
          className="w-full max-w-md rounded-2xl bg-card px-4 py-3 text-[15px] shadow-[0_1px_3px_rgba(31,33,36,0.06)] outline-none ring-1 ring-black/[0.05] placeholder:text-ink-soft/60 focus:ring-accent"
        />
        <button
          type="submit"
          disabled={searching || city.trim().length < 2}
          className="rounded-2xl bg-accent px-6 py-3 text-[14px] font-bold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          {searching ? "Searching…" : "Search"}
        </button>
      </form>
      <p className="text-[13px] text-ink-soft">
        1 · Pick the exact city (same names exist in different regions) &nbsp; 2 · “Find offers”
        reads each venue&apos;s own site and shows the extracted deals &nbsp; 3 · Remove what you
        don&apos;t want and import the rest.
      </p>

      {error && (
        <p className="rounded-2xl bg-ending/10 px-4 py-3 text-[14px] font-medium text-ending">
          {error}
        </p>
      )}

      {options && (
        <section>
          <h2 className="font-serif text-lg font-bold">
            Several cities match “{city.trim()}” — which one?
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {options.map((o) => (
              <button
                key={o.label}
                onClick={() => void pickCity(o)}
                className="rounded-2xl bg-card px-4 py-3 text-left text-[14px] shadow-[0_1px_3px_rgba(31,33,36,0.06)] ring-1 ring-black/[0.05] transition hover:shadow-md"
              >
                <span className="font-bold">{o.name}</span>{" "}
                <span className="text-ink-soft">
                  {o.label.startsWith(`${o.name},`) ? o.label.slice(o.name.length + 1).trim() : o.label}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {picked && (
        <p className="text-[13px] font-semibold text-ink-soft">
          City: <span className="text-ink">{picked.label}</span>
        </p>
      )}

      {candidates && (
        <>
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif text-lg font-bold">
                New candidates · {kept.length}
                {removed.size > 0 && (
                  <span className="ml-2 text-[13px] font-medium text-ink-soft">
                    ({removed.size} removed)
                  </span>
                )}
              </h2>
              <div className="flex items-center gap-2">
                {(phase === "extracted" || phase === "extracting") && noOffers.length > 0 && (
                  <button
                    onClick={removeAllNoOffers}
                    className="rounded-full bg-cream px-4 py-2.5 text-[13px] font-semibold text-ink ring-1 ring-black/[0.06] transition hover:bg-white"
                  >
                    Remove {noOffers.length} without happy hour
                  </button>
                )}
                {actionButton()}
              </div>
            </div>
            {fresh.length === 0 && (
              <p className="mt-3 rounded-2xl bg-card p-5 text-[14px] text-ink-soft">
                Nothing new — every result is already in the DB.
              </p>
            )}
            <ul className="mt-3 space-y-2">
              {fresh.map((c) => {
                const isRemoved = removed.has(c.placeId);
                const row = rows[c.placeId];
                return (
                  <li
                    key={c.placeId}
                    className={`flex items-start justify-between gap-3 rounded-2xl bg-card px-4 py-3 shadow-[0_1px_3px_rgba(31,33,36,0.05)] ${
                      isRemoved ? "opacity-40" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-bold">{c.name}</p>
                      <p className="truncate text-[13px] text-ink-soft">{c.address}</p>
                      {c.website ? (
                        <a
                          href={c.website}
                          target="_blank"
                          rel="noreferrer"
                          className="truncate text-[13px] text-accent underline-offset-2 hover:underline"
                        >
                          {c.website.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)}
                        </a>
                      ) : (
                        <p className="text-[13px] italic text-ink-soft/70">no website</p>
                      )}

                      {row?.status === "extracting" && (
                        <p className="mt-1 text-[13px] font-semibold text-ink-soft">
                          reading the venue site…
                        </p>
                      )}
                      {row?.status === "offers" && (
                        <div className="mt-2 space-y-1.5">
                          {row.ex.deals.map((d, i) => (
                            <p key={i} className="rounded-xl bg-live-soft px-3 py-2 text-[13px] leading-5">
                              <span className="font-semibold text-ink">{d.description}</span>
                              <span className="text-ink-soft">
                                {" "}
                                · {formatTimeRange(d)} · {formatDealDays(d.days)}
                              </span>
                            </p>
                          ))}
                          <p className="text-[12px] text-ink-soft/80">
                            {row.ex.via === "ai" ? "offers read by AI" : "times parsed (regex)"} ·{" "}
                            <a href={row.ex.source} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                              source page
                            </a>
                          </p>
                        </div>
                      )}
                      {row?.status === "no-offers" && (
                        <p className="mt-1 text-[13px] font-semibold text-ending">✗ {row.reason}</p>
                      )}
                      {row?.status === "importing" && (
                        <p className="mt-1 text-[13px] font-semibold text-ink-soft">importing…</p>
                      )}
                      {row?.status === "imported" && (
                        <p className="mt-1 text-[13px] font-bold text-live">
                          ✓ imported · {row.deals} deal{row.deals === 1 ? "" : "s"}
                        </p>
                      )}
                      {row?.status === "failed" && (
                        <p className="mt-1 text-[13px] font-semibold text-ending">✗ {row.reason}</p>
                      )}
                    </div>
                    {(phase === "review" || phase === "extracting" || phase === "extracted") && (
                      <button
                        onClick={() => {
                          setDismissed(c, !isRemoved, "manual");
                          setRemoved((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.placeId)) next.delete(c.placeId);
                            else next.add(c.placeId);
                            return next;
                          });
                        }}
                        className="shrink-0 rounded-full bg-cream px-3 py-1.5 text-[12px] font-semibold text-ink ring-1 ring-black/[0.06] transition hover:bg-white"
                      >
                        {isRemoved ? "Restore" : "Remove"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {phase === "done" && (
              <p className="mt-4 rounded-2xl bg-live-soft px-4 py-3 text-[14px] font-semibold text-live">
                Done — {importedCount} venue{importedCount === 1 ? "" : "s"} imported with their
                happy-hour offers.
              </p>
            )}
          </section>

          {dismissedList.length > 0 && (
            <section>
              <h2 className="font-serif text-lg font-bold text-ink-soft">
                Dismissed earlier · {dismissedList.length}
              </h2>
              <ul className="mt-3 space-y-1.5">
                {dismissedList.map((c) => (
                  <li
                    key={c.placeId}
                    className="flex items-center justify-between gap-3 rounded-xl bg-card/60 px-4 py-2 text-[13px] text-ink-soft"
                  >
                    <span className="truncate">
                      {c.name} <span className="text-ink-soft/60">· {c.address}</span>
                    </span>
                    <button
                      onClick={() => restoreDismissed(c)}
                      className="shrink-0 rounded-full bg-cream px-3 py-1 text-[12px] font-semibold text-ink ring-1 ring-black/[0.06] transition hover:bg-white"
                    >
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {dupes.length > 0 && (
            <section>
              <h2 className="font-serif text-lg font-bold text-ink-soft">
                Already in the DB · {dupes.length}
              </h2>
              <ul className="mt-3 space-y-1.5">
                {dupes.map((c) => (
                  <li
                    key={c.placeId}
                    className="rounded-xl bg-card/60 px-4 py-2.5 text-[13px] text-ink-soft"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate font-medium text-ink">{c.name}</span>
                      <span className="shrink-0">
                        = {c.existingName}
                        {c.matchedBy && (
                          <span className="ml-1.5 rounded-full bg-black/[0.05] px-1.5 py-0.5 text-[11px]">
                            {MATCH_LABEL[c.matchedBy]}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] text-ink-soft/70">
                      <span className="truncate">{c.address}</span>
                      {c.existingAddress && c.existingAddress !== c.address && (
                        <span className="truncate">db: {c.existingAddress}</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

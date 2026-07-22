"use client";

import { signIn } from "next-auth/react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import GoogleButton from "@/components/GoogleButton";
import type { MapPin } from "@/components/MapView";
import { DAY_SHORT } from "@/lib/schedule";
import { TAGS } from "@/lib/tags";
import type { DealInput } from "@/lib/types";
import { useApp } from "@/state/AppContext";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false });

type DealDraft = DealInput;

const emptyDeal = (): DealDraft => ({
  description: "",
  days: [],
  allDay: false,
  start: "16:00",
  end: "19:00",
  untilClose: false,
});

type GeoResult = { display_name: string; lat: string; lon: string };

export default function AddPage() {
  const router = useRouter();
  const { ready, nickname, setNickname, addVenue, showToast, userPos, authEnabled, user } =
    useApp();

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [priceLevel, setPriceLevel] = useState(2);
  const [photoUrl, setPhotoUrl] = useState("");
  const [deals, setDeals] = useState<DealDraft[]>([emptyDeal()]);
  const [author, setAuthor] = useState(nickname);
  const [searching, setSearching] = useState(false);
  const [geoResults, setGeoResults] = useState<GeoResult[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Prefill the author name once the saved nickname / Google profile arrives.
  useEffect(() => {
    if (author === "") {
      const preferred = nickname || user?.name || "";
      if (preferred) setAuthor(preferred);
    }
  }, [nickname, user, author]);

  const findAddress = async () => {
    const q = address.trim();
    if (q.length < 3) return;
    setSearching(true);
    setGeoResults([]);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`,
        { headers: { Accept: "application/json" } }
      );
      const data = (await res.json()) as GeoResult[];
      setGeoResults(data);
      if (data.length === 0) showToast("Address not found — tap the map instead");
    } catch {
      showToast("Address lookup failed — tap the map instead");
    } finally {
      setSearching(false);
    }
  };

  const toggleDay = (di: number, day: number) => {
    setDeals((prev) =>
      prev.map((d, i) =>
        i === di
          ? {
              ...d,
              days: d.days.includes(day) ? d.days.filter((x) => x !== day) : [...d.days, day],
            }
          : d
      )
    );
  };

  const patchDeal = (di: number, patch: Partial<DealDraft>) => {
    setDeals((prev) => prev.map((d, i) => (i === di ? { ...d, ...patch } : d)));
  };

  const submit = async () => {
    setError(null);
    if (name.trim().length < 2) return setError("Give the place a name");
    if (!pos) return setError("Pin the location: search the address or tap the map");
    if (deals.some((d) => d.description.trim().length < 3))
      return setError("Describe each deal (what's the special?)");
    if (deals.some((d) => d.days.length === 0)) return setError("Pick days for each deal");
    if (author.trim().length < 2) return setError("Add your name so the community knows who found it");

    setSubmitting(true);
    try {
      setNickname(author.trim());
      await addVenue({
        name: name.trim(),
        address: address.trim(),
        lat: pos.lat,
        lng: pos.lng,
        tags,
        priceLevel,
        photoUrl: photoUrl.trim() || null,
        deals: deals.map((d) => ({
          ...d,
          start: d.allDay ? null : d.start,
          end: d.allDay || d.untilClose ? null : d.end,
        })),
        nickname: author.trim(),
      });
      showToast("Thanks! Your spot is on the map 🎉");
      router.push("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  };

  if (!ready) return null;

  if (authEnabled && !user) {
    return (
      <div className="mx-auto max-w-xl space-y-5 px-4 pb-36 pt-5 sm:px-6">
        <h1 className="font-serif text-3xl font-bold">Add a happy hour</h1>
        <div className="space-y-4 rounded-3xl bg-card p-8 text-center ring-1 ring-black/[0.04]">
          <p className="text-4xl">🍸</p>
          <p className="font-serif text-xl font-semibold">Sign in to add spots</p>
          <p className="text-sm leading-6 text-ink-soft">
            The community sees who found each deal — signing in keeps your spots and likes with
            your account on any device.
          </p>
          <GoogleButton onClick={() => void signIn("google", { redirectTo: "/add" })} />
        </div>
      </div>
    );
  }

  const pins: MapPin[] = pos
    ? [{ id: "new", lat: pos.lat, lng: pos.lng, name: name || "New spot", label: name || "📍 New spot", live: true }]
    : [];

  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 pb-36 pt-5 sm:px-6">
      <h1 className="font-serif text-3xl font-bold">Add a happy hour</h1>
      <p className="-mt-3 text-sm text-ink-soft">
        Know a great deal? Put it on the map for everyone.
      </p>

      <Field label="Place name *">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. The Rusty Anchor"
          className="input"
        />
      </Field>

      <Field label="Address">
        <div className="flex gap-2">
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void findAddress()}
            placeholder="123 Granville St, Vancouver"
            className="input flex-1"
          />
          <button
            onClick={() => void findAddress()}
            disabled={searching}
            className="shrink-0 rounded-2xl bg-accent px-4 text-sm font-semibold text-white transition disabled:opacity-50"
          >
            {searching ? "…" : "Find"}
          </button>
        </div>
        {geoResults.length > 0 && (
          <div className="mt-2 space-y-1 rounded-2xl bg-card p-2 ring-1 ring-black/[0.05]">
            {geoResults.map((r, i) => (
              <button
                key={i}
                onClick={() => {
                  setPos({ lat: Number(r.lat), lng: Number(r.lon) });
                  setAddress(r.display_name.split(",").slice(0, 3).join(","));
                  setGeoResults([]);
                }}
                className="block w-full rounded-xl px-3 py-2 text-left text-[13px] leading-snug transition hover:bg-cream"
              >
                {r.display_name}
              </button>
            ))}
          </div>
        )}
      </Field>

      <Field label="Location * — tap the map to drop the pin">
        <div className="overflow-hidden rounded-2xl ring-1 ring-black/[0.06]">
          <MapView
            pins={pins}
            selectedId={null}
            onPick={setPos}
            userPos={userPos}
            className="h-56 w-full"
            followSelection={false}
          />
        </div>
        {pos && (
          <p className="mt-1.5 text-[12px] text-ink-soft">
            📍 {pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}
          </p>
        )}
      </Field>

      <Field label="The deals *">
        <div className="space-y-3">
          {deals.map((deal, di) => (
            <div key={di} className="space-y-3 rounded-2xl bg-card p-4 ring-1 ring-black/[0.05]">
              <div className="flex items-start justify-between gap-2">
                <input
                  value={deal.description}
                  onChange={(e) => patchDeal(di, { description: e.target.value })}
                  placeholder="$5 pints & half-price wings"
                  className="input flex-1"
                />
                {deals.length > 1 && (
                  <button
                    onClick={() => setDeals((prev) => prev.filter((_, i) => i !== di))}
                    aria-label="Remove deal"
                    className="mt-2 text-ink-soft transition hover:text-ending"
                  >
                    ✕
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DAY_SHORT.map((d, day) => (
                  <button
                    key={day}
                    onClick={() => toggleDay(di, day)}
                    className={`h-10 w-11 rounded-xl text-[13px] font-bold transition ${
                      deal.days.includes(day)
                        ? "bg-accent text-white"
                        : "bg-cream text-ink-soft ring-1 ring-black/[0.06]"
                    }`}
                  >
                    {d}
                  </button>
                ))}
                <button
                  onClick={() =>
                    patchDeal(di, { days: deal.days.length === 7 ? [] : [0, 1, 2, 3, 4, 5, 6] })
                  }
                  className="h-10 rounded-xl bg-cream px-3 text-[13px] font-semibold text-ink ring-1 ring-black/[0.06]"
                >
                  Every day
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-[14px] font-medium">
                  <input
                    type="checkbox"
                    checked={deal.allDay}
                    onChange={(e) => patchDeal(di, { allDay: e.target.checked })}
                    className="h-4 w-4 accent-ink"
                  />
                  All day
                </label>
                {!deal.allDay && (
                  <>
                    <input
                      type="time"
                      value={deal.start ?? "16:00"}
                      onChange={(e) => patchDeal(di, { start: e.target.value })}
                      className="input !h-10 !w-auto"
                    />
                    <span className="text-ink-soft">–</span>
                    {!deal.untilClose && (
                      <input
                        type="time"
                        value={deal.end ?? "19:00"}
                        onChange={(e) => patchDeal(di, { end: e.target.value })}
                        className="input !h-10 !w-auto"
                      />
                    )}
                    <label className="flex items-center gap-2 text-[14px] font-medium">
                      <input
                        type="checkbox"
                        checked={deal.untilClose}
                        onChange={(e) => patchDeal(di, { untilClose: e.target.checked })}
                        className="h-4 w-4 accent-ink"
                      />
                      Until close
                    </label>
                  </>
                )}
              </div>
            </div>
          ))}
          {deals.length < 6 && (
            <button
              onClick={() => setDeals((prev) => [...prev, emptyDeal()])}
              className="w-full rounded-2xl border-2 border-dashed border-line py-3 text-sm font-semibold text-ink-soft transition hover:border-ink/30 hover:text-ink"
            >
              + Add another deal
            </button>
          )}
        </div>
      </Field>

      <Field label="Tags (up to 6)">
        <div className="flex flex-wrap gap-2">
          {TAGS.map((t) => {
            const selected = tags.includes(t.name);
            return (
              <button
                key={t.name}
                onClick={() =>
                  setTags((prev) =>
                    selected
                      ? prev.filter((x) => x !== t.name)
                      : prev.length < 6
                        ? [...prev, t.name]
                        : prev
                  )
                }
                className={`rounded-2xl px-3 py-2 text-[13px] font-medium ring-1 transition ${
                  selected ? "bg-accent text-white ring-accent" : "bg-card text-ink ring-black/[0.05]"
                }`}
              >
                {t.emoji} {t.name}
              </button>
            );
          })}
        </div>
      </Field>

      <div className="flex gap-4">
        <Field label="Price level" className="flex-1">
          <div className="flex gap-2">
            {[1, 2, 3].map((p) => (
              <button
                key={p}
                onClick={() => setPriceLevel(p)}
                className={`h-12 flex-1 rounded-2xl text-[15px] font-bold ring-1 transition ${
                  priceLevel === p ? "bg-accent text-white ring-accent" : "bg-card ring-black/[0.05]"
                }`}
              >
                {"$".repeat(p)}
              </button>
            ))}
          </div>
        </Field>
      </div>

      <Field label="Photo URL (optional)">
        <input
          value={photoUrl}
          onChange={(e) => setPhotoUrl(e.target.value)}
          placeholder="https://…"
          className="input"
        />
      </Field>

      <Field label="Your name * — shown as “Added by …”">
        <input
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
          placeholder="e.g. HappyHourHopper"
          className="input"
        />
      </Field>

      {error && (
        <p className="rounded-2xl bg-ending/10 px-4 py-3 text-sm font-medium text-ending">
          {error}
        </p>
      )}

      <button
        onClick={() => void submit()}
        disabled={submitting}
        className="w-full rounded-2xl bg-accent py-4 text-base font-bold text-white shadow-lg transition hover:opacity-90 disabled:opacity-50"
      >
        {submitting ? "Adding…" : "Add to the map"}
      </button>

    </div>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <span className="mb-1.5 block text-[13px] font-semibold text-ink-soft">{label}</span>
      {children}
    </div>
  );
}

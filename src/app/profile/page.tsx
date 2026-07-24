"use client";

import { signIn, signOut } from "next-auth/react";
import { useMemo, useState } from "react";
import GoogleButton from "@/components/GoogleButton";
import VenueCard from "@/components/VenueCard";
import { useApp } from "@/state/AppContext";

export default function ProfilePage() {
  const { ready, nickname, setNickname, rows, venues, showToast, authEnabled, user } = useApp();
  const [name, setName] = useState<string | null>(null);

  const myRows = useMemo(() => rows.filter((r) => r.venue.mine), [rows]);
  const favRows = useMemo(() => rows.filter((r) => r.venue.likedByMe), [rows]);
  const likesGiven = useMemo(() => venues.filter((v) => v.likedByMe).length, [venues]);

  if (!ready) return null;
  const value = name ?? nickname;

  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 pb-36 pt-5 sm:px-6">
      <h1 className="font-serif text-3xl font-bold">Profile</h1>

      {authEnabled &&
        (user ? (
          <div className="flex items-center gap-4 rounded-3xl bg-card p-5 ring-1 ring-black/[0.04]">
            {user.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.image}
                alt=""
                referrerPolicy="no-referrer"
                className="h-12 w-12 rounded-full"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cream text-lg font-bold">
                {(user.name ?? "?").slice(0, 1)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{user.name}</p>
              <p className="truncate text-sm text-ink-soft">{user.email}</p>
            </div>
            <button
              onClick={() => void signOut({ redirectTo: "/profile" })}
              className="shrink-0 rounded-2xl bg-cream px-4 py-2.5 text-sm font-semibold ring-1 ring-black/[0.06] transition hover:bg-white"
            >
              Sign out
            </button>
          </div>
        ) : (
          <div className="space-y-3 rounded-3xl bg-card p-6 text-center ring-1 ring-black/[0.04]">
            <p className="text-[15px] text-ink-soft">
              Sign in so your spots and likes follow you across devices.
            </p>
            <GoogleButton onClick={() => void signIn("google", { redirectTo: "/profile" })} />
          </div>
        ))}

      {user && (
        <div className="rounded-3xl bg-card p-5 ring-1 ring-black/[0.04]">
          <span className="mb-1.5 block text-[13px] font-semibold text-ink-soft">
            Your name — shown next to spots you add
          </span>
          <div className="flex gap-2">
            <input
              value={value}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. HappyHourHopper"
              className="h-12 flex-1 rounded-2xl bg-cream px-4 text-[15px] outline-none ring-1 ring-black/[0.06] focus:ring-2 focus:ring-ink/25"
            />
            <button
              onClick={() => {
                setNickname(value.trim());
                showToast("Saved");
              }}
              className="rounded-2xl bg-accent px-5 text-sm font-semibold text-white"
            >
              Save
            </button>
          </div>
          <div className="mt-4 flex gap-6 text-sm text-ink-soft">
            <span>
              <b className="text-ink">{myRows.length}</b> spot{myRows.length === 1 ? "" : "s"} added
            </span>
            <span>
              <b className="text-ink">{likesGiven}</b> saved spot{likesGiven === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      )}

      {myRows.length > 0 && (
        <section>
          <h2 className="font-serif px-1 pb-2 text-[17px] font-bold">
            Your spots
          </h2>
          <div className="space-y-3">
            {myRows.map((row) => (
              <VenueCard key={row.venue.id} row={row} />
            ))}
          </div>
        </section>
      )}

      {favRows.length > 0 && (
        <section>
          <h2 className="font-serif px-1 pb-2 text-[17px] font-bold">
            Saved
          </h2>
          <div className="space-y-3">
            {favRows.map((row) => (
              <VenueCard key={row.venue.id} row={row} />
            ))}
          </div>
        </section>
      )}

      <a
        href="mailto:hello@happyeverhour.com?subject=Hello%20from%20HappyEverHour"
        className="flex items-center gap-3 rounded-3xl bg-card p-5 ring-1 ring-black/[0.04] transition hover:shadow-[0_6px_20px_rgba(31,33,36,0.08)]"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="14" rx="2.5" />
            <path d="m4 7 8 6 8-6" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">Get in touch</span>
          <span className="block text-[13px] text-ink-soft">
            Feedback, a wrong listing, or a partnership? hello@happyeverhour.com
          </span>
        </span>
        <span className="shrink-0 text-[13px] font-semibold text-accent">Email →</span>
      </a>

      <p className="px-1 text-[13px] leading-5 text-ink-soft">
        {authEnabled
          ? "HappyEverHour is a community project — every spot is added by locals like you. Sign in with Google to keep your spots and likes on any device; saved places stay in this browser."
          : "HappyEverHour is a community project — every spot is added by locals like you. No accounts, no tracking: your name and saved places live on this device."}
      </p>
    </div>
  );
}

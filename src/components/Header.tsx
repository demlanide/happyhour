"use client";

import Link from "next/link";
import { useApp } from "@/state/AppContext";

function greeting(d: Date): string {
  const h = d.getHours();
  if (h < 5) return "Good evening,";
  if (h < 12) return "Good morning,";
  if (h < 18) return "Good afternoon,";
  return "Good evening,";
}

export default function Header() {
  const { favoritesOnly, setFavoritesOnly, minuteTick } = useApp();
  return (
    <header className="flex items-center gap-3 px-1 pt-2">
      <span className="font-serif text-4xl font-bold leading-none">h</span>
      <span className="h-8 w-px bg-line" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-4 text-ink-soft">{greeting(minuteTick)}</p>
        <p className="font-serif text-xl font-bold leading-6">Toronto</p>
      </div>
      <Link
        href="/map"
        aria-label="Open map"
        className="flex h-11 w-11 items-center justify-center rounded-2xl bg-card ring-1 ring-black/[0.05] transition hover:bg-white lg:hidden"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" />
          <path d="M9 4v14M15 6v14" />
        </svg>
      </Link>
      <button
        onClick={() => setFavoritesOnly(!favoritesOnly)}
        aria-label="Show favorites"
        aria-pressed={favoritesOnly}
        className={`flex h-11 w-11 items-center justify-center rounded-2xl ring-1 ring-black/[0.05] transition ${
          favoritesOnly ? "bg-ending text-white" : "bg-card hover:bg-white"
        }`}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill={favoritesOnly ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21s-7.5-4.7-9.5-9C1 8.5 3 5 6.5 5c2.2 0 3.8 1.2 5.5 3.5C13.7 6.2 15.3 5 17.5 5 21 5 23 8.5 21.5 12c-2 4.3-9.5 9-9.5 9Z" />
        </svg>
      </button>
    </header>
  );
}

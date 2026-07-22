"use client";

import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/state/AppContext";
import SearchOverlay from "./SearchOverlay";

function greeting(d: Date): string {
  const h = d.getHours();
  if (h < 5) return "Good evening,";
  if (h < 12) return "Good morning,";
  if (h < 18) return "Good afternoon,";
  return "Good evening,";
}

export default function Header() {
  const { favoritesOnly, setFavoritesOnly, minuteTick, setSearch, city } = useApp();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchActive = searchOpen;

  const closeSearch = () => {
    setSearch("");
    setSearchOpen(false);
  };

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3 px-1 pt-2">
        <span className="font-serif text-4xl font-bold leading-none">h</span>
        <span className="h-8 w-px bg-line" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-4 text-ink-soft">{greeting(minuteTick)}</p>
          <p className="font-serif truncate text-xl font-bold leading-6">{city ?? "Vancouver"}</p>
        </div>
        <button
          onClick={() => (searchActive ? closeSearch() : setSearchOpen(true))}
          aria-label="Search"
          aria-pressed={searchActive}
          className={`flex h-11 w-11 items-center justify-center rounded-full shadow-[0_1px_3px_rgba(31,33,36,0.06)] transition ${
            searchActive ? "bg-accent text-white" : "bg-card hover:shadow-md"
          }`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </button>
        <Link
          href="/map"
          aria-label="Open map"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-card shadow-[0_1px_3px_rgba(31,33,36,0.06)] transition hover:shadow-md lg:hidden"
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
          className={`flex h-11 w-11 items-center justify-center rounded-full shadow-[0_1px_3px_rgba(31,33,36,0.06)] transition ${
            favoritesOnly ? "bg-accent text-white" : "bg-card hover:shadow-md"
          }`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill={favoritesOnly ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 21s-7.5-4.7-9.5-9C1 8.5 3 5 6.5 5c2.2 0 3.8 1.2 5.5 3.5C13.7 6.2 15.3 5 17.5 5 21 5 23 8.5 21.5 12c-2 4.3-9.5 9-9.5 9Z" />
          </svg>
        </button>
      </header>
      {searchOpen && <SearchOverlay onClose={closeSearch} />}
    </div>
  );
}

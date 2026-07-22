"use client";

import { useApp } from "@/state/AppContext";

export default function SearchBar() {
  const { search, setSearch } = useApp();
  return (
    <div className="relative">
      <svg
        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search happy hours.."
        className="h-13 w-full rounded-full bg-card py-3.5 pl-12 pr-4 text-[15px] shadow-[0_1px_4px_rgba(27,36,64,0.05)] ring-1 ring-black/[0.04] outline-none placeholder:text-ink-soft/70 focus:ring-2 focus:ring-ink/20"
      />
    </div>
  );
}

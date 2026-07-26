"use client";

import { useState } from "react";

/** Entry-page cell: click copies the full public URL of that page. */
export default function CopyPath({ path, siteUrl }: { path: string; siteUrl: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        const url = `${siteUrl}${path}`;
        void navigator.clipboard
          .writeText(url)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          })
          .catch(() => {});
      }}
      title={`Copy ${siteUrl}${path}`}
      className="flex max-w-[220px] items-center gap-1.5 truncate text-left text-ink-soft transition hover:text-accent"
    >
      <span className="truncate">{path}</span>
      {copied ? (
        <span className="shrink-0 text-[11px] font-bold text-live">copied</span>
      ) : (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-50" aria-hidden>
          <rect x="9" y="9" width="12" height="12" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
        </svg>
      )}
    </button>
  );
}

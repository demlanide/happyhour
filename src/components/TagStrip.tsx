"use client";

import { TAGS } from "@/lib/tags";
import { useApp } from "@/state/AppContext";

export default function TagStrip() {
  const { selectedTags, toggleTag } = useApp();
  // Selected tags first so they stay visible.
  const ordered = [
    ...TAGS.filter((t) => selectedTags.includes(t.name)),
    ...TAGS.filter((t) => !selectedTags.includes(t.name)),
  ];
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
      {ordered.map((t) => {
        const selected = selectedTags.includes(t.name);
        return (
          <button
            key={t.name}
            onClick={() => toggleTag(t.name)}
            className={`flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-[15px] font-medium ring-1 transition ${
              selected
                ? "bg-accent text-white ring-accent"
                : "bg-card text-ink ring-transparent shadow-[0_1px_3px_rgba(31,33,36,0.05)] hover:bg-white"
            }`}
          >
            <span aria-hidden>{t.emoji}</span>
            {t.name}
          </button>
        );
      })}
    </div>
  );
}

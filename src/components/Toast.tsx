"use client";

import { useApp } from "@/state/AppContext";

export default function Toast() {
  const { toast } = useApp();
  if (!toast) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex justify-center px-4">
      <div
        key={toast.id}
        className="rounded-full bg-ink px-5 py-3 text-sm font-semibold text-white shadow-xl"
      >
        {toast.text}
      </div>
    </div>
  );
}

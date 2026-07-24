"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

/** Bottom sheet on mobile, centered modal on desktop. */
export default function Sheet({
  open,
  onClose,
  children,
  title,
  action,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  action?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  // Portaled to <body>: sheets opened from inside the home list column would
  // otherwise be trapped in its isolated stacking context and clip under the map.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden
      />
      <div className="relative z-10 max-h-[88vh] w-full overflow-y-auto rounded-t-[28px] bg-card pb-safe shadow-2xl sm:max-h-[85vh] sm:w-[520px] sm:rounded-[32px]">
        {(title || action) && (
          <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-[28px] bg-card/95 px-5 pb-3 pt-4 backdrop-blur">
            <h2 className="text-xl font-bold">{title}</h2>
            {action ?? (
              <button onClick={onClose} className="text-base font-semibold text-ink">
                Done
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}

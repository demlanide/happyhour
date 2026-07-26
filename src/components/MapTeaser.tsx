"use client";

import { useEffect, useRef, useState } from "react";

export type TeaserPin = { lat: number; lng: number; live?: boolean; primary?: boolean };

/**
 * A frozen map preview for SEO pages: real tiles and pins, but no interaction —
 * it sits inside the app CTA link, so any tap or drag attempt follows that link
 * into the live map. MapLibre is imported lazily on scroll so first paint and
 * crawlers stay light.
 */
export default function MapTeaser({
  lat,
  lng,
  pins,
  zoom = 14,
  className = "h-40 sm:h-48",
}: {
  lat: number;
  lng: number;
  pins: TeaserPin[];
  zoom?: number;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapElRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  // Only load the map library once the block is about to enter the viewport.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !mapElRef.current) return;
    let map: import("maplibre-gl").Map | null = null;
    let cancelled = false;
    void (async () => {
      const maplibregl = (await import("maplibre-gl")).default;
      await import("maplibre-gl/dist/maplibre-gl.css");
      if (cancelled || !mapElRef.current) return;
      map = new maplibregl.Map({
        container: mapElRef.current,
        style: "https://tiles.openfreemap.org/styles/liberty",
        center: [lng, lat],
        zoom,
        interactive: false,
        attributionControl: { compact: true },
      });
      for (const p of pins.slice(0, 20)) {
        const el = document.createElement("div");
        el.className = p.primary
          ? "hh-teaser-pin hh-teaser-pin--primary"
          : `hh-teaser-pin${p.live ? " hh-teaser-pin--live" : ""}`;
        new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map);
      }
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [visible, lat, lng, zoom, pins]);

  return (
    <div
      ref={wrapRef}
      // pointer-events-none so clicks fall through to the CTA link that wraps this.
      className={`pointer-events-none overflow-hidden rounded-[20px] bg-white/20 ring-1 ring-white/25 ${className}`}
      aria-hidden
    >
      {/* h-full, not `absolute inset-0`: MapLibre forces position:relative on its
          own container, which would cancel absolute positioning and collapse it. */}
      <div ref={mapElRef} className="h-full w-full" />
    </div>
  );
}

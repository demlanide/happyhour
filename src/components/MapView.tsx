"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

export type MapPin = {
  id: number;
  lat: number;
  lng: number;
  label: string;
  name: string;
  live: boolean;
};

const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const TORONTO: [number, number] = [-79.4, 43.66];

export default function MapView({
  pins,
  selectedId,
  onSelect,
  onPick,
  userPos,
  className,
  followSelection = true,
}: {
  pins: MapPin[];
  selectedId?: number | null;
  onSelect?: (id: number) => void;
  /** When set, clicking an empty spot on the map reports its coordinates (used by the add-venue form). */
  onPick?: (pos: { lat: number; lng: number }) => void;
  userPos?: { lat: number; lng: number } | null;
  className?: string;
  followSelection?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const didFitRef = useRef(false);
  const onPickRef = useRef(onPick);
  const onSelectRef = useRef(onSelect);
  onPickRef.current = onPick;
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      center: TORONTO,
      zoom: 12,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("click", (e) => {
      onPickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = [];
      userMarkerRef.current = null;
    };
  }, []);

  // Sync pins → DOM markers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const m of markersRef.current) m.remove();
    markersRef.current = [];

    for (const pin of pins) {
      const el = document.createElement("div");
      const selected = pin.id === selectedId;
      el.className = [
        "hh-pin",
        pin.live ? "hh-pin--live" : "hh-pin--muted",
        selected ? "hh-pin--selected" : "",
      ]
        .filter(Boolean)
        .join(" ");
      if (selected) {
        const name = document.createElement("span");
        name.className = "hh-pin__name";
        name.textContent = pin.name;
        el.appendChild(name);
        el.appendChild(document.createTextNode(pin.label));
      } else {
        el.textContent = pin.label;
      }
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onSelectRef.current?.(pin.id);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -4] })
        .setLngLat([pin.lng, pin.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }

    if (!didFitRef.current && pins.length > 0) {
      didFitRef.current = true;
      const b = new maplibregl.LngLatBounds();
      for (const p of pins) b.extend([p.lng, p.lat]);
      map.fitBounds(b, { padding: 60, maxZoom: 14, duration: 0 });
    }
  }, [pins, selectedId]);

  // User location dot.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userPos) return;
    if (!userMarkerRef.current) {
      const el = document.createElement("div");
      el.className = "hh-user-dot";
      userMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([userPos.lng, userPos.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userPos.lng, userPos.lat]);
    }
  }, [userPos]);

  // Pan to selection.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || selectedId == null || !followSelection) return;
    const pin = pins.find((p) => p.id === selectedId);
    if (pin) map.easeTo({ center: [pin.lng, pin.lat], duration: 500 });
  }, [selectedId, pins, followSelection]);

  return <div ref={containerRef} className={className} />;
}

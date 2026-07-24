"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import Supercluster from "supercluster";
import { useCallback, useEffect, useMemo, useRef } from "react";

export type MapPin = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  name: string;
  live: boolean;
};

export type MapArea = {
  west: number;
  south: number;
  east: number;
  north: number;
  centerLat: number;
  centerLng: number;
  zoom: number;
};

const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const VANCOUVER: [number, number] = [-123.12, 49.28];
/** ~2 km around the user on a phone screen. */
const USER_ZOOM = 14;

export default function MapView({
  pins,
  selectedId,
  onSelect,
  onPick,
  onViewChange,
  userPos,
  className,
  followSelection = true,
}: {
  pins: MapPin[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** When set, clicking an empty spot on the map reports its coordinates (used by the add-venue form). */
  onPick?: (pos: { lat: number; lng: number }) => void;
  /** Fires after every pan/zoom settles with the visible bounds (powers "Search this area"). */
  onViewChange?: (area: MapArea) => void;
  userPos?: { lat: number; lng: number } | null;
  className?: string;
  followSelection?: boolean;
}) {
  // Venues without resolvable coordinates are stored at (0,0); one such pin
  // would make the initial fitBounds frame half the globe.
  const validPins = useMemo(
    () =>
      pins.filter(
        (p) =>
          Number.isFinite(p.lat) &&
          Number.isFinite(p.lng) &&
          !(p.lat === 0 && p.lng === 0)
      ),
    [pins]
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const clusterRef = useRef<Supercluster | null>(null);
  const didFitRef = useRef(false);
  const didUserCenterRef = useRef(false);
  const pinsRef = useRef(validPins);
  const selectedIdRef = useRef(selectedId);
  const onPickRef = useRef(onPick);
  const onSelectRef = useRef(onSelect);
  const onViewChangeRef = useRef(onViewChange);
  const userPosRef = useRef(userPos);
  pinsRef.current = validPins;
  selectedIdRef.current = selectedId;
  onPickRef.current = onPick;
  onSelectRef.current = onSelect;
  onViewChangeRef.current = onViewChange;
  userPosRef.current = userPos;

  const makePillEl = useCallback((pin: MapPin, selected: boolean) => {
    const el = document.createElement("div");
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
    return el;
  }, []);

  /** (Re)draw cluster bubbles and pill markers for the current viewport. */
  const renderMarkers = useCallback(() => {
    const map = mapRef.current;
    const index = clusterRef.current;
    if (!map || !index) return;
    for (const m of markersRef.current) m.remove();
    markersRef.current = [];

    const allPins = pinsRef.current;
    const selected = selectedIdRef.current;
    const b = map.getBounds();
    const clusters = index.getClusters(
      [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
      Math.floor(map.getZoom())
    );

    let selectedRendered = false;
    for (const feature of clusters) {
      const [lng, lat] = (feature.geometry as GeoJSON.Point).coordinates;
      const props = feature.properties as { cluster?: boolean; point_count?: number; i?: number };

      if (props.cluster) {
        const el = document.createElement("div");
        el.className = "hh-cluster";
        el.textContent = `${props.point_count} spots`;
        const clusterId = (feature as { id?: number }).id;
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          const zoom =
            clusterId != null ? index.getClusterExpansionZoom(clusterId) : map.getZoom() + 2;
          map.easeTo({ center: [lng, lat], zoom: Math.min(zoom + 0.3, 17), duration: 450 });
        });
        markersRef.current.push(
          new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map)
        );
      } else {
        const pin = allPins[props.i ?? -1];
        if (!pin) continue;
        const isSelected = pin.id === selected;
        if (isSelected) selectedRendered = true;
        markersRef.current.push(
          new maplibregl.Marker({ element: makePillEl(pin, isSelected), anchor: "bottom", offset: [0, -4] })
            .setLngLat([pin.lng, pin.lat])
            .addTo(map)
        );
      }
    }

    // The selected venue must stay visible even when clustered or offscreen.
    if (selected != null && !selectedRendered) {
      const pin = allPins.find((p) => p.id === selected);
      if (pin) {
        markersRef.current.push(
          new maplibregl.Marker({ element: makePillEl(pin, true), anchor: "bottom", offset: [0, -4] })
            .setLngLat([pin.lng, pin.lat])
            .addTo(map)
        );
      }
    }
  }, [makePillEl]);

  const renderRef = useRef(renderMarkers);
  renderRef.current = renderMarkers;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    // When the user's location is already known (e.g. switching tabs), start
    // right on them — no world/region flash, no animation.
    const knownPos = userPosRef.current;
    if (knownPos) didUserCenterRef.current = true;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      center: knownPos ? [knownPos.lng, knownPos.lat] : VANCOUVER,
      zoom: knownPos ? USER_ZOOM : 12,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    // "Back to me" control: recenters on the user (requests location if not known yet).
    const locateEl = document.createElement("div");
    locateEl.className = "maplibregl-ctrl maplibregl-ctrl-group";
    const locateBtn = document.createElement("button");
    locateBtn.type = "button";
    locateBtn.setAttribute("aria-label", "Back to my location");
    locateBtn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:block;margin:auto"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';
    locateBtn.addEventListener("click", () => {
      const fly = (lat: number, lng: number) =>
        map.easeTo({ center: [lng, lat], zoom: USER_ZOOM, duration: 500 });
      const pos = userPosRef.current;
      if (pos) fly(pos.lat, pos.lng);
      else
        navigator.geolocation?.getCurrentPosition(
          (p) => fly(p.coords.latitude, p.coords.longitude),
          () => {},
          { timeout: 8000 }
        );
    });
    locateEl.appendChild(locateBtn);
    map.addControl({ onAdd: () => locateEl, onRemove: () => locateEl.remove() }, "top-right");
    map.on("click", (e) => {
      onPickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });
    map.on("moveend", () => {
      renderRef.current();
      const b = map.getBounds();
      const c = map.getCenter();
      onViewChangeRef.current?.({
        west: b.getWest(),
        south: b.getSouth(),
        east: b.getEast(),
        north: b.getNorth(),
        centerLat: c.lat,
        centerLng: c.lng,
        zoom: map.getZoom(),
      });
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = [];
      userMarkerRef.current = null;
      // Reset one-shot framing flags so a remount (e.g. React StrictMode's
      // dev double-mount) re-frames the fresh map instead of skipping it.
      didFitRef.current = false;
      didUserCenterRef.current = false;
    };
  }, []);

  // Rebuild the cluster index when pins change, then redraw.
  useEffect(() => {
    const index = new Supercluster({ radius: 70, maxZoom: 15 });
    index.load(
      validPins.map((p, i) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
        properties: { i },
      }))
    );
    clusterRef.current = index;

    const map = mapRef.current;
    if (map) {
      // Initial framing: fit the pins — but only until we know where the user is;
      // their location takes precedence (the venues may all be in another city).
      if (
        !didFitRef.current &&
        !didUserCenterRef.current &&
        !userPosRef.current &&
        validPins.length > 0
      ) {
        didFitRef.current = true;
        const b = new maplibregl.LngLatBounds();
        for (const p of validPins) b.extend([p.lng, p.lat]);
        map.fitBounds(b, { padding: 60, maxZoom: 14, duration: 0 });
      }
      renderMarkers();
    }
  }, [validPins, selectedId, renderMarkers]);

  // Center on the user once their location is known.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userPos || didUserCenterRef.current) return;
    didUserCenterRef.current = true;
    map.easeTo({ center: [userPos.lng, userPos.lat], zoom: USER_ZOOM, duration: 600 });
  }, [userPos]);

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
    const pin = validPins.find((p) => p.id === selectedId);
    if (pin) map.easeTo({ center: [pin.lng, pin.lat], duration: 500 });
  }, [selectedId, validPins, followSelection]);

  return <div ref={containerRef} className={className} />;
}

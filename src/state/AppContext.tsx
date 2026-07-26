"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { distanceKm } from "@/lib/geo";
import {
  dayStart,
  venueStatusAt,
  venueStatusOnDay,
  type VenueStatus,
} from "@/lib/schedule";
import type { Venue, VenueInput } from "@/lib/types";

export type When =
  | { type: "now" }
  | { type: "day"; date: string } // YYYY-MM-DD, whole-day view
  | { type: "at"; iso: string }; // specific moment

export type Row = {
  venue: Venue;
  status: VenueStatus;
  distance: number | null;
};

type Toast = { id: number; text: string };

export type AuthUser = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
};

type AppState = {
  ready: boolean;
  venues: Venue[];
  loading: boolean;
  refresh: () => Promise<void>;

  deviceId: string;
  nickname: string;
  setNickname: (n: string) => void;

  /** Google sign-in is configured on the server */
  authEnabled: boolean;
  user: AuthUser | null;

  /** Show only venues the user has liked (a like doubles as "saved"). */
  favoritesOnly: boolean;
  setFavoritesOnly: (v: boolean) => void;

  when: When;
  setWhen: (w: When) => void;
  effectiveAt: Date;
  isDayMode: boolean;

  search: string;
  setSearch: (s: string) => void;
  selectedTags: string[];
  toggleTag: (t: string) => void;

  userPos: { lat: number; lng: number } | null;
  /** City name resolved from the user's location; null until known. */
  city: string | null;

  rows: Row[];
  liveRows: Row[];
  upcomingRows: Row[];

  openVenueId: string | null;
  setOpenVenueId: (id: string | null) => void;

  like: (venueId: string) => Promise<void>;
  report: (venueId: string, reason: string) => Promise<void>;
  addVenue: (input: Omit<VenueInput, "deviceId">) => Promise<Venue>;

  toast: Toast | null;
  showToast: (text: string) => void;

  minuteTick: Date;
};

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside provider");
  return v;
}

export function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * crypto.randomUUID only exists in secure contexts (https / localhost), and phones
 * on the LAN reach the dev server over plain http://<ip> — fall back to random hex.
 */
function makeDeviceId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Routes that are the interactive app; everything else is a crawlable SEO page. */
const APP_ROUTES = new Set(["/", "/map", "/add", "/profile"]);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // SEO pages (city / venue) must stay light and must NOT prompt for location:
  // a visitor arriving from Google gets a permission popup before they've read
  // anything, and the full venue payload (~1 MB) hurts Core Web Vitals.
  const isAppRoute = APP_ROUTES.has(pathname);
  const [ready, setReady] = useState(false);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);
  /** Venues that were liked when the list was last loaded — sorted to the top. */
  const [likedAtLoad, setLikedAtLoad] = useState<Set<string>>(new Set());
  const [deviceId, setDeviceId] = useState("");
  const [nickname, setNicknameState] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [when, setWhen] = useState<When>({ type: "now" });
  const [search, setSearch] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [city, setCity] = useState<string | null>(null);
  const [openVenueId, setOpenVenueId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [minuteTick, setMinuteTick] = useState<Date>(() => new Date());
  const [authEnabled, setAuthEnabled] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Device identity + persisted prefs (client only).
  useEffect(() => {
    try {
      let id = localStorage.getItem("hh:deviceId");
      if (!id) {
        id = makeDeviceId();
        localStorage.setItem("hh:deviceId", id);
      }
      setDeviceId(id);
      setNicknameState(localStorage.getItem("hh:nickname") ?? "");
      const cachedCity = JSON.parse(localStorage.getItem("hh:city") ?? "null") as {
        city?: string;
      } | null;
      if (cachedCity?.city) setCity(cachedCity.city);
    } catch {
      // Storage unavailable (private mode etc.) — still let the app render.
      setDeviceId(makeDeviceId());
    } finally {
      setReady(true);
    }
  }, []);

  // Auth config + current session — only the app shows sign-in state.
  useEffect(() => {
    if (!isAppRoute) return;
    void (async () => {
      try {
        const [cfgRes, sesRes] = await Promise.all([
          fetch("/api/config"),
          fetch("/api/auth/session"),
        ]);
        const cfg = (await cfgRes.json()) as { authEnabled?: boolean };
        setAuthEnabled(!!cfg.authEnabled);
        const ses = (await sesRes.json().catch(() => null)) as {
          user?: { id?: string; name?: string | null; email?: string | null; image?: string | null };
        } | null;
        if (ses?.user?.id) {
          setUser({
            id: ses.user.id,
            name: ses.user.name ?? null,
            email: ses.user.email ?? null,
            image: ses.user.image ?? null,
          });
        }
      } catch {}
    })();
  }, []);

  // Resolve the city name from the user's location (shown even where we have no venues yet).
  useEffect(() => {
    if (!userPos) return;
    let cancelled = false;
    void (async () => {
      try {
        const cached = JSON.parse(localStorage.getItem("hh:city") ?? "null") as {
          lat: number;
          lng: number;
          city: string;
        } | null;
        if (cached && distanceKm(cached.lat, cached.lng, userPos.lat, userPos.lng) < 15) {
          setCity(cached.city);
          return;
        }
      } catch {}
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=en&zoom=10&lat=${userPos.lat}&lon=${userPos.lng}`,
          { headers: { Accept: "application/json" } }
        );
        const data = (await res.json()) as {
          name?: string;
          address?: Record<string, string>;
        };
        const a = data.address ?? {};
        const name =
          a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? data.name ?? null;
        if (name && !cancelled) {
          setCity(name);
          try {
            localStorage.setItem("hh:city", JSON.stringify({ ...userPos, city: name }));
          } catch {}
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [userPos]);

  // Recompute "live" statuses every 30s.
  useEffect(() => {
    const t = setInterval(() => setMinuteTick(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  // Ask for location once, and only inside the app (silently ignore refusal).
  useEffect(() => {
    if (!isAppRoute || !("geolocation" in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (p) => setUserPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {},
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }
    );
  }, [isAppRoute]);

  const refresh = useCallback(async () => {
    let id = "";
    try {
      id = localStorage.getItem("hh:deviceId") ?? "";
    } catch {}
    try {
      const res = await fetch(`/api/venues?deviceId=${encodeURIComponent(id)}`);
      const data = (await res.json()) as { venues: Venue[] };
      setVenues(data.venues);
      // Snapshot which venues were already liked at load time — the list floats
      // these to the top, but toggling a like afterwards doesn't reorder (a card
      // shouldn't jump out from under your finger). Refreshed on next load.
      setLikedAtLoad(new Set(data.venues.filter((v) => v.likedByMe).map((v) => v.id)));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    // The ~1 MB venue list is only needed by the app itself.
    if (!isAppRoute) {
      setLoading(false);
      return;
    }
    void refresh();
  }, [ready, refresh, isAppRoute]);

  const setNickname = useCallback((n: string) => {
    setNicknameState(n);
    localStorage.setItem("hh:nickname", n);
  }, []);

  const showToast = useCallback((text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    const t = { id: Date.now(), text };
    setToast(t);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const isDayMode = when.type === "day";
  const effectiveAt = useMemo(() => {
    if (when.type === "now") return minuteTick;
    if (when.type === "at") return new Date(when.iso);
    return dayStart(new Date(when.date + "T12:00:00"));
  }, [when, minuteTick]);

  const toggleTag = useCallback((t: string) => {
    setSelectedTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  }, []);

  const rows = useMemo<Row[]>(() => {
    const q = search.trim().toLowerCase();
    const out: Row[] = [];
    for (const venue of venues) {
      if (favoritesOnly && !venue.likedByMe) continue;
      if (selectedTags.length > 0 && !selectedTags.some((t) => venue.tags.includes(t))) continue;
      if (q) {
        const hay = [venue.name, venue.address, ...venue.tags, ...venue.deals.map((d) => d.description)]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const status = isDayMode
        ? venueStatusOnDay(venue, dayStart(new Date((when as { date: string }).date + "T12:00:00")))
        : venueStatusAt(venue, effectiveAt);
      const distance = userPos ? distanceKm(userPos.lat, userPos.lng, venue.lat, venue.lng) : null;
      out.push({ venue, status, distance });
    }
    return out;
  }, [venues, favoritesOnly, selectedTags, search, isDayMode, when, effectiveAt, userPos]);

  // Sorts favourites (as of the last load) to the top without re-sorting when a
  // like is toggled — likedAtLoad only changes on refresh, so cards stay put.
  const likedFirst = (a: Row, b: Row) =>
    (likedAtLoad.has(b.venue.id) ? 1 : 0) - (likedAtLoad.has(a.venue.id) ? 1 : 0);

  const liveRows = useMemo(() => {
    const kind = isDayMode ? "day" : "live";
    const list = rows.filter((r) => r.status.kind === kind);
    list.sort((a, b) => {
      const liked = likedFirst(a, b);
      if (liked !== 0) return liked;
      if (isDayMode) {
        const sa = a.status.kind === "day" ? a.status.start.getTime() : 0;
        const sb = b.status.kind === "day" ? b.status.start.getTime() : 0;
        if (sa !== sb) return sa - sb;
      }
      if (a.distance != null && b.distance != null) return a.distance - b.distance;
      return (b.venue.rating ?? 0) - (a.venue.rating ?? 0);
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, isDayMode, likedAtLoad]);

  const upcomingRows = useMemo(() => {
    if (isDayMode) return [];
    const horizon = effectiveAt.getTime() + 48 * 3600000;
    const list = rows.filter(
      (r) => r.status.kind === "upcoming" && r.status.start.getTime() <= horizon
    );
    list.sort((a, b) => {
      const liked = likedFirst(a, b);
      if (liked !== 0) return liked;
      const sa = a.status.kind === "upcoming" ? a.status.start.getTime() : 0;
      const sb = b.status.kind === "upcoming" ? b.status.start.getTime() : 0;
      return sa - sb;
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, isDayMode, effectiveAt, likedAtLoad]);

  const like = useCallback(
    async (venueId: string) => {
      // Optimistic toggle, revert on failure.
      let prevSnapshot: Venue[] = [];
      setVenues((prev) => {
        prevSnapshot = prev;
        return prev.map((v) =>
          v.id === venueId
            ? {
                ...v,
                likedByMe: !v.likedByMe,
                likeCount: v.likeCount + (v.likedByMe ? -1 : 1),
              }
            : v
        );
      });
      try {
        const res = await fetch(`/api/venues/${venueId}/like`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceId }),
        });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { liked: boolean; likeCount: number };
        setVenues((prev) =>
          prev.map((v) =>
            v.id === venueId ? { ...v, likedByMe: data.liked, likeCount: data.likeCount } : v
          )
        );
      } catch {
        setVenues(prevSnapshot);
        showToast("Couldn't save your like — try again");
      }
    },
    [deviceId, showToast]
  );

  const report = useCallback(
    async (venueId: string, reason: string) => {
      try {
        const res = await fetch(`/api/venues/${venueId}/report`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceId, reason }),
        });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { reportCount: number };
        setVenues((prev) =>
          prev.map((v) =>
            v.id === venueId ? { ...v, reportedByMe: true, reportCount: data.reportCount } : v
          )
        );
        showToast("Thanks — we'll take a look");
      } catch {
        showToast("Couldn't send the report — try again");
      }
    },
    [deviceId, showToast]
  );

  const addVenue = useCallback(
    async (input: Omit<VenueInput, "deviceId">) => {
      const res = await fetch("/api/venues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, deviceId }),
      });
      const data = (await res.json()) as { venue?: Venue; error?: string };
      if (!res.ok || !data.venue) throw new Error(data.error ?? "Something went wrong");
      setVenues((prev) => [...prev, data.venue!]);
      return data.venue;
    },
    [deviceId]
  );

  const value: AppState = {
    ready,
    venues,
    loading,
    refresh,
    deviceId,
    nickname,
    setNickname,
    authEnabled,
    user,
    favoritesOnly,
    setFavoritesOnly,
    when,
    setWhen,
    effectiveAt,
    isDayMode,
    search,
    setSearch,
    selectedTags,
    toggleTag,
    userPos,
    city,
    rows,
    liveRows,
    upcomingRows,
    openVenueId,
    setOpenVenueId,
    like,
    report,
    addVenue,
    toast,
    showToast,
    minuteTick,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

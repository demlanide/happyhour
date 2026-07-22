# happyhour 🍸

A community map of happy hours: see what's pouring near you **right now**, browse by day, tag, or a custom time, and add your own finds to the map.

Mobile-first web app that also works great on desktop (list + map split view).

## Features

- **Happening now** — live deals at this moment, with "Ends in …" countdowns
- **Map view** — deal pins on a free OpenFreeMap basemap (MapLibre GL), card carousel synced with pin selection
- **Browse by day / custom time** — day strip + "Choose Happy Hour Time" picker
- **Tags & search** — Sushi, Cocktails, Dive Bar, Live Music, …
- **Community submissions** — anyone can add a venue with its deals; every listing shows *who added it*
- **Likes & reports** — one like per device; venues with 3+ reports are hidden automatically
- **Favorites & profile** — saved spots and your submissions, stored on-device (no accounts)

## Stack

- [Next.js](https://nextjs.org) (App Router, TypeScript, Tailwind CSS v4)
- SQLite via `better-sqlite3` (file lives in `data/happyhour.db`, auto-created and seeded with Toronto sample venues on first run)
- MapLibre GL JS + [OpenFreeMap](https://openfreemap.org) tiles (no API key needed)
- Address lookup via OpenStreetMap Nominatim (client-side, optional)

## Run

```bash
npm install
npm run dev        # http://localhost:4100
```

Production:

```bash
npm run build
npm start
```

> Note: the SQLite storage needs a persistent filesystem, so deploy to a host with a disk (VPS, Fly.io, Railway, …). To reset the data, delete `data/happyhour.db`.

## API

- `GET /api/venues?deviceId=…` — venues with deals, like/report counts, and per-device flags
- `POST /api/venues` — add a venue (validated; max 10 submissions/device/day)
- `POST /api/venues/:id/like` — toggle like
- `POST /api/venues/:id/report` — report a listing (one per device)

## Google sign-in (optional)

Without credentials the app runs in anonymous mode (per-device UUID + display name). To enable Google sign-in:

1. In [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials), create an **OAuth client ID** (type: *Web application*).
2. Add authorized origin `http://localhost:4100` and redirect URI `http://localhost:4100/api/auth/callback/google` (plus your production domain later).
3. Copy `.env.example` to `.env.local`, fill `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`, generate `AUTH_SECRET` (`openssl rand -base64 32`), and restart the server.

When enabled, adding a venue requires signing in (listings show the author's Google name and avatar), and likes/reports follow the account across devices. Anonymous browsing still works; anonymous likes fall back to the device id. Note: Google doesn't allow private-IP origins, so sign-in from a phone via `http://<LAN-IP>` won't work — use localhost or a real domain with https.

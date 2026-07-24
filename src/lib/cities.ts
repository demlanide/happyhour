/**
 * Cities are dynamic: each venue stores a `city` display name (derived from its
 * address at import/creation time), and city SEO pages / footers / sitemaps are
 * built from what's actually in the DB (see listCityCounts in db.ts). This file
 * only knows how to derive a city name from an address string.
 */

/**
 * Known city names used to parse the short legacy address formats
 * ("Burnaby, BC", "Gastown, Vancouver"). Order matters: more specific names
 * first so "North Vancouver" wins over "Vancouver", "Port Coquitlam" over
 * "Coquitlam".
 */
const KNOWN_CITIES = [
  "North Vancouver",
  "West Vancouver",
  "New Westminster",
  "Port Coquitlam",
  "Port Moody",
  "Maple Ridge",
  "Pitt Meadows",
  "White Rock",
  "Vancouver",
  "Burnaby",
  "Richmond",
  "Surrey",
  "Langley",
  "Coquitlam",
  "Delta",
];

/**
 * City display name from a venue address, or null when it can't be derived.
 * Handles known Lower Mainland names anywhere in the string, plus full street
 * addresses of the "…, <City>, BC V1A 2B3" shape for any new city.
 */
export function cityFromAddress(address: string): string | null {
  // Full street addresses carry "…, <City>, <REGION> …". Same-named cities exist
  // in different regions (Vancouver WA!) — BC cities keep their bare name (all
  // existing data and pages), anywhere else becomes "City, ST" so it gets its
  // own separate slug/page (vancouver-wa) instead of colliding with ours.
  const m = address.match(/,\s*([A-Za-zÀ-ſ'. -]{2,40}),\s*([A-Z]{2})(?=[\s,]|$)/);
  if (m) {
    const city = m[1].trim();
    return m[2] === "BC" ? city : `${city}, ${m[2]}`;
  }
  const a = address.toLowerCase();
  const known = KNOWN_CITIES.find((n) => a.includes(n.toLowerCase()));
  if (known) return known;
  return null;
}

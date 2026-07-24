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
const CA_PROVINCES = new Set(["BC", "AB", "ON", "QC", "SK", "MB", "NS", "NB", "PE", "NL", "YT", "NT", "NU"]);
const US_STATES = new Set([
  "WA", "OR", "CA", "AK", "AZ", "NV", "ID", "MT", "UT", "CO", "NY", "TX", "FL", "IL", "MA",
]);

/**
 * Collapses Google's township labels onto their parent city so they don't spawn
 * duplicate pages ("South Surrey"→Surrey, "Langley Twp"→Langley) while keeping
 * real cities like "West Vancouver" intact (known cities checked specific-first).
 * This is only a fallback for legacy TEXT addresses — new venues resolve their
 * municipality from Google address components (cityFromComponents), which is
 * correct worldwide (e.g. Ladner's `locality` is Delta).
 */
function normalizeBcCity(name: string): string {
  const known = KNOWN_CITIES.find((n) =>
    new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(name)
  );
  return known ?? name;
}

export type AddressComponent = {
  longText?: string;
  shortText?: string;
  types?: string[];
};

/**
 * City name from Google's structured address components — the municipality
 * (`locality`, or `postal_town`), NOT the smaller `neighborhood`/`sublocality`.
 * Follows the storage convention: bare name for BC/Canada, "City, ST" elsewhere,
 * so it slots into the same slug/label logic and works across the continent.
 */
export function cityFromComponents(components: AddressComponent[] | undefined): string | null {
  if (!components?.length) return null;
  const pick = (type: string) => components.find((c) => c.types?.includes(type));
  const locality =
    pick("locality")?.longText ??
    pick("postal_town")?.longText ??
    pick("administrative_area_level_3")?.longText;
  if (!locality) return null;
  const region = pick("administrative_area_level_1")?.shortText ?? "";
  const country = pick("country")?.shortText ?? "";
  // "Langley Township" / "City of X" variants collapse onto the base BC city.
  return country === "CA" && region === "BC"
    ? normalizeBcCity(locality)
    : `${locality}, ${region}`.trim();
}

export function cityFromAddress(address: string): string | null {
  // Full street addresses carry "…, <City>, <REGION> …". Same-named cities exist
  // in different regions (Vancouver WA!) — BC cities keep their bare name (all
  // existing data and pages), anywhere else becomes "City, ST" so it gets its
  // own separate slug/page (vancouver-wa) instead of colliding with ours.
  const m = address.match(/,\s*([A-Za-zÀ-ſ'. -]{2,40}),\s*([A-Z]{2})(?=[\s,]|$)/);
  if (m) {
    const city = m[1].trim();
    return m[2] === "BC" ? normalizeBcCity(city) : `${city}, ${m[2]}`;
  }
  const a = address.toLowerCase();
  const known = KNOWN_CITIES.find((n) => a.includes(n.toLowerCase()));
  if (known) return known;
  return null;
}

/**
 * Splits a stored city name into display parts. Bare names are always BC/Canada
 * (that's the only case cityFromAddress leaves unqualified); "City, ST" carries
 * its region, and the country follows from the region code.
 */
export function cityLabelParts(city: string): { name: string; region: string; country: string } {
  const m = city.match(/^(.*),\s*([A-Za-z]{2})$/);
  if (m) {
    const region = m[2].toUpperCase();
    const country = US_STATES.has(region) ? "USA" : CA_PROVINCES.has(region) ? "Canada" : "";
    return { name: m[1].trim(), region, country };
  }
  return { name: city, region: "BC", country: "Canada" };
}

/** Full display label, e.g. "Vancouver, BC, Canada". */
export function cityFullLabel(city: string): string {
  const { name, region, country } = cityLabelParts(city);
  return [name, region, country].filter(Boolean).join(", ");
}

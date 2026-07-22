export type City = { slug: string; name: string };

/**
 * Lower Mainland cities with venue pages. Order matters for address matching:
 * more specific names first so "North Vancouver" wins over "Vancouver",
 * "Port Coquitlam" over "Coquitlam".
 */
export const CITIES: City[] = [
  { slug: "north-vancouver", name: "North Vancouver" },
  { slug: "west-vancouver", name: "West Vancouver" },
  { slug: "new-westminster", name: "New Westminster" },
  { slug: "port-coquitlam", name: "Port Coquitlam" },
  { slug: "port-moody", name: "Port Moody" },
  { slug: "maple-ridge", name: "Maple Ridge" },
  { slug: "pitt-meadows", name: "Pitt Meadows" },
  { slug: "white-rock", name: "White Rock" },
  { slug: "vancouver", name: "Vancouver" },
  { slug: "burnaby", name: "Burnaby" },
  { slug: "richmond", name: "Richmond" },
  { slug: "surrey", name: "Surrey" },
  { slug: "langley", name: "Langley" },
  { slug: "coquitlam", name: "Coquitlam" },
  { slug: "delta", name: "Delta" },
];

export function cityBySlug(slug: string): City | null {
  return CITIES.find((c) => c.slug === slug) ?? null;
}

export function cityOfAddress(address: string): City | null {
  const a = address.toLowerCase();
  return CITIES.find((c) => a.includes(c.name.toLowerCase())) ?? null;
}

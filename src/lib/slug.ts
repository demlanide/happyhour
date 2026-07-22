import type { Venue } from "./types";

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function venuePath(v: Pick<Venue, "id" | "name">): string {
  return `/venue/${slugify(v.name)}-${v.id}`;
}

/** The venue id is the trailing 24-hex segment of the slug. */
export function idFromSlug(slug: string): string | null {
  const m = slug.match(/([0-9a-f]{24})$/i);
  return m ? m[1] : null;
}

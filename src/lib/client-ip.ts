/**
 * Client IP from proxy headers. Vercel/Cloudflare put the real client first in
 * `x-forwarded-for`; everything after it is the proxy chain, so only the first
 * entry is trustworthy.
 */
export function ipFromHeaders(req: { headers: { get(name: string): string | null } }): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  const ip =
    first ||
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("cf-connecting-ip")?.trim() ||
    "";
  return ip ? ip.slice(0, 45) : null;
}

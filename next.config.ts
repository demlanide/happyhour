import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["mongodb", "playwright-core", "geoip-lite"],
  // geoip-lite loads its GeoLite2 tables from disk at runtime; the standalone tracer does not
  // see a lazy require, so the data directory is shipped explicitly.
  outputFileTracingIncludes: { "/api/track": ["./node_modules/geoip-lite/data/**"] },
  // Let phones/other devices on the local network open the dev server by IP.
  // Wildcards don't match IPs here — list the machine's LAN IP(s) explicitly
  // (check with: ipconfig getifaddr en0).
  allowedDevOrigins: ["10.0.0.181", "*.local"],
};

export default nextConfig;

import path from "node:path";
import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";

// One .env.local at the repo root is shared by the web app, worker and db scripts.
loadEnvConfig(path.resolve(__dirname, "../.."), process.env.NODE_ENV !== "production", undefined, true);

// Admin CMS + APIs are fully dynamic, so Cache Components is intentionally off.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  compress: true,
  experimental: { serverActions: { bodySizeLimit: "6mb" }, optimizePackageImports: ["react-icons/lu", "radix-ui", "luxon", "zod"] },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Admin pages and APIs carry personal session data: never store them in shared caches.
      { source: "/city-vibe/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
      { source: "/api/v1/admin/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
  transpilePackages: ["@cv/domain", "@cv/db", "@cv/config"],
  serverExternalPackages: ["mongodb"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;

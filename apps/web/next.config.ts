import type { NextConfig } from "next";
const config: NextConfig = {
  // Codespaces rewrites the preview Origin to its local forwarding target.
  ...(process.env.CODESPACES === "true"
    ? {
        experimental: { serverActions: { allowedOrigins: ["localhost:3000"] } },
      }
    : {}),
  // The project alias is stable across deploys. Never infer a guide from Host.
  env: {
    NEXT_PUBLIC_AGENT_GUIDE_HOST:
      process.env.VERCEL_ENV === "production"
        ? (process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "")
        : "",
  },
  transpilePackages: ["@agent/registry"],
  serverExternalPackages: ["pg"],
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
export default config;

import type { NextConfig } from "next";
const config: NextConfig = {
  // Codespaces rewrites the preview Origin to its local forwarding target.
  ...(process.env.CODESPACES === "true"
    ? {
        experimental: { serverActions: { allowedOrigins: ["localhost:3000"] } },
      }
    : {}),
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

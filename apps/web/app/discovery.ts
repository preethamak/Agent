// Only a reviewed build-time origin can opt public pages into indexing.
// Never construct crawler URLs from a request or a forwarded Host header.
export const paths = [
  "/",
  "/docs",
  "/integrate",
  "/playground",
  "/get-started",
  "/security",
] as const;
type PublicPath = (typeof paths)[number];

export function publicOrigin(input?: string) {
  if (!input) return null;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  const host = url.hostname;
  if (
    url.protocol !== "https:" ||
    url.port ||
    (input !== url.origin && input !== url.origin + "/") ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
    /(?:^|\.)(?:localhost|local|internal|invalid|test|github\.dev|workers\.dev|pages\.dev|vercel\.app)$/.test(
      host,
    )
  )
    return null;
  return url.origin;
}

export const origin = publicOrigin(process.env.NEXT_PUBLIC_AGENT_ORIGIN);

// A public Markdown URL does not opt the rest of the deployment into search.
export function guideOrigin(host?: string) {
  if (!host || host.length > 253) return null;
  const url = "https://" + host;
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app$/.test(host))
    return url;
  return publicOrigin(url) === url ? url : null;
}
export const guide =
  origin ?? guideOrigin(process.env.NEXT_PUBLIC_AGENT_GUIDE_HOST);

export function discover(
  path: PublicPath,
  title: string,
  description: string,
  base = origin,
) {
  const canonical = base && base + path;
  return {
    description,
    robots: { index: !!canonical, follow: !!canonical },
    ...(canonical
      ? {
          alternates: { canonical },
          openGraph: {
            title,
            description,
            url: canonical,
            siteName: "Continue with Agent",
            type: "website" as const,
          },
          twitter: { card: "summary" as const, title, description },
        }
      : {}),
  };
}

export function sitemap(base = origin) {
  if (!base) return null;
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    paths
      .map((path) => "<url><loc>" + base + path + "</loc></url>")
      .join("\n") +
    "\n</urlset>\n"
  );
}

export function robots(base = origin, allowGuide = false) {
  return base
    ? "User-agent: *\nAllow: /\nDisallow: /console\nDisallow: /websites\nDisallow: /api/\nSitemap: " +
        base +
        "/sitemap.xml\n"
    : "User-agent: *\n" +
        (allowGuide ? "Allow: /get-started.md\nAllow: /llms.txt\n" : "") +
        "Disallow: /\n";
}

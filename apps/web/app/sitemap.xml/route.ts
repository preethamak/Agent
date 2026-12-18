import { sitemap } from "../discovery";
// A static empty Response can be served as a successful XML asset on Vercel.
export const dynamic = "force-dynamic";
export function GET() {
  const xml = sitemap();
  return xml
    ? new Response(xml, {
        headers: { "Content-Type": "application/xml; charset=utf-8" },
      })
    : new Response("No public sitemap", {
        status: 404,
        headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
      });
}

import { sitemap } from "../discovery";
export function GET() {
  const xml = sitemap();
  return xml
    ? new Response(xml, {
        headers: { "Content-Type": "application/xml; charset=utf-8" },
      })
    : new Response(null, { status: 404 });
}

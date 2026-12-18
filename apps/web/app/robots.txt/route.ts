import { guide, robots } from "../discovery";
export function GET() {
  return new Response(robots(undefined, !!guide), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

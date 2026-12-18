import { markdown, parseSelection } from "../onboarding";

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const path = params.get("path") ?? undefined;
  const target = params.get("target") ?? undefined;
  const selected = parseSelection(path, target);
  const invalid =
    Array.from(params.keys()).some(
      (k) => !["path", "target"].includes(k) || params.getAll(k).length !== 1,
    ) ||
    (params.size > 0 && !selected);
  const headers = {
    "Content-Type": invalid
      ? "text/plain; charset=utf-8"
      : "text/markdown; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  if (invalid)
    return new Response(
      "Choose path=website, path=runtime or path=trial. Use a supported target for that path.\n",
      { status: 400, headers },
    );
  return new Response(markdown(selected?.path, selected?.target), { headers });
}

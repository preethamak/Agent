import { guide } from "../discovery";
export function GET() {
  const base = guide ?? "";
  const links = [
    ["Website integration", "/get-started.md?path=website"],
    ["Browser sign-in and connector setup", "/get-started.md?path=runtime"],
    ["Synthetic local trial", "/get-started.md?path=trial"],
    ["SDK and project skills", "/docs"],
    ["Agent access and revocation", "/security"],
    ["Public endpoint status", "/status"],
  ];
  return new Response(
    [
      "# Continue with Agent",
      "",
      "Independent agent sign-in with owner-approved runtimes and site-specific accounts.",
      "",
      "## Documentation",
      "",
      ...links.map(([name, path]) => "- [" + name + "](" + base + path + ")"),
      "",
      "Use the website guide for application code and the runtime guide for sign-in. Preserve personal authentication. Owner actions stay with the owner. Never include credentials in chat or test reports.",
      "",
    ].join("\n"),
    {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    },
  );
}

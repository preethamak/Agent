import { createElement } from "react";

export const markPath =
  "M.5 28 13.5 4h6L6.7 28zm9 0 11.6-21.4L31.8 28h-6.6l-4.3-9.1-4.8 9.1z";

// A normal link also works during SSR and before hydration. No issuer or
// credentials belong in the UI. The website owns this same-origin route.
export function ContinueWithAgent({ theme = "dark", className = "" } = {}) {
  return createElement(
    "a",
    {
      href: "/auth/agent/start",
      className: [
        "agent-login",
        theme === "light" ? "agent-login--light" : "",
        className,
      ]
        .filter(Boolean)
        .join(" "),
    },
    createElement(
      "svg",
      {
        width: 22,
        height: 22,
        viewBox: "0 0 32 32",
        fill: "currentColor",
        "aria-hidden": true,
      },
      createElement("path", { d: markPath }),
    ),
    "Continue with Agent",
  );
}

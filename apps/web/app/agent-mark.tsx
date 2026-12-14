import { markPath } from "@agent/react";
export { markPath };
export function AgentMark() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 32 32"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={markPath} />
    </svg>
  );
}

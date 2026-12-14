export const markPath =
  "M.5 28 13.5 4h6L6.7 28zm9 0 11.6-21.4L31.8 28h-6.6l-4.3-9.1-4.8 9.1z";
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

import { cn } from "./cn";

interface ProxlyteMarkProps {
  className?: string;
}

/**
 * Minimal flat geometric brand mark: a local endpoint linked through
 * a single arched tunnel conduit to an edge endpoint.
 */
export function ProxlyteMark({ className }: ProxlyteMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("w-4 h-4 shrink-0", className)}
    >
      <path
        d="M5 17.5V9.5C5 6.46243 7.46243 4 10.5 4H13.5C16.5376 4 19 6.46243 19 9.5V17.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M9 17.5V10.5C9 9.11929 10.1193 8 11.5 8H12.5C13.8807 8 15 9.11929 15 10.5V17.5"
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="15.5" r="2" fill="var(--accent)" />
    </svg>
  );
}

import type { ReactNode } from "react";
import { cn } from "./cn";

interface KbdProps {
  children: ReactNode;
  className?: string;
}

export function Kbd({ children, className }: KbdProps) {
  return (
    <kbd
      className={cn(
        "inline-flex items-center justify-center rounded-[5px] border border-(--border-strong) bg-(--surface-sunken) px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none text-(--text-muted) tabular-nums",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

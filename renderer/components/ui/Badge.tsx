import type { ReactNode } from "react";
import { cn } from "./cn";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";

interface BadgeProps {
  tone?: BadgeTone;
  mono?: boolean;
  className?: string;
  children: ReactNode;
}

const toneClasses: Record<BadgeTone, string> = {
  neutral: "bg-(--surface-sunken) text-(--text-secondary) border-(--border)",
  accent: "bg-(--accent-subtle) text-(--accent-text) border-(--accent-border)",
  success: "bg-(--success-bg) text-(--success-text) border-(--success-border)",
  warning: "bg-(--warning-bg) text-(--warning-text) border-(--warning-border)",
  danger: "bg-(--danger-bg) text-(--danger-text) border-(--danger-border)",
  info: "bg-(--info-bg) text-(--info-text) border-(--info-border)",
};

export function Badge({ tone = "neutral", mono = false, className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap",
        mono && "font-mono tabular-nums",
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

interface StatusDotProps {
  tone: "idle" | "live" | "connecting" | "error";
  className?: string;
}

export function StatusDot({ tone, className }: StatusDotProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block w-2 h-2 rounded-full shrink-0",
        tone === "live" && "bg-(--success)",
        tone === "connecting" && "bg-(--warning) animate-signal",
        tone === "error" && "bg-(--danger)",
        tone === "idle" && "bg-(--text-muted)/55",
        className,
      )}
    />
  );
}

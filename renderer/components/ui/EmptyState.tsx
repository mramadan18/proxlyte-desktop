import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center px-6",
        compact ? "py-4 gap-2" : "py-12 gap-3",
        className,
      )}
    >
      <div
        className={cn(
          "flex items-center justify-center rounded-lg border border-(--border-strong) bg-(--surface-sunken) text-(--text-muted) shrink-0",
          compact ? "h-8 w-8" : "h-10 w-10",
        )}
      >
        <Icon className={compact ? "w-4 h-4" : "w-5 h-5"} strokeWidth={1.5} />
      </div>
      <div className="flex flex-col gap-1 max-w-sm">
        <h3 className={cn("font-medium text-(--text-primary)", compact ? "text-[13px]" : "text-[14px]")}>
          {title}
        </h3>
        <p className="text-[12px] leading-5 text-(--text-muted)">{description}</p>
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

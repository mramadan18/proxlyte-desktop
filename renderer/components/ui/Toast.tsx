import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useToastStore, type ToastItem } from "../../store/toastStore";
import { Button } from "./Button";
import { cn } from "./cn";

function ToastCard({ toast }: { toast: ToastItem }) {
  const dismissToast = useToastStore((s) => s.dismissToast);
  const [paused, setPaused] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (paused || toast.durationMs <= 0) return;
    timerRef.current = setTimeout(() => {
      dismissToast(toast.id);
    }, toast.durationMs);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [paused, toast.durationMs, toast.id, dismissToast]);

  const Icon =
    toast.tone === "success"
      ? CheckCircle2
      : toast.tone === "danger" || toast.tone === "warning"
        ? AlertCircle
        : Info;

  return (
    <div
      role={toast.tone === "danger" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
      className={cn(
        "pointer-events-auto flex gap-2.5 rounded-xl border bg-(--surface-elevated) px-3.5 py-2 shadow-(--shadow-popover) w-[min(340px,calc(100vw-32px))]",
        toast.description ? "items-start py-2.5" : "items-center min-h-11",
        toast.tone === "success" && "border-(--success-border)",
        toast.tone === "warning" && "border-(--warning-border)",
        toast.tone === "danger" && "border-(--danger-border)",
        toast.tone === "neutral" && "border-(--border-strong)",
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "w-4 h-4 shrink-0",
          toast.description && "mt-0.5",
          toast.tone === "success" && "text-(--success-text)",
          toast.tone === "warning" && "text-(--warning-text)",
          toast.tone === "danger" && "text-(--danger-text)",
          toast.tone === "neutral" && "text-(--text-secondary)",
        )}
        strokeWidth={1.75}
      />
      <div className="flex-1 min-w-0 flex flex-col justify-center">
        <p className="text-[13px] font-medium text-(--text-primary) leading-tight">{toast.title}</p>
        {toast.description && (
          <p className="text-[12px] text-(--text-secondary) leading-4 mt-1 wrap-break-word">
            {toast.description}
          </p>
        )}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {toast.action && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              toast.action?.onClick();
              dismissToast(toast.id);
            }}
            className="h-7 px-2.5 text-xs"
          >
            {toast.action.label}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss notification"
          onClick={() => dismissToast(toast.id)}
          className="h-7 w-7 text-(--text-muted)"
        >
          <X className="w-3.5 h-3.5" strokeWidth={1.75} />
        </Button>
      </div>
    </div>
  );
}

export function ToastViewport() {
  const toasts = useToastStore((s) => s.toasts);

  if (toasts.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 inset-e-4 z-50 flex flex-col gap-2 items-end"
    >
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}
    </div>
  );
}

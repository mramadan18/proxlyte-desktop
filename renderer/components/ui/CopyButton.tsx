import { useState, useCallback, useRef, useEffect } from "react";
import { Check, Copy } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "./Button";
import { useToastStore } from "../../store/toastStore";
import { cn } from "./cn";

interface CopyButtonProps {
  getText: () => string | Promise<string>;
  label?: string;
  copiedLabel?: string;
  ariaLabel?: string;
  toastTitle?: string;
  disabled?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  iconOnly?: boolean;
}

export function CopyButton({
  getText,
  label = "Copy",
  copiedLabel = "Copied",
  ariaLabel,
  toastTitle,
  disabled = false,
  variant = "secondary",
  size = "sm",
  className,
  iconOnly = false,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    if (disabled) return;
    try {
      const value = await getText();
      if (!value) return;
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (toastTitle) {
        useToastStore.getState().pushToast({ tone: "success", title: toastTitle, durationMs: 2200 });
      }
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      useToastStore.getState().pushToast({
        tone: "danger",
        title: "Clipboard copy failed",
        description: "Check Windows clipboard permissions and try again.",
      });
    }
  }, [disabled, getText, toastTitle]);

  return (
    <Button
      variant={variant}
      size={iconOnly ? (size === "md" ? "icon-md" : "icon-sm") : size}
      disabled={disabled}
      onClick={() => void handleCopy()}
      aria-label={ariaLabel ?? (copied ? copiedLabel : label)}
      title={ariaLabel ?? (copied ? copiedLabel : label)}
      className={cn(
        copied && "text-(--success-text) border-(--success-border) bg-(--success-bg)",
        className,
      )}
    >
      {copied ? (
        <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
      ) : (
        <Copy className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
      )}
      {!iconOnly && <span>{copied ? copiedLabel : label}</span>}
    </Button>
  );
}

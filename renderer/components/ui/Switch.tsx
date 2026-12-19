import { cn } from "./cn";

interface SwitchProps {
  id?: string;
  checked: boolean;
  onCheckedChange: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  disabled?: boolean;
  className?: string;
}

export function Switch({
  id,
  checked,
  onCheckedChange,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  disabled = false,
  className,
}: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      disabled={disabled}
      onClick={onCheckedChange}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border p-0.5",
        "transition-colors duration-150 ease-out",
        "disabled:opacity-45 disabled:cursor-not-allowed",
        checked
          ? "bg-(--accent-solid) border-transparent"
          : "bg-(--surface-sunken) border-(--border-input) hover:border-(--text-muted)",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none block h-3.5 w-3.5 rounded-full transition-transform duration-150 ease-out",
          checked
            ? "translate-x-4 bg-(--on-accent)"
            : "translate-x-0 bg-(--text-secondary)",
        )}
      />
    </button>
  );
}

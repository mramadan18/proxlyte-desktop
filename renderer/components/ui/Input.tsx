import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "./cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
  mono?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ invalid = false, mono = false, className, type = "text", ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      aria-invalid={invalid || undefined}
      className={cn(
        "h-9 w-full rounded-lg border bg-(--surface-sunken) px-3 text-[13px] text-(--text-primary) placeholder:text-(--text-muted)",
        "transition-colors duration-150 outline-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--accent)/35 focus-visible:border-(--accent)",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        invalid
          ? "border-(--danger) focus-visible:border-(--danger) focus-visible:ring-(--danger)/25"
          : "border-(--border-input) hover:border-(--border-strong)",
        mono && "font-mono tabular-nums",
        className,
      )}
      {...props}
    />
  ),
);

Input.displayName = "Input";

import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "accent";
export type ButtonSize = "sm" | "md" | "icon-sm" | "icon-md";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-(--btn-primary-bg) text-(--btn-primary-fg) border-transparent hover:bg-(--btn-primary-hover)",
  accent:
    "bg-(--accent-solid) text-(--on-accent) border-transparent hover:bg-(--accent-solid-hover)",
  secondary:
    "bg-(--surface-card) text-(--text-primary) border-(--border-strong) hover:bg-(--surface-elevated) hover:border-(--border-input)",
  ghost:
    "bg-transparent text-(--text-secondary) border-transparent hover:bg-(--surface-hover) hover:text-(--text-primary)",
  danger:
    "bg-(--danger-bg) text-(--danger-text) border-(--danger-border) hover:bg-(--danger) hover:text-white hover:border-(--danger)",
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-9 px-3.5 text-[13px] gap-2 rounded-lg",
  "icon-sm": "h-8 w-8 rounded-lg p-0",
  "icon-md": "h-9 w-9 rounded-lg p-0",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "secondary", size = "md", type = "button", className, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center shrink-0 border font-medium whitespace-nowrap select-none cursor-pointer",
        "transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98]",
        "disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed",
        variantStyles[variant],
        sizeStyles[size],
        className,
      )}
      {...props}
    />
  ),
);

Button.displayName = "Button";

import { ListBox, Select as HeroSelect } from "@heroui/react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "./cn";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  id?: string;
  options: SelectOption[];
  value: string;
  onValueChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  mono?: boolean;
  size?: "xs" | "sm" | "md";
  variant?: "field" | "embedded";
  fullWidth?: boolean;
  className?: string;
  triggerClassName?: string;
  popoverClassName?: string;
  placement?: "bottom start" | "bottom end" | "top start" | "top end";
}

const sizeClasses: Record<NonNullable<SelectProps["size"]>, string> = {
  xs: "h-7 px-2.5 text-[12px] gap-1.5",
  sm: "h-8 px-2.5 text-[12px] gap-2",
  md: "h-9 px-3 text-[13px] gap-2",
};

/**
 * HeroUI v3 (React Aria) Select primitive styled with Proxlyte's semantic tokens.
 * Replaces native HTML <select> popups across both Dark and Light themes.
 */
export function Select({
  id,
  options,
  value,
  onValueChange,
  ariaLabel,
  placeholder = "Select",
  disabled = false,
  mono = false,
  size = "md",
  variant = "field",
  fullWidth = variant === "field",
  className,
  triggerClassName,
  popoverClassName,
  placement = "bottom start",
}: SelectProps) {
  return (
    <HeroSelect
      aria-label={ariaLabel}
      isDisabled={disabled}
      placeholder={placeholder}
      selectedKey={value || null}
      onSelectionChange={(key) => {
        if (key !== null) onValueChange(String(key));
      }}
      className={cn(
        variant === "embedded" ? "h-full shrink-0" : fullWidth ? "w-full" : "w-auto shrink-0",
        className,
      )}
    >
      <HeroSelect.Trigger
        id={id}
        className={cn(
          "inline-flex w-full items-center justify-between outline-none cursor-pointer select-none whitespace-nowrap",
          "transition-colors duration-150",
          "disabled:opacity-50 disabled:cursor-not-allowed data-[disabled=true]:opacity-50 data-[disabled=true]:cursor-not-allowed",
          variant === "field" && sizeClasses[size],
          variant === "field"
            ? "rounded-lg border border-(--border-input) bg-(--surface-sunken) text-(--text-primary) hover:border-(--border-strong) data-[open=true]:border-(--accent) data-[open=true]:ring-2 data-[open=true]:ring-(--accent)/30 focus-visible:outline-none focus-visible:border-(--accent) focus-visible:ring-2 focus-visible:ring-(--accent)/35"
            : "h-full gap-1.5 bg-(--surface-card) border-s border-(--border) px-2.5 text-[12px] text-(--text-primary) hover:bg-(--surface-hover) data-[open=true]:bg-(--surface-hover) focus-visible:outline-none focus-visible:bg-(--surface-hover)",
          mono && "font-mono tabular-nums",
          triggerClassName,
        )}
      >
        <HeroSelect.Value className="min-w-0 truncate text-start text-current data-[placeholder=true]:text-(--text-muted)" />
        <HeroSelect.Indicator className="proxlyte-select-indicator shrink-0 text-(--text-muted) transition-transform duration-150">
          <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
        </HeroSelect.Indicator>
      </HeroSelect.Trigger>

      <HeroSelect.Popover
        placement={placement}
        offset={6}
        className={cn(
          "proxlyte-popover z-50 min-w-[max(var(--trigger-width),160px)] max-h-60 overflow-y-auto",
          "rounded-lg border border-(--border-strong) bg-(--surface-elevated) p-1 text-(--text-primary) shadow-(--shadow-popover) outline-none proxlyte-scroll",
          popoverClassName,
        )}
      >
        <ListBox aria-label={ariaLabel} items={options} className="flex flex-col gap-0.5 outline-none">
          {(item) => (
            <ListBox.Item
              id={item.value}
              textValue={item.label}
              isDisabled={item.disabled}
              className={cn(
                "group flex w-full items-center justify-between gap-2.5 rounded-md px-2.5 py-1.5 text-[12px] outline-none select-none cursor-pointer",
                "transition-colors duration-100",
                "text-(--text-secondary)",
                "data-[hovered=true]:bg-(--surface-hover) data-[hovered=true]:text-(--text-primary)",
                "data-[focused=true]:bg-(--surface-active) data-[focused=true]:text-(--text-primary)",
                "data-[selected=true]:bg-(--accent-subtle) data-[selected=true]:text-(--accent-text) data-[selected=true]:font-medium",
                "data-[disabled=true]:opacity-40 data-[disabled=true]:cursor-not-allowed",
                mono && "font-mono tabular-nums",
              )}
            >
              {({ isSelected }) => (
                <>
                  <span className="truncate">{item.label}</span>
                  {isSelected && (
                    <Check
                      aria-hidden="true"
                      className="w-3.5 h-3.5 shrink-0 text-(--accent-text)"
                      strokeWidth={2}
                    />
                  )}
                </>
              )}
            </ListBox.Item>
          )}
        </ListBox>
      </HeroSelect.Popover>
    </HeroSelect>
  );
}

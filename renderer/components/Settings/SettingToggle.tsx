import { useId } from "react";
import type { LucideIcon } from "lucide-react";
import { Switch } from "../ui";

interface SettingToggleProps {
  icon: LucideIcon;
  title: string;
  description: string;
  isEnabled: boolean;
  onToggle: () => void;
  isLast?: boolean;
}

export function SettingToggle({
  icon: Icon,
  title,
  description,
  isEnabled,
  onToggle,
  isLast = false,
}: SettingToggleProps) {
  const titleId = useId();
  const descId = useId();

  return (
    <div
      className={`flex items-center justify-between gap-4 px-4 py-3.5 ${
        !isLast ? "border-b border-(--border)" : ""
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <Icon
          aria-hidden="true"
          className="w-4 h-4 mt-0.5 text-(--text-muted) shrink-0"
          strokeWidth={1.6}
        />
        <div className="flex flex-col gap-0.5 min-w-0">
          <span id={titleId} className="text-[13px] font-medium text-(--text-primary)">
            {title}
          </span>
          <span id={descId} className="text-[12px] leading-5 text-(--text-secondary)">
            {description}
          </span>
        </div>
      </div>

      <Switch
        checked={isEnabled}
        onCheckedChange={onToggle}
        ariaLabelledBy={titleId}
        ariaDescribedBy={descId}
      />
    </div>
  );
}

import { AlertCircle, X } from "lucide-react";
import { useUpdateStore } from "../../store/useUpdateStore";
import { Button } from "../ui";

/**
 * Surfaces update check/download errors inside the workspace.
 * Active download progress and "Restart to update" live in the TitleBar.
 */
export function UpdateNotification() {
  const status = useUpdateStore((s) => s.status);
  const error = useUpdateStore((s) => s.error);
  const setStatus = useUpdateStore((s) => s.setStatus);
  const setError = useUpdateStore((s) => s.setError);

  if (status !== "error") return null;

  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-4 border-b border-(--danger-border) bg-(--danger-bg) px-5 py-2 shrink-0 text-[12px]"
    >
      <div className="flex items-center gap-2 min-w-0 flex-1 text-(--danger-text)">
        <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" strokeWidth={1.6} />
        <span className="truncate">
          {error || "Update check failed. Try again from Preferences or About."}
        </span>
      </div>

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Dismiss update error"
        onClick={() => {
          setStatus("idle");
          setError(null);
        }}
        className="h-7 w-7 text-(--text-muted) shrink-0"
      >
        <X className="w-3.5 h-3.5" strokeWidth={1.75} />
      </Button>
    </div>
  );
}

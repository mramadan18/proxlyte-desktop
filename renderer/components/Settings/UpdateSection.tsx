import {
  AlertCircle,
  ArrowDownCircle,
  CheckCircle2,
  Download,
  RefreshCw,
} from "lucide-react";
import { useUpdateStore } from "../../store/useUpdateStore";
import { Button } from "../ui";

export function UpdateSection() {
  const status = useUpdateStore((s) => s.status);
  const progress = useUpdateStore((s) => s.progress);
  const version = useUpdateStore((s) => s.version);
  const error = useUpdateStore((s) => s.error);
  const message = useUpdateStore((s) => s.message);
  const setStatus = useUpdateStore((s) => s.setStatus);
  const setError = useUpdateStore((s) => s.setError);

  const handleCheck = () => {
    if (!window.api) return;
    setError(null);
    setStatus("checking");
    window.api.checkForUpdates();
  };

  const handleInstall = () => {
    window.api?.installUpdate();
  };

  const roundedProgress = Math.max(0, Math.min(100, Math.round(progress)));

  const Icon =
    status === "checking"
      ? RefreshCw
      : status === "downloading"
        ? Download
        : status === "downloaded"
          ? CheckCircle2
          : status === "available"
            ? ArrowDownCircle
            : status === "error"
              ? AlertCircle
              : RefreshCw;

  const statusText = (() => {
    switch (status) {
      case "checking":
        return "Checking for updates...";
      case "available":
        return version
          ? `Version ${version} found. Downloading in background...`
          : "Update found. Downloading in background...";
      case "not-available":
        return "You are running the latest version.";
      case "downloading":
        return `Downloading update${version ? ` v${version}` : ""} (${roundedProgress}%) in background.`;
      case "downloaded":
        return `Update${version ? ` v${version}` : ""} is ready. Restart to install silently.`;
      case "error":
        return error || message || "Failed to check for updates.";
      default:
        return "Updates download automatically in the background and install on restart or exit.";
    }
  })();

  return (
    <section className="rounded-xl border border-(--border) bg-(--surface-card) overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <Icon
            aria-hidden="true"
            className={`w-4 h-4 mt-0.5 shrink-0 ${
              status === "checking"
                ? "animate-spin text-(--text-muted)"
                : status === "error"
                  ? "text-(--danger-text)"
                  : status === "downloaded"
                    ? "text-(--success-text)"
                    : "text-(--text-muted)"
            }`}
            strokeWidth={1.6}
          />
          <div className="flex flex-col gap-0.5 min-w-0">
            <h2 className="text-[13px] font-medium text-(--text-primary)">Software updates</h2>
            <p
              role={status === "error" ? "alert" : "status"}
              className={`text-[12px] leading-5 wrap-break-word ${
                status === "error" ? "text-(--danger-text)" : "text-(--text-secondary)"
              }`}
            >
              {statusText}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {status === "downloaded" ? (
            <Button variant="accent" size="sm" onClick={handleInstall}>
              Restart to update
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={status === "checking" || status === "downloading"}
              onClick={handleCheck}
            >
              {status === "checking" ? "Checking..." : "Check for updates"}
            </Button>
          )}
        </div>
      </div>

      {status === "downloading" && (
        <div className="px-4 pb-4 flex items-center gap-3">
          <progress
            className="proxlyte-progress"
            value={roundedProgress}
            max={100}
            aria-label="Update download progress"
          />
          <span className="font-mono text-[11px] tabular-nums text-(--text-muted) shrink-0">
            {roundedProgress}%
          </span>
        </div>
      )}
    </section>
  );
}

import { ExternalLink } from "lucide-react";
import { Button, CopyButton, Dialog, ProxlyteMark } from "../ui";
import { useAppInfo } from "../../hooks/useAppInfo";
import { useUpdateStore } from "../../store/useUpdateStore";

const AUTHOR_NAME = "Mohamed Ramadan";
const PORTFOLIO_URL = "https://mahmouddev.online";
const PORTFOLIO_LABEL = "mahmouddev.online";
const REPO_URL = "https://github.com/mramadan18/proxlyte-desktop";
const REPO_LABEL = "github.com/mramadan18/proxlyte-desktop";

interface AboutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AboutDialog({ open, onOpenChange }: AboutDialogProps) {
  const info = useAppInfo();
  const status = useUpdateStore((s) => s.status);
  const progress = useUpdateStore((s) => s.progress);
  const version = useUpdateStore((s) => s.version);
  const error = useUpdateStore((s) => s.error);
  const setStatus = useUpdateStore((s) => s.setStatus);
  const setError = useUpdateStore((s) => s.setError);

  const roundedProgress = Math.max(0, Math.min(100, Math.round(progress)));

  const updateLine = (() => {
    switch (status) {
      case "checking":
        return "Checking for updates...";
      case "available":
        return version ? `Downloading v${version}...` : "Downloading update...";
      case "downloading":
        return `Downloading${version ? ` v${version}` : ""} (${roundedProgress}%)`;
      case "downloaded":
        return `Update${version ? ` v${version}` : ""} ready to install`;
      case "not-available":
        return "You are on the latest version";
      case "error":
        return error || "Failed to check for updates";
      default:
        return "Updates download automatically in the background";
    }
  })();

  const handleCheck = () => {
    if (!window.api) return;
    setError(null);
    setStatus("checking");
    window.api.checkForUpdates();
  };

  const openInBrowser = (url: string) => {
    void window.api?.openExternal(url);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="About Proxlyte"
      className="w-[min(420px,calc(100vw-32px))]"
      footer={
        <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Brand & Version */}
        <div className="flex flex-col items-center text-center gap-2 pt-1">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-(--border-strong) bg-(--surface-sunken)">
            <ProxlyteMark className="w-6 h-6 text-(--text-primary)" />
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[16px] font-semibold text-(--text-primary) leading-tight">
              Proxlyte
            </span>
            <span className="font-mono text-[12px] tabular-nums text-(--text-secondary)">
              {info?.version ? `Version ${info.version}` : "Version unavailable"}
            </span>
          </div>

          {status === "downloaded" ? (
            <Button
              variant="accent"
              size="sm"
              className="mt-1"
              onClick={() => window.api?.installUpdate()}
            >
              Restart to update
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="mt-1"
              disabled={status === "checking" || status === "downloading"}
              onClick={handleCheck}
            >
              {status === "checking" ? "Checking..." : "Check for updates"}
            </Button>
          )}

          {status === "downloading" && (
            <progress
              className="proxlyte-progress max-w-55 mt-1"
              value={roundedProgress}
              max={100}
              aria-label="Update download progress"
            />
          )}

          <p
            role={status === "error" ? "alert" : "status"}
            className={`text-[12px] leading-4 ${
              status === "error" ? "text-(--danger-text)" : "text-(--text-muted)"
            }`}
          >
            {updateLine}
          </p>
        </div>

        {/* Author & Links */}
        <dl className="divide-y divide-(--border) rounded-lg border border-(--border) bg-(--surface-sunken)/60 text-[12px]">
          <div className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-x-2.5 px-3 py-2.5">
            <dt className="text-(--text-muted)">Author</dt>
            <dd className="text-(--text-primary) font-medium truncate">{AUTHOR_NAME}</dd>
            <span aria-hidden="true" className="w-6" />
          </div>

          <div className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-x-2.5 px-3 py-2">
            <dt className="text-(--text-muted)">Portfolio</dt>
            <dd className="min-w-0">
              <a
                href={PORTFOLIO_URL}
                onClick={(e) => {
                  e.preventDefault();
                  openInBrowser(PORTFOLIO_URL);
                }}
                title="Open portfolio in browser"
                className="inline-flex max-w-full items-center gap-1.5 font-mono text-(--accent-text) hover:underline cursor-pointer"
              >
                <span className="truncate">{PORTFOLIO_LABEL}</span>
                <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={1.75} />
              </a>
            </dd>
            <CopyButton
              getText={() => PORTFOLIO_URL}
              iconOnly
              variant="ghost"
              ariaLabel="Copy portfolio URL"
              toastTitle="Portfolio URL copied"
              className="h-6 w-6 shrink-0"
            />
          </div>

          <div className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-x-2.5 px-3 py-2">
            <dt className="text-(--text-muted)">GitHub</dt>
            <dd className="min-w-0">
              <a
                href={REPO_URL}
                onClick={(e) => {
                  e.preventDefault();
                  openInBrowser(REPO_URL);
                }}
                title="Open repository in browser"
                className="inline-flex max-w-full items-center gap-1.5 font-mono text-(--accent-text) hover:underline cursor-pointer"
              >
                <span className="truncate">{REPO_LABEL}</span>
                <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={1.75} />
              </a>
            </dd>
            <CopyButton
              getText={() => REPO_URL}
              iconOnly
              variant="ghost"
              ariaLabel="Copy repository URL"
              toastTitle="Repository URL copied"
              className="h-6 w-6 shrink-0"
            />
          </div>
        </dl>

        <p className="text-center text-[11px] text-(--text-muted)">
          Copyright © 2027 {AUTHOR_NAME}
        </p>
      </div>
    </Dialog>
  );
}

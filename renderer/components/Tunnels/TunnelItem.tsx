import { useRouter } from "next/router";
import { memo, useEffect, useId, useMemo, useRef, useState, type PointerEventHandler } from "react";
import { ListBox, Popover } from "@heroui/react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ExternalLink,
  Globe,
  GripVertical,
  Play,
  Square,
  Terminal,
  Trash2,
} from "lucide-react";
import { useTunnelStore, type Tunnel } from "../../store/tunnelStore";
import { useSettingsStore } from "../../store/settingsStore";
import { useToastStore } from "../../store/toastStore";
import { normalizeDomain, parsePort } from "../../../shared/tunnelValidation";
import {
  Badge,
  Button,
  ConfirmDialog,
  CopyButton,
  Input,
  Select,
  StatusDot,
  cn,
} from "../ui";

const DEFAULT_PORTS = ["3000", "5173", "8000", "8080", "5000"];

interface TunnelItemProps {
  tunnel: Tunnel;
  index: number;
  onDragPointerDown: PointerEventHandler<HTMLButtonElement>;
  onMove: (direction: -1 | 1) => void;
}

export const TunnelItem = memo(function TunnelItem({ tunnel, index, onDragPointerDown, onMove }: TunnelItemProps) {
  const router = useRouter();
  const customPorts = useSettingsStore((s) => s.settings.customPorts);
  const customDomainsSetting = useSettingsStore((s) => s.settings.customDomains);
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  const updateTunnel = useTunnelStore((s) => s.updateTunnel);
  const removeTunnel = useTunnelStore((s) => s.removeTunnel);
  const restoreTunnel = useTunnelStore((s) => s.restoreTunnel);
  const toggleTunnelStatus = useTunnelStore((s) => s.toggleTunnelStatus);
  const isAuthenticated = useTunnelStore((s) => s.isAuthenticated);
  const isCloudflaredInstalled = useTunnelStore((s) => s.isCloudflaredInstalled);
  const loginCloudflared = useTunnelStore((s) => s.loginCloudflared);

  const parsedPort = parsePort(tunnel.port);
  const duplicatePortCount = useTunnelStore((s) => {
    if (!parsedPort) return 0;
    return s.tunnels.filter((t) => t.id !== tunnel.id && parsePort(t.port) === parsedPort)
      .length;
  });

  const [mounted, setMounted] = useState(false);
  const [portMenuOpen, setPortMenuOpen] = useState(false);
  const [useOneOffDomain, setUseOneOffDomain] = useState(false);
  const [subdomainHint, setSubdomainHint] = useState("");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const portWrapperRef = useRef<HTMLDivElement>(null);
  const portPopoverRef = useRef<HTMLDivElement>(null);
  const labelInputId = useId();
  const portInputId = useId();
  const modeSelectId = useId();
  const subdomainInputId = useId();

  const commonPorts = customPorts?.length ? customPorts : DEFAULT_PORTS;
  const customDomains = customDomainsSetting || [];

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!portMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        !portWrapperRef.current?.contains(target) &&
        !portPopoverRef.current?.contains(target)
      ) {
        setPortMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [portMenuOpen]);

  const isActive =
    tunnel.status === "running" ||
    tunnel.status === "starting" ||
    tunnel.status === "reconnecting";

  const showOneOffInput = customDomains.length === 0 || useOneOffDomain;

  const fullCustomHostname = useMemo(() => {
    if (tunnel.domainType !== "custom") return undefined;
    if (showOneOffInput) {
      return normalizeDomain(tunnel.baseDomain);
    }
    if (!tunnel.baseDomain) return undefined;
    return normalizeDomain([tunnel.subdomain, tunnel.baseDomain].filter(Boolean).join("."));
  }, [tunnel.domainType, tunnel.subdomain, tunnel.baseDomain, showOneOffInput]);

  const canSaveOneOffDomain = Boolean(
    showOneOffInput &&
      fullCustomHostname &&
      !customDomains.includes(fullCustomHostname),
  );

  const blockingIssue = useMemo(() => {
    if (!isCloudflaredInstalled) return "Install cloudflared and add it to PATH before publishing.";
    if (!parsedPort) return "Enter a valid local port between 1 and 65535.";
    if (tunnel.domainType === "custom") {
      if (!isAuthenticated) return "Sign in to Cloudflare to publish custom domains.";
      if (!tunnel.baseDomain.trim()) {
        return showOneOffInput
          ? "Enter a hostname such as api.example.com."
          : "Select a saved domain or type a one-off hostname.";
      }
      if (!fullCustomHostname) {
        return showOneOffInput
          ? "Enter a valid hostname without protocol or port (e.g. api.example.com)."
          : "Enter a valid subdomain (letters, numbers, and hyphens).";
      }
    }
    return null;
  }, [
    isCloudflaredInstalled,
    parsedPort,
    tunnel.domainType,
    isAuthenticated,
    tunnel.baseDomain,
    showOneOffInput,
    fullCustomHostname,
  ]);

  const handleSaveOneOffDomain = () => {
    if (!fullCustomHostname || customDomains.includes(fullCustomHostname)) return;
    updateSetting("customDomains", [...customDomains, fullCustomHostname]);
    updateTunnel(tunnel.id, { subdomain: "", baseDomain: fullCustomHostname });
    setUseOneOffDomain(false);
    useToastStore.getState().pushToast({
      tone: "success",
      title: `Saved ${fullCustomHostname} to Domains`,
      durationMs: 2600,
    });
  };

  const canPublish = blockingIssue === null;
  const displayName =
    tunnel.label?.trim() || (parsedPort ? `localhost:${parsedPort}` : "New tunnel");

  const handlePublishToggle = () => {
    void toggleTunnelStatus(tunnel.id);
  };

  const handleDeleteClick = () => {
    if (isActive) {
      setConfirmDeleteOpen(true);
      return;
    }
    const snapshot = { ...tunnel };
    removeTunnel(tunnel.id);
    useToastStore.getState().pushToast({
      tone: "neutral",
      title: `Removed ${snapshot.label?.trim() ? `"${snapshot.label.trim()}"` : `port ${snapshot.port || "tunnel"}`}`,
      durationMs: 5000,
      action: {
        label: "Undo",
        onClick: () => restoreTunnel(snapshot, index),
      },
    });
  };

  const handleConfirmDeleteRunning = async () => {
    try {
      await window.api?.stopTunnel(tunnel.id);
    } catch {
      // Proceed to remove local configuration only if stop fails
    }
    removeTunnel(tunnel.id);
    useToastStore.getState().pushToast({
      tone: "neutral",
      title: "Tunnel stopped and removed",
      durationMs: 3000,
    });
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      const ok = await loginCloudflared();
      useToastStore.getState().pushToast(
        ok
          ? { tone: "success", title: "Cloudflare account connected" }
          : { tone: "warning", title: "Cloudflare sign-in cancelled" },
      );
    } catch {
      useToastStore.getState().pushToast({
        tone: "danger",
        title: "Cloudflare sign-in failed",
        description: "Verify cloudflared is installed and reachable.",
      });
    } finally {
      setSigningIn(false);
    }
  };

  if (!mounted) {
    return (
      <div className="h-29 rounded-xl border border-(--border) bg-(--surface-card)" />
    );
  }

  const statusTone =
    tunnel.status === "running"
      ? "live"
      : tunnel.status === "starting" || tunnel.status === "reconnecting"
        ? "connecting"
        : tunnel.status === "error"
          ? "error"
          : "idle";

  const statusLabel =
    tunnel.status === "running"
      ? "Live"
      : tunnel.status === "starting"
        ? "Starting"
        : tunnel.status === "reconnecting"
          ? "Reconnecting"
          : tunnel.status === "error"
            ? "Error"
            : "Stopped";

  return (
    <>
      <article
        className={cn(
          "rounded-xl border bg-(--surface-card) shadow-(--shadow-card) transition-colors duration-150",
          tunnel.status === "running" && "border-(--success-border)",
          (tunnel.status === "starting" || tunnel.status === "reconnecting") &&
            "border-(--warning-border)",
          tunnel.status === "error" && "border-(--danger-border)",
          tunnel.status === "stopped" && "border-(--border) hover:border-(--border-strong)",
        )}
      >
        {/* Header: plain clear title, status, and primary action */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-(--border)">
          <div className="flex items-center gap-2.5 min-w-0">
            <button type="button" onPointerDown={onDragPointerDown}
              onKeyDown={(event) => {
                if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                  event.preventDefault();
                  onMove(event.key === "ArrowUp" ? -1 : 1);
                }
              }}
              aria-label={`Reorder ${tunnel.label?.trim() || `port ${tunnel.port}`}`}
              title="Drag to reorder; use arrow keys to move"
              className="shrink-0 touch-none cursor-grab active:cursor-grabbing rounded text-(--text-muted) hover:text-(--text-primary)">
              <GripVertical aria-hidden="true" className="w-4 h-4" />
            </button>
            <StatusDot tone={statusTone} />
            <span
              className={cn(
                "text-[13px] font-medium text-(--text-primary) truncate",
                !tunnel.label?.trim() && "font-mono tabular-nums",
              )}
            >
              {displayName}
            </span>
            <Badge
              tone={
                tunnel.status === "running"
                  ? "success"
                  : tunnel.status === "starting" || tunnel.status === "reconnecting"
                    ? "warning"
                    : tunnel.status === "error"
                      ? "danger"
                      : "neutral"
              }
            >
              {statusLabel}
            </Badge>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isActive ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void router.push(`/inspector?tunnel=${encodeURIComponent(tunnel.id)}`)}
                  aria-label="Inspect tunnel traffic"
                >
                  <Activity className="w-3.5 h-3.5" strokeWidth={1.6} />
                  <span className="hidden sm:inline">Inspect</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void router.push(`/logs?tunnel=${encodeURIComponent(tunnel.id)}`)}
                  aria-label="View tunnel logs"
                >
                  <Terminal className="w-3.5 h-3.5" strokeWidth={1.6} />
                  <span className="hidden sm:inline">Logs</span>
                </Button>
                <Button variant="danger" size="sm" onClick={handlePublishToggle}>
                  <Square className="w-3 h-3 fill-current" strokeWidth={1.75} />
                  <span>Stop</span>
                </Button>
              </>
            ) : (
              <Button
                variant="accent"
                size="sm"
                disabled={!canPublish}
                onClick={handlePublishToggle}
                title={blockingIssue ?? "Start publishing this tunnel"}
              >
                <Play className="w-3 h-3 fill-current" strokeWidth={1.75} />
                <span>Publish</span>
              </Button>
            )}

            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleDeleteClick}
              aria-label={`Remove ${displayName}`}
              title="Remove tunnel"
              className="text-(--text-muted) hover:text-(--danger-text) hover:bg-(--danger-bg)"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.6} />
            </Button>
          </div>
        </div>

        {/* Body: active route strip OR honest editable fields */}
        {isActive ? (
          <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
              <span className="inline-flex items-center rounded-md border border-(--border) bg-(--surface-sunken) px-2.5 py-1 font-mono text-[12px] font-medium tabular-nums text-(--text-primary)">
                localhost:{tunnel.port}
              </span>
              <ArrowRight
                aria-hidden="true"
                className="w-3.5 h-3.5 text-(--text-muted) shrink-0"
                strokeWidth={1.75}
              />
              {tunnel.publicUrl ? (
                <a
                  href={tunnel.publicUrl}
                  onClick={(e) => {
                    e.preventDefault();
                    void window.api?.openExternal(tunnel.publicUrl!);
                  }}
                  className="inline-flex items-center gap-1.5 font-mono text-[12px] font-medium text-(--accent-text) hover:underline truncate min-w-0 max-w-full"
                  title="Open in default browser"
                >
                  <span className="truncate">{tunnel.publicUrl.replace("https://", "")}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                </a>
              ) : (
                <span className="text-[12px] text-(--text-secondary)">
                  {tunnel.status === "reconnecting"
                    ? "Re-establishing Cloudflare edge connection"
                    : "Provisioning public URL"}
                </span>
              )}
            </div>

            {tunnel.publicUrl && (
              <div className="flex items-center gap-1.5 shrink-0">
                <CopyButton
                  getText={() => tunnel.publicUrl ?? ""}
                  label="Copy URL"
                  copiedLabel="Copied"
                  ariaLabel="Copy public tunnel URL"
                  toastTitle="Tunnel URL copied"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void window.api?.openExternal(tunnel.publicUrl!)}
                  aria-label="Open tunnel URL in browser"
                >
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.6} />
                  <span className="hidden sm:inline">Open</span>
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="px-4 py-3.5 flex flex-col gap-3">
            {/* Full-width error banner */}
            {tunnel.status === "error" && (
              <div
                role="alert"
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-(--danger-border) bg-(--danger-bg) px-3.5 py-2.5 text-[12px] text-(--danger-text)"
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.6} />
                  <span className="wrap-break-word leading-5">
                    {tunnel.error || "Failed to start tunnel. Review the console logs for details."}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void router.push(`/logs?tunnel=${encodeURIComponent(tunnel.id)}`)}
                  className="h-7 px-2.5 text-xs shrink-0"
                >
                  View logs
                </Button>
              </div>
            )}

            {/* Three honest, clearly labeled editable fields */}
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_124px_164px] gap-3 items-start">
              {/* Name */}
              <div className="flex flex-col gap-1.5 min-w-0">
                <label
                  htmlFor={labelInputId}
                  className="text-[12px] font-medium text-(--text-secondary)"
                >
                  Name <span className="text-(--text-muted) font-normal">(optional)</span>
                </label>
                <Input
                  id={labelInputId}
                  value={tunnel.label ?? ""}
                  onChange={(e) => updateTunnel(tunnel.id, { label: e.target.value })}
                  placeholder="e.g. API, Frontend"
                />
              </div>

              {/* Port with HeroUI Popover + ListBox suggestions */}
              <div className="relative flex flex-col gap-1.5">
                <label
                  htmlFor={portInputId}
                  className="text-[12px] font-medium text-(--text-secondary)"
                >
                  Local port
                </label>
                <div ref={portWrapperRef} className="relative flex items-center">
                  <Input
                    id={portInputId}
                    mono
                    inputMode="numeric"
                    placeholder="3000"
                    invalid={Boolean(tunnel.port.trim() && !parsedPort)}
                    value={tunnel.port}
                    aria-expanded={portMenuOpen}
                    onChange={(e) => updateTunnel(tunnel.id, { port: e.target.value.trim() })}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setPortMenuOpen(true);
                      } else if (e.key === "Escape") {
                        setPortMenuOpen(false);
                      }
                    }}
                    className="pe-8"
                  />
                  <button
                    type="button"
                    aria-label="Choose saved port"
                    aria-expanded={portMenuOpen}
                    onClick={() => setPortMenuOpen((prev) => !prev)}
                    className="absolute inset-e-1 flex h-7 w-7 items-center justify-center rounded-md text-(--text-muted) hover:text-(--text-primary) hover:bg-(--surface-hover) cursor-pointer"
                  >
                    <ChevronDown
                      className={cn(
                        "w-3.5 h-3.5 transition-transform duration-150",
                        portMenuOpen && "rotate-180",
                      )}
                      strokeWidth={1.75}
                    />
                  </button>
                </div>

                <Popover.Content
                  ref={portPopoverRef}
                  triggerRef={portWrapperRef}
                  isOpen={portMenuOpen}
                  onOpenChange={setPortMenuOpen}
                  placement="bottom start"
                  offset={6}
                  isNonModal
                  shouldCloseOnInteractOutside={(el) =>
                    !portWrapperRef.current?.contains(el)
                  }
                  className="proxlyte-popover z-50 min-w-[max(var(--trigger-width),140px)] max-h-56 overflow-y-auto rounded-lg border border-(--border-strong) bg-(--surface-elevated) p-1 text-(--text-primary) shadow-(--shadow-popover) outline-none proxlyte-scroll"
                >
                  <ListBox
                    aria-label="Saved port suggestions"
                    selectionMode="single"
                    disallowEmptySelection
                    selectedKeys={tunnel.port ? [tunnel.port] : []}
                    onSelectionChange={(keys) => {
                      if (keys === "all") return;
                      const selected = Array.from(keys)[0];
                      if (selected !== undefined) {
                        updateTunnel(tunnel.id, { port: String(selected) });
                      }
                      setPortMenuOpen(false);
                    }}
                    onAction={(key) => {
                      updateTunnel(tunnel.id, { port: String(key) });
                      setPortMenuOpen(false);
                    }}
                    className="flex flex-col gap-0.5 outline-none"
                  >
                    {commonPorts.map((port) => (
                      <ListBox.Item
                        key={port}
                        id={port}
                        textValue={port}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 font-mono text-[12px] tabular-nums outline-none select-none cursor-pointer",
                          "transition-colors duration-100",
                          "text-(--text-secondary)",
                          "data-[hovered=true]:bg-(--surface-hover) data-[hovered=true]:text-(--text-primary)",
                          "data-[focused=true]:bg-(--surface-active) data-[focused=true]:text-(--text-primary)",
                          "data-[selected=true]:bg-(--accent-subtle) data-[selected=true]:text-(--accent-text) data-[selected=true]:font-medium",
                        )}
                      >
                        {({ isSelected }) => (
                          <>
                            <span>{port}</span>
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
                    ))}
                  </ListBox>
                </Popover.Content>
              </div>

              {/* Domain mode */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={modeSelectId}
                  className="text-[12px] font-medium text-(--text-secondary)"
                >
                  Domain
                </label>
                <Select
                  id={modeSelectId}
                  ariaLabel="Domain mode"
                  value={tunnel.domainType}
                  options={[
                    { value: "random", label: "Quick link" },
                    { value: "custom", label: "Custom domain" },
                  ]}
                  onValueChange={(next) => {
                    const val = next as "random" | "custom";
                    setSubdomainHint("");
                    updateTunnel(tunnel.id, {
                      domainType: val,
                      baseDomain: val === "custom" ? customDomains[0] || "" : "",
                    });
                  }}
                />
              </div>
            </div>

            {/* Custom hostname row — works for one-off or saved domains */}
            {tunnel.domainType === "custom" && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={subdomainInputId}
                    className="text-[12px] font-medium text-(--text-secondary)"
                  >
                    Custom hostname
                  </label>
                  {customDomains.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubdomainHint("");
                        if (useOneOffDomain) {
                          setUseOneOffDomain(false);
                          updateTunnel(tunnel.id, {
                            baseDomain: customDomains[0] || "",
                            subdomain: "",
                          });
                        } else {
                          setUseOneOffDomain(true);
                          updateTunnel(tunnel.id, {
                            baseDomain: [tunnel.subdomain, tunnel.baseDomain]
                              .filter(Boolean)
                              .join("."),
                            subdomain: "",
                          });
                        }
                      }}
                      className="text-[11px] font-medium text-(--accent-text) hover:underline cursor-pointer"
                    >
                      {useOneOffDomain ? "Use saved domain" : "Type one-off hostname"}
                    </button>
                  )}
                </div>

                {showOneOffInput ? (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Globe
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-s-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-(--text-muted)"
                        strokeWidth={1.6}
                      />
                      <Input
                        id={subdomainInputId}
                        mono
                        placeholder="e.g. api.example.com"
                        value={tunnel.baseDomain}
                        invalid={Boolean(tunnel.baseDomain.trim() && !fullCustomHostname)}
                        onChange={(e) => {
                          setSubdomainHint("");
                          updateTunnel(tunnel.id, {
                            subdomain: "",
                            baseDomain: e.target.value.trim().toLowerCase(),
                          });
                        }}
                        className="ps-9"
                      />
                    </div>
                    <Button
                      variant="secondary"
                      size="md"
                      disabled={!canSaveOneOffDomain}
                      onClick={handleSaveOneOffDomain}
                      title="Save this domain for quick reuse later"
                    >
                      Save
                    </Button>
                  </div>
                ) : (
                  <div className="flex h-9 items-center overflow-hidden rounded-lg border border-(--border-input) bg-(--surface-sunken) focus-within:border-(--accent) focus-within:ring-2 focus-within:ring-(--accent)/35">
                    <input
                      id={subdomainInputId}
                      type="text"
                      placeholder="subdomain (optional)"
                      value={tunnel.subdomain}
                      onChange={(e) => {
                        const raw = e.target.value.toLowerCase();
                        if (/^[a-z0-9-]*$/.test(raw)) {
                          setSubdomainHint("");
                          updateTunnel(tunnel.id, { subdomain: raw });
                        } else {
                          setSubdomainHint("Use lowercase letters, numbers, and hyphens only.");
                        }
                      }}
                      className="h-full min-w-25 flex-1 bg-transparent px-3 font-mono text-[12px] text-(--text-primary) placeholder:text-(--text-muted) outline-none focus-visible:outline-none"
                    />
                    <span aria-hidden="true" className="text-(--text-muted) font-mono text-[12px] px-0.5">
                      .
                    </span>
                    <Select
                      ariaLabel="Base domain"
                      variant="embedded"
                      mono
                      placement="bottom end"
                      value={tunnel.baseDomain}
                      options={customDomains.map((domain) => ({ value: domain, label: domain }))}
                      onValueChange={(domain) => updateTunnel(tunnel.id, { baseDomain: domain })}
                      triggerClassName="max-w-45"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Inline validation / warnings — shown only when relevant */}
            {(subdomainHint || blockingIssue || duplicatePortCount > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="flex flex-col gap-0.5">
                  {subdomainHint && (
                    <span className="text-(--warning-text)">{subdomainHint}</span>
                  )}
                  {blockingIssue && tunnel.status !== "error" && (
                    <span className="text-(--text-secondary)">{blockingIssue}</span>
                  )}
                  {duplicatePortCount > 0 && parsedPort && (
                    <span className="text-(--warning-text)">
                      Port {parsedPort} is also configured on {duplicatePortCount}{" "}
                      {duplicatePortCount === 1 ? "other tunnel" : "other tunnels"}.
                    </span>
                  )}
                </div>

                {tunnel.domainType === "custom" && !isAuthenticated && isCloudflaredInstalled && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={signingIn}
                    onClick={() => void handleSignIn()}
                    className="h-7 px-2.5 text-xs"
                  >
                    {signingIn ? "Signing in..." : "Sign in to Cloudflare"}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </article>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Stop and remove tunnel"
        description={`"${displayName}" is currently active. Removing it will close the public URL immediately.`}
        confirmLabel="Stop and remove"
        tone="danger"
        onConfirm={() => void handleConfirmDeleteRunning()}
      />
    </>
  );
});

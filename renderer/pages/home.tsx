import Head from "next/head";
import { useMemo, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { AlertTriangle, Network, Plus, RefreshCw, Search, Square } from "lucide-react";
import { useTunnelStore } from "../store/tunnelStore";
import { useToastStore } from "../store/toastStore";
import { TunnelItem } from "../components/Tunnels/TunnelItem";
import { Button, CopyButton, EmptyState, Input } from "../components/ui";
import type { Tunnel } from "../store/tunnelStore";

function SortableTunnel({ tunnel, index, onMove }: { tunnel: Tunnel; index: number; onMove: (direction: -1 | 1) => void }) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={tunnel.id} dragListener={false} dragControls={controls}
      whileDrag={{ scale: 1.015, zIndex: 10, boxShadow: "0 12px 28px rgba(0,0,0,0.24)" }}
      transition={{ type: "spring", stiffness: 450, damping: 36 }}
      className="relative rounded-xl list-none">
      <TunnelItem tunnel={tunnel} index={index} onDragPointerDown={(event) => controls.start(event)} onMove={onMove} />
    </Reorder.Item>
  );
}

const WINGET_CMD = "winget install --id Cloudflare.cloudflared";

export default function HomePage() {
  const tunnels = useTunnelStore((s) => s.tunnels);
  const addTunnel = useTunnelStore((s) => s.addTunnel);
  const stopAllTunnels = useTunnelStore((s) => s.stopAllTunnels);
  const isCloudflaredInstalled = useTunnelStore((s) => s.isCloudflaredInstalled);
  const checkCloudflared = useTunnelStore((s) => s.checkCloudflared);
  const moveTunnel = useTunnelStore((s) => s.moveTunnel);

  const [searchQuery, setSearchQuery] = useState("");
  const [checkingCli, setCheckingCli] = useState(false);
  const [stoppingAll, setStoppingAll] = useState(false);

  const liveCount = tunnels.filter((t) => t.status === "running").length;
  const connectingCount = tunnels.filter(
    (t) => t.status === "starting" || t.status === "reconnecting",
  ).length;
  const activeCount = liveCount + connectingCount;

  const filteredTunnels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tunnels;
    return tunnels.filter(
      (t) =>
        (t.label?.toLowerCase().includes(q) ?? false) ||
        t.port.includes(q) ||
        t.subdomain.toLowerCase().includes(q) ||
        t.baseDomain.toLowerCase().includes(q) ||
        (t.publicUrl?.toLowerCase().includes(q) ?? false),
    );
  }, [tunnels, searchQuery]);

  const handleRecheck = async () => {
    setCheckingCli(true);
    try {
      await checkCloudflared();
      const installed = useTunnelStore.getState().isCloudflaredInstalled;
      useToastStore.getState().pushToast({
        tone: installed ? "success" : "warning",
        title: installed ? "cloudflared detected" : "cloudflared still not found",
        description: installed
          ? "You can publish tunnels now."
          : "Ensure cloudflared is on your Windows PATH, then retry.",
      });
    } finally {
      setCheckingCli(false);
    }
  };

  const handleStopAll = async () => {
    setStoppingAll(true);
    try {
      await stopAllTunnels();
      useToastStore.getState().pushToast({
        tone: "neutral",
        title: "Stopped all active tunnels",
        durationMs: 2600,
      });
    } catch {
      useToastStore.getState().pushToast({
        tone: "danger",
        title: "Could not stop all tunnels",
      });
    } finally {
      setStoppingAll(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <Head>
        <title>Tunnels - Proxlyte</title>
      </Head>

      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-(--border) pb-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-(--text-primary) leading-tight">
              Tunnels
            </h1>
            <span className="font-mono text-[12px] tabular-nums text-(--text-muted)">
              {liveCount > 0
                ? `${liveCount} live${connectingCount > 0 ? ` · ${connectingCount} connecting` : ""} · ${tunnels.length} total`
                : connectingCount > 0
                  ? `${connectingCount} connecting · ${tunnels.length} total`
                  : `${tunnels.length} ${tunnels.length === 1 ? "tunnel" : "tunnels"}`}
            </span>
          </div>
          <p className="text-[13px] text-(--text-secondary)">
            Expose local servers with Cloudflare Tunnel.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              disabled={stoppingAll}
              onClick={() => void handleStopAll()}
            >
              <Square className="w-3 h-3 fill-current" strokeWidth={1.75} />
              <span>{stoppingAll ? "Stopping..." : "Stop all"}</span>
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={addTunnel}>
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            <span>New tunnel</span>
          </Button>
        </div>
      </div>

      {/* Onboarding banner when cloudflared is missing */}
      {!isCloudflaredInstalled && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-xl border border-(--warning-border) bg-(--warning-bg) p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertTriangle
                aria-hidden="true"
                className="w-4 h-4 text-(--warning-text) shrink-0 mt-0.5"
                strokeWidth={1.75}
              />
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="text-[13px] font-medium text-(--text-primary)">
                  cloudflared CLI is not detected
                </h2>
                <p className="text-[12px] leading-5 text-(--text-secondary)">
                  Proxlyte requires Cloudflare's <code className="font-mono">cloudflared</code> binary on your Windows PATH to open tunnels. Run the command below in PowerShell, then re-check.
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={checkingCli}
              onClick={() => void handleRecheck()}
            >
              <RefreshCw
                className={checkingCli ? "w-3.5 h-3.5 animate-spin" : "w-3.5 h-3.5"}
                strokeWidth={1.75}
              />
              <span>{checkingCli ? "Checking..." : "Re-check"}</span>
            </Button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-(--border) bg-(--surface-card) px-3 py-2">
            <code className="font-mono text-[12px] text-(--text-primary) truncate select-all">
              {WINGET_CMD}
            </code>
            <CopyButton
              getText={() => WINGET_CMD}
              label="Copy"
              ariaLabel="Copy winget install command"
              toastTitle="Install command copied"
              className="h-7 px-2.5 text-xs shrink-0"
            />
          </div>
        </div>
      )}

      {/* Search bar appears when managing 4+ tunnels */}
      {tunnels.length >= 4 && (
        <div className="relative max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute inset-s-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-(--text-muted)"
            strokeWidth={1.6}
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by label, port, or hostname"
            aria-label="Filter tunnels"
            className="ps-9"
          />
        </div>
      )}

      {/* Tunnels list */}
      {tunnels.length === 0 ? (
        <div className="rounded-xl border border-dashed border-(--border-strong) bg-(--surface-card)/60">
          <EmptyState
            icon={Network}
            title="No tunnels configured"
            description="Create a tunnel to map a local port such as 3000 or 5173 to an HTTPS public URL."
            action={
              <Button variant="primary" size="sm" onClick={addTunnel}>
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>Create first tunnel</span>
              </Button>
            }
          />
        </div>
      ) : filteredTunnels.length === 0 ? (
        <div className="rounded-xl border border-(--border) bg-(--surface-card)">
          <EmptyState
            icon={Search}
            title="No matching tunnels"
            description={`No tunnels match "${searchQuery}".`}
            action={
              <Button variant="secondary" size="sm" onClick={() => setSearchQuery("")}>
                Clear search
              </Button>
            }
          />
        </div>
      ) : (
        <Reorder.Group axis="y" values={filteredTunnels.map((tunnel) => tunnel.id)}
          onReorder={(next) => {
            const previous = filteredTunnels.map((tunnel) => tunnel.id);
            const changed = next.findIndex((id, index) => id !== previous[index]);
            if (changed !== -1) moveTunnel(next[changed], previous[changed]);
          }}
          className="flex flex-col gap-3">
          {filteredTunnels.map((tunnel, visibleIndex) => (
              <SortableTunnel key={tunnel.id}
                tunnel={tunnel}
                index={tunnels.findIndex((t) => t.id === tunnel.id)}
                onMove={(direction) => {
                  const target = filteredTunnels[visibleIndex + direction];
                  if (target) moveTunnel(tunnel.id, target.id);
                }}
              />
          ))}
        </Reorder.Group>
      )}
    </div>
  );
}

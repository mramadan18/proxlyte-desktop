import Link from "next/link";
import { useRouter } from "next/router";
import { Activity, Globe, Network, Settings, Terminal } from "lucide-react";
import { useTunnelStore } from "../../store/tunnelStore";
import { useSettingsStore } from "../../store/settingsStore";
import { useTrafficStore } from "../../store/trafficStore";
import { useLogsStore } from "../../store/logsStore";
import { TrafficChart } from "../Dashboard/TrafficChart";
import { cn } from "../ui";

const NAV_ITEMS = [
  { id: "home", label: "Tunnels", icon: Network, href: "/home", shortcut: "1" },
  { id: "domains", label: "Domains", icon: Globe, href: "/domains", shortcut: "2" },
  { id: "inspector", label: "Inspector", icon: Activity, href: "/inspector", shortcut: "3" },
  { id: "logs", label: "Console", icon: Terminal, href: "/logs", shortcut: "4" },
  { id: "settings", label: "Preferences", icon: Settings, href: "/settings", shortcut: "5" },
] as const;

export function Sidebar() {
  const router = useRouter();
  const activeTunnelCount = useTunnelStore(
    (s) => s.tunnels.filter((t) => t.status === "running").length,
  );
  const domainCount = useSettingsStore((s) => s.settings.customDomains?.length ?? 0);
  const requestCount = useTrafficStore((s) => s.requests.length);
  const errorLogCount = useLogsStore(
    (s) => s.logs.filter((l) => l.type === "ERROR").length,
  );

  const counts: Record<string, { value: number; tone?: "danger" | "accent" }> = {
    home: { value: activeTunnelCount, tone: activeTunnelCount > 0 ? "accent" : undefined },
    domains: { value: domainCount },
    inspector: { value: requestCount },
    logs: { value: errorLogCount, tone: errorLogCount > 0 ? "danger" : undefined },
  };

  return (
    <aside className="flex w-49 lg:w-55 shrink-0 flex-col border-e border-(--border) bg-(--canvas)">
      <nav aria-label="Primary" className="flex-1 flex flex-col gap-0.5 p-2.5 pt-3 overflow-y-auto proxlyte-scroll">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = router.pathname === item.href;
          const countInfo = counts[item.id];

          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              title={`${item.label} (Ctrl+${item.shortcut})`}
              className={cn(
                "relative flex h-9 items-center justify-between gap-2 rounded-lg px-2.5 text-[13px] outline-none",
                "transition-colors duration-150",
                isActive
                  ? "bg-(--surface-elevated) text-(--text-primary) font-medium shadow-[inset_0_0_0_1px_var(--border)]"
                  : "text-(--text-secondary) hover:bg-(--surface-hover) hover:text-(--text-primary)",
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-s-0 top-2 bottom-2 w-0.5 rounded-full bg-(--accent)"
                />
              )}
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "w-4 h-4 shrink-0",
                    isActive ? "text-(--accent-text)" : "text-(--text-muted)",
                  )}
                  strokeWidth={1.6}
                />
                <span className="truncate">{item.label}</span>
              </span>

              {countInfo && countInfo.value > 0 && (
                <span
                  className={cn(
                    "shrink-0 rounded-[5px] px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none tabular-nums",
                    countInfo.tone === "accent"
                      ? "bg-(--accent-subtle) text-(--accent-text)"
                      : countInfo.tone === "danger"
                        ? "bg-(--danger-bg) text-(--danger-text)"
                        : "text-(--text-muted)",
                  )}
                >
                  {countInfo.value > 99 ? "99+" : countInfo.value}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="p-2.5 pt-2 border-t border-(--border)">
        <TrafficChart />
      </div>
    </aside>
  );
}

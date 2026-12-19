import Head from "next/head";
import { useEffect, useState } from "react";
import {
  Bell,
  Cloud,
  Eye,
  EyeOff,
  Minimize2,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Sun,
  X,
  Zap,
} from "lucide-react";
import { useSettingsStore, type AppSettings } from "../store/settingsStore";
import { useTunnelStore } from "../store/tunnelStore";
import { useToastStore } from "../store/toastStore";
import { SettingToggle } from "../components/Settings/SettingToggle";
import { UpdateSection } from "../components/Settings/UpdateSection";
import { AboutDialog } from "../components/Settings/AboutDialog";
import { useAppInfo } from "../hooks/useAppInfo";
import { Badge, Button, ConfirmDialog, Input, cn } from "../components/ui";
import { parsePort } from "../../shared/tunnelValidation";

const BEHAVIOR_ITEMS = [
  {
    id: "startOnBoot" as const,
    icon: Zap,
    title: "Launch on startup",
    description: "Start Proxlyte automatically when you sign in to Windows.",
  },
  {
    id: "autoReconnect" as const,
    icon: RotateCcw,
    title: "Auto reconnect",
    description: "Automatically retry dropped Cloudflare tunnel connections.",
  },
  {
    id: "notifications" as const,
    icon: Bell,
    title: "System notifications",
    description: "Show Windows desktop notifications for tunnel state changes and errors.",
  },
  {
    id: "minimizeToTray" as const,
    icon: Minimize2,
    title: "Minimize to tray",
    description: "Hide the window to the notification area when minimized.",
  },
  {
    id: "closeToTray" as const,
    icon: EyeOff,
    title: "Close to tray",
    description: "Keep tunnels running in the background when you close the window.",
  },
];

const THEME_OPTIONS = [
  { id: "system" as const, label: "System", icon: Monitor },
  { id: "light" as const, label: "Light", icon: Sun },
  { id: "dark" as const, label: "Dark", icon: Moon },
];

export default function SettingsPage() {
  const settings = useSettingsStore((s) => s.settings);
  const toggleSetting = useSettingsStore((s) => s.toggleSetting);
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  const resetSettings = useSettingsStore((s) => s.resetSettings);

  const isCloudflaredInstalled = useTunnelStore((s) => s.isCloudflaredInstalled);
  const isAuthenticated = useTunnelStore((s) => s.isAuthenticated);
  const checkCloudflared = useTunnelStore((s) => s.checkCloudflared);
  const checkAuth = useTunnelStore((s) => s.checkAuth);
  const loginCloudflared = useTunnelStore((s) => s.loginCloudflared);

  const currentTheme = settings.theme || (settings.darkMode === false ? "light" : "dark");

  const [newPort, setNewPort] = useState("");
  const [portError, setPortError] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [checkingCli, setCheckingCli] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const appInfo = useAppInfo();

  const savedPorts = settings.customPorts || [];

  useEffect(() => {
    void Promise.all([checkCloudflared(), checkAuth()]).catch(console.error);
  }, [checkCloudflared, checkAuth]);

  const handleThemeChange = (nextTheme: "system" | "light" | "dark") => {
    updateSetting("theme", nextTheme);
    const isDark =
      nextTheme === "system"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
        : nextTheme === "dark";
    updateSetting("darkMode", isDark);
  };

  const handleAddPort = () => {
    const trimmed = newPort.trim();
    if (!trimmed) {
      setPortError("Enter a port number between 1 and 65535.");
      return;
    }
    const parsed = parsePort(trimmed);
    if (!parsed) {
      setPortError("Enter a whole number between 1 and 65535.");
      return;
    }
    const portStr = String(parsed);
    if (savedPorts.includes(portStr)) {
      setPortError(`Port ${portStr} is already saved.`);
      return;
    }
    updateSetting("customPorts", [...savedPorts, portStr]);
    setNewPort("");
    setPortError("");
    useToastStore.getState().pushToast({
      tone: "success",
      title: `Saved port ${portStr}`,
      durationMs: 2200,
    });
  };

  const handleRemovePort = (portToRemove: string) => {
    updateSetting(
      "customPorts",
      savedPorts.filter((p) => p !== portToRemove),
    );
  };

  const handleRecheckCloudflare = async () => {
    setCheckingCli(true);
    setLoginError("");
    try {
      await Promise.all([checkCloudflared(), checkAuth()]);
    } finally {
      setCheckingCli(false);
    }
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    setLoginError("");
    try {
      if (!(await loginCloudflared())) {
        setLoginError("Cloudflare sign-in failed or was cancelled.");
      } else {
        useToastStore.getState().pushToast({
          tone: "success",
          title: "Cloudflare account connected",
        });
      }
    } catch {
      setLoginError("Could not complete Cloudflare sign-in.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleResetConfirm = async () => {
    setSettingsError("");
    try {
      await resetSettings();
      useToastStore.getState().pushToast({
        tone: "neutral",
        title: "Preferences reset to defaults",
      });
    } catch {
      setSettingsError("Could not reset Windows startup settings.");
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-190">
      <Head>
        <title>Preferences - Proxlyte</title>
      </Head>

      <div className="flex flex-col gap-1 border-b border-(--border) pb-4">
        <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-(--text-primary) leading-tight">
          Preferences
        </h1>
        <p className="text-[13px] text-(--text-secondary)">
          Configure appearance, window behavior, privacy defaults, port presets, and your Cloudflare account.
        </p>
      </div>

      {/* 1. Appearance */}
      <div className="flex flex-col gap-2">
        <h2 className="text-[12px] font-medium text-(--text-muted) px-0.5">Appearance</h2>
        <section className="rounded-xl border border-(--border) bg-(--surface-card) px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-[13px] font-medium text-(--text-primary)">Theme</span>
            <span className="text-[12px] text-(--text-secondary)">
              Match Windows or pick a fixed light or dark palette.
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Color theme"
            className="inline-flex items-center gap-0.5 rounded-lg border border-(--border) bg-(--surface-sunken) p-0.5"
          >
            {THEME_OPTIONS.map(({ id, label, icon: Icon }) => {
              const active = currentTheme === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleThemeChange(id)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[12px] font-medium cursor-pointer transition-colors duration-150",
                    active
                      ? "bg-(--surface-card) text-(--text-primary) shadow-[inset_0_0_0_1px_var(--border-strong)]"
                      : "text-(--text-secondary) hover:text-(--text-primary)",
                  )}
                >
                  <Icon className="w-3.5 h-3.5" strokeWidth={1.6} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* 2. Tunnels & Behavior */}
      <div className="flex flex-col gap-2">
        <h2 className="text-[12px] font-medium text-(--text-muted) px-0.5">
          Tunnels and behavior
        </h2>
        <section className="rounded-xl border border-(--border) bg-(--surface-card) overflow-hidden">
          {BEHAVIOR_ITEMS.map((item, idx) => (
            <SettingToggle
              key={item.id}
              icon={item.icon}
              title={item.title}
              description={item.description}
              isEnabled={Boolean(settings[item.id as keyof AppSettings])}
              onToggle={() => toggleSetting(item.id)}
              isLast={idx === BEHAVIOR_ITEMS.length - 1}
            />
          ))}
        </section>
      </div>

      {/* 3. Traffic Inspector & Privacy */}
      <div className="flex flex-col gap-2">
        <h2 className="text-[12px] font-medium text-(--text-muted) px-0.5">
          Traffic Inspector and privacy
        </h2>
        <section className="rounded-xl border border-(--border) bg-(--surface-card) overflow-hidden">
          <SettingToggle
            icon={Eye}
            title="Capture HTTP bodies"
            description="Record small text request and response payloads (up to 5,000 bytes) in the Traffic Inspector. Query strings and sensitive headers like Authorization or Cookie are always stripped."
            isEnabled={Boolean(settings.captureTrafficBodies)}
            onToggle={() => toggleSetting("captureTrafficBodies")}
            isLast
          />
        </section>
      </div>

      {/* 4. Saved Port Suggestions */}
      <div className="flex flex-col gap-2">
        <h2 className="text-[12px] font-medium text-(--text-muted) px-0.5">
          Saved port suggestions
        </h2>
        <section className="rounded-xl border border-(--border) bg-(--surface-card) p-4 flex flex-col gap-3">
          <div className="flex gap-2">
            <Input
              mono
              inputMode="numeric"
              value={newPort}
              invalid={Boolean(portError)}
              aria-label="New port suggestion"
              aria-describedby={portError ? "new-port-error" : undefined}
              onChange={(e) => {
                setNewPort(e.target.value);
                if (portError) setPortError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddPort();
              }}
              placeholder="e.g. 4000"
              className="flex-1 min-w-0 max-w-60"
            />
            <Button variant="primary" size="md" onClick={handleAddPort}>
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              <span>Add port</span>
            </Button>
          </div>
          {portError && (
            <p id="new-port-error" role="alert" className="text-[12px] text-(--danger-text)">
              {portError}
            </p>
          )}

          {savedPorts.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-(--border)">
              {savedPorts.map((port) => (
                <span
                  key={port}
                  className="inline-flex items-center gap-1 rounded-md border border-(--border-strong) bg-(--surface-sunken) ps-2.5 pe-1 py-1 font-mono text-[12px] tabular-nums text-(--text-primary)"
                >
                  <span>{port}</span>
                  <button
                    type="button"
                    onClick={() => handleRemovePort(port)}
                    aria-label={`Remove port ${port}`}
                    title={`Remove port ${port}`}
                    className="flex h-5 w-5 items-center justify-center rounded-sm text-(--text-muted) hover:bg-(--danger-bg) hover:text-(--danger-text) cursor-pointer transition-colors"
                  >
                    <X className="w-3 h-3" strokeWidth={1.75} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 5. Cloudflare Account */}
      <div className="flex flex-col gap-2">
        <h2 className="text-[12px] font-medium text-(--text-muted) px-0.5">
          Cloudflare account
        </h2>
        <section className="rounded-xl border border-(--border) bg-(--surface-card) px-4 py-3.5 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <Cloud
                aria-hidden="true"
                className="w-4 h-4 mt-0.5 text-(--text-muted) shrink-0"
                strokeWidth={1.6}
              />
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[13px] font-medium text-(--text-primary)">
                    cloudflared CLI
                  </span>
                  <Badge
                    tone={
                      !isCloudflaredInstalled
                        ? "warning"
                        : isAuthenticated
                          ? "success"
                          : "neutral"
                    }
                  >
                    {!isCloudflaredInstalled
                      ? "Missing"
                      : isAuthenticated
                        ? "Authenticated"
                        : "Not signed in"}
                  </Badge>
                </div>
                <p className="text-[12px] leading-5 text-(--text-secondary)">
                  {!isCloudflaredInstalled
                    ? "Install cloudflared and add it to your Windows PATH, then re-check."
                    : isAuthenticated
                      ? "Authenticated with Cloudflare for custom domain tunnels."
                      : "Quick links work without signing in. Sign in to publish custom domains."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="ghost"
                size="sm"
                disabled={checkingCli}
                onClick={() => void handleRecheckCloudflare()}
              >
                <RefreshCw
                  className={checkingCli ? "w-3.5 h-3.5 animate-spin" : "w-3.5 h-3.5"}
                  strokeWidth={1.6}
                />
                <span>Re-check</span>
              </Button>
              {isCloudflaredInstalled && !isAuthenticated && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={signingIn}
                  onClick={() => void handleSignIn()}
                >
                  {signingIn ? "Signing in..." : "Sign in"}
                </Button>
              )}
            </div>
          </div>

          {loginError && (
            <p role="alert" className="text-[12px] text-(--danger-text) ps-7">
              {loginError}
            </p>
          )}
        </section>
      </div>

      {/* 6. Software Updates & About */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[12px] font-medium text-(--text-muted)">Updates and about</h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAboutOpen(true)}
            className="h-7 px-2.5 text-xs"
          >
            {appInfo?.version ? `About Proxlyte v${appInfo.version}` : "About Proxlyte"}
          </Button>
        </div>
        <UpdateSection />
      </div>

      {/* 7. Danger Zone */}
      <div className="flex flex-col gap-2">
        <h2 className="text-[12px] font-medium text-(--text-muted) px-0.5">Reset</h2>
        <section className="rounded-xl border border-(--danger-border) bg-(--danger-bg) px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[13px] font-medium text-(--text-primary)">
              Reset preferences
            </span>
            <span className="text-[12px] text-(--text-secondary)">
              Restore default appearance, behavior toggles, and startup settings. Saved tunnels are kept.
            </span>
            {settingsError && (
              <p role="alert" className="text-[12px] text-(--danger-text) mt-1">
                {settingsError}
              </p>
            )}
          </div>
          <Button
            variant="danger"
            size="sm"
            onClick={() => setConfirmResetOpen(true)}
          >
            Reset preferences
          </Button>
        </section>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        onOpenChange={setConfirmResetOpen}
        title="Reset preferences"
        description="Restore all appearance, tray, notification, port preset, and startup settings to their defaults."
        confirmLabel="Reset preferences"
        tone="danger"
        onConfirm={() => void handleResetConfirm()}
      />

      <AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} />
    </div>
  );
}

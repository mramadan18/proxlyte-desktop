import Head from "next/head";
import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, CloudOff, Globe, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useSettingsStore } from "../store/settingsStore";
import { useTunnelStore } from "../store/tunnelStore";
import { useToastStore } from "../store/toastStore";
import { normalizeDomain } from "../../shared/tunnelValidation";
import { Button, EmptyState, Input } from "../components/ui";

export default function DomainsPage() {
  const customDomains = useSettingsStore((s) => s.settings.customDomains);
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  const isCloudflaredInstalled = useTunnelStore((s) => s.isCloudflaredInstalled);
  const isAuthenticated = useTunnelStore((s) => s.isAuthenticated);
  const checkAuth = useTunnelStore((s) => s.checkAuth);
  const loginCloudflared = useTunnelStore((s) => s.loginCloudflared);

  const [newDomain, setNewDomain] = useState("");
  const [error, setError] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  const domains = customDomains || [];

  const handleAddDomain = () => {
    const trimmed = newDomain.trim();
    if (!trimmed) {
      setError("Enter a base domain such as example.com.");
      return;
    }
    const normalized = normalizeDomain(trimmed);
    if (!normalized) {
      setError("Enter a valid hostname without protocol or port (for example, example.com).");
      return;
    }
    if (domains.includes(normalized)) {
      setError(`${normalized} is already saved.`);
      return;
    }
    updateSetting("customDomains", [...domains, normalized]);
    setNewDomain("");
    setError("");
    useToastStore.getState().pushToast({
      tone: "success",
      title: `Added ${normalized}`,
      durationMs: 2400,
    });
  };

  const handleRemoveDomain = (domainToRemove: string) => {
    updateSetting(
      "customDomains",
      domains.filter((d) => d !== domainToRemove),
    );
    useToastStore.getState().pushToast({
      tone: "neutral",
      title: `Removed ${domainToRemove}`,
      durationMs: 2400,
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
      });
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 max-w-190">
      <Head>
        <title>Domains - Proxlyte</title>
      </Head>

      <div className="flex flex-col gap-1 border-b border-(--border) pb-4">
        <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-(--text-primary) leading-tight">
          Domains
        </h1>
        <p className="text-[13px] text-(--text-secondary)">
          Save base Cloudflare zones (for example <code className="font-mono text-[12px]">example.com</code>). Pair each with an optional subdomain such as <code className="font-mono text-[12px]">api.example.com</code> when configuring a tunnel.
        </p>
      </div>

      {/* Cloudflare auth status strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
          isAuthenticated
            ? "border-(--success-border) bg-(--success-bg)"
            : "border-(--border-strong) bg-(--surface-card)"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {isAuthenticated ? (
            <CheckCircle2
              aria-hidden="true"
              className="w-4 h-4 text-(--success-text) shrink-0"
              strokeWidth={1.75}
            />
          ) : (
            <CloudOff
              aria-hidden="true"
              className="w-4 h-4 text-(--text-muted) shrink-0"
              strokeWidth={1.75}
            />
          )}
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[13px] font-medium text-(--text-primary)">
              {!isCloudflaredInstalled
                ? "cloudflared is not installed"
                : isAuthenticated
                  ? "Cloudflare account connected"
                  : "Cloudflare sign-in required for custom domains"}
            </span>
            {!isAuthenticated && (
              <span className="text-[12px] text-(--text-secondary)">
                {isCloudflaredInstalled
                  ? "You can add domains now, then authenticate before publishing."
                  : "Install cloudflared from the Tunnels screen to connect your account."}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void checkAuth()}
            aria-label="Re-check Cloudflare authentication"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.6} />
            <span>Re-check</span>
          </Button>
          {!isAuthenticated && isCloudflaredInstalled && (
            <Button
              variant="secondary"
              size="sm"
              disabled={signingIn}
              onClick={() => void handleSignIn()}
            >
              {signingIn ? "Signing in..." : "Sign in"}
            </Button>
          )}
          {!isCloudflaredInstalled && (
            <Link
              href="/settings"
              className="text-[12px] font-medium text-(--accent-text) hover:underline"
            >
              Preferences
            </Link>
          )}
        </div>
      </div>

      {/* Add domain form */}
      <section className="rounded-xl border border-(--border) bg-(--surface-card) overflow-hidden">
        <div className="px-4 py-3.5 border-b border-(--border)">
          <label
            htmlFor="new-domain-input"
            className="text-[13px] font-medium text-(--text-primary) block"
          >
            Add base domain
          </label>
          <p className="text-[12px] text-(--text-muted) mt-0.5">
            Enter a root or delegated zone managed by your Cloudflare account.
          </p>
        </div>

        <div className="p-4 flex flex-col gap-2">
          <div className="flex gap-2">
            <Input
              id="new-domain-input"
              mono
              value={newDomain}
              invalid={Boolean(error)}
              aria-describedby={error ? "new-domain-error" : undefined}
              onChange={(e) => {
                setNewDomain(e.target.value);
                if (error) setError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddDomain();
              }}
              placeholder="example.com"
              className="flex-1 min-w-0"
            />
            <Button variant="primary" size="md" onClick={handleAddDomain}>
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              <span>Add domain</span>
            </Button>
          </div>
          {error && (
            <p id="new-domain-error" role="alert" className="text-[12px] text-(--danger-text)">
              {error}
            </p>
          )}
        </div>
      </section>

      {/* Saved domains list */}
      <section className="rounded-xl border border-(--border) bg-(--surface-card) overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-(--border)">
          <h2 className="text-[13px] font-medium text-(--text-primary)">Saved domains</h2>
          <span className="font-mono text-[11px] tabular-nums text-(--text-muted)">
            {domains.length}
          </span>
        </div>

        {domains.length === 0 ? (
          <EmptyState
            icon={Globe}
            title="No custom domains saved"
            description="Add a domain above to assign predictable hostnames instead of random trycloudflare.com URLs."
          />
        ) : (
          <ul className="divide-y divide-(--border)">
            {domains.map((domain) => (
              <li
                key={domain}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-(--surface-hover) transition-colors duration-100"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Globe
                    aria-hidden="true"
                    className="w-4 h-4 text-(--text-muted) shrink-0"
                    strokeWidth={1.6}
                  />
                  <span className="font-mono text-[13px] text-(--text-primary) truncate select-all">
                    {domain}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => handleRemoveDomain(domain)}
                  aria-label={`Remove ${domain}`}
                  title={`Remove ${domain}`}
                  className="text-(--text-muted) hover:text-(--danger-text) hover:bg-(--danger-bg) shrink-0"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.6} />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

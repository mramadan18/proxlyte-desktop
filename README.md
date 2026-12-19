# Proxlyte Desktop

Proxlyte publishes local HTTP services through Cloudflare Tunnel and includes a traffic inspector for development.

## Windows setup

1. Install [cloudflared](https://developers.cloudflare.com/tunnel/downloads/) for Windows. Add its installation directory to your user or system PATH.
2. Install Proxlyte and restart it after changing PATH. Confirm that **Settings → Cloudflare Account** detects cloudflared.
3. Enter the port of a running local HTTP service on **Tunnels**. Choose a quick tunnel for a temporary public URL. For a custom domain, sign in to Cloudflare, add a hostname from your zone, and select it before publishing.

Custom tunnels reuse their Cloudflare tunnel and local credentials. If the hostname already points somewhere else, fix the conflicting DNS record in your Cloudflare dashboard before retrying. Stopping a tunnel closes the local connector and preserves its Cloudflare tunnel and DNS record.

The Traffic Inspector only shows selected HTTP headers. You can opt into limited text body capture in **Settings → Capture HTTP Bodies**. Requests with unrecorded bodies or query strings cannot be replayed.

## Development

Use Node.js 24.14 or later and npm.

```powershell
npm ci
npm run dev
npm run typecheck
npm test
npm run build
```

The Windows x64 installer, update manifest, and blockmap are written to `dist/`. The build does not publish them.

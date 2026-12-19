# Design System — Proxlyte Desktop

Proxlyte Desktop uses a **precision network instrument** visual direction designed specifically for a Windows developer tunneling utility: matte graphite in Dark mode, drafting-paper off-white in Light mode, hairline dividers, local bundled typography, and a single restrained **Signal Teal** accent.

## Creative Direction

- **Product:** Windows desktop app that exposes local HTTP ports over Cloudflare Tunnel with live request inspection and process logs.
- **Character:** Calm, exact, tactile.
- **World:** Hardware network patchbay / precision lab instrument.
- **Moments:** Live throughput telemetry chart in the sidebar rail and the active tunnel route strip (`localhost:<port> → public hostname`).
- **Signature detail:** Monospace tabular keycaps and indices paired with a single live signal dot.

## Color Tokens

Defined in [global.css](file:///d:/Tools/proxlyte-desktop/renderer/styles/global.css) for both `.dark` (default) and `.light` with `color-scheme` adaptation and zero `!important` class-override hacks:

| Token | Dark (Graphite) | Light (Drafting Paper) | Usage |
| --- | --- | --- | --- |
| `--canvas` | `#0c0e10` | `#eef0f3` | TitleBar and sidebar shell |
| `--surface` | `#121518` | `#f7f8fa` | Main workspace background |
| `--surface-card` | `#171b1f` | `#ffffff` | Cards, tunnel rows, panes |
| `--surface-elevated` | `#1f2429` | `#ffffff` | Active nav item, dialogs, popovers |
| `--surface-sunken` | `#0d1013` | `#f0f2f5` | Inputs, console stream, payloads |
| `--border` | `rgba(235,240,245,0.08)` | `rgba(17,22,28,0.09)` | Hairline structural dividers |
| `--border-strong` | `rgba(235,240,245,0.14)` | `rgba(17,22,28,0.16)` | Window frame, popover outlines |
| `--text-primary` | `#edf0f3` | `#11161c` | Titles, active labels, code |
| `--text-secondary` | `#a4aeb9` | `#46515e` | Descriptions, inactive nav |
| `--text-muted` | `#7f8a96` | `#5c6876` | Meta, timestamps, counts (≥4.5:1) |
| `--accent` | `#2dd4bf` | `#0f766e` | Focus ring, active bar, indicators |
| `--accent-solid` | `#14b8a6` | `#0f766e` | Accent buttons (`--on-accent` ink) |
| `--btn-primary-bg` | `#edf0f3` | `#11161c` | Primary action fill |
| `--success` / `--warning` / `--danger` / `--info` | Calibrated emerald / amber / rose / blue | Accessible light-mode pairs | Semantic statuses only |

## Typography

Bundled locally for 100% offline CSP compliance (`font-src 'self'`):

- **UI Sans:** `@fontsource-variable/geist` (`--font-main`)
- **Monospace:** `@fontsource-variable/jetbrains-mono` (`--font-code`) for ports, URLs, HTTP methods, status codes, headers, payloads, timestamps, counts, and telemetry.
- **Rules:** Sentence case everywhere, weights `400`–`600` only, minimum `11px` readable size, and `tabular-nums` on all dynamic figures.

## UI Primitives

Reusable accessible components live in [renderer/components/ui/](file:///d:/Tools/proxlyte-desktop/renderer/components/ui/):

- `Button`, `Input`, `Select`, `Switch` (`role="switch"` + `aria-checked`)
- `Badge`, `StatusDot` (subtle pulse only while starting/reconnecting), `Kbd`, `ProxlyteMark`
- `CopyButton` (clipboard + check feedback + toast)
- `Dialog` / `ConfirmDialog` (native `<dialog>` with `showModal()`, `closedby="any"` + fallback)
- `CommandPalette` (`Ctrl+K` launcher; `Ctrl+1..5` direct route navigation)
- `ToastViewport` (backed by [toastStore.ts](file:///d:/Tools/proxlyte-desktop/renderer/store/toastStore.ts), supports Undo actions)
- `EmptyState`

## Motion & Accessibility

- Crisp `140ms` opacity + `4px` translate route transitions with `MotionConfig reducedMotion="user"`.
- Property-scoped transitions (`transition-colors`, `transition-[background-color,border-color,color,transform]`), never `transition-all`.
- Logical CSS properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`) across components.
- Consistent `:focus-visible` outline matching `--accent` and `@media (forced-colors: active)` support.
- Custom scrollbars use standard `scrollbar-color` / `scrollbar-width` with `@supports not (scrollbar-color: auto)` WebKit fallback.

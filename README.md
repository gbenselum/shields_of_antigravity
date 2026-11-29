<p align="center">
  <img src="assets/logo.svg" alt="S.H.I.E.L.D. — Shields of Antigravity" width="112" height="112" />
</p>

<h1 align="center">S.H.I.E.L.D. — Shields of Antigravity</h1>

<p align="center">
  <em>Sometimes Humans Ignore Events, Logs &amp; Diagnostics</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-3.0.0-1d4ed8?style=flat-square" alt="Version 3.0.0" />
  <img src="https://img.shields.io/badge/Antigravity-MCP%20App%20Plugin-10b981?style=flat-square" alt="Antigravity MCP App Plugin" />
  <img src="https://img.shields.io/badge/stack-Python%20%2B%20TypeScript-6366f1?style=flat-square" alt="Python + TypeScript" />
</p>

<p align="center">
  A real-time visual operations dashboard for <strong>Google Antigravity</strong>. S.H.I.E.L.D. adds a dedicated button to the left sidebar that opens a full-page mission control panel—tracking every active agent, swarm, sub-agent, skill, token spend, artifact, and CI/CD forge pipeline in one place.
</p>

<p align="center">
  <img src="docs/screenshots/desktop-galaga.png" alt="S.H.I.E.L.D. Desktop Dashboard with Live Galaga Telemetry Stage" width="100%" />
</p>

---

## Highlights

### 1. Data-Driven Galaga Telemetry Stage
*"That man is playing Galaga!"* — Every live conversation is rendered as a retro pixel-art ship on a responsive HTML5 `<canvas>` driven by real telemetry from Antigravity's `conversation_summaries.db` and transcripts:
- **Decoupled Role Silhouettes & State Colors:**
  - **Swarm (`15×10` Mothership)** with a 2-hit pixel shield and up to 6 orbiting escort drones.
  - **Standard Agent (`11×8` Cruiser)** flanked by wingman drones when spawning helpers.
  - **Type-Specific Sub-Agents (`7×6`)** for `browser`, `research`, `image-generator`, and `generic` workers.
  - **`ERROR` Alert Halo:** Flashing crimson pixel border + aggressive swooping dive prioritized by the autonomous starfighter.
- `IDLE` conversations stay off the canvas so the stage reflects active work only, and animation pauses automatically when the tab is hidden.

### 2. Instant "Boss Mode" — Corporate Topology View
Need a clean executive screen share? Flip the **Boss Mode** toggle right beside the Galaga caption to switch instantaneously into **Agent Control Plane** mode (persisted in `localStorage`):
- Replaces Galaga with an interactive **Live Agent Topology / Constellation Map** (Swarm cluster hubs, orbiting workers, tethered sub-agent satellites, crimson error ripples — click any node to open its Live Follow Drawer).
- Swaps branding, emblem, and pixel badges for crisp neutral enterprise vector icons.

<p align="center">
  <img src="docs/screenshots/desktop-boss-mode.png" alt="Boss Mode — Agent Control Plane with Live Agent Topology Map" width="100%" />
</p>

### 3. Role-Aware KPIs, Composable Filters & Operation Cards
- **2×2 KPI HUD:** Hero counts for **Active**, **Standby**, **Idle / Archive**, and **Alerts**, each with clickable mini sprite counters (`Swarm`, `Agent`, `Sub-Agent`) for 1-click `(state, role)` drilldown.
- **Composable Filtering & Search:** Combine **State**, **Role (`All · Agent · Sub-Agent · Swarm`)**, **Project**, and full-text search across conversation titles, skills, custom agents, sub-agents, and models.
- **Role-Aware Active Badges:** Active cards display a two-tone split compound pill (`SWARM │ ● ACTIVE`, `AGENT │ ● ACTIVE`, `SUB-AGENT │ ● ACTIVE`) alongside loaded skill chips (`⚡ skill-name`) and progress checklists.

### 4. Token & Cost Analytics (Google AI Studio)
- **Segmented Token Meter:** Visual `IN` / `OUT` / `CACHED` proportional bar with cache-hit percentage and exact `$` breakdown on hover and in the detail drawer.
- **Accurate Cache Savings:** Powered by [`config/pricing.json`](config/pricing.json), accounting for Google AI Studio's **90% context-cache discount** on Gemini 2.5+, 3, and 4 models (75% on Gemini 2.0) and per-entry model switching.
- **Project Spend Rollup:** Interactive **Est. Spend** strip aggregates matched costs by project and filters cards on click.

### 5. Live Follow Drawer & In-App Artifact Viewer
Double-click any card (or click a node in Boss Mode) to open the slide-over drawer:
- **Live Feed:** Streams recent steps, tool calls, and messages—plus a direct input bar to send follow-up instructions to that agent without leaving S.H.I.E.L.D.
- **In-App Artifact Viewer:** Safe Markdown renderer, click-to-zoom image previews, pretty-printed JSON/code, one-click **Copy**, **Download** (with `~/Downloads` fallback), and **Open on Host**.
- **Forgejo Tab:** Live Actions runs, open PRs, issues, and manual `workflow_dispatch` triggers.

<p align="center">
  <img src="docs/screenshots/desktop-drawer.png" alt="Live Follow Drawer with Token Breakdown, Artifacts, and Forgejo Tabs" width="100%" />
</p>

### 6. Dual-Forge Integration (GitHub & Forgejo)
Automatically inspects each workspace's `.git/config` and `conversation_summaries.db`:
- **GitHub:** Quick repository & Actions links with live workflow status indicator.
- **Forgejo (Self-Hosted / Tailscale):** Live Actions status, open PR/Issue counters, unread notifications bell, and manual **`workflow_dispatch`** triggers (with branch picker, local `.forgejo/workflows/*.yml` input parsing, and inline confirmation).

### 7. Responsive Mobile Hero Mode
Toggle **Mobile** in the top bar (or narrow the panel) for a thumb-friendly layout featuring a full-width Galaga / Topology hero stage, scrollable state & role filter pills, and compact cards:

<p align="center">
  <img src="docs/screenshots/mobile-view.png" alt="S.H.I.E.L.D. Responsive Mobile Hero Layout" width="360" />
</p>

---

## Installation

Clone directly into your Antigravity plugins directory:

```bash
git clone https://github.com/gbenselum/shields_of_antigravity.git ~/.gemini/config/plugins/shield
```

Antigravity discovers the plugin automatically—click **S.H.I.E.L.D.** in the left sidebar to launch the dashboard.

### Optional: Forgejo Configuration

To enable live Forgejo Actions, PRs, Issues, Notifications, and manual `workflow_dispatch` triggers, copy `.env.example` to `.env` inside the plugin directory and add your instance details:

```bash
cd ~/.gemini/config/plugins/shield
cp .env.example .env
```

```dotenv
FORGEJO_LOCAL_HOST=forgejo.local
FORGEJO_TAILNET_HOST=forgejo.tailnet.ts.net
FORGEJO_SSH_HOST=forgejo.tailnet.ts.net
FORGEJO_SCHEME=https
FORGEJO_INSECURE_TLS=false

# Personal Access Token preferred; falls back to Basic Auth if omitted
FORGEJO_TOKEN=
FORGEJO_USER=
FORGEJO_PASSWORD=
```

> `.env` is gitignored so credentials are never committed.

---

## Project Structure

```text
shields_of_antigravity/
├── plugin.json              # Antigravity plugin manifest & sidebar entry
├── assets/                  # Captain Antigravity Shield emblem (logo.svg) & UI icons
├── bin/
│   └── shield-server.py     # Python MCP server (telemetry, DB/transcript scanner, Forgejo & artifact tools)
├── config/
│   └── pricing.json         # Google AI Studio Gemini token & cache pricing table
├── docs/
│   ├── SDD.md               # Living Software Design Document & feature backlog
│   └── screenshots/         # UI screenshots
└── ui/
    ├── src/
    │   ├── main.ts          # Dashboard state, Desktop/Mobile renderers, Drawer, Forgejo & Artifact UI
    │   ├── galaga.ts        # Data-driven pixel-art Galaga telemetry visualizer
    │   ├── topology.ts      # Boss Mode interactive Live Agent Topology Map
    │   ├── visualizer.ts    # Pluggable TelemetryVisualizer interface
    │   ├── markdown.ts      # Safe in-app Markdown renderer
    │   └── template.html    # Styles & HTML shell
    ├── build.mjs            # Single-file bundle builder (inlines assets + JS into ui/dist/app.html)
    └── dist/app.html        # Prebuilt MCP App UI bundle
```

## Development & Building the UI

The UI compiles into a single self-contained HTML bundle (`ui/dist/app.html`):

```bash
cd ui
npm install
npm run build
```

See [`docs/SDD.md`](docs/SDD.md) for the complete architecture, shipped feature specs, and upcoming roadmap.

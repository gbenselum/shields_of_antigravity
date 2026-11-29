# S.H.I.E.L.D. × Forgejo Integration Plan

> **Status:** Research & Architecture Plan (no code changes made yet)
> **Target Plugin:** [shield](file:///home/gabriel/.gemini/config/plugins/shield) (`bin/shield-server.py`, `ui/src/main.ts`, `ui/src/template.html`, `ui/build.mjs`, `assets/`)

---

## 1. Why Local Forgejo Is a Superpower for S.H.I.E.L.D.

Unlike GitHub (which has strict rate limits, cloud latency, and requires public/OAuth apps for rich control), a **locally hosted Forgejo instance** gives S.H.I.E.L.D.:

- **Sub-10ms latency & zero rate limits:** We can poll CI runs, PRs, and notifications every 5–10 seconds without throttling.
- **Full private-repo control:** A single personal access token (PAT) unlocks private repos, Actions runs, PR merges, issue creation, and workflow dispatches.
- **Native mobile control-plane synergy:** Because `shield-server.py` runs on your local machine alongside Forgejo, your phone in Antigravity remote mode can monitor and control your local Forgejo repos without exposing Forgejo directly to the public internet.

---

## 2. Feature Roadmap (Evaluated by Value & Effort)

### Phase 1 — GitHub Parity + Dual-Forge Foundation
Replace the GitHub-only fields (`githubUrl`, `actionsUrl`, `actionsRunning`) with a clean **multi-forge abstraction** (`forge: { provider: "forgejo" | "github", ... }`) so existing GitHub repos keep working while Forgejo becomes the first-class citizen.

| Feature | Forgejo API / Mechanism | UI Surface |
| :--- | :--- | :--- |
| **Auto-detect Forgejo repos** | Parse `.git/config` (`http://`, `https://`, `git@host:owner/repo`, `ssh://git@host:port/owner/repo`) and match against configured Forgejo host(s) | Card header / footer |
| **Forgejo Repo Quick-Link** | Direct link `https://<host>/<owner>/<repo>` via `app.openLink()` | Orange Forgejo icon button on card & drawer |
| **Live Forgejo Actions Status** | `GET /api/v1/repos/{owner}/{repo}/actions/tasks?limit=5` | Actions button with 3-state dot: **running** (amber pulse), **success** (green), **failure** (red) |
| **Mobile State Indicator** | Include concise CI badge (`CI ✓ / ⟳ / ✕`) on mobile control-plane cards | Mobile card meta row |

### Phase 2 — High-Value Control-Plane Features (Beyond GitHub)
These leverage Forgejo's full REST API v1 to turn S.H.I.E.L.D. into a true **agent + git control plane**:

| Feature | Forgejo API Endpoint | Why It's Cool |
| :--- | :--- | :--- |
| **Open PR Counter & Quick Merge** | `GET /api/v1/repos/{owner}/{repo}/pulls?state=open`<br>`POST /api/v1/repos/{owner}/{repo}/pulls/{index}/merge` | See immediately when an agent has an open PR waiting for you; review summary & merge from the S.H.I.E.L.D. drawer (desktop or mobile). |
| **Issues → Dispatch to Agent** | `GET /api/v1/repos/{owner}/{repo}/issues?state=open` | Browse open repo issues in the drawer and click **"Send to Agent"** to dispatch `"Work on issue #<id>: <title>"` directly via `send_to_agent`. |
| **Actions Run History in Drawer** | `GET /api/v1/repos/{owner}/{repo}/actions/tasks` | New **CI / Actions** tab in the drawer showing recent runs (`#run_number`, workflow name, branch, status) without leaving Antigravity. |
| **Commit Status Checks** | `GET /api/v1/repos/{owner}/{repo}/statuses/{sha}` | Works even if a repo uses external CI (Woodpecker, Drone, etc.) alongside or instead of Forgejo Actions. |
| **Global Notifications Bell** | `GET /api/v1/notifications?status-types=unread`<br>`PUT /api/v1/notifications` | Unread Forgejo notifications badge in the S.H.I.E.L.D. top bar (mentions, review requests, failed runs) with one-click mark-all-read. |

### Phase 3 — Power-User Automation (Optional)
- **Trigger Workflow Dispatch (`workflow_dispatch`)**: Kick off a build/deploy workflow right from a mobile card (`POST /api/v1/repos/{owner}/{repo}/actions/workflows/{workflow}/dispatches`).
- **Create Repo / Migrate from GitHub**: Quick action to mirror or initialize a local Forgejo repo for a scratch project.
- **Local Webhook Listener**: Optional lightweight localhost listener in `shield-server.py` so Forgejo pushes instant CI/PR updates instead of polling.

---

## 3. Communication Architecture

```mermaid
flowchart LR
    UI["S.H.I.E.L.D. UI (Desktop & Mobile)"] <-->|"MCP tools/call (stdio)"| Server["bin/shield-server.py"]
    Server -->|"Read .git/config"| Git["Local Project Repos"]
    Server -->|"Read config & token"| Cfg["~/.config/shield/config.json or Env"]
    Server <-->|"REST API v1 (Authorization: token ...)"| Forgejo["Local Forgejo Instance (/api/v1/*)"]
    Server -.->|"Fallback for GitHub repos"| GH["GitHub REST API"]
```

### A. Configuration & Host Discovery
Because local Forgejo can run on `localhost:3000`, a LAN IP (`192.168.x.x:3000`), or a local domain (`git.home.arpa`, `forgejo.local`), we should support a lightweight config file at `~/.config/shield/config.json` (plus environment variable overrides):

```json
{
  "forgejo": {
    "hosts": [
      {
        "url": "http://localhost:3000",
        "sshHost": "localhost",
        "token": "YOUR_FORGEJO_PAT",
        "insecureTls": false
      }
    ]
  }
}
```

**Discovery flow in `bin/shield-server.py`:**
1. Walk up to 6 parent directories from `projectPath` to find `.git/config` (same pattern as `_find_github_url()`).
2. Parse `[remote "origin"]` (and fallback remotes like `forgejo` / `upstream`) into `(host, owner, repo)` supporting:
   - `https://<host>/<owner>/<repo>.git`
   - `http://<host>:<port>/<owner>/<repo>.git`
   - `git@<host>:<owner>/<repo>.git`
   - `ssh://git@<host>:<port>/<owner>/<repo>.git`
3. Match `host` against configured Forgejo hosts (or `github.com`).
4. Optional fallback: if a non-GitHub local/private host isn't listed, cache a one-time probe to `GET /api/v1/version` to auto-detect Forgejo/Gitea.

### B. Authentication Priority
1. **`FORGEJO_TOKEN`** environment variable (quickest for testing).
2. **`~/.config/shield/config.json`** (`0600` permissions, supports multiple Forgejo instances).
3. **`forgejo-cli` (`fj`)** fallback file at `~/.local/share/forgejo-cli/keys.json` (if present and not keyring-only).
4. HTTP header on every request:
   ```http
   Authorization: token <FORGEJO_TOKEN>
   Accept: application/json
   ```

> [!TIP]
> You can verify every endpoint live on your local instance by visiting **`<your-forgejo-url>/api/swagger`**, which serves Forgejo's interactive OpenAPI/Swagger UI.

### C. Performance, Caching & Resilience
- **Short timeouts (`1.5s`):** If your local Forgejo container/service is stopped, S.H.I.E.L.D. degrades gracefully to showing the repo link without slowing down agent telemetry.
- **Per-endpoint TTL caches** in `shield-server.py`:
  - Actions status: `8s` TTL
  - Open PRs / Issues count: `20s` TTL
  - Global Notifications: `15s` TTL
- **Self-signed TLS support:** If running local HTTPS with a self-signed cert, support `"insecureTls": true` (or a custom `caBundle` path via Python's `ssl.create_default_context()`).

### D. New MCP App-Only Tools (Phase 2+)
Keep `open_shield` and `refresh_agents` fast (summary counts + status dots only), and fetch detailed lists lazily when the user opens a drawer:
- `forgejo_repo_details(owner, repo, host)` → returns recent Actions runs, open PRs, and open issues for the drawer.
- `forgejo_action(op, ...)` → handles mutations (`merge_pr`, `mark_notifications_read`, `dispatch_workflow`).

---

## 4. Assets & Visual Design Plan

Currently, [ui/build.mjs](file:///home/gabriel/.gemini/config/plugins/shield/ui/build.mjs) bundles raster images (`assets/artifacts-icon.jpg`, `assets/wrench.png`) as base64 data URIs via esbuild `define`, while GitHub uses an inline SVG in [ui/src/main.ts](file:///home/gabriel/.gemini/config/plugins/shield/ui/src/main.ts).

For Forgejo, **inline SVGs** (stored in `assets/` and imported/inlined at build time by `ui/build.mjs`) are ideal because they stay razor-sharp on high-DPI desktop & mobile screens, add <1 KB to `app.html`, and adapt to dark/light themes automatically.

### Brand Tokens
- **Official Forgejo Orange:** `#FB923C`
- **CSS Variables to add in [template.html](file:///home/gabriel/.gemini/config/plugins/shield/ui/src/template.html):**
  ```css
  --forgejo: #fb923c;
  --forgejo-bg: rgba(251, 146, 60, 0.14);
  --forgejo-border: rgba(251, 146, 60, 0.35);
  ```

### Assets to Prepare Tomorrow
| Asset File | Purpose | Style / Notes |
| :--- | :--- | :--- |
| `assets/forgejo-logo.svg` | Repo button on cards & drawer (replaces GitHub octocat for Forgejo repos) | Official Forgejo branching-circle mark in `#FB923C` (and `currentColor` hover state) |
| `assets/forgejo-actions.svg` | Actions/CI button on cards (with live status dot overlay) | Crisp `16×16` runner/bolt/gear vector icon — cleaner than `wrench.png` on retina & mobile |
| `assets/icon-pr.svg` | Pull Request count badge on cards & PR tab in drawer | Standard git-pull-request `14×14` stroke SVG (`currentColor`) |
| `assets/icon-issue.svg` | Open Issues tab & "Dispatch Issue" button in drawer | Circle-dot `14×14` stroke SVG (`currentColor`) |
| `assets/icon-bell.svg` | Global Forgejo notifications bell in top bar | `16×16` bell SVG with red/orange unread count dot |

### Status Dot Semantics (Upgraded from 2-state to 3-state)
- **Running / Queued:** Amber (`--standby`) with pulse animation
- **Passing / Success:** Green (`--active`)
- **Failed / Error:** Red (`--error`) with pulse animation

---

## 5. Tomorrow's Kickoff Checklist

1. **Confirm local Forgejo details:** URL/port (e.g. `http://localhost:3000`), SSH remote format you plan to use, and generate a Forgejo Personal Access Token (scopes: `read:repository`, `read:issue`, `read:notification`, plus `write:repository` / `write:issue` if you want PR merge & workflow dispatch).
2. **Verify `/api/v1/repos/{owner}/{repo}/actions/tasks`** response shape against your exact Forgejo version via `/api/swagger`.
3. **Add SVG assets** to `assets/` and wire them into `ui/build.mjs`.
4. **Implement Phase 1** (dual-forge detection in `shield-server.py` + Forgejo repo/Actions buttons in desktop & mobile UI) and test on a fresh local Forgejo repo.
5. **Layer in Phase 2** (PR badges/merge, Issues → Dispatch to Agent, Notifications bell) in priority order.

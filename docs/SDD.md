# Shields of Antigravity — Feature Backlog SDD

> **Purpose:** Living Software Design Document capturing feature blueprints, shipped status, and implementation notes.

## Status Summary

| ID | Feature | Status | Key Shipped Highlights |
| :---: | :--- | :---: | :--- |
| **01** | Data-Driven Galaga Mini-Loop | **Implemented** | Pixel-art `<canvas>` loop (`ui/src/galaga.ts`), authoritative DB run state (PR #5), `IDLE` ships hidden (PR #4) |
| **02** | Active Agent & Loaded Skills Badges | **Implemented** | `(mtime, size)`-cached transcript scan for `skills`, `customAgents`, structured `subagents`, `isSwarm`, `leadModel` + search |
| **03** | Upgraded Token Meter, Cost & Card Rework | **Implemented** | `config/pricing.json` (Gemini 2.5+/3/4 **90% cache discount**, PR #10), segmented bar, `summary.costByProject` strip |
| **04** | In-App Artifact Viewer & Download | **Implemented** | Path-validated `read_artifact` & `save_artifact_to_downloads`, safe Markdown (`ui/src/markdown.ts`), zoomable images, Copy & Host Open |
| **05** | Forgejo `workflow_dispatch` Manual Triggers | **Implemented** | `trigger_forgejo_workflow`, local `.forgejo/workflows` YAML input parser, branch picker, inline confirm; 404 circuit-breaker fix (PR #6) |
| **06** | Unified Desktop & Mobile Card Navigation | **Implemented** | Left-click/Tap Drawer, Desktop Context Menu, Mobile Bottom Sheet, Prev/Next, Hotkeys & `Ctrl+K` Palette |
| **07** | Galaga Swarm Mothership & Escort Wings | **Implemented** | `15×10` Mothership with 2-hit pixel shield & orbiting escorts (up to 6), standard agent flanking wingmen (up to 4) |
| **08** | Expanded Galaga Hero Viewport | **Implemented** | `ResizeObserver`-driven responsive canvas, Desktop `2×` wide layout + 2×2 KPIs + Spend card, Mobile full-width hero |
| **09** | Distinct Pixel Sprites (Swarm / Agent / Sub-Agent) | **Implemented** | Decoupled silhouette vs state color, 4 type-specific `7×6` sub-agent sprites, 3-tone arcade palette, `ERROR` alert halo |
| **10** | Android Companion App & HTTP Bridge | *Parked* | Preserved options (PWA, Hybrid APK, Native Compose) for future exploration |
| **11** | Paginated Conversation List | **Implemented** | `+20` Show More pagination backed by `ConversationService` / `refresh_agents` |
| **12** | Role-Aware Active Status Badge on Cards | **Implemented** | Two-tone split compound Active pills (`SWARM │ ACTIVE`, `AGENT │ ACTIVE`, `SUB-AGENT │ ACTIVE`) with mini pixel SVGs |
| **13** | Composable Role Filter | **Implemented** | Segmented `All · Agent · Sub-Agent · Swarm` filter with live counts on Desktop & Mobile |
| **14** | KPI Role Breakdown with Galaga Sprites | **Implemented** | Hero KPI count + 3 clickable mini sprite role counters wired to composable `(state, role)` filtering |
| **15** | "Boss Mode" — Corporate Dashboard Toggle | **Implemented** | Pluggable `TelemetryVisualizer` (`ui/src/visualizer.ts`), interactive **Live Agent Topology Map** (`ui/src/topology.ts`), corporate skin |
| **16** | Custom Antigravity Captain America Shield Emblem | **Implemented** | `64×64` vector emblem (`assets/logo.svg`), build-inlined as `__SHIELD_LOGO__` for Desktop & Mobile |
| **17** | Native `ConversationService` API Integration | **Implemented** | `ListConversations`, `Pin`, `Star`, `Rename`, `Archive`, `Delete`, `CreateConversation` + DB fallback |
| **18** | Persistent Plugin Storage (`${PLUGIN_DATA}`) | **Implemented** | `--data_dir=${PLUGIN_DATA}`, atomic `prefs.json`, `get_prefs` / `set_prefs` |
| **19** | Native Side-Pane Artifact Opening & OS Fallback | **Implemented** | `com.google.antigravity/toggle-aux-pane` + cross-platform Linux/macOS/Windows fallback |
| **20** | Native New-Conversation Dispatch & Auto-Open Skill | **Implemented** | `+ New` topbar modal, Forgejo `⚡ Fix`, `sendMessage(target:"new")`, `skills/open-shield/SKILL.md` |
| **21** | Shield Logo Polish — Solid White Antigravity Silhouette | **Implemented** | Crisp `#ffffff` Antigravity silhouette centered inside `assets/logo.svg` |
| **22** | Dual-Window Cost Estimation (`24h \| Total`) | **Implemented** | Timestamped 24h buckets in backend, persistent `24h \| Total` topbar toggle across Est. Spend, cards & drawer |
| **23** | First-Class "Orchestrator" Role | **Implemented** | Gold/amber `orchestrator` role (`run_workflow` / `invoke_subagent`), `13×9` Galaga Carrier, Topology Hub, filters & KPIs |
| **24** | In-Pane Web Browser for Forgejo & GitHub Links | **Implemented** | `toggle-aux-pane` → `browserView` with `Ctrl/Cmd+Click` external bypass and `app.openLink` fallback |
| **25** | Hide Floating Composer in Side Pane | **Implemented** | `hideFloatingComposer: True` on `aux_pane` entrypoint in `bin/shield-server.py` |
| **26** | Parallel Telemetry & Eager Pre-Fetching | *Draft* | Pending scope selection |
| **27** | "Attach to Chat" Named Context Pills | *Draft* | Pending clarifications |
| **28** | Custom `.jsonl` Transcript Viewer & Inline Chat Card | *Draft* | Pending scope selection |
| **30** | Antigravity v2.43.x Compatibility, Auto-Mode & Polish | **Implemented** | `sendMessage` `_meta` target fix, MCP tool `annotations`, Argon/3.6/3.7/Orchestrator pricing, Remote Agents synthesis & light-theme CSS |
| **31** | Host & Remote Execution Badge on Every Card | **Implemented** | `host` classification (`local`/`remote_control`/`ssh`/`cloud`), badge on every Desktop/Mobile card & Drawer, composable Host Filter (`All · Local · Remote · SSH`) |

---

## Idea 01: Replace Live Telemetry Radar with a Data-Driven Galaga Mini-Loop

- **Status:** Implemented
- **Target Component:** `renderRadar()` in [main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L197-L236) and `.radar-*` styles in [template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html#L177-L211)
- **Container Footprint:** `156×156px` viewport inside `.radar-card` (plus caption underneath).
- **Locked Decisions:**
  - **Mode:** Data-driven (reflects live agent telemetry).
  - **Interactivity:** Passive loop only (not playable).
  - **Caption:** `"That man is playing Galaga!"`
  - **Mobile Mode:** *(Superseded by Idea 08 — originally Desktop-only, now promoted to a full-width hero viewport in Mobile mode!)* The animation loop must still pause/stop (`cancelAnimationFrame`) whenever the tab is hidden (`document.hidden`) to avoid unnecessary CPU/battery use.

### Data-Driven Concept
Each tracked agent (up to 18, matching the current radar cap) is represented as an alien ship in the Galaga formation, and live system activity drives the loop's pace:
- **Agent → Ship Mapping:**
  - `ERROR` → **Boss Galaga** (top row, red `#ef4444`) — top priority target; swoops aggressively.
  - `ACTIVE` → **Butterfly** (mid row, emerald `#10b981`) — periodically peels off to dive.
  - `STANDBY` → **Bee** (lower row, amber `#f59e0b`) — holds formation with gentle wing-flap/sway.
  - `IDLE` → **Dimmed Scout** (outer/back slots, slate `#64748b`) — stationary in formation.
  - *Empty state (0 agents):* Calm 3-ship attract-mode loop so the viewport is never blank.
- **Activity-Driven Loop:**
  - **Starfield speed & dive tempo** scale with the number of `ACTIVE` + `ERROR` agents (calm cruise when idle, lively dogfight when busy).
  - **Autonomous Starfighter (bottom):** Tracks diving ships (prioritizing `ERROR` Bosses, then `ACTIVE` Butterflies), strafes into alignment, and fires vertical laser bolts.
  - **Hit & Respawn:** Shot-down divers burst into a 3-frame pixel explosion, then fly back into their formation slot so the ship count always stays synced with live agents.
  - **Palette:** Dashboard telemetry colors (`#10b981`, `#f59e0b`, `#ef4444`, `#64748b`, `#38bdf8` fighter/lasers) on `--bg-1` dark space.

### Proposed Implementation Plan
1. **Rendering Engine (`<canvas>`):**
   - Replace `<svg class="radar-svg">` with `<canvas class="galaga-canvas" width="156" height="156">` (`image-rendering: pixelated`) driven by a single `requestAnimationFrame` loop.
   - **Decouple lifecycle from polling:** Mount the canvas controller once (or re-bind state via `updateAgents(agents)`) instead of destroying/recreating DOM on every telemetry refresh, so the animation never stutters.
2. **Inline Pixel Sprites (`ui/src/galaga.ts`):**
   - Compact 8×8 / 11×8 pixel bitmaps for Boss Galaga, Butterfly, Bee, Player Fighter, Laser Bolt, and 3-frame Explosion (zero external image assets).
   - 2-frame wing-flap animation synced to formation sway.
3. **State Diffing:**
   - On each poll, reconcile `agents.slice(0, 18)` against active formation slots by agent ID so existing ships smoothly transition color/type on state change without resetting mid-dive.
   - Optional lightweight hover hit-test on canvas to show `project — STATE: task` as a native `title` attribute (preserving current radar hover info).
4. **Caption & Accessibility:**
   - Set `.radar-caption` text to `"That man is playing Galaga!"` (check wrapping/font-size so it fits cleanly inside `.radar-card`).
   - Respect `prefers-reduced-motion: reduce` (render static formation reflecting current agent states).
5. **Files to Modify / Add:**
   - **Add:** `ui/src/galaga.ts` (sprite bitmaps, starfield, formation/dive/fighter state machine, `updateAgents()` reconciler).
   - **Modify:** [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts) (replace `renderRadar()` markup and wire `updateAgents()` without tearing down the canvas).
   - **Modify:** [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html) (replace `.radar-svg` / `.radar-sweep` CSS with `.galaga-canvas` pixelated styling and caption fit).
6. **Shipped Notes (PR #4 & PR #5):**
   - `IDLE` agents are hidden from the Galaga canvas (0 active/standby/error = calm empty starfield with no attract-mode enemies) so the stage reflects live work only.
   - Live run state reads authoritative `status` (`CASCADE_RUN_STATUS_RUNNING` / `CASCADE_RUN_STATUS_IDLE`) and `not_fully_idle` directly from `~/.gemini/antigravity/conversation_summaries.db`.

---

## Idea 02: Display Active Agent & Loaded Skills per Conversation

- **Status:** Implemented
- **Target Components:**
  - Backend parser: [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py#L1195-L1290)
  - Frontend types, search filter & card renderers: `AgentInfo`, `renderCard()`, `renderMobileCard()`, `renderDrawer()`, and search filter in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Styles: chip/badge classes in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)
- **Locked Decisions:**
  - **What "Agent" includes:** All three — (a) subagent types/roles, (b) custom agent/persona definitions, and (c) the LLM model.
  - **Swarm Rule:** When a conversation is swarming, collapse the agent badge cleanly to **`SWARM` + lead/coordinator model** (avoiding noisy per-worker clutter on the card).
  - **Mobile Visibility:** Show skill & agent badges on **both Desktop and Mobile cards** (compact/truncatable on Mobile so cards stay scannable), plus full details in the drawer.
  - **Searchable:** Typing a skill name, agent/subagent type, custom agent name, `"swarm"`, or model name in the search bar filters matching conversations.

### Problem Statement
The Antigravity UI doesn't make it obvious at a glance **which agent/mode/model** is handling a conversation or **which skills** have been loaded into that conversation. S.H.I.E.L.D. already parses each conversation's `transcript.jsonl`, so we can surface this cleanly on every conversation card, mobile card, and detail drawer.

### Implementation Plan
1. **Backend Extraction (`bin/shield-server.py`):**
   - **Skill Detection:** Scan `tool_calls` in `transcript.jsonl` for `read_file` / `view_file` where `args.Path` ends with `/SKILL.md`. Extract the skill slug from the parent folder name (`.../skills/<skill-name>/SKILL.md` → `<skill-name>`), deduplicate in activation order, and return `skills: string[]`.
   - **Custom Agent / Persona Detection:** Detect `define_subagent` calls (`args.Name`) and `read_file` calls targeting custom agent definitions (e.g., `.../.agent/agents/<name>.md` or `.../agents/<name>.md`), returning `customAgents: string[]`.
   - **Subagent Detection (Enhanced):** Upgrade `invoke_subagent` parsing to return structured `subagents: Array<{ type: string; role: string; model?: string }>` instead of flat role strings.
   - **Swarm Detection:** Detect `swarm` tool calls (or `/swarm` user prompt) and set `isSwarm: boolean` + `leadModel: string` (the coordinator's `model`).
   - **Head + Tail Scanning / Mtime Cache:** Since skills and custom agents are often loaded near the start of a conversation (outside `_read_tail_lines()`), scan the head chunk or maintain an in-memory `(conv_id, mtime, size)` cache for extracted skills/agents so early-loaded skills are never dropped on long conversations without hurting poll latency.
2. **Frontend Display (`ui/src/main.ts` & `ui/src/template.html`):**
   - **Swarm Override:** If `agent.isSwarm` is true, render a single crisp `SWARM · <leadModel>` badge on the card (instead of listing every subagent/worker).
   - **Non-Swarm Agent Display:** Show the active LLM model alongside any custom agent badge(s) and structured subagent chip(s) (`SUB: <type> · <role>`).
   - **Skill Chips:** Distinct pill style (e.g., `⚡ <skill-name>`) alongside agent chips on **both Desktop (`renderCard`) and Mobile (`renderMobileCard`)** cards (cap visible chips on mobile with `+N` overflow if many skills are loaded).
   - **Detail Drawer (`renderDrawer`):** Show the complete list of loaded skills, custom agents, model, and invoked subagents/swarm status.
3. **Search Integration (`ui/src/main.ts`):**
   - Extend the conversation search haystack to include `skills`, `customAgents`, `subagents` (`type` + `role`), `model`, and `"swarm"` when `isSwarm` is true.

---

## Idea 03: Upgraded Token Meter, Estimated Cost (Google AI Studio) & Card Visual Rework

- **Status:** Implemented
- **Target Components:**
  - Backend pricing & aggregation: [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py#L1229-L1238)
  - Frontend token meter, project cost rollup & reworked cards: `renderCard()`, `renderMobileCard()`, `renderDrawer()`, and overview/project summary in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L361-L374)
  - Styles: card layout, colors, spacing, and `.token-row` / `.tok-*` in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html#L518-L545)
- **Locked Decisions:**
  - **Pricing Scope:** Google AI Studio (Gemini) pricing only. Any unrecognized or non-Gemini model displays **`N/A`** (with tooltip explaining no matched Gemini rate).
  - **Cost Rollup:** Aggregate **Total Estimated Cost by Project** (in addition to per-conversation cost on each card/drawer).
  - **Card Visual Rework:** Rework card **colors, spacing, and hierarchy** holistically alongside Idea 02 (Agent/Skills/Swarm) and Idea 03 (Token Meter/Cost) so conversation cards match the visual polish of the main dashboard UI.

### Problem Statement
The current `.token-row` on cards is a plain 3-column text box (`In`, `Out`, `Cached`) with no visual meter and no cost estimate, and the conversation cards overall lag behind the main UI in color harmony and spacing. Adding Estimated Cost + Agent/Skill metadata is the right moment to rework the card layout cleanly.

### Implementation Plan
1. **Google AI Studio Pricing Table (`bin/shield-server.py` or `config/pricing.json`):**
   - Maintain a structured USD-per-1M-tokens table for Gemini / Google AI Studio models with separate rates for:
     - `input_per_1m` (uncached input tokens)
     - `output_per_1m` (output + thinking tokens)
     - `cached_per_1m` (context cache read tokens)
     - Long-context tier (`> 200k` prompt tokens) where applicable.
   - Normalize Antigravity Gemini model IDs to pricing entries; return `pricingMatched: false` (`N/A` in UI) for any non-Gemini or unknown model.
   - Store rates in an easy-to-update JSON/dict so Google AI Studio price changes require no logic edits.
2. **Per-Conversation & Per-Project Cost Aggregation (`bin/shield-server.py`):**
   - **Per-entry calculation:** Compute cost per transcript entry using that entry's `model` (accurate across mid-conversation model switches) over the full mtime-cached transcript (sharing the cache layer from Idea 02).
   - Return structured cost per conversation:
     ```json
     "cost": {
       "totalUsd": 0.0423,
       "inputUsd": 0.0120,
       "outputUsd": 0.0281,
       "cachedUsd": 0.0022,
       "cacheSavingsUsd": 0.0185,
       "pricingMatched": true
     }
     ```
   - Return **`summary.costByProject`**: a map/sorted list of `{ project, totalUsd, conversationCount, hasUnmatched }` summing matched conversation costs per project.
3. **Token Meter & Card Visual Rework (`ui/src/main.ts` & `ui/src/template.html`):**
   - **Token & Cost Meter:** Replace `.token-row` with:
     - Header strip: Total tokens + prominent **Estimated Cost pill** (e.g. `~$0.04` or `N/A`) + cache-hit % indicator.
     - Thin **segmented proportional bar** (Input / Output / Cached) using refined, cohesive palette tokens.
     - Aligned compact `IN` / `OUT` / `CACHED` values + hover tooltip with exact counts, matched rate tier, and `$` breakdown (including cache savings).
   - **Project Cost Rollup UI:** Surface `costByProject` cleanly in the dashboard (e.g., compact project cost strip/badges in the overview or filter bar so clicking a project both shows its total spend and filters its conversations).
   - **Holistic Card Rework:** Rebalance card padding, vertical rhythm, muted surfaces, border contrast, and color hierarchy so the combined new info (Agent/Swarm badge, Skill chips, Steps, Token/Cost Meter, Actions) feels as crisp and balanced as the main top dashboard UI.
   - **Detail Drawer:** Mirror the upgraded Token & Cost Meter with full `$` breakdown in `renderDrawer()` instead of flat chips.
4. **Shipped Notes (PR #10 — Pricing & Cache Accounting):**
   - Pricing table lives in [config/pricing.json](file:///home/gabriel/Projects/shields_of_antigravity/config/pricing.json).
   - Gemini 2.5+, 3, and 4 cached input rates use Google AI Studio's **90% cache discount** (`0.10×` of input rate); Gemini 2.0 remains at 75% (`0.25×`).
   - In `transcript.jsonl`, `input_tokens` is uncached-only and `cache_read_tokens` is separate (no double-counting).

---

## Idea 04: Improved Artifact Viewing, Opening & Downloading Experience

- **Status:** Implemented
- **Target Components:**
  - Backend artifact reader/exporter: [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py#L1324-L1345) & `open_target()` ([L1563-L1573](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py#L1563-L1573))
  - Frontend artifact list & viewer: `renderDrawer()` & click handlers in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L769-L774) & [L942-L958](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L942-L958)
  - Styles: artifact viewer, markdown typography & action buttons in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)
- **Locked Decisions:**
  - **Architecture:** **Option D (Hybrid — In-App Viewer + Download + Copy + Desktop Host Open)**.
  - **Primary Click / Tap (Desktop & Mobile):** Opens the **In-App Viewer** immediately inside the drawer/overlay.

### Implementation Plan
1. **Backend Tools (`bin/shield-server.py`):**
   - **Add `read_artifact(convId, artifactPath)`:**
     - Strictly validate `Path(artifactPath).resolve()` is inside `(BRAIN_DIR / convId).resolve()` (prevent path traversal).
     - Enforce a safe size cap (e.g., `2 MB` for text, `5 MB` for images/binaries) with a clean truncation/too-large message.
     - Return `{ name, path, mimeType, sizeBytes, encoding: "utf-8" | "base64", content }`.
   - **Add `save_artifact_to_downloads(convId, artifactPath)` (Fallback action):**
     - Copies the validated artifact into `~/Downloads/<filename>` (auto-suffixing if a collision exists) and returns `{ savedPath, statusMsg }` — used when an MCP iframe sandbox blocks browser `<a download>`.
   - **Keep `open_artifact` (`xdg-open`):** Retained for the Desktop-only `↗ Open on Host` button.
2. **In-App Artifact Viewer (`ui/src/main.ts` + optional `ui/src/markdown.ts`):**
   - **Markdown (`.md`):** Lightweight safe Markdown renderer (HTML-escaped first, supporting headings, bold/italic, inline code, fenced code blocks, lists/checklists, links, blockquotes, and tables).
   - **Images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`):** Inline `data:` URL image preview with click-to-zoom / fit-to-width.
   - **Code / Text / JSON (`.json`, `.txt`, `.log`, `.ts`, `.py`, etc.):** Monospace scrollable preformatted viewer (pretty-printing valid JSON).
   - **Other binaries (`.pdf`, `.zip`, etc.):** Metadata card (filename, size, type) with prominent `⬇ Download` button.
3. **Action Toolbar (on Viewer Header & Quick Actions on Row):**
   - **`⬇ Download`:** Creates a `Blob` + `<a download="<name>">` trigger for browser/Mobile downloads; if blocked or on Desktop host-download preference, falls back to `save_artifact_to_downloads` (`~/Downloads`).
   - **`📋 Copy`:** Copies raw text/markdown content (or file path for binary files) with brief `"Copied!"` feedback.
   - **`↗ Open on Host` (Desktop only):** Invokes existing `open_artifact` (`xdg-open`) or `app.openLink({ url: "file://..." })`.
   - **`← Back`:** Smoothly returns from the artifact viewer to the conversation's artifact list inside the drawer without closing the drawer.

---

## Idea 05: Forgejo `workflow_dispatch` Manual Triggers (Phase 3)

- **Status:** Implemented
- **Reference:** Phase 3 in [forgejo_integration_plan.md](file:///home/gabriel/Projects/shields_of_antigravity/docs/forgejo_integration_plan.md#L41-L44)
- **Target Components:**
  - Backend Forgejo client & MCP tool: [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py)
  - Frontend Forgejo drawer tab & quick action: `renderForgejoDrawerTab()` in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L845)
- **Locked Decisions:**
  - **Confirmation Flow:** Always show a quick **branch selector + Confirm & Run** step before dispatching (prevents accidental triggers on Mobile/Desktop).
  - **Inputs:** Auto-render input fields if the workflow YAML defines `workflow_dispatch.inputs`, otherwise show just branch + confirm.

### Implementation Plan
1. **List Dispatchable Workflows (`bin/shield-server.py`):**
   - Query Forgejo `GET /api/v1/repos/{owner}/{repo}/actions/workflows` (and optionally inspect local `.forgejo/workflows/*.yml` / `.github/workflows/*.yml` for `workflow_dispatch:` + `inputs:`).
   - Return available workflows (name, filename, default branch, and any `workflow_dispatch` inputs) in the Forgejo details payload.
2. **Trigger Endpoint (`bin/shield-server.py`):**
   - Add MCP tool `trigger_forgejo_workflow(owner, repo, workflow, ref, inputs?)` calling:
     `POST /api/v1/repos/{owner}/{repo}/actions/workflows/{workflow}/dispatches` with `{ "ref": ref, "inputs": inputs }`.
   - Return immediate status + refresh the Actions run list after a short delay so the newly queued run appears live.
3. **UI Controls (Desktop & Mobile):**
   - In the **Forgejo Drawer Tab**, add a **"Run Workflow" (`▶`)** section listing dispatchable workflows.
   - Clicking a workflow opens an inline **Confirm Panel** (branch picker defaulting to repo default branch, optional input fields if defined, and `Confirm & Run` / `Cancel` buttons) with live toast feedback.
4. **Shipped Notes (PR #6 — Forgejo 10.0.3 Compatibility):**
   - Forgejo `10.0.3` returns `404` on `GET /api/v1/repos/{owner}/{repo}/actions/workflows`; the client no longer trips the 60s offline circuit breaker on `404` once the base URL is verified online, and falls back seamlessly to local `.forgejo/workflows/*.yml` / `.github/workflows/*.yml` YAML parsing.

---

## Idea 06: Unified Desktop & Mobile Card Navigation

- **Status:** Implemented
- **Target Components:**
  - Frontend card interactions, drawer navigation, mobile action sheet & keyboard shortcuts: [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Backend launcher & cross-platform clipboard: `open_target()` in [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py) (with Idea 19's `wl-copy` / `xclip` / `pbcopy` fix)
  - Styles: context menu, mobile bottom sheet, focus ring, drawer prev/next & command palette in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)

### Platform Context (Antigravity v2.35.x)
Checked against the latest `mcp-app-development` & `conversations` specs:
- `app.openLink()` only supports `http` / `https` URLs (not `conversation://<id>`).
- `com.google.antigravity/toggle-aux-pane` only opens `file://` URIs in a `fileView` side-pane tab (used for artifacts in Idea 19, not switching conversations).
- `app.sendMessage()` can only message the owning conversation or spawn a **new** background one (`target: "new"`, Idea 20).
- `ConversationService` manages data/state (Pin, Star, Rename, Archive, Delete, Create — Idea 17), not which conversation is focused in the Antigravity UI.
- **Design Goal:** Ship the fastest possible navigation UX today, structured so a future native `focus-conversation` host capability can be wired in as a 1-line swap.

### Implementation Plan (Desktop + Mobile Parity)
1. **Primary Action (Consistent Everywhere):**
   - **Desktop Left-Click** & **Mobile Tap** on a card (or clicking a Boss Mode topology node) → opens the **Live Follow Drawer** immediately so you can read the live feed, send a follow-up message, open artifacts in the side pane, or manage the conversation without leaving S.H.I.E.L.D.
2. **Secondary Quick-Actions Menu:**
   - **Desktop Right-Click** on a card → custom dark S.H.I.E.L.D. **Context Menu**:
     - *Live Follow*, *View Artifacts*, *Forgejo / Run Workflow*
     - *Copy `conversation://<id>`* (using Idea 19's cross-platform clipboard)
     - *Open in Terminal (`agy --conversation <id>`)*, *Open Project Folder*
     - *Pin / Star / Rename / Archive / Delete* (wired to Idea 17 `ConversationService` actions)
   - **Mobile `⋯` button (and/or Long-Press)** on a card → native-feeling **Bottom Action Sheet**:
     - *Live Follow*, *View Artifacts*, *Forgejo / Run Workflow*, *Copy `conversation://<id>`*, plus *Pin / Star / Rename / Archive / Delete* (hides Desktop-only host folder/terminal actions).
3. **Fast Drawer Switching (Desktop & Mobile):**
   - **Prev / Next Arrows (`‹` / `›`)** in the drawer header (and optional horizontal swipe on Mobile) to cycle through filtered conversations without closing the drawer.
   - **Desktop Drawer Header Jump Bar:** 1-click `📋 Copy Link` and `⌘ Terminal` buttons.
4. **Desktop Power-User Layer:**
   - **Hotkeys:** `j/k` or `↑/↓` cards, `Enter` drawer, `a` Artifacts tab, `f` Forgejo tab, `c` copy link, `[ / ]` prev/next conversation in drawer, `/` focus search, `Esc` close.
   - **Command Palette (`Ctrl+K`):** Quick-jump to any conversation, project, skill, or Forgejo workflow.

---

## Idea 08: Expanded Galaga Hero Viewport — Desktop 2× Wide Layout & Mobile Full-Width Main Show

- **Status:** Implemented
- **Target Components:**
  - Overview, Mobile shell & project cost markup: [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L323-L338) & Mobile/Desktop branches
  - Overview grid, `.galaga-canvas`, `.stats-grid`, `.project-cost-strip`, `.m-galaga-card` CSS: [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html#L167-L272) & [L1533-L1580](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)
  - Responsive Galaga canvas engine: `ui/src/galaga.ts`
- **Locked Decisions:**
  - **Desktop Aspect Ratio:** Wide arcade (`~360×260px`, fitting cleanly in `minmax(360px, 420px)` left column).
  - **Sprite Scale:** Scale sprites up (`~1.5×` / integer-friendly pixel scale) for bold, chunky retro pixels on the larger stage.
  - **Mobile Layout:** Full-width (`100%`) balanced hero (`~180–200px` tall) right below `.m-topbar` so Galaga is the main show while keeping `.m-pills` and the first card visible below.

### Concept
Galaga has become feature-rich enough to be the visual centerpiece on **both Desktop and Mobile**:
- **Desktop:** Double Galaga's space on the left of `.overview` and stack the **4 Agent KPIs (2×2)** + **Estimated Spend by Project** in the right column to balance height with zero dead space.
- **Mobile (Supersedes Idea 01's Desktop-only rule):** Promote Galaga to the **main show** — a **full-width hero viewport** right below `.m-topbar` (above `.m-pills` and `.m-search`).

### Proposed Layout Architecture
**Desktop:**
```
┌───────────────────────────┐  ┌───────────────┐ ┌───────────────┐
│                           │  │ Active Agents │ │ Standby       │
│                           │  └───────────────┘ └───────────────┘
│      GALAGA VIEWPORT      │  ┌───────────────┐ ┌───────────────┐
│     (~2x expanded area)   │  │ Idle          │ │ Error         │
│                           │  └───────────────┘ └───────────────┘
│                           │  ┌─────────────────────────────────┐
│ "That man is playing..."  │  │ EST. SPEND ($X.XX)              │
└───────────────────────────┘  │ [proj-a $0.12] [proj-b $0.04] … │
                               └─────────────────────────────────┘
```

**Mobile:**
```
┌─────────────────────────────────┐
│ S.H.I.E.L.D.        🔔  ↻  🖥  │  (.m-topbar)
├─────────────────────────────────┤
│ ┌─────────────────────────────┐ │
│ │   FULL-WIDTH GALAGA STAGE   │ │  (100% width, ~180–220px tall)
│ │  "That man is playing..."   │ │
│ └─────────────────────────────┘ │
│ [All] [Active] [Standby] [Err]  │  (.m-pills)
│ [ Find conversation…          ] │  (.m-search)
│ [ Conversation Cards...       ] │  (.m-list)
└─────────────────────────────────┘
```

### Implementation Plan
1. **Desktop `.overview` & Right Column (`ui/src/main.ts` & `ui/src/template.html`):**
   - Change `.overview` from `grid-template-columns: 220px 1fr` to `grid-template-columns: minmax(340px, 420px) 1fr` (stacking to `1fr` below `960px`).
   - Expand Desktop `.galaga-canvas` from `156×156px` to **~2× size** (e.g., `312×312px` square or `360×260px` wide arcade — TBD).
   - Wrap `.stats-grid` and `.project-cost-strip` inside `.overview-right` (`display: flex; flex-direction: column; gap: 12px;`).
   - Switch `.stats-grid` to a compact **2×2 grid** (`repeat(2, minmax(0, 1fr))`) with tighter padding so all 4 KPIs sit in the upper half.
   - Move `renderProjectCostStrip(...)` inside `.overview-right` right beneath `.stats-grid`, styled as a matching `--bg-1` card (`border-radius: 14px`) aligned cleanly with the bottom of the Galaga card.
2. **Mobile Full-Width Galaga Hero (`ui/src/main.ts` & `ui/src/template.html`):**
   - Render `.radar-card.m-galaga-card` inside the `if (mobile)` branch right below `.m-topbar` (and any alert banners), above `.m-pills`.
   - Set `.m-galaga-card` to `width: 100%; padding: 8px;` with `.galaga-canvas` filling `width: 100%` and a balanced mobile height (`~180–210px` or `aspect-ratio: 16 / 9`) so the full-width stage pops without pushing the pills/first card completely off-screen.
   - Preserve decoupled canvas lifecycle across polls and pause animation when `document.hidden` (battery-friendly on phones).
3. **Responsive Galaga Engine (`ui/src/galaga.ts`):**
   - Replace hardcoded `156×156` dimensions with dynamic sizing (`resize(width, height)` via `ResizeObserver` or explicit logical dimensions matching the container aspect ratio so pixels stay crisp and unstretched across both Desktop 2× and Mobile full-width).
   - Scale sprites up (`~1.5×`) and scale formation spacing, dive curves, starfield count, and fighter patrol range proportionally to the active canvas width/height.

---

## Idea 07: Galaga Swarm Mothership & Sub-Agent Escort Wings

- **Status:** Implemented
- **Target Components:**
  - Galaga renderer & state machine: [ui/src/galaga.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/galaga.ts)
  - Data pass-through: `GalagaAgent` mapping in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Optional swarm worker count extraction: `_scan_transcript_full_meta()` in [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py)

### Concept
Extend the data-driven Galaga mini-loop (Idea 01) so swarm sessions and multi-agent conversations visually stand out in formation:
1. **Swarm Mothership (`isSwarm: true`):**
   - Renders as a larger, distinct **15×10 pixel Mothership** in swarm violet (`#c084fc`) with a pulsing cyan (`#38bdf8`) core hovering at the top of the formation.
   - Surrounded by a **defensive arc of 5×5 Escort Drones** (up to 6 visible, reflecting swarm workers/sub-agents) orbiting in front of the Mothership.
   - **Protective Behavior:** Escorts actively intercept incoming laser bolts aimed at the Mothership (bursting into a quick pixel spark and respawning into the ring). If a shot slips through to the Mothership, it flashes a **2-hit pixel shield ring** instead of popping on a single hit.
2. **Standard Agent with Sub-Agents (`!isSwarm && subagents.length > 0`):**
   - Keeps its state-colored lead ship (Boss / Butterfly / Bee / Scout), flanked by **compact 5×5 Wingman Drones** (1 per sub-agent, capped at 4 visible) flying in tight V-formation beside/in front of it.
   - When the parent ship dives, its wingmen dive in formation with it and absorb the first laser hit (bursting and respawning back into wing formation).
3. **Hover Tooltips:**
   - Swarm Mothership: `<project> — SWARM (<leadModel>): <N> escorts`
   - Lead ship with sub-agents: `<project> — <STATE> (+<N> sub-agents): <task>`

### Implementation Plan
1. **Extend `GalagaAgent` (`ui/src/galaga.ts` & `ui/src/main.ts`):**
   - Pass `isSwarm`, `leadModel`, and `subagentCount` (plus optional `swarmWorkerCount`) into `galaga.updateAgents()`.
2. **New Pixel Bitmaps (`ui/src/galaga.ts`):**
   - Add 2-frame `15×10` Mothership sprite (with pulsing core), `5×5` Escort/Wingman Drone sprite, and pixel shield-flash ring overlay.
3. **Escort Collision & Dive Formation (`ui/src/galaga.ts`):**
   - Attach an `escorts[]` list to each `ShipSlot` (orbiting arc for Mothership, flanking V-offset for standard lead ships).
   - Check laser hits against active escorts first before hitting the parent ship; give Motherships a 2-hit shield state before respawning.

---

## Idea 09: Distinct Pixel Sprites for Swarm, Agent & Sub-Agent

- **Status:** Implemented
- **Target Components:**
  - Sprite registry, multi-tone bitmap renderer & `ShipKind` mapping: [ui/src/galaga.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/galaga.ts#L1-L65)
  - Data pass-through (`isSwarm`, `subagents`, `customAgents`): `renderRadar()` / `updateAgents()` in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
- **Related:** Builds on **Idea 01**, **Idea 07 (Swarm Mothership & Escorts)**, and **Idea 08 (Expanded Viewport)**.
- **Locked Decisions:**
  - **Sub-Agent Sprites:** Distinct micro-sprites (`7×6`, 2-frame) by sub-agent type: `browser` (saucer/visor), `research` (radar/eye), `image-generator` (prism/star), and `generic` (dart interceptor).
  - **Multi-Tone Retro Palette:** Upgrade `drawSprite()` to support 2–3 tone arcade palettes (`'.'` transparent, `'1'` primary hull/state color, `'2'` bright core/cockpit/visor accent, `'3'` thruster/alert glow).
  - **`ERROR` Signaling:** Keep the entity's own role sprite (Swarm / Agent / Sub-Agent) and signal `ERROR` via **crimson red (`#ef4444`) + flashing pixel alert halo + aggressive swooping dive**.

### Concept
Decouple **ship silhouette** (what kind of entity it is) from **ship color** (its live telemetry state) so you can read both **role** and **status** at a glance in the Galaga formation:

1. **Swarm (`isSwarm: true`) — Heavy Mothership / Dreadnought (`15×10`, 2-frame):**
   - Wide flagship silhouette in swarm violet (`#c084fc`) or red on `ERROR`, with dual animated thrusters (`'3'`) and a pulsing cyan (`#38bdf8`) energy core (`'2'`).
2. **Standard Agent (main conversation) — Classic Galaga Cruiser / Butterfly (`11×8`, 2-frame):**
   - Crisp mid-sized alien/ship silhouette colored by live state (`#10b981` Active, `#f59e0b` Standby, `#ef4444` Error, `#64748b` Idle) with a contrasting bright cockpit/wing-tip accent (`'2'`) and thruster flicker (`'3'`).
3. **Sub-Agent (spawned helper / worker) — Type-Specific Mini-Sprites (`7×6`, 2-frame):**
   - Clearly smaller, subordinate silhouettes so sub-agents read immediately as helpers/escorts:
     - `browser` → UFO saucer with glowing visor (`'2'`)
     - `research` → twin-wing scanner / radar-eye (`'2'`)
     - `image-generator` → crystalline prism / star-craft (`'2'`)
     - `generic` / `self` / custom → sleek dart interceptor (`'2'` nose/core)

### Implementation Plan
1. **Multi-Tone Sprite Renderer (`ui/src/galaga.ts`):**
   - Upgrade `drawSprite()` to accept a palette map `{ '1': primary, '2': accent, '3': glow }` so Swarm, Agent, and Sub-Agent silhouettes look genuinely arcade-grade at the scaled-up `~1.5×` resolution from Idea 08.
2. **Decouple `EntityRole` from `AgentState` (`ui/src/galaga.ts`):**
   - Replace state-only `ShipKind` with `role: 'swarm' | 'agent' | 'subagent'` + `subagentType?: 'browser' | 'research' | 'image-generator' | 'generic'` for choosing the **sprite**, while `state` drives the **primary color, dive frequency, and `ERROR` flashing alert halo**.
3. **Sprite Sheet Definitions (`ui/src/galaga.ts`):**
   - Author 2-frame animated multi-tone pixel matrices for `swarm` (`15×10`), `agent` (`11×8`), and the 4 `subagent` variants (`7×6`).
4. **Legend / Tooltip Clarity:**
   - Update canvas hover tooltip to explicitly label role (`SWARM`, `AGENT`, `SUB-AGENT (<type>)`) alongside project and state.

---

## Idea 10: Android Companion App & Local/Remote HTTP Bridge

- **Status:** Parked / Future Exploration (All options preserved for later)
- **Target Components:**
  - Backend HTTP bridge mode: [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py)
  - Frontend dual-transport adapter (MCP App + HTTP): [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Optional Android wrapper / native app project: `android/` (or PWA assets in `ui/`)

### Prerequisite: Lightweight HTTP Bridge (`bin/shield-server.py --http`)
Currently `shield-server.py` communicates only over MCP `stdio`. Any Android client needs a small HTTP/JSON bridge (using Python stdlib `ThreadingHTTPServer`, zero new dependencies):
- **Endpoints:** Mirror existing MCP tools (`GET /api/telemetry`, `GET /api/follow/<id>`, `POST /api/send`, `GET /api/artifact`, `POST /api/forgejo/*`, plus serving `ui/dist/app.html`).
- **Security & Connectivity:** Simple Bearer token / pairing secret (stored in `.env`, shareable via terminal QR code) accessed over **home LAN** or **Tailscale** (secure remote access from anywhere with no port-forwarding).
- **Dual-Transport UI:** Add a tiny transport shim in `ui/src/main.ts` so the exact same UI calls `app.callServerTool(...)` inside Antigravity and `fetch('/api/...')` when opened in a browser / Android app.

### Pitched Android Options
1. **Option A — Installable Android PWA (Fastest, 100% UI Reuse, Zero APK Maintenance):**
   - Add `manifest.json`, S.H.I.E.L.D. launcher icon, and a lightweight Service Worker to `ui/`.
   - Tap **"Install App"** in Chrome on Android → full-screen standalone app on your home screen, running the exact same Mobile UI (including full-width Galaga, Live Follow, Artifacts, Forgejo). Every UI update is instant with zero APK rebuilds.
2. **Option B — Hybrid Native Android APK (Kotlin WebView Shell + Native Superpowers):**
   - Thin Android app hosting the Mobile UI WebView, **plus** native Android features a PWA can't easily do on LAN:
     - **Native Push Alerts** when an agent hits `ERROR`, finishes, or a Forgejo build fails.
     - **QR-Code Pairing** to configure server URL + token in one scan.
     - **Android Home Screen Widget** (live Active / Standby / Error counters + quick open).
3. **Option C — Full Native Kotlin / Jetpack Compose App:**
   - Dedicated Android app consuming the `/api/*` JSON endpoints directly with native Material 3 cards, Compose Canvas Galaga, native haptics, widgets, and background notifications. Highest native polish, highest build/maintenance effort.

### Open Questions
- [ ] Which Android path do you want to plan for: **Option A (PWA)**, **Option B (Hybrid APK + Notifications/Widget)**, or **Option C (Full Native Kotlin/Compose)**?
- [ ] How do you plan to reach your PC from your phone: **Home Wi-Fi (LAN) only**, or **Anywhere via Tailscale / VPN**?
- [ ] Do you want **background phone notifications** (e.g., alert when an agent errors out or finishes)?

---

## Idea 11: Paginated Conversation List (Top 20 + "Show More" Button)

- **Status:** Implemented
- **Target Components:**
  - Frontend pagination state & list rendering (Desktop & Mobile): `filtered` rendering in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L713) & [L791](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L791), plus `refresh_agents` call ([L1764](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L1764))
  - Button styling: [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)

### Problem Statement
As the number of tracked conversations grows, rendering all cards at once (currently up to 50) clutters both the Desktop grid and Mobile list and slows down scrolling/DOM updates.

### Proposed Implementation Plan
1. **Client-Side Pagination State (`ui/src/main.ts`):**
   - Introduce `const PAGE_SIZE = 20;` and `let visibleCount = PAGE_SIZE;`.
   - Keep **KPI summary counts, Project Cost totals, Galaga formation, and Search/Filter** operating on the full fetched dataset so filtering/searching still finds older conversations immediately.
   - Slice the rendered list to `const visible = filtered.slice(0, visibleCount);` in **both Desktop (`renderCard`) and Mobile (`renderMobileCard`)**.
   - Reset `visibleCount = PAGE_SIZE` whenever the user changes the state filter, project filter, or search query.
2. **"Show More" Control (`ui/src/main.ts` & `ui/src/template.html`):**
   - When `filtered.length > visibleCount`, render a centered full-width footer button below the grid/list:
     - e.g., **`Show More (showing 20 of 47 · +20)`** (and optionally a subtle `Collapse` link once expanded).
   - Clicking **"Show More"** increments `visibleCount += PAGE_SIZE` and re-renders smoothly without losing scroll position.
3. **Optional Server Limit Expansion (`ui/src/main.ts` & `bin/shield-server.py`):**
   - Currently `refresh_agents` requests `{ limit: 50 }`. If the user wants to browse beyond 50 conversations, clicking "Show More" at the end of the loaded batch can bump `fetchLimit` (e.g. `50 → 100 → 150`) and re-fetch if more conversations exist on disk.

### Open Questions
- [ ] When you click **"Show More"**, should it load **+20 more** each click (`20 → 40 → 60…`) or **show all remaining** in one click?
- [ ] Should "Show More" stop at the current **50-conversation server cap**, or dynamically fetch older conversations past 50 if you keep clicking?

---

## Idea 12: Role-Aware Active Status Badge on Cards (Swarm / Agent / Sub-Agent)

- **Status:** Implemented
- **Target Components:**
  - Card state pill markup (Desktop & Mobile): `renderCard()` ([L518-L521](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L518-L521)) and `renderMobileCard()` ([L448-L451](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L448-L451)) in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Shared mini pixel-SVG role icons (matching Idea 09 Galaga sprites): [ui/src/galaga.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/galaga.ts) or `ui/src/main.ts`
  - Role detection (`swarm` / `agent` / `subagent` + optional `subagentType`): [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py)
  - Styles: `.state-badge.compound`, role segments & mini pixel icons in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)
- **Locked Decisions:**
  - **Visual Style:** **Mix of Option A + Option B** — a two-tone split compound pill featuring a crisp `14×14` mini pixel-SVG icon matching the **Idea 09 Galaga sprites** on the left half and the pulsing `● ACTIVE` indicator on the right half.
  - **Visibility Scope:** **Only when `ACTIVE`** (`STANDBY`, `IDLE`, and `ERROR` keep their standard quiet/focused `.state-badge` so active cards pop immediately).

### Implementation Plan
1. **Role Classification (`bin/shield-server.py` & `ui/src/main.ts`):**
   - Expose `entityRole: 'swarm' | 'agent' | 'subagent'` (deriving `'swarm'` from `isSwarm`, `'subagent'` if the conversation is a spawned sub-agent/worker, else `'agent'`), plus optional `subagentType` (`browser` | `research` | `image-generator` | `generic`).
2. **Mini Pixel-SVG Icons (`ui/src/galaga.ts` / `ui/src/main.ts`):**
   - Export tiny crisp `14×14` inline SVGs (`shape-rendering="crispEdges"`) mirroring the **Idea 09 Galaga silhouettes**:
     - `swarm` → Mothership icon (violet `#c084fc` + cyan `#38bdf8` core)
     - `agent` → Cruiser / Butterfly icon (cyan `#38bdf8`)
     - `subagent` → Compact Drone / type-specific icon (sky/indigo `#818cf8`)
3. **Two-Tone Compound Active Pill (`ui/src/main.ts` & `ui/src/template.html`):**
   - When `agent.state === 'ACTIVE'`, render `.state-badge.ACTIVE.compound` on **both Desktop (`renderCard`) and Mobile (`renderMobileCard`)**:
     - **Swarm:** `[ <Mothership-svg> SWARM │ ● ACTIVE ]` (violet left half + emerald pulsing right half)
     - **Agent:** `[ <Cruiser-svg> AGENT │ ● ACTIVE ]` (cyan left half + emerald pulsing right half)
     - **Sub-Agent:** `[ <Drone-svg> SUB-AGENT │ ● ACTIVE ]` (indigo left half + emerald pulsing right half)
   - When `agent.state !== 'ACTIVE'`, render the existing single-tone `.state-badge` unchanged.
   - Keep pill padding/font-size compact so it fits cleanly in `.card-head` (Desktop) and `.m-card-top` (Mobile) with zero extra vertical height.

---

## Idea 13: Role Filter (`Agent` / `Sub-Agent` / `Swarm`)

- **Status:** Implemented
- **Target Components:**
  - Filter state, predicates & toolbar/mobile pill rendering: `selectedFilter` / `filtered` in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L175-L177), [L597-L618](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L597-L618), and `.toolbar` / `.m-pills`
  - Role classification (`entityRole: 'swarm' | 'agent' | 'subagent'`): shared with **Idea 09** & **Idea 12**
  - Styles: segmented role pills in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)
- **Locked Decisions:**
  - **Scope:** Strictly the composable **Role Filter (`All · Agent · Sub-Agent · Swarm`)** — no extra quick toggles, sort dropdown, or clear-all chip for now.

### Implementation Plan
1. **Composable Filter State (`ui/src/main.ts`):**
   - Add `let selectedRoleFilter: 'ALL' | 'AGENT' | 'SUBAGENT' | 'SWARM' = 'ALL';`.
   - Apply `selectedRoleFilter` inside the `filtered` predicate alongside `selectedFilter` (state), `selectedProjectFilter` (project), and `searchQuery`.
   - When Idea 11 pagination is active, changing `selectedRoleFilter` resets `visibleCount = 20`.
2. **Desktop & Mobile UI (`ui/src/main.ts` & `ui/src/template.html`):**
   - **Desktop:** Compact segmented pill group in `.toolbar` right beside the state tabs (`All · Agent · Sub-Agent · Swarm` with live counts and role accent tint when selected).
   - **Mobile:** Compact horizontally scrollable secondary pill row right under `.m-pills` so it stays thumb-friendly without crowding the screen.

---

## Idea 14: Role Breakdown with Galaga Sprites in Dashboard KPI Cards

- **Status:** Implemented
- **Target Components:**
  - KPI `.stats-grid` / `.stat-card` markup: [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L778-L800)
  - Shared mini Galaga pixel-SVG icons (from **Idea 09 / Idea 12**): [ui/src/galaga.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/galaga.ts) / [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Styles: `.stat-card`, `.stat-main-row`, `.stat-role-pills` in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html#L222-L266)
- **Locked Decisions:**
  - **Layout:** **Option A (Hero Number + Right-Aligned Sprite Counters)** with `.stat-sub` (`"Currently executing"`, etc.) **removed** to give the card generous breathing room and a cleaner dashboard HUD look.
  - **Visual Design:**
    ```text
    ACTIVE AGENTS                    ●
    6          [🛸 1]  [◈ 3]  [▸ 2]
    ```
  - **Interactive Synergy (with Idea 13):** Clicking a sprite counter pill inside a KPI card activates both that card's state filter (`ACTIVE` / `STANDBY` / `IDLE` / `ERROR`) and the corresponding `selectedRoleFilter` (`SWARM` / `AGENT` / `SUBAGENT`) with `e.stopPropagation()`.

### Implementation Plan
1. **Per-State Role Counts (`ui/src/main.ts`):**
   - Compute `{ swarm, agent, subagent }` counts per state bucket (`ACTIVE`, `STANDBY`, `IDLE`, `ERROR`) from `currentData.agents` using the shared `entityRole` classification (Ideas 09 / 12 / 13).
2. **KPI Card Layout Upgrade (`ui/src/main.ts` & `ui/src/template.html`):**
   - Remove `.stat-sub` lines (`"Currently executing"`, `"Active within 15m"`, etc.) so every `.stat-card` has a crisp 2-row layout:
     - **Top row:** `.stat-label` + status dot.
     - **Main row (`.stat-main-row`):** `display: flex; align-items: baseline; justify-content: space-between; gap: 10px;` — bold `.stat-value` on the left, compact `.stat-role-pills` group on the right.
   - Render 3 compact pills using the shared `14×14` mini Galaga pixel-SVGs:
     - **Swarm** (Mothership SVG, `#c084fc`) + count
     - **Agent** (Cruiser SVG, `#38bdf8`) + count
     - **Sub-Agent** (Drone SVG, `#818cf8`) + count
   - Dim zero-count pills (`opacity: 0.35`) so active roles stand out at a glance, with descriptive tooltips (`1 Swarm`, `3 Agents`, `2 Sub-Agents`).
3. **Click-to-Filter Wiring (`ui/src/main.ts`):**
   - Clicking a `.stat-role-pill` sets `selectedFilter` to that card's state and `selectedRoleFilter` to that pill's role (or toggles back to `'ALL'` if already active), giving instant 1-click drilldown from the KPI HUD.

---

## Idea 15: "Boss Mode" — Instant Corporate Dashboard Toggle

- **Status:** Implemented
- **Target Components:**
  - Toggle switch & caption bar (Desktop & Mobile): `.radar-caption` row in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Pluggable visualizer interface: new `ui/src/visualizer.ts` + refactored [ui/src/galaga.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/galaga.ts) + new `ui/src/topology.ts`
  - Corporate shell skin (`body.boss-mode`) & clean vector icons: [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts) & [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)
- **Locked Decisions:**
  - **Toggle Placement:** Compact toggle switch directly adjacent to the `"That man is playing Galaga!"` caption (visible on both Desktop & Mobile).
  - **Caption Swap:** When toggled ON, the caption switches to **`"Boss Mode Enabled"`** (toggling OFF returns to `"That man is playing Galaga!"` and Galaga).
  - **Full Corporate Build:** Enables the full enterprise look — swaps Galaga for the **Live Agent Topology / Constellation Map**, switches branding/header to neutral corporate copy, and replaces fan/pixel icons with clean enterprise vector icons.
  - **Persistence:** Remember preference in `localStorage` (`shield_boss_mode`) so refreshes stay in Boss Mode until flipped back.

### Implementation Plan
1. **Pluggable Visualizer Interface (`ui/src/visualizer.ts`):**
   - Define a shared `TelemetryVisualizer` interface:
     ```ts
     export interface TelemetryVisualizer {
       mount(canvas: HTMLCanvasElement, onSelectAgent?: (id: string) => void): void;
       updateAgents(agents: GalagaAgent[]): void;
       resize(width: number, height: number): void;
       destroy(): void;
     }
     ```
   - Adapt `GalagaController` (`ui/src/galaga.ts`) to implement `TelemetryVisualizer` cleanly so switching modes tears down the previous `requestAnimationFrame` loop and mounts the new one with zero leaks.
2. **Corporate Visualizer — Live Agent Topology Map (`ui/src/topology.ts`):**
   - Renders inside the exact same wide Desktop (`~360×260px`) and full-width Mobile (`~180–200px`) canvas container:
     - **Swarms:** Glowing **Cluster Hub** with orbiting **Worker Nodes** connected by subtle animated data-flow lines.
     - **Agents:** Crisp geometric **Primary Nodes** (gentle pulse when `ACTIVE`, steady when `STANDBY`, muted when `IDLE`).
     - **Sub-Agents:** Smaller **Satellite Nodes** tethered to their parent Agent with live dashed packet-flow lines and minimal vector glyphs (`browser`, `research`, `image`, `generic`).
     - **`ERROR`:** Crimson pulsing alert ripple + priority placement so incidents draw immediate attention.
     - **Interactive Click & Hover:** Hover shows `project · ROLE · STATE · task`; clicking any node opens its **Live Follow Drawer** directly.
3. **Full Corporate Shell Skin (`body.boss-mode` in `ui/src/main.ts` & `ui/src/template.html`):**
   - **Header Branding:** Swap `S.H.I.E.L.D.` + *"Sometimes Humans Ignore Events, Logs & Diagnostics"* + S.H.I.E.L.D. emblem → **`Agent Control Plane`** + *"Live Telemetry & Operations Monitor"* + clean geometric vector emblem.
   - **Icons & Role Sprites:** Replace fan/pixel icons (Gauntlet artifact icon, Galaga pixel-SVG badges in Ideas 12 & 14) with crisp enterprise vector icons (Cluster / Node / Sub-Node / Document).
   - **Caption + Toggle Row:** Render `.radar-caption-row` (`display: flex; align-items: center; justify-content: center; gap: 8px;`) with the caption text (`"That man is playing Galaga!"` / `"Boss Mode Enabled"`) and a sleek compact toggle switch right beside it.
   - **Zero-Latency Instant Switch:** Toggling flips `bossMode`, saves to `localStorage`, toggles `document.body.classList.toggle('boss-mode', bossMode)`, swaps the active visualizer, and re-renders immediately.

---

## Idea 16: Custom "Antigravity Captain America Shield" Emblem

- **Status:** Implemented
- **Target Components:**
  - Master SVG asset: [assets/logo.svg](file:///home/gabriel/Projects/shields_of_antigravity/assets/logo.svg)
  - Desktop & Mobile topbar emblems: `.emblem` ([L783](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L783)) and `.m-emblem` ([L703](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L703)) in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Build inlining (optional single source of truth): `ui/build` script if inlining `assets/logo.svg` as `__SHIELD_LOGO__`
  - **Idea 15 (Boss Mode) Synergy:** Shown in normal mode; swaps to the neutral geometric corporate emblem when **Boss Mode** is enabled.
- **Locked Decisions:**
  - **Color Palette:** **Classic Captain America** — crimson red outer & inner rings (`#dc2626` / `#b91c1c`), crisp silver/white middle ring (`#f8fafc` / `#cbd5e1`), deep navy center disc (`#1d4ed8` / `#1e3a8a`), with the **Antigravity logo** centered in crisp white/silver replacing the star.
  - **Style:** **Clean, bold vector-based SVG** (`viewBox="0 0 64 64"`) with crisp geometry and subtle specular rim highlights so it looks awesome at 40px (Desktop), 28px (Mobile), and large sizes (README / future PWA icon) without muddiness.

### Implementation Plan
1. **Design & Save Master Vector (`assets/logo.svg`):**
   - Author a clean, self-contained `64×64` SVG with classic Captain America concentric rings (red → silver/white → red → navy center) and the stylized **Antigravity logo** centered inside the navy field in crisp white/silver.
2. **Wire into Desktop & Mobile Topbars (`ui/src/main.ts`):**
   - Replace both inline `<svg class="emblem">` blocks (`L703` & `L783`) with a shared `renderEmblem(bossMode)` helper (either inlined from `assets/logo.svg` at build time or shared SVG string) so Desktop, Mobile, and `assets/logo.svg` stay 100% in sync.
   - Preserve subtle hover/glow styling in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html) if desired.
3. **Shipped Notes:**
   - [assets/logo.svg](file:///home/gabriel/Projects/shields_of_antigravity/assets/logo.svg) is inlined at build time by `ui/build.mjs` as `__SHIELD_LOGO__` and reused in `plugin.json` and `README.md`.

---

## Idea 21: Shield Logo Polish — Solid White Antigravity Silhouette

- **Status:** Implemented
- **Target Components:**
  - [assets/logo.svg](file:///home/gabriel/Projects/shields_of_antigravity/assets/logo.svg) (inlined as `__SHIELD_LOGO__` via `ui/build.mjs` into Desktop `.emblem`, Mobile `.m-emblem`, `plugin.json`, and `README.md`).
- **Locked Decisions:**
  - Replace the plain `"A"` currently in the center of the Captain America shield with the actual **Antigravity logo silhouette**.
  - Render the center mark in **solid white (`#ffffff`)** instead of the official multi-color/gradient Antigravity logo to avoid trademark/licensing issues while keeping it crisp and high-contrast against the deep navy center disc (`#1e3a8a` / `#1d4ed8`).

### Implementation Plan
1. Update the center `<path>` in `assets/logo.svg` from the current `"A"` glyph to a clean, solid-white (`#ffffff`) vector silhouette of the Antigravity emblem, centered and proportioned to fit cleanly inside the inner navy disc (`viewBox="0 0 64 64"`).
2. Rebuild the UI bundle (`ui/build.mjs`) so `__SHIELD_LOGO__` updates across Desktop, Mobile, `plugin.json`, and `README.md`.
3. Verify legibility at 28px (Mobile `.m-emblem`) and 40px (Desktop `.emblem`), and ensure Boss Mode (Idea 15) still swaps to the neutral corporate emblem.

---

## Idea 22: Dual-Window Cost Estimation (`Total` vs. `Last 24h`)

- **Status:** Implemented
- **Target Components:**
  - Backend per-entry timestamped cost aggregation: [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py#L2113-L2114) (and `_scan_transcript_full_meta()`)
  - Global topbar toggle & whole-UI cost rendering: `.controls` / `.m-controls`, `renderProjectCostStrip()`, `renderCard()`, `renderMobileCard()`, `renderDrawer()` in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Persistent preference (`costWindow`): `${PLUGIN_DATA}` prefs (Idea 18)
  - Styles: topbar `24h | Total` toggle pill in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)
- **Locked Decisions:**
  - **Global Topbar Toggle:** Compact **`24h | Total`** toggle switch in the main topbar right next to the **Mobile** button (`.controls` on Desktop, compact pill in `.m-controls` on Mobile), persisted via `${PLUGIN_DATA}` prefs (Idea 18).
  - **Whole-Interface Scope:** Flipping the toggle switches **every cost display across the entire UI** simultaneously — the **Est. Spend** project strip (`totalCostUsd` / `costByProject` ↔ `last24hCostUsd` / `costByProject24h`), every **conversation card's cost pill** (Desktop & Mobile), and the **Detail Drawer** cost breakdown (with hover tooltips always showing both `24h` and `Total` for context).
  - **Default:** `24h` (or last saved preference in `${PLUGIN_DATA}`).

### Implementation Plan
1. **Timestamp-Accurate 24h Bucketing (`bin/shield-server.py`):**
   - While computing per-entry model costs in `_scan_transcript_full_meta()`, also accumulate `last24hUsd` for entries whose `created_at` timestamp falls within `now - 86400s` (so a multi-day conversation resumed today only attributes today's turns to the 24h window).
   - Store lightweight `(timestamp, usd)` buckets in the mtime cache (or recompute the 24h rollup cheaply from cached entry buckets on each poll) so the rolling 24h cutoff stays accurate even if a transcript's `mtime` hasn't changed.
   - Expose `cost.last24hUsd` per conversation, plus `summary.last24hCostUsd` and `summary.costByProject24h` alongside `summary.totalCostUsd` and `summary.costByProject`.
2. **Global Toggle & Whole-UI Cost Switching (`ui/src/main.ts` & `ui/src/template.html`):**
   - Add `let costWindow: '24h' | 'total' = '24h';` hydrated from `${PLUGIN_DATA}` prefs (Idea 18) and saved via `set_prefs` on toggle.
   - Render the **`24h | Total`** toggle switch right next to the **Mobile** button in `.controls` (and `.m-controls` on Mobile).
   - Update `renderProjectCostStrip()`, `renderCard()`, `renderMobileCard()`, and `renderDrawer()` to read `costWindow` and display the matching `24h` or `Total` USD amount (with `EST. SPEND (24h)` / `EST. SPEND (TOTAL)` label clarity and both values in hover tooltips).

---

## Idea 23: First-Class "Orchestrator" Role Across S.H.I.E.L.D.

- **Status:** Implemented
- **Target Components:**
  - Backend role detection: `entityRole` in [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py#L1932) (`_scan_transcript_full_meta()`)
  - Frontend role type, filter, KPI pills & active card badge: [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Galaga sprite & Boss Mode topology node: [ui/src/galaga.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/galaga.ts) & [ui/src/topology.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/topology.ts)
  - Styles: role accent colors & pills in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)
- **Locked Decisions:**
  - **Detection Rule:** Any non-swarm main conversation that delegates work — either via `run_workflow` (Python workflow orchestration) OR via `invoke_subagent` (spawning sub-agents) — is classified as `entityRole: "orchestrator"`. Precedence order: `swarm` > `orchestrator` > `subagent` > `agent`.
  - **Accent Color:** **Gold/amber (`#f59e0b`)** everywhere (distinguishing Orchestrator from Swarm violet `#c084fc`, Agent cyan `#38bdf8`, and Sub-Agent indigo `#818cf8`).

### Implementation Plan
Promote **Orchestrator** to a first-class 4th `entityRole` (`'swarm' | 'orchestrator' | 'agent' | 'subagent'`) everywhere roles appear in S.H.I.E.L.D.:
1. **Backend Detection (`bin/shield-server.py`):** Detect `run_workflow` tool calls or `invoke_subagent` delegations in non-swarm conversations and set `entityRole: "orchestrator"` (with optional workflow description/phase count).
2. **Galaga Sprite (`ui/src/galaga.ts`):** Add a distinct 2-frame **`13×9` Command Carrier / Flagship** pixel sprite (plus mini `14×14` SVG icon) in gold/amber (`#f59e0b`) so orchestrators stand apart from Swarms (`15×10` Mothership), Agents (`11×8` Cruiser), and Sub-Agents (`7×6` Drones).
3. **Boss Mode Topology (`ui/src/topology.ts`):** Render Orchestrators as a distinct **Pipeline / Staged Hub Node** in gold/amber with clean vector icon and connected stage/worker satellites.
4. **Active Card Pill (Idea 12):** `[ <Orchestrator-svg> ORCHESTRATOR │ ● ACTIVE ]` on Desktop & Mobile cards.
5. **Role Filter (Idea 13) & KPI Cards (Idea 14):** Add **`Orchestrator`** to the composable Role Filter (`All · Agent · Sub-Agent · Swarm · Orchestrator`) and to the clickable mini-sprite breakdown inside `.stat-card`.

---

## Idea 24: In-Pane Web Browser for Forgejo & GitHub Links (`toggle-aux-pane` → `browserView`)

- **Status:** Implemented
- **Target Components:**
  - Frontend link opener: `[data-open-url]` click handler (`app.openLink`) in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L1444) and `toggle-aux-pane` helper ([L1483](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L1483))
  - Forgejo PR / Issue / Actions run links in `renderCard()`, `renderMobileCard()`, and `renderForgejoDrawerTab()`

### Context
Previously `com.google.antigravity/toggle-aux-pane` only supported `fileView` (`file://`), forcing all Forgejo PRs, CI logs, Issues, and GitHub links to jump out to an external browser via `app.openLink()`. Antigravity now supports `{"tabType": "browserView", "uri": "https://..."}` directly in a side-pane tab.

### Implementation Plan
1. **Shared `openWebUrl(url)` Helper (`ui/src/main.ts`):**
   - Validate `http://` / `https://` scheme.
   - First invoke `app.request({ method: 'com.google.antigravity/toggle-aux-pane', params: { tabType: 'browserView', uri: url } })`.
   - If the host returns `{ isError: true }` (e.g., global view with no aux pane) or `-32601` (unsupported host), automatically fall back to `app.openLink({ url })`.
2. **Route All Web Links Through `openWebUrl()`:**
   - Replace direct `app.openLink({ url })` calls on `[data-open-url]` buttons (Forgejo repos, PRs, Issues, Actions runs, GitHub repos/Actions) with `openWebUrl(url)`.
   - Optional power-user tweak: `Ctrl+Click` / `Cmd+Click` (or an `↗ External` icon) can bypass `browserView` and call `app.openLink()` directly if the user explicitly wants an external browser window.

---

## Idea 25: Hide Floating Composer in Side Pane (`hideFloatingComposer: true`)

- **Status:** Implemented
- **Target Components:**
  - Entrypoint metadata in [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py#L2458-L2462)

### Problem Statement
When S.H.I.E.L.D. is open or maximized in `aux_pane`, Antigravity's floating conversation composer overlaps the bottom edge of the dashboard (blocking the Live Follow drawer's reply input and bottom pagination/controls).

### Implementation Plan
1. In `bin/shield-server.py` (`open_shield` resource/tool `entrypoints`), update the `aux_pane` entry to:
   ```python
   {"type": "aux_pane", "title": "S.H.I.E.L.D.", "hideFloatingComposer": True}
   ```
2. Verify in maximized and standard `aux_pane` widths that the bottom drawer reply box, Mobile bottom action sheet, and "Show More" button are completely unobstructed.

---

## Idea 26: Parallel Telemetry & Eager Pre-Fetching (24-Call Concurrency Upgrade)

- **Status:** Draft (Pending Scope Selection)
- **Target Components:**
  - Frontend polling, Forgejo pre-fetch & live-follow orchestration: [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)

### Context
Antigravity raised the MCP App in-flight `app.callServerTool()` concurrency limit 6× (from **4 → 24**). Previously, simultaneous telemetry polling, live-feed following, Forgejo details, and `${PLUGIN_DATA}` preference saves could collide or queue.

### Proposed Implementation Plan
1. **Remove Conservative Serial Throttling (`ui/src/main.ts`):**
   - Allow telemetry refresh, active Live Follow polling, preference saves (`set_prefs`), and Forgejo detail fetches to run concurrently without blocking each other.
2. **Eager Forgejo Detail Pre-Fetching (Optional):**
   - Pre-fetch Forgejo PR/CI/Issue details in parallel for the top visible Forgejo-backed projects (or on card hover) so opening the Forgejo drawer tab is instant with zero loading spinner.
3. **Parallel Swarm / Sub-Agent Mini-Previews (Optional):**
   - When following a **Swarm** or **Orchestrator** in the Live Follow Drawer, fetch live tail events for its active child workers in parallel (`Promise.allSettled`) to render a unified multi-agent activity stream.

### Open Questions
- [ ] Do you want **both** (eager Forgejo pre-fetching + parallel Swarm/Orchestrator worker feed previews), or start with just **parallel Swarm/Orchestrator worker previews**?

---

## Idea 27: "Attach to Chat" Named Context Pills (`app.updateModelContext()`)

- **Status:** Draft (Pending Clarifications)
- **Target Components:**
  - Frontend context attachment actions & pill formatting: `renderCard()`, `renderDrawer()`, `renderForgejoDrawerTab()` in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Styles: subtle `📎 Attach` button & attached-state badge in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)

### Context
Antigravity now supports `_meta: {"com.google.antigravity/ui": {"label": "..."}}` on text blocks passed to `app.updateModelContext()`, rendering them as clean, human-readable **context pills** on the user's next chat message instead of noisy raw text previews.

### Proposed Implementation Plan
1. **Context Availability Guard (`ui/src/main.ts`):**
   - Show the `📎 Attach to Chat` button only when running inside a conversation's `aux_pane` (where `app.updateModelContext` is supported by the host).
2. **Attachable Targets & Clean Pill Labels:**
   - **Agent / Conversation Card & Drawer:** Pill label `Agent #<shortId> — <project>` (attaches structured summary: state, role, model, current task, steps, last tool, recent feed tail, and cost).
   - **Error / Diagnostic Entry:** Pill label `Error: <project> (#<shortId>)` (attaches exact error message + failing tool/step context for instant triage).
   - **Forgejo Issue / PR / Failing CI Run:** Pill label `Forgejo Issue #<num>` / `Forgejo PR #<num>` / `CI Failed: <workflow>` (attaches title, URL, branch, status, and description).
3. **Payload Format (with v2.43+ `description` & `group`):**
   ```ts
   await app.updateModelContext({
     content: [{
       type: 'text',
       text: formattedMarkdownSummary,
       _meta: {
         'com.google.antigravity/ui': {
           label: pillLabel,
           description: shortHumanTooltip,
           group: { label: 'S.H.I.E.L.D. Context' },
         },
       },
     }],
   });
   ```
   - Multiple attached blocks (e.g., Agent summary + Error log + Forgejo CI failure) collapse cleanly under a single `S.H.I.E.L.D. Context` grouped pill with human-readable tooltip descriptions.
   - Show brief toast feedback (`Attached "Forgejo Issue #14" to next chat message`) and allow detaching/replacing cleanly.

### Open Questions
- [ ] Should `📎 Attach to Chat` live **inside the Drawer** (Agent header, Error log, Forgejo Issue/PR/CI rows) to keep cards uncluttered, or **also directly on Desktop cards**?

---

## Idea 28: Custom `.jsonl` Transcript Viewer (`file` Entrypoint) & Inline Chat Card (`scrollable: false`)

- **Status:** Draft (Pending Scope Selection)
- **Target Components:**
  - Entrypoint registration & viewer mode routing: [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py#L2458-L2462)
  - Dedicated lightweight view modes (`?mode=transcript` / inline summary card): [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts) & [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)

### Context
Antigravity now supports two new MCP App surfaces:
1. **`file` entrypoint:** Register a plugin as a custom viewer for specific file extensions (e.g., `.jsonl` transcripts).
2. **`scrollable: false` inline cards:** Inline chat cards auto-expand cleanly up to `10,000px` with no nested scrollbar.

### Proposed Implementation Plan
1. **Part A — Custom `.jsonl` Transcript Timeline Viewer (`file` Entrypoint):**
   - Register a `file` entrypoint for `.jsonl` files (or detect Antigravity `transcript.jsonl` schema, falling back to a clean generic JSONL table/viewer for non-transcript `.jsonl` files).
   - Render a sleek S.H.I.E.L.D. **Transcript Timeline**: step-by-step turns, collapsible tool calls & args, loaded skills, sub-agent spawns, per-step token/cost badges, and search/filter by tool or error.
2. **Part B — Non-Scrolling Inline Chat Summary Card (`scrollable: false`):**
   - When an agent invokes `open_shield` inline in chat (instead of sidebar/aux_pane), configure `scrollable: false` and render a compact, zero-scrollbar **Inline Telemetry & Spend Snapshot** (Active/Standby/Error counts, 24h vs. Total spend, top active agents, and a 1-click button to open the full S.H.I.E.L.D. side pane).

### Open Questions
- [ ] Do you want **both Part A (`.jsonl` Transcript Timeline Viewer) and Part B (Compact `scrollable: false` Inline Chat Card)**, or prioritize one first?

---

### Platform Constraints Still Unchanged (Verified Dec 2026)
- **Switching/focusing another conversation tab (`conversation://<id>`):** Still not exposed to MCP Apps (`openLink` is `http`/`https` only; `toggle-aux-pane` is `fileView` + `browserView` only; `ConversationService` manages metadata/state, not UI focus). **Idea 06**'s Drawer + Copy-Link + Terminal-Jump design remains the right approach.
- **Iframe `localStorage`:** Still ephemeral across reloads — continue persisting all user preferences (Boss Mode, `24h | Total`, view mode, filters) server-side via `${PLUGIN_DATA}` (**Idea 18**).

---

## Idea 30: Antigravity v2.43.x Compatibility, Auto-Mode & Polish

- **Status:** Implemented
- **Source:** [antigravity_news.md](file:///home/gabriel/Projects/shields_of_antigravity/antigravity_news.md) (`v2.43.1 / v2.43.0`)
- **Target Components:**
  - `app.sendMessage()` `_meta` fix: [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts#L1378-L1382)
  - MCP tool `annotations` & Remote Agent fallback: [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py)
  - Pricing entries: [config/pricing.json](file:///home/gabriel/Projects/shields_of_antigravity/config/pricing.json) & `_match_gemini_pricing()` in [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py)
  - Light-theme / `/theme` audit: [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html), [ui/src/galaga.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/galaga.ts), [ui/src/topology.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/topology.ts)

### Implementation Plan
1. **Fix `+ New` Conversation Bug (`ui/src/main.ts` `L1378–1382`):**
   - Replace top-level `target: 'new'` in `app.sendMessage()` with `_meta: { 'com.google.antigravity/message': { target: 'new' } }` (reading `conversationId` from the same `_meta` key) so `+ New` reliably spawns a background conversation instead of posting to the owning chat.
2. **Zero-Prompt Auto Mode via MCP Tool Annotations (`bin/shield-server.py`):**
   - Add `"annotations": {"readOnlyHint": True, "destructiveHint": False}` to `open_shield` and all read-only MCP tools so Antigravity v2.43+ Auto mode launches S.H.I.E.L.D. without confirmation prompts.
   - Explicitly flag `destructiveHint: True` on `delete_conversation` and `trigger_forgejo_workflow`.
3. **Minor Pricing Gaps (`config/pricing.json` & `bin/shield-server.py`):**
   - Add explicit entries for `gemini-4-argon` / `gemini-argon`, `gemini-3.7-flash`, and `gemini-3.6-flash`, and verify `gemini-pro-orchestrator` CLI transcript logs.
4. **Remote Agents Graceful Handling (`bin/shield-server.py`):**
   - Ensure `ConversationService` entries from Remote Control / Remote Agents that lack local `~/.gemini/antigravity/brain/<id>` directories render cleanly with metadata/state and no filesystem errors.
5. **Custom `/theme` & Light-Theme Audit (`ui/src/template.html`, `galaga.ts`, `topology.ts`):**
   - Audit `<canvas>` surfaces and hardcoded pill colors so S.H.I.E.L.D. stays legible under custom light themes created with `/theme`.

---

## Idea 31: Host & Remote Execution Badge on Every Card (Local / Remote Control / SSH)

- **Status:** Implemented
- **Target Components:**
  - Backend environment/host extraction: `ConversationService` metadata (`environmentId`, `projectId`) + local/SSH detection in [bin/shield-server.py](file:///home/gabriel/Projects/shields_of_antigravity/bin/shield-server.py)
  - Frontend card badge & host filter: `renderCard()`, `renderMobileCard()`, `renderDrawer()`, and filter bar in [ui/src/main.ts](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/main.ts)
  - Styles: compact host/remote badge & host filter pills in [ui/src/template.html](file:///home/gabriel/Projects/shields_of_antigravity/ui/src/template.html)
- **Locked Decisions:**
  - **Show on Every Card:** Display the host badge on **all cards** (including local `🖥 <hostname>`), so you can always see which machine an agent is running on.
  - **Host Filter:** Add a **Host / Environment filter** (`All · Local · Remote · SSH`) in the filter bar (composable with State, Role, and Project filters).

### Research Findings (What Signals Exist Today)
1. **Antigravity `ConversationService` (`metadata.environmentId`):**
   - Every `Conversation` returned by `ListConversations` / `GetConversation` includes `metadata.environmentId` (the execution environment within `projectId` — e.g., local machine, paired **Remote Control** computer, **SSH Remote**, or cloud **Remote Agent**).
2. **Local Transcript Presence (`~/.gemini/antigravity/brain/<id>`):**
   - Local conversations have a matching `brain/<id>` directory on disk; **Remote-only** conversations (Remote Control / Remote Agents) may exist in `ConversationService` without a local `brain/` folder.
3. **SSH Remote Session Detection (`bin/shield-server.py`):**
   - When S.H.I.E.L.D. or an agent runs inside an SSH session, standard env vars (`SSH_CONNECTION`, `SSH_CLIENT`, `SSH_TTY`) + `socket.gethostname()` identify the host machine.

### Proposed Implementation Plan
1. **Host & Execution Mode Classification (`bin/shield-server.py`):**
   - Extract `environmentId` from `ConversationService` metadata and map it to a clean `hostInfo` object per conversation:
     ```json
     "host": {
       "kind": "local" | "remote_control" | "ssh" | "cloud",
       "label": "arch-desktop" | "macbook-pro" | "SSH: prod-box" | "Remote",
       "environmentId": "..."
     }
     ```
   - Classify as:
     - **`ssh`** if `environmentId` indicates an SSH remote or `SSH_CONNECTION` is active for that environment.
     - **`remote_control`** / **`cloud`** if `environmentId` is non-local or the conversation has no local `brain/<id>` directory.
     - **`local`** otherwise (labeled with `socket.gethostname()`).
2. **Card & Drawer Display (`ui/src/main.ts` & `ui/src/template.html`):**
   - Show a compact host pill on **every Desktop & Mobile card** (e.g., next to the project badge or card footer):
     - Local: `🖥 <hostname>` (subtle/muted so it doesn't add noise)
     - SSH Remote: `🔐 SSH · <host>` (amber/cyan accent)
     - Remote Control / Remote Agent: `🌐 <host-or-env>` (distinct remote badge)
   - Show the full `environmentId` and host details in the **Detail Drawer** header.
3. **Host Filter (`ui/src/main.ts` & `ui/src/template.html`):**
   - Add `let selectedHostFilter: 'ALL' | 'local' | 'remote_control' | 'ssh' = 'ALL';` (composable with State, Role, Project, and Search) with live counts in the filter bar.

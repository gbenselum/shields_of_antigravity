import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { galaga, renderRoleMiniSvg, type EntityRole } from './galaga';
import { topology } from './topology';
import type { TelemetryVisualizer } from './visualizer';
import { renderMarkdown } from './markdown';

declare const __GAUNTLET_ICON__: string;
declare const __WRENCH_ICON__: string;
declare const __SHIELD_LOGO__: string;
declare const __FORGEJO_LOGO__: string;
declare const __FORGEJO_ACTIONS_ICON__: string;
declare const __PR_ICON__: string;
declare const __ISSUE_ICON__: string;
declare const __BELL_ICON__: string;

interface StepItem {
  title: string;
  status: string;
}

interface ArtifactItem {
  name: string;
  path: string;
  size: number;
}

interface ForgeInfo {
  provider: 'forgejo' | 'github';
  host: string;
  owner: string;
  repo: string;
  webUrl: string;
  actionsUrl?: string;
  pullsUrl?: string;
  issuesUrl?: string;
  actionsStatus?: 'running' | 'success' | 'failure' | 'idle';
  actionsRunning?: boolean;
  openPrs?: number;
  openIssues?: number;
}

interface ForgejoNotification {
  id: number | string;
  title: string;
  type: string;
  url: string;
  repo: string;
  updatedAt: string;
}

interface ForgejoWorkflowInput {
  name: string;
  description?: string;
  default?: string;
  required?: boolean;
  type?: string;
  options?: string[];
}

interface ForgejoWorkflow {
  id: string;
  filename: string;
  name: string;
  defaultBranch?: string;
  inputs?: ForgejoWorkflowInput[];
}

interface ForgejoRepoDetails {
  ok: boolean;
  owner: string;
  repo: string;
  webUrl?: string;
  defaultBranch?: string;
  branches?: string[];
  workflows?: ForgejoWorkflow[];
  runs: Array<{ id: number; runNumber: number; name: string; status: string; branch: string; url: string; updatedAt: string }>;
  pulls: Array<{ number: number; title: string; user: string; head: string; base: string; mergeable: boolean; url: string }>;
  issues: Array<{ number: number; title: string; user: string; labels: string[]; url: string }>;
  error?: string;
}

interface SubagentInfo {
  type: string;
  role: string;
  model?: string;
}

interface CostInfo {
  totalUsd: number;
  inputUsd: number;
  outputUsd: number;
  cachedUsd: number;
  cacheSavingsUsd: number;
  last24hUsd?: number;
  last24hInputUsd?: number;
  last24hOutputUsd?: number;
  last24hCachedUsd?: number;
  last24hCacheSavingsUsd?: number;
  pricingMatched: boolean;
  rateLabel?: string;
}

interface ProjectCostSummary {
  project: string;
  totalUsd: number;
  last24hUsd?: number;
  allTimeUsd?: number;
  conversationCount: number;
  hasUnmatched?: boolean;
}

interface HostInfo {
  kind: 'local' | 'remote_control' | 'ssh' | 'cloud';
  label: string;
  environmentId?: string;
}

interface AgentInfo {
  id: string;
  shortId: string;
  name?: string;
  project: string;
  projectPath?: string;
  githubUrl?: string;
  actionsUrl?: string;
  actionsRunning?: boolean;
  forge?: ForgeInfo | null;
  state: 'ACTIVE' | 'STANDBY' | 'IDLE' | 'ERROR';
  entityRole?: EntityRole;
  subagentType?: string;
  task: string;
  prompt: string;
  model: string;
  leadModel?: string;
  isSwarm?: boolean;
  swarmWorkerCount?: number;
  skills?: string[];
  customAgents?: string[];
  steps: StepItem[];
  stepCount: number;
  lastTool: string;
  subagents: Array<string | SubagentInfo>;
  artifacts?: ArtifactItem[];
  artifactCount?: number;
  tokens: { input: number; output: number; cached?: number };
  cost?: CostInfo;
  host?: HostInfo;
  ageSeconds: number;
  updatedAt: string;
  pinned?: boolean;
  starred?: boolean;
  archived?: boolean;
}

interface ShieldPrefs {
  viewMode?: 'auto' | 'mobile' | 'desktop';
  bossMode?: boolean;
  autoRefresh?: boolean;
  defaultFilter?: 'ALL' | 'ACTIVE' | 'STANDBY' | 'IDLE' | 'ERROR';
  defaultRoleFilter?: 'ALL' | 'SWARM' | 'ORCHESTRATOR' | 'AGENT' | 'SUBAGENT';
  costWindow?: '24h' | 'total';
}

interface TelemetryPayload {
  timestamp: string;
  brainDir: string;
  logPath?: string;
  errors?: string[];
  summary: {
    total: number;
    active: number;
    standby: number;
    idle: number;
    error: number;
    totalCostUsd?: number;
    last24hCostUsd?: number;
    costByProject?: ProjectCostSummary[];
    costByProject24h?: ProjectCostSummary[];
  };
  forgejo?: {
    configured: boolean;
    offline?: boolean;
    error?: string;
    retryInSeconds?: number;
    webUrl: string;
    unreadNotifications: number;
    notifications: ForgejoNotification[];
  };
  githubStatus?: {
    configured?: boolean;
    error?: string;
    statuses?: Record<string, unknown>;
  };
  prefs?: ShieldPrefs;
  pagination?: {
    pageSize: number;
    nextPageToken?: string;
    hasMore?: boolean;
    totalKnown?: number;
  };
  agents: AgentInfo[];
}

interface FeedEvent {
  step: number;
  type: string;
  status: string;
  time: string;
  tools: string[];
  text: string;
}

let currentData: TelemetryPayload | null = null;
let selectedFilter: 'ALL' | 'ACTIVE' | 'STANDBY' | 'IDLE' | 'ERROR' = 'ALL';
let selectedRoleFilter: 'ALL' | 'SWARM' | 'ORCHESTRATOR' | 'AGENT' | 'SUBAGENT' = 'ALL';
let selectedHostFilter: 'ALL' | 'local' | 'remote_control' | 'ssh' = 'ALL';
let selectedProjectFilter = '';
let searchQuery = '';
let autoRefresh = true;
let isRefreshing = false;
let pollTimer: number | null = null;
let followingAgentId: string | null = null;
let drawerTab: 'feed' | 'artifacts' | 'forgejo' = 'feed';
let followEvents: FeedEvent[] = [];
let followToast = '';
let replyDraft = '';
let isSending = false;
let clientErrors: string[] = [];
let showNotifications = false;
let forgejoDetails: ForgejoRepoDetails | null = null;
let forgejoDetailsKey = '';
let forgejoDetailsLoading = false;
interface ArtifactPreview {
  ok: boolean;
  name: string;
  path: string;
  mimeType: string;
  sizeBytes: number;
  encoding: 'utf-8' | 'base64';
  content: string;
  tooLarge?: boolean;
  error?: string;
}

let activeArtifact: ArtifactPreview | null = null;
let artifactLoading = false;
let artifactImageZoomed = false;
let forgejoActionBusy = false;
let selectedDispatchWorkflow: string | null = null;
let dispatchBranch = 'main';
let dispatchInputs: Record<string, string> = {};
let viewModeOverride: 'auto' | 'mobile' | 'desktop' = 'auto';
let lastDetectedMobile = false;
let bossMode = false;
let costWindow: '24h' | 'total' = '24h';
let prefsHydrated = false;
let fetchLimit = 20;
let confirmDeleteId: string | null = null;
let renamingConvId: string | null = null;
let renameDraft = '';
let showNewConvModal = false;
let newConvPrompt = '';
let newConvTitle = '';
let newConvModel = 'gemini-4-neon-medium';
let newConvBusy = false;
let lastFilteredIds: string[] = [];
let focusedCardIndex = -1;
let contextMenuState: { agentId: string; x: number; y: number; mobile: boolean } | null = null;
let showCmdPalette = false;
let cmdPaletteQuery = '';
let cmdPaletteIndex = 0;

function hydratePrefs(prefs?: ShieldPrefs): void {
  if (prefsHydrated || !prefs) return;
  prefsHydrated = true;
  if (prefs.viewMode === 'auto' || prefs.viewMode === 'mobile' || prefs.viewMode === 'desktop') {
    viewModeOverride = prefs.viewMode;
  }
  if (typeof prefs.bossMode === 'boolean') {
    bossMode = prefs.bossMode;
  }
  if (typeof prefs.autoRefresh === 'boolean') {
    autoRefresh = prefs.autoRefresh;
  }
  if (prefs.defaultFilter && ['ALL', 'ACTIVE', 'STANDBY', 'IDLE', 'ERROR'].includes(prefs.defaultFilter)) {
    selectedFilter = prefs.defaultFilter;
  }
  if (prefs.defaultRoleFilter && ['ALL', 'SWARM', 'ORCHESTRATOR', 'AGENT', 'SUBAGENT'].includes(prefs.defaultRoleFilter)) {
    selectedRoleFilter = prefs.defaultRoleFilter;
  }
  if (prefs.costWindow === '24h' || prefs.costWindow === 'total') {
    costWindow = prefs.costWindow;
  }
}

function savePrefs(patch: Partial<ShieldPrefs>): void {
  void app.callServerTool({ name: 'set_prefs', arguments: patch }).catch(() => {});
}

async function openWebUrl(url: string, forceExternal = false): Promise<void> {
  if (!/^https?:\/\//i.test(url)) return;
  if (!forceExternal) {
    try {
      const reqFn = (app as any).request;
      if (typeof reqFn === 'function') {
        const res = await reqFn.call(app, {
          method: 'com.google.antigravity/toggle-aux-pane',
          params: { tabType: 'browserView', uri: url },
        });
        if (!res?.isError) return;
      }
    } catch {
      // Fall back to external browser via openLink below
    }
  }
  await app.openLink({ url }).catch((err) => logClientError('openLink', err));
}
let activeVisualizer: TelemetryVisualizer = galaga;

try {
  const savedMode = window.localStorage.getItem('shield_view_mode');
  if (savedMode === 'mobile' || savedMode === 'desktop' || savedMode === 'auto') {
    viewModeOverride = savedMode;
  }
  const savedBoss = window.localStorage.getItem('shield_boss_mode');
  if (savedBoss === '1' || savedBoss === 'true') {
    bossMode = true;
    activeVisualizer = topology;
  }
} catch {
  // Ignore storage restrictions in sandboxed iframes
}

function detectMobile(): boolean {
  const narrow = window.innerWidth <= 768;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return narrow || coarse || uaMobile;
}

function isMobileMode(): boolean {
  if (viewModeOverride === 'mobile') return true;
  if (viewModeOverride === 'desktop') return false;
  return detectMobile();
}

function getConversationName(agent: AgentInfo): string {
  return (agent.name || '').trim() || agent.prompt || `Conversation ${agent.shortId}`;
}

function logClientError(context: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  const entry = `[${new Date().toLocaleTimeString()}] ${context}: ${msg}`;
  console.error('[S.H.I.E.L.D.]', entry, err);
  clientErrors = [entry, ...clientErrors].slice(0, 20);
}

const app = new App({ name: 'S.H.I.E.L.D.', version: '1.0.0' }, {});

function esc(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatAge(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function formatTokens(n: number | undefined): string {
  const val = Number(n || 0);
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}k`;
  return String(val);
}

function formatUsd(usd: number | undefined): string {
  const v = Number(usd || 0);
  if (v <= 0) return '$0.00';
  if (v < 0.005) return '<$0.01';
  if (v < 1) return `~$${v.toFixed(2)}`;
  return `~$${v.toFixed(2)}`;
}

function renderTokenMeter(agent: AgentInfo, detailed = false): string {
  const tin = Number(agent.tokens?.input || 0);
  const tout = Number(agent.tokens?.output || 0);
  const tcache = Number(agent.tokens?.cached || 0);
  const total = tin + tout + tcache;
  const denom = Math.max(1, total);
  const pIn = Math.round((tin / denom) * 1000) / 10;
  const pOut = Math.round((tout / denom) * 1000) / 10;
  const pCache = Math.max(0, Math.round((100 - pIn - pOut) * 10) / 10);
  const cacheHitPct = tin + tcache > 0 ? Math.round((tcache / (tin + tcache)) * 100) : 0;

  const cost = agent.cost;
  const matched = Boolean(cost?.pricingMatched);
  const is24h = costWindow === '24h';
  const activeUsd = is24h ? (cost?.last24hUsd ?? cost?.totalUsd ?? 0) : (cost?.totalUsd ?? 0);
  const activeInUsd = is24h ? (cost?.last24hInputUsd ?? cost?.inputUsd ?? 0) : (cost?.inputUsd ?? 0);
  const activeOutUsd = is24h ? (cost?.last24hOutputUsd ?? cost?.outputUsd ?? 0) : (cost?.outputUsd ?? 0);
  const activeCacheUsd = is24h ? (cost?.last24hCachedUsd ?? cost?.cachedUsd ?? 0) : (cost?.cachedUsd ?? 0);
  const activeSaveUsd = is24h ? (cost?.last24hCacheSavingsUsd ?? cost?.cacheSavingsUsd ?? 0) : (cost?.cacheSavingsUsd ?? 0);
  const costText = matched ? formatUsd(activeUsd) : 'N/A';
  const costTooltip = matched
    ? `Estimated Google AI Studio cost (${cost?.rateLabel || agent.model}) — 24h: ${formatUsd(cost?.last24hUsd ?? 0)} · Total: ${formatUsd(cost?.totalUsd ?? 0)} | ${is24h ? '24h' : 'Total'} breakdown: In $${activeInUsd.toFixed(4)} · Out $${activeOutUsd.toFixed(4)} · Cached $${activeCacheUsd.toFixed(4)}${activeSaveUsd > 0.0001 ? ` (Saved $${activeSaveUsd.toFixed(4)} via cache)` : ''}`
    : `No matched Google AI Studio (Gemini) rate for model: ${agent.model || 'unknown'}`;

  return `
    <div class="token-meter" title="${esc(costTooltip)}">
      <div class="token-meter-head">
        <span class="token-meter-total">
          <span>${formatTokens(total)} tok</span>
          ${cacheHitPct > 0 ? `<span class="cache-hit-tag">${cacheHitPct}% cache</span>` : ''}
        </span>
        <span class="cost-pill ${matched ? '' : 'na'}">${esc(costText)}${matched ? ` <span class="cost-pill-win">${is24h ? '24h' : 'tot'}</span>` : ''}</span>
      </div>
      <div class="token-bar" aria-hidden="true">
        ${total > 0 ? `<div class="token-seg-in" style="width:${pIn}%"></div><div class="token-seg-out" style="width:${pOut}%"></div><div class="token-seg-cached" style="width:${pCache}%"></div>` : ''}
      </div>
      <div class="token-meter-vals">
        <div class="tm-cell" title="Input: ${tin.toLocaleString()}"><span class="tm-lbl">In</span><span class="tm-val in">${formatTokens(tin)}</span></div>
        <div class="tm-cell" title="Output: ${tout.toLocaleString()}"><span class="tm-lbl">Out</span><span class="tm-val out">${formatTokens(tout)}</span></div>
        <div class="tm-cell" title="Cached: ${tcache.toLocaleString()}"><span class="tm-lbl">Cache</span><span class="tm-val cached">${formatTokens(tcache)}</span></div>
      </div>
      ${detailed && matched && cost ? `
        <div class="cost-breakdown-row">
          <span style="color:var(--text-2)">${is24h ? '24h' : 'Total'}:</span>
          <span>In $${activeInUsd.toFixed(4)}</span>
          <span>Out $${activeOutUsd.toFixed(4)}</span>
          <span>Cache $${activeCacheUsd.toFixed(4)}</span>
          ${activeSaveUsd > 0.0001 ? `<span style="color:var(--active)">Saved $${activeSaveUsd.toFixed(4)}</span>` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

function renderCostWindowToggle(compact = false): string {
  return `
    <div class="cost-window-toggle ${compact ? 'compact' : ''}" role="group" aria-label="Cost window" title="Switch cost estimates between Last 24h and All-Time Total">
      <button class="cw-btn ${costWindow === '24h' ? 'active' : ''}" data-cost-window="24h">24h</button>
      <button class="cw-btn ${costWindow === 'total' ? 'active' : ''}" data-cost-window="total">Total</button>
    </div>
  `;
}

function renderProjectCostStrip(
  costByProject: ProjectCostSummary[] | undefined,
  totalCostUsd: number | undefined,
  costByProject24h?: ProjectCostSummary[],
  last24hCostUsd?: number,
): string {
  const is24h = costWindow === '24h';
  const activeList = is24h ? (costByProject24h ?? costByProject) : costByProject;
  const activeTotal = is24h ? (last24hCostUsd ?? 0) : (totalCostUsd ?? 0);
  if ((!activeList || activeList.length === 0) && (!costByProject || costByProject.length === 0)) return '';
  const visible = (activeList || []).slice(0, 8);
  const windowLabel = is24h ? '24h' : 'TOTAL';
  return `
    <section class="project-cost-strip" aria-label="Estimated cost by project" title="24h: ${formatUsd(last24hCostUsd ?? 0)} · Total: ${formatUsd(totalCostUsd ?? 0)}">
      <span class="project-cost-label">EST. SPEND · ${windowLabel} (${formatUsd(activeTotal)})</span>
      ${visible.length > 0 ? visible.map((p) => {
        const p24 = p.last24hUsd ?? (is24h ? p.totalUsd : 0);
        const pTot = p.allTimeUsd ?? p.totalUsd;
        const val = is24h ? p24 : pTot;
        return `
        <button class="project-cost-pill ${selectedProjectFilter === p.project ? 'selected' : ''}" data-project-filter="${esc(p.project)}" title="${p.conversationCount} conversation(s) · 24h: ${formatUsd(p24)} · Total: ${formatUsd(pTot)}${p.hasUnmatched ? ' · includes N/A models' : ''}">
          <span>◈ ${esc(p.project)}</span>
          <span class="project-cost-usd">${val > 0 ? formatUsd(val) : (p.hasUnmatched ? 'N/A' : '$0.00')}</span>
        </button>
      `;
      }).join('') : `<span class="project-cost-empty">No spend in last 24h</span>`}
      ${selectedProjectFilter ? `<button class="btn" style="padding:3px 8px;font-size:10px" id="clearProjectFilterBtn">Clear Project</button>` : ''}
    </section>
  `;
}

const DOC_SVG = `<svg class="artifact-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;

function renderArtifactIcon(): string {
  if (bossMode) return DOC_SVG;
  return __GAUNTLET_ICON__ ? `<img class="artifact-icon" src="${__GAUNTLET_ICON__}" alt="Artifacts" />` : '✦';
}

function renderCorpRoleSvg(role: EntityRole): string {
  if (role === 'swarm') {
    return `<svg class="role-mini-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#c084fc" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2"/><circle cx="12" cy="12" r="3" fill="#c084fc" stroke="none"/></svg>`;
  }
  if (role === 'orchestrator') {
    return `<svg class="role-mini-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 22 12 12 22 2 12 12 2"/><circle cx="12" cy="12" r="3" fill="#f59e0b" stroke="none"/></svg>`;
  }
  if (role === 'subagent') {
    return `<svg class="role-mini-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#a5b4fc" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><circle cx="19" cy="5" r="2"/><line x1="14.8" y1="9.2" x2="17.5" y2="6.5"/></svg>`;
  }
  return `<svg class="role-mini-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="#38bdf8" stroke="none"/></svg>`;
}

function renderRoleBadgeIcon(role: EntityRole, subagentType = ''): string {
  return bossMode ? renderCorpRoleSvg(role) : renderRoleMiniSvg(role, subagentType);
}

function renderEmblem(mobile = false): string {
  const cls = mobile ? 'emblem m-emblem' : 'emblem';
  if (bossMode) {
    return `<svg class="${cls}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect x="6" y="6" width="52" height="52" rx="14" stroke="#38bdf8" stroke-width="2.5" fill="rgba(56,189,248,0.10)"/>
      <circle cx="32" cy="24" r="5" fill="#38bdf8"/>
      <circle cx="20" cy="42" r="4" fill="#10b981"/>
      <circle cx="44" cy="42" r="4" fill="#818cf8"/>
      <line x1="32" y1="29" x2="22" y2="39" stroke="#38bdf8" stroke-width="2"/>
      <line x1="32" y1="29" x2="42" y2="39" stroke="#38bdf8" stroke-width="2"/>
      <line x1="24" y1="42" x2="40" y2="42" stroke="rgba(148,163,184,0.45)" stroke-width="1.5"/>
    </svg>`;
  }
  if (__SHIELD_LOGO__) {
    return __SHIELD_LOGO__.replace('<svg ', `<svg class="${cls}" `);
  }
  return `<svg class="${cls}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <circle cx="32" cy="32" r="30" fill="#dc2626"/>
    <circle cx="32" cy="32" r="24" fill="#f8fafc"/>
    <circle cx="32" cy="32" r="19" fill="#dc2626"/>
    <circle cx="32" cy="32" r="13.5" fill="#1d4ed8"/>
    <path d="M32 21.5 L40.6 39.2 L36.6 39.2 L32 29.4 L27.4 39.2 L23.4 39.2 Z" fill="#f8fafc"/>
  </svg>`;
}

function renderRadar(mobile = false): string {
  const h = mobile ? 192 : 260;
  const caption = bossMode ? 'Boss Mode Enabled' : 'That man is playing Galaga!';
  return `
    <div class="radar-card ${mobile ? 'm-galaga-card' : ''}">
      <canvas class="galaga-canvas ${bossMode ? 'topo-canvas' : ''}" id="galagaCanvas" width="360" height="${h}" aria-label="${esc(caption)}"></canvas>
      <div class="radar-caption-row">
        <span class="radar-caption">${esc(caption)}</span>
        <button class="boss-toggle ${bossMode ? 'on' : ''}" id="bossModeToggle" role="switch" aria-checked="${bossMode ? 'true' : 'false'}" title="${bossMode ? 'Disable Boss Mode (return to Galaga)' : 'Enable Boss Mode (Corporate Topology View)'}">
          <span class="boss-toggle-knob"></span>
        </button>
      </div>
    </div>
  `;
}

function renderSteps(steps: StepItem[]): string {
  if (!steps || steps.length === 0) return '';
  const doneCount = steps.filter((s) => s.status === 'done').length;
  const pct = Math.round((doneCount / steps.length) * 100);
  const visible = steps.slice(0, 4);
  const items = visible.map((s) => {
    const icon = s.status === 'done' ? '✓' : s.status === 'in_progress' ? '▶' : s.status === 'failed' ? '✕' : '○';
    return `<div class="step-item ${esc(s.status)}"><span>${icon}</span><span>${esc(s.title)}</span></div>`;
  }).join('');

  return `
    <div class="steps-wrap">
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="step-list">${items}</div>
    </div>
  `;
}

function formatModelLabel(raw: string | undefined): string {
  if (!raw || raw === 'unknown') return '';
  return raw
    .replace(/^models\//, '')
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ')
    .trim();
}

function normalizeSubagents(subs: Array<string | SubagentInfo> | undefined): SubagentInfo[] {
  if (!Array.isArray(subs)) return [];
  return subs.map((s) =>
    typeof s === 'string' ? { type: 'subagent', role: s } : { type: s.type || 'subagent', role: s.role || s.type || 'worker', model: s.model },
  );
}

function renderAgentAndSkillBadges(agent: AgentInfo, compact = false, full = false): string {
  const parts: string[] = [];
  const lead = formatModelLabel(agent.leadModel || agent.model);

  if (agent.isSwarm) {
    parts.push(`<span class="badge-swarm" title="Swarm mode · Lead model: ${esc(agent.leadModel || agent.model)}">❖ SWARM${lead ? ` · ${esc(lead)}` : ''}</span>`);
  } else {
    if (lead) {
      parts.push(`<span class="badge-model" title="Model: ${esc(agent.model)}">◆ ${esc(lead)}</span>`);
    }
    const customs = agent.customAgents || [];
    const visibleCustom = compact && !full ? customs.slice(0, 1) : customs;
    for (const ca of visibleCustom) {
      parts.push(`<span class="badge-custom-agent" title="Custom agent: ${esc(ca)}">@${esc(ca)}</span>`);
    }
    if (!compact || full) {
      const subs = normalizeSubagents(agent.subagents);
      const visibleSubs = full ? subs : subs.slice(0, 2);
      for (const s of visibleSubs) {
        const label = s.type && s.role && s.type.toLowerCase() !== s.role.toLowerCase() ? `${s.type} · ${s.role}` : s.role;
        parts.push(`<span class="chip" title="Subagent: ${esc(label)}${s.model ? ` (${esc(s.model)})` : ''}">SUB: ${esc(label)}</span>`);
      }
      if (!full && subs.length > 2) {
        parts.push(`<span class="badge-more">+${subs.length - 2} sub</span>`);
      }
    }
  }

  const skills = agent.skills || [];
  const maxSkills = full ? skills.length : compact ? 2 : 4;
  for (const sk of skills.slice(0, maxSkills)) {
    parts.push(`<span class="badge-skill" title="Loaded skill: ${esc(sk)}">⚡ ${esc(sk)}</span>`);
  }
  if (skills.length > maxSkills) {
    parts.push(`<span class="badge-more" title="${esc(skills.slice(maxSkills).join(', '))}">+${skills.length - maxSkills}</span>`);
  }

  if (parts.length === 0) return '';
  return `<div class="${compact ? 'm-meta-badges' : 'meta-badges'}">${parts.join('')}</div>`;
}

function resolveHostKind(agent: AgentInfo): 'local' | 'remote_control' | 'ssh' {
  const k = agent.host?.kind;
  if (k === 'ssh') return 'ssh';
  if (k === 'remote_control' || k === 'cloud') return 'remote_control';
  return 'local';
}

function renderHostBadge(agent: AgentInfo, compact = false): string {
  const h = agent.host;
  const kind = h?.kind || 'local';
  const label = h?.label || 'Local';
  const envNote = h?.environmentId && h.environmentId !== 'local' ? ` (${h.environmentId})` : '';
  if (kind === 'ssh') {
    return `<span class="host-badge host-ssh ${compact ? 'compact' : ''}" title="SSH Remote Execution: ${esc(label)}${esc(envNote)}">🔐 ${esc(label)}</span>`;
  }
  if (kind === 'remote_control' || kind === 'cloud') {
    return `<span class="host-badge host-remote ${compact ? 'compact' : ''}" title="Remote Execution: ${esc(label)}${esc(envNote)}">🌐 ${esc(label)}</span>`;
  }
  return `<span class="host-badge host-local ${compact ? 'compact' : ''}" title="Local Host: ${esc(label)}">🖥 ${esc(label)}</span>`;
}

function resolveEntityRole(agent: AgentInfo): EntityRole {
  if (
    agent.entityRole === 'swarm' ||
    agent.entityRole === 'orchestrator' ||
    agent.entityRole === 'subagent' ||
    agent.entityRole === 'agent'
  ) {
    return agent.entityRole;
  }
  if (agent.isSwarm) return 'swarm';
  if (agent.subagents && agent.subagents.length > 0) return 'orchestrator';
  return 'agent';
}

function renderStateBadge(agent: AgentInfo, mobile = false): string {
  const pulseClass = agent.state === 'ACTIVE' || agent.state === 'ERROR' ? 'pulse' : '';
  const mCls = mobile ? ' m-state' : '';
  if (agent.state === 'ACTIVE') {
    const role = resolveEntityRole(agent);
    const roleLabel =
      role === 'swarm'
        ? 'SWARM'
        : role === 'orchestrator'
          ? 'ORCHESTRATOR'
          : role === 'subagent'
            ? 'SUB-AGENT'
            : 'AGENT';
    const miniSvg = renderRoleBadgeIcon(role, agent.subagentType || '');
    return `
      <div class="state-badge${mCls} ACTIVE compound" title="${esc(roleLabel)} · Active">
        <span class="sb-role role-${esc(role)}">${miniSvg}<span>${roleLabel}</span></span>
        <span class="sb-live"><span class="dot pulse"></span><span>ACTIVE</span></span>
      </div>
    `;
  }
  return `
    <div class="state-badge${mCls} ${esc(agent.state)}">
      <span class="dot ${pulseClass}"></span>
      <span>${esc(agent.state)}</span>
    </div>
  `;
}

function renderMobileCard(agent: AgentInfo): string {
  const pulseClass = agent.state === 'ACTIVE' || agent.state === 'ERROR' ? 'pulse' : '';
  const convName = getConversationName(agent);
  const showStatusLine =
    (agent.state === 'ACTIVE' || agent.state === 'ERROR') &&
    agent.task &&
    agent.task !== convName;

  const fj = agent.forge?.provider === 'forgejo' ? agent.forge : null;
  let fjBadges = '';
  if (fj) {
    const ciSt = fj.actionsStatus || 'idle';
    const ciSymbol = ciSt === 'running' ? '⟳' : ciSt === 'success' ? '✓' : ciSt === 'failure' ? '✕' : '';
    const ciUrl = fj.actionsUrl || fj.webUrl;
    const prUrl = fj.pullsUrl || fj.webUrl;
    const ciPill = ciSymbol
      ? (ciUrl
          ? `<button class="m-forge-pill st-${esc(ciSt)}" data-open-url="${esc(ciUrl)}" title="Open Forgejo Actions in browserView">CI ${ciSymbol}</button>`
          : `<span class="m-forge-pill st-${esc(ciSt)}">CI ${ciSymbol}</span>`)
      : '';
    const prPill = (fj.openPrs || 0) > 0
      ? (prUrl
          ? `<button class="m-forge-pill" data-open-url="${esc(prUrl)}" title="Open Forgejo PRs in browserView">PR ${fj.openPrs}</button>`
          : `<span class="m-forge-pill">PR ${fj.openPrs}</span>`)
      : '';
    fjBadges = ciPill || prPill ? `<span class="m-forge-badges">${ciPill}${prPill}</span>` : '';
  }

  return `
    <article class="m-card state-${esc(agent.state)}" data-mobile-agent-id="${esc(agent.id)}" role="button" tabindex="0">
      <div class="m-card-top">
        ${renderStateBadge(agent, true)}
        <div style="display:flex;align-items:center;gap:6px">
          <span class="m-age">${formatAge(agent.ageSeconds)}</span>
          <button class="m-more-btn" data-mobile-sheet-id="${esc(agent.id)}" aria-label="More actions" title="More actions">⋯</button>
        </div>
      </div>
      <div class="m-conv-name">${esc(convName)}</div>
      ${renderAgentAndSkillBadges(agent, true)}
      <div class="m-card-meta">
        <span class="m-project">◈ ${esc(agent.project)}</span>
        ${renderHostBadge(agent, true)}
        ${agent.cost?.pricingMatched ? `<span class="m-cost-pill" title="24h: ${formatUsd(agent.cost.last24hUsd ?? 0)} · Total: ${formatUsd(agent.cost.totalUsd)}">${esc(formatUsd(costWindow === '24h' ? (agent.cost.last24hUsd ?? 0) : agent.cost.totalUsd))}</span>` : ''}
        ${fjBadges}
        <span class="m-chevron" aria-hidden="true">›</span>
      </div>
      ${showStatusLine ? `<div class="m-status-line">${esc(agent.task)}</div>` : ''}
    </article>
  `;
}

function renderCard(agent: AgentInfo): string {
  const pulseClass = agent.state === 'ACTIVE' || agent.state === 'ERROR' ? 'pulse' : '';
  const convName = getConversationName(agent);
  const toolChip = agent.lastTool ? `<span class="chip">TOOL: ${esc(agent.lastTool)}</span>` : '';
  const metaBadges = renderAgentAndSkillBadges(agent, false);

  const forge = agent.forge;
  const isForgejo = forge?.provider === 'forgejo';

  let repoBtn = '';
  if (isForgejo && forge?.webUrl) {
    repoBtn = `<button class="actions-btn forgejo-btn" data-open-url="${esc(forge.webUrl)}" title="Open Forgejo Repo: ${esc(forge.owner)}/${esc(forge.repo)}">
         ${__FORGEJO_LOGO__ || '🦊'}
       </button>`;
  } else if (agent.githubUrl) {
    repoBtn = `<button class="actions-btn" data-open-url="${esc(agent.githubUrl)}" title="Open GitHub Repository: ${esc(agent.githubUrl)}">
         <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
       </button>`;
  }

  let actionsBtn = '';
  if (isForgejo && forge) {
    const ciSt = forge.actionsStatus || 'idle';
    const label = ciSt === 'running' ? 'Running' : ciSt === 'success' ? 'Passing' : ciSt === 'failure' ? 'Failed' : 'Idle';
    actionsBtn = `<button class="actions-btn forgejo-btn" data-open-forgejo="${esc(agent.id)}" title="Forgejo CI/PRs/Issues (Actions: ${label})">
         ${__FORGEJO_ACTIONS_ICON__ || '▶'}
         <span class="actions-dot ${esc(ciSt)}"></span>
       </button>`;
  } else if (agent.actionsUrl) {
    actionsBtn = `<button class="actions-btn" data-open-url="${esc(agent.actionsUrl)}" title="GitHub Actions (${agent.actionsRunning ? 'Workflow Running' : 'Idle'})">
         ${__WRENCH_ICON__ ? `<img class="artifact-icon" src="${__WRENCH_ICON__}" alt="Actions" />` : '🔧'}
         <span class="actions-dot ${agent.actionsRunning ? 'running' : 'idle'}"></span>
       </button>`;
  }

  const prPillBtn = isForgejo && (forge?.openPrs || 0) > 0
    ? `<button class="forge-count-btn" data-open-forgejo="${esc(agent.id)}" title="${forge!.openPrs} open pull request(s)">${__PR_ICON__ || 'PR'}<span>${forge!.openPrs}</span></button>`
    : '';
  const issuePillBtn = isForgejo && (forge?.openIssues || 0) > 0
    ? `<button class="forge-count-btn" data-open-forgejo="${esc(agent.id)}" title="${forge!.openIssues} open issue(s)">${__ISSUE_ICON__ || '●'}<span>${forge!.openIssues}</span></button>`
    : '';

  const focusedCls = lastFilteredIds[focusedCardIndex] === agent.id ? ' card-focused' : '';
  return `
    <article class="agent-card state-${esc(agent.state)}${focusedCls}" data-agent-id="${esc(agent.id)}" title="Click to follow · Right-click for actions">
      <div class="card-head">
        <div class="project-wrap">
          <div class="project-badge" title="${esc(agent.project)}">
            <span>◈</span>
            <span>${esc(agent.project)}</span>
          </div>
          ${renderHostBadge(agent, false)}
        </div>
        ${renderStateBadge(agent, false)}
      </div>

      <div class="conv-name" title="${esc(convName)}">${esc(convName)}</div>
      ${metaBadges}

      <div class="task-box">
        <div class="task-label">Current Task</div>
        <div class="task-text" title="${esc(agent.task)}">${esc(agent.task)}</div>
        ${agent.prompt && agent.prompt !== agent.task && agent.prompt !== convName ? `<div class="prompt-text" title="${esc(agent.prompt)}">${esc(agent.prompt)}</div>` : ''}
      </div>

      ${renderSteps(agent.steps)}

      ${renderTokenMeter(agent, false)}

      ${toolChip ? `<div class="chips">${toolChip}</div>` : ''}

      <div class="card-foot">
        <span>#${esc(agent.shortId)} · ${agent.stepCount}s · ${formatAge(agent.ageSeconds)}</span>
        <div class="card-actions">
          <button class="artifact-btn" data-open-artifacts="${esc(agent.id)}" title="View Artifacts (${agent.artifactCount || 0})">
            ${renderArtifactIcon()}
            <span>${agent.artifactCount || 0}</span>
          </button>
          ${repoBtn}
          ${actionsBtn}
          ${prPillBtn}
          ${issuePillBtn}
          <button class="btn" style="padding:4px 8px;font-size:11px" data-goto-conv="${esc(agent.id)}" title="Open Live Follow">↗</button>
        </div>
      </div>
    </article>
  `;
}

function renderContextMenuOrSheet(): string {
  if (!contextMenuState || !currentData) return '';
  const agent = currentData.agents.find((a) => a.id === contextMenuState?.agentId);
  if (!agent) return '';
  const isForgejo = agent.forge?.provider === 'forgejo';
  const items: Array<{ action: string; label: string; danger?: boolean; hideMobile?: boolean; show?: boolean }> = [
    { action: 'follow', label: '▶ Live Follow' },
    { action: 'artifacts', label: `✦ View Artifacts (${agent.artifactCount ?? agent.artifacts?.length ?? 0})` },
    { action: 'forgejo', label: '🦊 Forgejo / Run Workflow', show: isForgejo },
    { action: 'copy', label: '📋 Copy conversation:// link' },
    { action: 'terminal', label: '⌘ Open in Terminal', hideMobile: true },
    { action: 'folder', label: '📁 Open Project Folder', hideMobile: true, show: Boolean(agent.projectPath) },
    { action: 'pin', label: agent.pinned ? '📌 Unpin Conversation' : '📌 Pin Conversation' },
    { action: 'star', label: agent.starred ? '★ Unstar Conversation' : '☆ Star Conversation' },
    { action: 'rename', label: '✎ Rename Conversation' },
    { action: 'archive', label: '🗄 Archive Conversation' },
    { action: 'delete', label: confirmDeleteId === agent.id ? '⚠ Confirm Delete?' : '🗑 Delete Conversation', danger: true },
  ].filter((it) => it.show !== false && (!contextMenuState?.mobile || !it.hideMobile));

  if (contextMenuState.mobile) {
    return `
      <div class="sheet-backdrop" id="ctxBackdrop">
        <div class="bottom-sheet" role="menu">
          <div class="bottom-sheet-head">
            <span>${esc(getConversationName(agent))}</span>
            <button class="btn m-icon-btn" id="closeCtxBtn" aria-label="Close">✕</button>
          </div>
          ${items.map((it) => `<button class="ctx-item ${it.danger ? 'danger' : ''}" data-ctx-action="${it.action}" data-ctx-id="${esc(agent.id)}">${esc(it.label)}</button>`).join('')}
        </div>
      </div>
    `;
  }

  const maxX = Math.max(12, window.innerWidth - 248);
  const maxY = Math.max(12, window.innerHeight - items.length * 34 - 24);
  const left = Math.min(contextMenuState.x, maxX);
  const top = Math.min(contextMenuState.y, maxY);
  return `
    <div class="ctx-backdrop" id="ctxBackdrop">
      <div class="ctx-menu" role="menu" style="left:${left}px;top:${top}px">
        ${items.map((it) => `<button class="ctx-item ${it.danger ? 'danger' : ''}" data-ctx-action="${it.action}" data-ctx-id="${esc(agent.id)}">${esc(it.label)}</button>`).join('')}
      </div>
    </div>
  `;
}

interface CmdItem {
  kind: 'conv' | 'project' | 'action';
  id: string;
  label: string;
  sub: string;
}

function getCmdPaletteItems(): CmdItem[] {
  const q = cmdPaletteQuery.trim().toLowerCase();
  const out: CmdItem[] = [];
  const actions: CmdItem[] = [
    { kind: 'action', id: 'new_conv', label: '+ Start New Conversation', sub: 'Action' },
    { kind: 'action', id: 'toggle_boss', label: bossMode ? 'Disable Boss Mode (Galaga)' : 'Enable Boss Mode (Topology)', sub: 'Action' },
    { kind: 'action', id: 'toggle_cost', label: costWindow === '24h' ? 'Switch Cost Window → Total' : 'Switch Cost Window → Last 24h', sub: 'Action' },
    { kind: 'action', id: 'refresh', label: '↻ Refresh Telemetry Now', sub: 'Action' },
  ];
  for (const act of actions) {
    if (!q || act.label.toLowerCase().includes(q)) out.push(act);
  }
  const agents = currentData?.agents || [];
  const seenProjects = new Set<string>();
  for (const a of agents) {
    const title = getConversationName(a);
    const hay = `${title} ${a.project} ${(a.skills || []).join(' ')} ${a.model} ${a.id}`.toLowerCase();
    if (!q || hay.includes(q)) {
      out.push({ kind: 'conv', id: a.id, label: title, sub: `${a.project} · ${a.state}` });
    }
    if (a.project && !seenProjects.has(a.project)) {
      seenProjects.add(a.project);
      if (!q || a.project.toLowerCase().includes(q)) {
        out.push({ kind: 'project', id: a.project, label: `Filter project: ${a.project}`, sub: 'Project' });
      }
    }
  }
  return out.slice(0, 14);
}

function renderCmdPalette(): string {
  if (!showCmdPalette) return '';
  const items = getCmdPaletteItems();
  if (cmdPaletteIndex >= items.length) cmdPaletteIndex = Math.max(0, items.length - 1);
  return `
    <div class="drawer-backdrop" id="cmdPaletteBackdrop" style="z-index:1200;align-items:flex-start;justify-content:center;padding-top:10vh">
      <div class="cmd-palette" role="dialog" aria-label="Command Palette">
        <input class="cmd-input" id="cmdPaletteInput" type="text" placeholder="Jump to conversation, project, skill, or action… (Esc to close)" value="${esc(cmdPaletteQuery)}" />
        <div class="cmd-list">
          ${items.length > 0 ? items.map((it, i) => `
            <button class="cmd-item ${i === cmdPaletteIndex ? 'active' : ''}" data-cmd-idx="${i}">
              <span class="cmd-label">${esc(it.label)}</span>
              <span class="cmd-sub">${esc(it.sub)}</span>
            </button>
          `).join('') : `<div class="empty" style="padding:16px">No matching commands or conversations.</div>`}
        </div>
      </div>
    </div>
  `;
}

function renderNewConvModal(): string {
  if (!showNewConvModal) return '';
  return `
    <div class="drawer-backdrop" id="newConvBackdrop" style="z-index:1100;align-items:center;justify-content:center">
      <div class="drawer" style="max-width:520px;width:92%;height:auto;max-height:85vh;border-radius:14px;border:1px solid var(--border);padding:18px 20px">
        <div class="drawer-head" style="margin-bottom:12px">
          <div class="conv-name">Start New Conversation</div>
          <button class="btn" id="closeNewConvModal">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px">
          <input class="search" id="newConvTitleInput" type="text" placeholder="Optional title…" value="${esc(newConvTitle)}" style="width:100%" />
          <textarea class="search" id="newConvPromptInput" rows="4" placeholder="What should the new agent work on?" style="width:100%;resize:vertical;font-family:inherit">${esc(newConvPrompt)}</textarea>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
            <select class="btn" id="newConvModelSelect" aria-label="Model">
              <optgroup label="Gemini Neon">
                <option value="gemini-4-neon-medium" ${newConvModel === 'gemini-4-neon-medium' ? 'selected' : ''}>Gemini Neon (Medium)</option>
                <option value="gemini-4-neon-high" ${newConvModel === 'gemini-4-neon-high' ? 'selected' : ''}>Gemini Neon (High)</option>
                <option value="gemini-4-neon-xhigh" ${newConvModel === 'gemini-4-neon-xhigh' ? 'selected' : ''}>Gemini Neon (XHigh)</option>
                <option value="gemini-4-neon-low" ${newConvModel === 'gemini-4-neon-low' ? 'selected' : ''}>Gemini Neon (Low)</option>
              </optgroup>
              <optgroup label="Gemini Carbon">
                <option value="gemini-4-carbon-medium" ${newConvModel === 'gemini-4-carbon-medium' ? 'selected' : ''}>Gemini Carbon (Medium)</option>
                <option value="gemini-4-carbon-high" ${newConvModel === 'gemini-4-carbon-high' ? 'selected' : ''}>Gemini Carbon (High)</option>
                <option value="gemini-4-carbon-low" ${newConvModel === 'gemini-4-carbon-low' ? 'selected' : ''}>Gemini Carbon (Low)</option>
              </optgroup>
              <optgroup label="Gemini Helium">
                <option value="gemini-helium-medium" ${newConvModel === 'gemini-helium-medium' ? 'selected' : ''}>Gemini Helium (Medium)</option>
                <option value="gemini-helium-high" ${newConvModel === 'gemini-helium-high' ? 'selected' : ''}>Gemini Helium (High)</option>
                <option value="gemini-helium-low" ${newConvModel === 'gemini-helium-low' ? 'selected' : ''}>Gemini Helium (Low)</option>
              </optgroup>
              <optgroup label="Gemini Hydrogen">
                <option value="gemini-4-hydrogen-tiered-medium" ${newConvModel === 'gemini-4-hydrogen-tiered-medium' ? 'selected' : ''}>Gemini Hydrogen (Medium)</option>
                <option value="gemini-4-hydrogen-tiered-high" ${newConvModel === 'gemini-4-hydrogen-tiered-high' ? 'selected' : ''}>Gemini Hydrogen (High)</option>
                <option value="gemini-4-hydrogen-tiered-low" ${newConvModel === 'gemini-4-hydrogen-tiered-low' ? 'selected' : ''}>Gemini Hydrogen (Low)</option>
              </optgroup>
              <optgroup label="Orchestrator">
                <option value="gemini-pro-orchestrator" ${newConvModel === 'gemini-pro-orchestrator' ? 'selected' : ''}>Orchestrator (Neon)</option>
              </optgroup>
            </select>
            <div style="display:flex;gap:8px">
              <button class="btn" id="cancelNewConvBtn">Cancel</button>
              <button class="btn active" id="submitNewConvBtn" ${newConvBusy ? 'disabled' : ''}>${newConvBusy ? 'Starting…' : '▶ Start Agent'}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderShowMore(data: TelemetryPayload): string {
  if (!data.pagination?.hasMore) return '';
  const total = data.pagination.totalKnown ?? data.agents.length;
  return `
    <div class="show-more-wrap">
      <button class="btn show-more-btn" id="showMoreBtn">
        Show More (+20) <span class="show-more-meta">showing ${data.agents.length}${total > data.agents.length ? ` of ${total}` : ''}</span>
      </button>
    </div>
  `;
}

function render(): void {
  const root = document.getElementById('root');
  if (!root) return;

  const mobile = isMobileMode();
  document.body.classList.toggle('mobile-mode', mobile);
  document.body.classList.toggle('boss-mode', bossMode);

  if (!currentData) {
    root.innerHTML = `<div class="shell"><div class="empty">Initializing S.H.I.E.L.D. telemetry link…</div></div>`;
    return;
  }

  const { summary, agents, timestamp } = currentData;
  const q = searchQuery.trim().toLowerCase();
  const filtered = agents.filter((a) => {
    if (selectedFilter !== 'ALL' && a.state !== selectedFilter) return false;
    if (selectedRoleFilter !== 'ALL' && resolveEntityRole(a).toUpperCase() !== selectedRoleFilter) return false;
    if (selectedHostFilter !== 'ALL' && resolveHostKind(a) !== selectedHostFilter) return false;
    if (selectedProjectFilter && a.project !== selectedProjectFilter) return false;
    if (!q) return true;
    const subText = normalizeSubagents(a.subagents)
      .map((s) => `${s.type} ${s.role} ${s.model || ''}`)
      .join(' ');
    const haystack = [
      getConversationName(a),
      a.project,
      a.host?.label || '',
      a.host?.kind || '',
      a.host?.environmentId || '',
      a.task,
      a.prompt,
      a.shortId,
      a.model,
      a.leadModel || '',
      formatModelLabel(a.leadModel || a.model),
      a.isSwarm ? 'swarm' : '',
      ...(a.skills || []),
      ...(a.customAgents || []),
      subText,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  const timeStr = new Date(timestamp).toLocaleTimeString();

  const allErrors = [...(currentData.errors || []).map((e) => `[SERVER] ${e}`), ...clientErrors];
  const errorPanelHtml = allErrors.length > 0 ? `
    <section class="error-panel">
      <div class="error-panel-head">
        <span>⚠ DIAGNOSTIC LOG (${allErrors.length}) ${!mobile && currentData.logPath ? `· ${esc(currentData.logPath)}` : ''}</span>
        <button class="btn" id="clearErrorsBtn">Clear</button>
      </div>
      <div class="error-list">
        ${allErrors.map((e) => `<div>${esc(e)}</div>`).join('')}
      </div>
    </section>
  ` : '';

  const fjGlobal = currentData.forgejo;
  const fjOffline = Boolean(fjGlobal?.configured && fjGlobal?.offline);
  const unreadNotifs = fjGlobal?.unreadNotifications || 0;
  const retryIn = fjGlobal?.retryInSeconds || 0;
  const notifTitle = fjOffline
    ? `${fjGlobal?.error || 'Unable to reach Forgejo host'} (retrying in ${retryIn}s)`
    : `Forgejo Notifications (${unreadNotifs} unread)`;
  const notifBtnHtml = fjGlobal?.configured
    ? `<button class="btn notif-btn ${showNotifications ? 'active' : ''} ${unreadNotifs > 0 ? 'forgejo-btn' : ''} ${fjOffline ? 'fj-offline-btn' : ''}" id="toggleNotifBtn" title="${esc(notifTitle)}">
         ${__BELL_ICON__ || '🔔'}
         ${fjOffline ? `<span class="notif-offline-dot" title="Forgejo offline"></span>` : (unreadNotifs > 0 ? `<span class="notif-badge">${unreadNotifs}</span>` : '')}
       </button>`
    : '';
  const forgejoOfflineBannerHtml = fjOffline
    ? `<section class="fj-offline-banner" role="status">
         <div class="fj-offline-main">
           <span class="fj-offline-tag">${__FORGEJO_LOGO__ || ''} FORGEJO OFFLINE</span>
           <span class="fj-offline-msg">${esc(fjGlobal?.error || 'Unable to reach Forgejo host')} · polling paused${retryIn > 0 ? `, retrying in ${retryIn}s` : ''}</span>
         </div>
         <button class="btn forgejo-btn" id="retryForgejoBtn" ${forgejoActionBusy ? 'disabled' : ''}>${forgejoActionBusy ? 'Checking…' : '↻ Retry'}</button>
       </section>`
    : '';
  const notifPanelHtml = showNotifications && fjGlobal?.configured
    ? `<section class="notif-panel">
         <div class="notif-head">
           <span style="display:inline-flex;align-items:center;gap:6px">${__FORGEJO_LOGO__ || ''} Forgejo Notifications ${fjOffline ? '(Offline)' : `(${unreadNotifs})`}</span>
           <div style="display:flex;gap:6px">
             ${fjOffline ? `<button class="btn forgejo-btn" id="retryForgejoPanelBtn" ${forgejoActionBusy ? 'disabled' : ''}>${forgejoActionBusy ? 'Checking…' : '↻ Retry'}</button>` : ''}
             ${!fjOffline && unreadNotifs > 0 ? `<button class="btn" id="markNotifReadBtn" ${forgejoActionBusy ? 'disabled' : ''}>Mark All Read</button>` : ''}
             ${fjGlobal.webUrl ? `<button class="btn forgejo-btn" data-open-url="${esc(fjGlobal.webUrl)}">Open Forgejo ↗</button>` : ''}
             <button class="btn" id="closeNotifBtn">✕</button>
           </div>
         </div>
         <div class="notif-list">
           ${fjOffline
             ? `<div class="empty" style="padding:14px">${esc(fjGlobal?.error || 'Unable to reach Forgejo host')}. Polling is paused and will retry automatically${retryIn > 0 ? ` in ${retryIn}s` : ''}.</div>`
             : (fjGlobal.notifications || []).length > 0
               ? fjGlobal.notifications.map((n) => `
                   <div class="notif-item" data-open-url="${esc(n.url)}">
                     <div class="fj-row-main">
                       <div class="fj-row-title">${esc(n.title || '(No title)')}</div>
                       <div class="fj-row-sub"><span>${esc(n.repo)}</span><span>${esc(n.type)}</span></div>
                     </div>
                     <span class="timestamp">↗</span>
                   </div>
                 `).join('')
               : `<div class="empty" style="padding:14px">No unread Forgejo notifications.</div>`}
         </div>
       </section>`
    : '';

  const hostBaseAgents = agents.filter((a) => {
    if (selectedFilter !== 'ALL' && a.state !== selectedFilter) return false;
    if (selectedRoleFilter !== 'ALL' && resolveEntityRole(a).toUpperCase() !== selectedRoleFilter) return false;
    if (selectedProjectFilter && a.project !== selectedProjectFilter) return false;
    return true;
  });
  const hostFilterDefs: Array<{ key: typeof selectedHostFilter; label: string; cls: string; count: number }> = [
    { key: 'ALL', label: 'All Hosts', cls: 'host-all', count: hostBaseAgents.length },
    { key: 'local', label: '🖥 Local', cls: 'host-local', count: hostBaseAgents.filter((a) => resolveHostKind(a) === 'local').length },
    { key: 'remote_control', label: '🌐 Remote', cls: 'host-remote', count: hostBaseAgents.filter((a) => resolveHostKind(a) === 'remote_control').length },
    { key: 'ssh', label: '🔐 SSH', cls: 'host-ssh', count: hostBaseAgents.filter((a) => resolveHostKind(a) === 'ssh').length },
  ];

  const roleBaseAgents = agents.filter((a) => {
    if (selectedFilter !== 'ALL' && a.state !== selectedFilter) return false;
    if (selectedProjectFilter && a.project !== selectedProjectFilter) return false;
    return true;
  });
  lastFilteredIds = filtered.map((a) => a.id);
  if (focusedCardIndex >= lastFilteredIds.length) {
    focusedCardIndex = lastFilteredIds.length - 1;
  }
  const roleTabCounts = {
    ALL: roleBaseAgents.length,
    AGENT: roleBaseAgents.filter((a) => resolveEntityRole(a) === 'agent').length,
    SUBAGENT: roleBaseAgents.filter((a) => resolveEntityRole(a) === 'subagent').length,
    SWARM: roleBaseAgents.filter((a) => resolveEntityRole(a) === 'swarm').length,
    ORCHESTRATOR: roleBaseAgents.filter((a) => resolveEntityRole(a) === 'orchestrator').length,
  };
  const roleFilterDefs: Array<{ key: typeof selectedRoleFilter; label: string; cls: string; count: number }> = [
    { key: 'ALL', label: 'All Roles', cls: 'role-all', count: roleTabCounts.ALL },
    { key: 'AGENT', label: 'Agent', cls: 'role-agent', count: roleTabCounts.AGENT },
    { key: 'SUBAGENT', label: 'Sub-Agent', cls: 'role-subagent', count: roleTabCounts.SUBAGENT },
    { key: 'SWARM', label: 'Swarm', cls: 'role-swarm', count: roleTabCounts.SWARM },
    { key: 'ORCHESTRATOR', label: 'Orchestrator', cls: 'role-orchestrator', count: roleTabCounts.ORCHESTRATOR },
  ];

  if (mobile) {
    const statePills: Array<{ key: typeof selectedFilter; label: string; count: number; dotClass?: string }> = [
      { key: 'ALL', label: 'All', count: summary.total },
      { key: 'ACTIVE', label: 'Active', count: summary.active, dotClass: 'c-active pulse' },
      { key: 'STANDBY', label: 'Standby', count: summary.standby, dotClass: 'c-standby' },
      { key: 'IDLE', label: 'Idle', count: summary.idle, dotClass: 'c-idle' },
      { key: 'ERROR', label: 'Error', count: summary.error, dotClass: 'c-error' },
    ];

    root.innerHTML = `
      <div class="shell m-shell">
        <header class="m-topbar">
          <div class="brand">
            ${renderEmblem(true)}
            <div class="brand-title m-title">
              <span>${bossMode ? 'Control Plane' : 'S.H.I.E.L.D.'}</span>
              <span class="dot ${autoRefresh ? 'pulse c-active' : 'c-idle'}" title="${autoRefresh ? 'Live' : 'Paused'}"></span>
            </div>
          </div>
          <div class="m-controls">
            ${fjGlobal?.configured ? `<button class="btn m-icon-btn notif-btn ${unreadNotifs > 0 ? 'forgejo-btn' : ''} ${fjOffline ? 'fj-offline-btn' : ''}" id="toggleNotifBtn" aria-label="${esc(notifTitle)}" title="${esc(notifTitle)}">${__BELL_ICON__ || '🔔'}${fjOffline ? `<span class="notif-offline-dot"></span>` : (unreadNotifs > 0 ? `<span class="notif-badge">${unreadNotifs}</span>` : '')}</button>` : ''}
            <button class="btn m-icon-btn" id="newConvBtn" aria-label="New conversation" title="New Conversation">+</button>
            <button class="btn m-icon-btn" id="refreshBtn" aria-label="Refresh">${isRefreshing ? '…' : '↻'}</button>
            ${renderCostWindowToggle(true)}
            <button class="btn m-icon-btn" id="toggleViewMode" title="Switch to Full Dashboard">🖥</button>
          </div>
        </header>

        ${forgejoOfflineBannerHtml}
        ${notifPanelHtml}
        ${errorPanelHtml}

        ${renderRadar(true)}

        <section class="m-pills" aria-label="Filter by state">
          ${statePills.map((p) => `
            <button class="m-pill ${selectedFilter === p.key ? 'active' : ''}" data-tab="${p.key}">
              ${p.dotClass ? `<span class="dot ${p.dotClass}"></span>` : ''}
              <span>${p.label}</span>
              <span class="m-pill-count">${p.count}</span>
            </button>
          `).join('')}
        </section>

        <section class="m-pills m-role-pills" aria-label="Filter by role">
          ${roleFilterDefs.map((r) => `
            <button class="m-pill m-role-pill ${r.cls} ${selectedRoleFilter === r.key ? 'active' : ''}" data-role-tab="${r.key}">
              <span>${r.label}</span>
              <span class="m-pill-count">${r.count}</span>
            </button>
          `).join('')}
        </section>

        <section class="m-pills m-host-pills" aria-label="Filter by host">
          ${hostFilterDefs.map((h) => `
            <button class="m-pill m-host-pill ${h.cls} ${selectedHostFilter === h.key ? 'active' : ''}" data-host-tab="${h.key}">
              <span>${h.label}</span>
              <span class="m-pill-count">${h.count}</span>
            </button>
          `).join('')}
        </section>

        <input class="search m-search" id="searchInput" type="search" placeholder="Find conversation…" value="${esc(searchQuery)}" />

        <main class="m-list">
          ${filtered.length > 0 ? filtered.map(renderMobileCard).join('') : `<div class="empty m-empty">No conversations match.</div>`}
        </main>
        ${renderShowMore(currentData)}
        ${renderNewConvModal()}
        ${renderContextMenuOrSheet()}
        ${renderCmdPalette()}
      </div>
      ${renderDrawer(true)}
    `;
  } else {
    const roleCounts: Record<'ACTIVE' | 'STANDBY' | 'IDLE' | 'ERROR', { swarm: number; orchestrator: number; agent: number; subagent: number }> = {
      ACTIVE: { swarm: 0, orchestrator: 0, agent: 0, subagent: 0 },
      STANDBY: { swarm: 0, orchestrator: 0, agent: 0, subagent: 0 },
      IDLE: { swarm: 0, orchestrator: 0, agent: 0, subagent: 0 },
      ERROR: { swarm: 0, orchestrator: 0, agent: 0, subagent: 0 },
    };
    for (const a of agents) {
      const bucket = roleCounts[a.state];
      if (bucket) {
        bucket[resolveEntityRole(a)] += 1;
      }
    }

    const renderStatRolePills = (st: 'ACTIVE' | 'STANDBY' | 'IDLE' | 'ERROR'): string => {
      const c = roleCounts[st];
      const items: Array<{ role: 'SWARM' | 'ORCHESTRATOR' | 'AGENT' | 'SUBAGENT'; key: EntityRole; count: number; label: string }> = [
        { role: 'SWARM', key: 'swarm', count: c.swarm, label: c.swarm === 1 ? '1 Swarm' : `${c.swarm} Swarms` },
        { role: 'ORCHESTRATOR', key: 'orchestrator', count: c.orchestrator, label: c.orchestrator === 1 ? '1 Orchestrator' : `${c.orchestrator} Orchestrators` },
        { role: 'AGENT', key: 'agent', count: c.agent, label: c.agent === 1 ? '1 Agent' : `${c.agent} Agents` },
        { role: 'SUBAGENT', key: 'subagent', count: c.subagent, label: c.subagent === 1 ? '1 Sub-Agent' : `${c.subagent} Sub-Agents` },
      ];
      return `
        <div class="stat-role-pills">
          ${items.map((it) => {
            const isActive = selectedFilter === st && selectedRoleFilter === it.role;
            return `<button class="stat-role-pill role-${it.key} ${it.count === 0 ? 'zero' : ''} ${isActive ? 'active' : ''}" data-kpi-state="${st}" data-kpi-role="${it.role}" title="${esc(it.label)} (${st})">
              ${renderRoleBadgeIcon(it.key)}
              <span>${it.count}</span>
            </button>`;
          }).join('')}
        </div>
      `;
    };

    root.innerHTML = `
      <div class="shell">
        <header class="topbar">
          <div class="brand">
            ${renderEmblem(false)}
            <div>
              <div class="brand-title">
                <span>${bossMode ? 'Agent Control Plane' : 'S.H.I.E.L.D.'}</span>
                <span class="live-pill"><span class="dot pulse"></span>${autoRefresh ? 'LIVE' : 'PAUSED'}</span>
              </div>
              <div class="brand-sub">${bossMode ? 'Live Telemetry &amp; Operations Monitor' : 'Sometimes Humans Ignore Events, Logs &amp; Diagnostics'}</div>
            </div>
          </div>
          <div class="controls">
            <span class="timestamp">SYNC ${esc(timeStr)}</span>
            ${notifBtnHtml}
            <button class="btn ${autoRefresh ? 'active' : ''}" id="toggleAuto">${autoRefresh ? 'Auto-Scan: ON' : 'Auto-Scan: OFF'}</button>
            <button class="btn" id="toggleViewMode" title="Switch to Mobile Control Plane">📱 Mobile</button>
            ${renderCostWindowToggle(false)}
            <button class="btn active" id="newConvBtn" title="Start a new conversation">+ New</button>
            <button class="btn" id="refreshBtn">${isRefreshing ? 'Scanning…' : '↻ Refresh'}</button>
          </div>
        </header>

        ${forgejoOfflineBannerHtml}
        ${notifPanelHtml}
        ${errorPanelHtml}

        <section class="overview">
          ${renderRadar(false)}
          <div class="overview-right">
            <div class="stats-grid">
              <div class="stat-card ${selectedFilter === 'ACTIVE' ? 'selected' : ''}" data-filter="ACTIVE">
                <div class="stat-label"><span>Active Agents</span><span class="dot pulse c-active"></span></div>
                <div class="stat-main-row">
                  <div class="stat-value c-active">${summary.active}</div>
                  ${renderStatRolePills('ACTIVE')}
                </div>
              </div>
              <div class="stat-card ${selectedFilter === 'STANDBY' ? 'selected' : ''}" data-filter="STANDBY">
                <div class="stat-label"><span>Standby</span><span class="dot c-standby"></span></div>
                <div class="stat-main-row">
                  <div class="stat-value c-standby">${summary.standby}</div>
                  ${renderStatRolePills('STANDBY')}
                </div>
              </div>
              <div class="stat-card ${selectedFilter === 'IDLE' ? 'selected' : ''}" data-filter="IDLE">
                <div class="stat-label"><span>Idle / Archive</span><span class="dot c-idle"></span></div>
                <div class="stat-main-row">
                  <div class="stat-value c-idle">${summary.idle}</div>
                  ${renderStatRolePills('IDLE')}
                </div>
              </div>
              <div class="stat-card ${selectedFilter === 'ERROR' ? 'selected' : ''}" data-filter="ERROR">
                <div class="stat-label"><span>Alerts</span><span class="dot c-error"></span></div>
                <div class="stat-main-row">
                  <div class="stat-value c-error">${summary.error}</div>
                  ${renderStatRolePills('ERROR')}
                </div>
              </div>
            </div>
            ${renderProjectCostStrip(summary.costByProject, summary.totalCostUsd, summary.costByProject24h, summary.last24hCostUsd)}
          </div>
        </section>

        <section class="toolbar">
          <div class="tabs">
            ${(['ALL', 'ACTIVE', 'STANDBY', 'IDLE', 'ERROR'] as const).map((f) => `
              <button class="btn ${selectedFilter === f ? 'active' : ''}" data-tab="${f}">
                ${f === 'ALL' ? `All (${summary.total})` : f}
              </button>
            `).join('')}
          </div>
          <div class="role-tabs" role="group" aria-label="Filter by role">
            ${roleFilterDefs.map((r) => `
              <button class="btn role-tab-btn ${r.cls} ${selectedRoleFilter === r.key ? 'active' : ''}" data-role-tab="${r.key}">
                <span>${r.key === 'ALL' ? 'All' : r.label}</span>
                <span class="role-tab-count">${r.count}</span>
              </button>
            `).join('')}
          </div>
          <div class="role-tabs host-tabs" role="group" aria-label="Filter by host">
            ${hostFilterDefs.map((h) => `
              <button class="btn role-tab-btn host-tab-btn ${h.cls} ${selectedHostFilter === h.key ? 'active' : ''}" data-host-tab="${h.key}">
                <span>${h.key === 'ALL' ? 'All' : h.label}</span>
                <span class="role-tab-count">${h.count}</span>
              </button>
            `).join('')}
          </div>
          <input class="search" id="searchInput" type="search" placeholder="Filter by conversation, project, skill, model, swarm, or ID…" value="${esc(searchQuery)}" />
        </section>

        <main class="grid">
          ${filtered.length > 0 ? filtered.map(renderCard).join('') : `<div class="empty">No agents match the current filter.</div>`}
        </main>
        ${renderShowMore(currentData)}
        ${renderNewConvModal()}
        ${renderContextMenuOrSheet()}
        ${renderCmdPalette()}
      </div>
      ${renderDrawer(false)}
    `;
  }

  const vizAgents = agents.map((a) => ({
    id: a.id,
    project: a.project,
    state: a.state,
    task: a.task,
    entityRole: resolveEntityRole(a),
    subagentType: a.subagentType || '',
    isSwarm: Boolean(a.isSwarm),
    leadModel: formatModelLabel(a.leadModel || a.model) || a.model,
    swarmWorkerCount: a.swarmWorkerCount || 0,
    subagents: normalizeSubagents(a.subagents),
  }));
  activeVisualizer = bossMode ? topology : galaga;
  activeVisualizer.updateAgents(vizAgents);
  const vizCanvas = document.getElementById('galagaCanvas') as HTMLCanvasElement | null;
  if (vizCanvas) {
    activeVisualizer.mount(vizCanvas, (selectedId) => {
      drawerTab = 'feed';
      void openFollow(selectedId, false);
    });
  } else {
    activeVisualizer.stop();
  }

  document.getElementById('bossModeToggle')?.addEventListener('click', () => {
    activeVisualizer.destroy();
    bossMode = !bossMode;
    activeVisualizer = bossMode ? topology : galaga;
    try {
      window.localStorage.setItem('shield_boss_mode', bossMode ? '1' : '0');
    } catch {
      // ignore
    }
    savePrefs({ bossMode });
    render();
  });

  document.querySelectorAll<HTMLElement>('[data-cost-window]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-cost-window');
      if ((next === '24h' || next === 'total') && next !== costWindow) {
        costWindow = next;
        try {
          window.localStorage.setItem('shield_cost_window', costWindow);
        } catch {}
        savePrefs({ costWindow });
        render();
      }
    });
  });

  document.getElementById('refreshBtn')?.addEventListener('click', () => void refreshNow(true));
  document.getElementById('newConvBtn')?.addEventListener('click', () => {
    newConvTitle = '';
    newConvPrompt = '';
    showNewConvModal = true;
    render();
    (document.getElementById('newConvPromptInput') as HTMLTextAreaElement | null)?.focus();
  });

  document.querySelectorAll<HTMLElement>('[data-fix-forgejo-num]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.getAttribute('data-fix-forgejo-kind') || 'Issue';
      const num = btn.getAttribute('data-fix-forgejo-num') || '';
      const title = btn.getAttribute('data-fix-forgejo-title') || '';
      const url = btn.getAttribute('data-fix-forgejo-url') || '';
      newConvTitle = `${kind} #${num}: ${title}`.slice(0, 80);
      newConvPrompt = `Please investigate and fix Forgejo ${kind} #${num}: ${title}\n${url}`.trim();
      showNewConvModal = true;
      render();
      (document.getElementById('newConvPromptInput') as HTMLTextAreaElement | null)?.focus();
    });
  });

  document.getElementById('closeNewConvModal')?.addEventListener('click', () => {
    showNewConvModal = false;
    render();
  });
  document.getElementById('cancelNewConvBtn')?.addEventListener('click', () => {
    showNewConvModal = false;
    render();
  });
  document.getElementById('newConvBackdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      showNewConvModal = false;
      render();
    }
  });
  document.getElementById('submitNewConvBtn')?.addEventListener('click', () => {
    const titleEl = document.getElementById('newConvTitleInput') as HTMLInputElement | null;
    const promptEl = document.getElementById('newConvPromptInput') as HTMLTextAreaElement | null;
    const modelEl = document.getElementById('newConvModelSelect') as HTMLSelectElement | null;
    const prompt = (promptEl?.value ?? newConvPrompt).trim();
    const title = (titleEl?.value ?? newConvTitle).trim();
    const model = modelEl?.value || newConvModel;
    if (!prompt || newConvBusy) return;
    newConvBusy = true;
    newConvModel = model;
    render();
    void (async () => {
      try {
        const caps = app.getHostCapabilities?.() as Record<string, unknown> | undefined;
        let spawnedId = '';
        if (caps?.message && typeof (app as any).sendMessage === 'function') {
          const msgRes = await (app as any).sendMessage({
            role: 'user',
            content: [{ type: 'text', text: prompt }],
            _meta: { 'com.google.antigravity/message': { target: 'new' } },
          });
          spawnedId = String(msgRes?._meta?.['com.google.antigravity/message']?.conversationId || '');
        } else {
          const toolRes = await app.callServerTool({
            name: 'create_conversation',
            arguments: { prompt, title, model },
          });
          const sc = toolRes?.structuredContent as { conversation?: { id?: string } } | undefined;
          spawnedId = String(sc?.conversation?.id || '');
        }
        showNewConvModal = false;
        newConvPrompt = '';
        newConvTitle = '';
        followToast = spawnedId ? `New conversation started (${spawnedId.slice(0, 8).toUpperCase()})!` : 'New conversation started!';
        await refreshNow();
      } catch (err) {
        logClientError('new_conversation', String(err));
      } finally {
        newConvBusy = false;
        render();
      }
    })();
  });
  document.getElementById('showMoreBtn')?.addEventListener('click', () => {
    fetchLimit += 20;
    void refreshNow();
  });
  document.getElementById('toggleAuto')?.addEventListener('click', () => {
    autoRefresh = !autoRefresh;
    savePrefs({ autoRefresh });
    setupPolling();
    render();
  });

  document.getElementById('toggleViewMode')?.addEventListener('click', () => {
    const next = mobile ? 'desktop' : 'mobile';
    viewModeOverride = next;
    savePrefs({ viewMode: next });
    try {
      window.localStorage.setItem('shield_view_mode', next);
    } catch {
      // ignore
    }
    setupPolling();
    render();
  });

  document.querySelectorAll('[data-mobile-sheet-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-mobile-sheet-id');
      if (id) {
        contextMenuState = { agentId: id, x: 0, y: 0, mobile: true };
        render();
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-mobile-agent-id]').forEach((el) => {
    let pressTimer: number | null = null;
    let longPressed = false;
    el.addEventListener('touchstart', () => {
      longPressed = false;
      pressTimer = window.setTimeout(() => {
        const id = el.getAttribute('data-mobile-agent-id');
        if (id) {
          longPressed = true;
          contextMenuState = { agentId: id, x: 0, y: 0, mobile: true };
          render();
        }
      }, 480);
    }, { passive: true });
    el.addEventListener('touchend', () => {
      if (pressTimer !== null) {
        window.clearTimeout(pressTimer);
        pressTimer = null;
      }
    });
    el.addEventListener('touchmove', () => {
      if (pressTimer !== null) {
        window.clearTimeout(pressTimer);
        pressTimer = null;
      }
    }, { passive: true });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const id = el.getAttribute('data-mobile-agent-id');
      if (id) {
        contextMenuState = { agentId: id, x: 0, y: 0, mobile: true };
        render();
      }
    });
    el.addEventListener('click', (e) => {
      if (longPressed) {
        longPressed = false;
        return;
      }
      if ((e.target as HTMLElement | null)?.closest('button, a')) return;
      const id = el.getAttribute('data-mobile-agent-id');
      if (id) {
        drawerTab = 'feed';
        void openFollow(id, false);
      }
    });
  });

  document.querySelectorAll<HTMLElement>('[data-agent-id]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement | null)?.closest('button, a, input, select, textarea')) return;
      const id = el.getAttribute('data-agent-id');
      if (id) {
        focusedCardIndex = lastFilteredIds.indexOf(id);
        drawerTab = 'feed';
        void openFollow(id, false);
      }
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const id = el.getAttribute('data-agent-id');
      if (id) {
        focusedCardIndex = lastFilteredIds.indexOf(id);
        contextMenuState = { agentId: id, x: e.clientX, y: e.clientY, mobile: false };
        render();
      }
    });
  });

  document.getElementById('ctxBackdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      contextMenuState = null;
      render();
    }
  });
  document.getElementById('closeCtxBtn')?.addEventListener('click', () => {
    contextMenuState = null;
    render();
  });
  document.querySelectorAll<HTMLElement>('[data-ctx-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-ctx-action') || '';
      const cid = btn.getAttribute('data-ctx-id') || '';
      const agent = currentData?.agents.find((a) => a.id === cid);
      if (!cid || !agent) return;
      if (action === 'delete' && confirmDeleteId !== cid) {
        confirmDeleteId = cid;
        render();
        return;
      }
      contextMenuState = null;
      if (action === 'follow') {
        drawerTab = 'feed';
        void openFollow(cid, false);
      } else if (action === 'artifacts') {
        drawerTab = 'artifacts';
        void openFollow(cid, false);
      } else if (action === 'forgejo') {
        drawerTab = 'forgejo';
        void openFollow(cid, false);
        void loadForgejoDetails(agent);
      } else if (action === 'copy') {
        void openFollow(cid, false, 'open_conversation');
      } else if (action === 'terminal') {
        void openFollow(cid, false, 'open_terminal');
      } else if (action === 'folder') {
        void openFollow(cid, true);
      } else if (action === 'pin') {
        void app.callServerTool({ name: 'pin_conversation', arguments: { conversationId: cid, pinned: !agent.pinned } }).then(() => refreshNow());
      } else if (action === 'star') {
        void app.callServerTool({ name: 'star_conversation', arguments: { conversationId: cid, starred: !agent.starred } }).then(() => refreshNow());
      } else if (action === 'rename') {
        followingAgentId = cid;
        drawerTab = 'feed';
        renamingConvId = cid;
        renameDraft = getConversationName(agent);
        render();
        (document.getElementById('renameConvInput') as HTMLInputElement | null)?.focus();
      } else if (action === 'archive') {
        if (followingAgentId === cid) followingAgentId = null;
        void app.callServerTool({ name: 'archive_conversation', arguments: { conversationId: cid, archived: true } }).then(() => refreshNow());
      } else if (action === 'delete') {
        confirmDeleteId = null;
        if (followingAgentId === cid) followingAgentId = null;
        void app.callServerTool({ name: 'delete_conversation', arguments: { conversationId: cid } }).then(() => refreshNow());
      }
    });
  });

  document.getElementById('drawerPrevBtn')?.addEventListener('click', () => cycleDrawer(-1));
  document.getElementById('drawerNextBtn')?.addEventListener('click', () => cycleDrawer(1));

  document.getElementById('cmdPaletteBackdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      showCmdPalette = false;
      render();
    }
  });
  const cmdInput = document.getElementById('cmdPaletteInput') as HTMLInputElement | null;
  if (cmdInput) {
    cmdInput.addEventListener('input', () => {
      cmdPaletteQuery = cmdInput.value;
      cmdPaletteIndex = 0;
      render();
      const nextEl = document.getElementById('cmdPaletteInput') as HTMLInputElement | null;
      if (nextEl) {
        nextEl.focus();
        nextEl.setSelectionRange(cmdPaletteQuery.length, cmdPaletteQuery.length);
      }
    });
    cmdInput.addEventListener('keydown', (e) => {
      const items = getCmdPaletteItems();
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        cmdPaletteIndex = items.length ? (cmdPaletteIndex + 1) % items.length : 0;
        render();
        (document.getElementById('cmdPaletteInput') as HTMLInputElement | null)?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        cmdPaletteIndex = items.length ? (cmdPaletteIndex - 1 + items.length) % items.length : 0;
        render();
        (document.getElementById('cmdPaletteInput') as HTMLInputElement | null)?.focus();
      } else if (e.key === 'Enter' && items[cmdPaletteIndex]) {
        e.preventDefault();
        executeCmdPaletteItem(items[cmdPaletteIndex]);
      }
    });
  }
  document.querySelectorAll<HTMLElement>('[data-cmd-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-cmd-idx'));
      const item = getCmdPaletteItems()[idx];
      if (item) executeCmdPaletteItem(item);
    });
  });

  document.querySelectorAll('[data-open-artifacts]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.getAttribute('data-open-artifacts');
      if (id) {
        drawerTab = 'artifacts';
        void openFollow(id, false);
      }
    });
  });

  document.querySelectorAll('[data-goto-conv]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.getAttribute('data-goto-conv');
      if (id) {
        drawerTab = 'feed';
        void openFollow(id, false, 'open_conversation');
      }
    });
  });

  document.getElementById('gotoConvBtn')?.addEventListener('click', () => {
    if (followingAgentId) void openFollow(followingAgentId, false, 'open_conversation');
  });

  document.getElementById('pinConvBtn')?.addEventListener('click', () => {
    if (!followingAgentId) return;
    const agent = currentData?.agents.find((a) => a.id === followingAgentId);
    void app.callServerTool({
      name: 'pin_conversation',
      arguments: { conversationId: followingAgentId, pinned: !(agent?.pinned) },
    }).then(() => refreshNow());
  });

  document.getElementById('starConvBtn')?.addEventListener('click', () => {
    if (!followingAgentId) return;
    const agent = currentData?.agents.find((a) => a.id === followingAgentId);
    void app.callServerTool({
      name: 'star_conversation',
      arguments: { conversationId: followingAgentId, starred: !(agent?.starred) },
    }).then(() => refreshNow());
  });

  document.getElementById('renameConvBtn')?.addEventListener('click', () => {
    if (!followingAgentId) return;
    const agent = currentData?.agents.find((a) => a.id === followingAgentId);
    renamingConvId = followingAgentId;
    renameDraft = agent?.name || agent?.task || '';
    render();
    (document.getElementById('renameConvInput') as HTMLInputElement | null)?.focus();
  });

  document.getElementById('saveRenameBtn')?.addEventListener('click', () => {
    if (!followingAgentId) return;
    const input = document.getElementById('renameConvInput') as HTMLInputElement | null;
    const title = (input?.value ?? renameDraft).trim();
    if (!title) return;
    renamingConvId = null;
    void app.callServerTool({
      name: 'rename_conversation',
      arguments: { conversationId: followingAgentId, title },
    }).then(() => refreshNow());
  });

  document.getElementById('cancelRenameBtn')?.addEventListener('click', () => {
    renamingConvId = null;
    render();
  });

  document.getElementById('archiveConvBtn')?.addEventListener('click', () => {
    if (!followingAgentId) return;
    const cid = followingAgentId;
    followingAgentId = null;
    void app.callServerTool({
      name: 'archive_conversation',
      arguments: { conversationId: cid, archived: true },
    }).then(() => refreshNow());
  });

  document.getElementById('deleteConvBtn')?.addEventListener('click', () => {
    if (!followingAgentId) return;
    if (confirmDeleteId !== followingAgentId) {
      confirmDeleteId = followingAgentId;
      render();
      return;
    }
    const cid = followingAgentId;
    confirmDeleteId = null;
    followingAgentId = null;
    void app.callServerTool({
      name: 'delete_conversation',
      arguments: { conversationId: cid },
    }).then(() => refreshNow());
  });

  document.getElementById('openTermBtn')?.addEventListener('click', () => {
    if (followingAgentId) void openFollow(followingAgentId, false, 'open_terminal');
  });

  document.getElementById('drawerTabFeed')?.addEventListener('click', () => {
    drawerTab = 'feed';
    render();
  });

  document.getElementById('drawerTabArtifacts')?.addEventListener('click', () => {
    drawerTab = 'artifacts';
    render();
  });

  document.getElementById('drawerTabForgejo')?.addEventListener('click', () => {
    drawerTab = 'forgejo';
    const agent = currentData?.agents.find((a) => a.id === followingAgentId);
    if (agent) void loadForgejoDetails(agent);
    render();
  });

  document.querySelectorAll('[data-open-forgejo]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.getAttribute('data-open-forgejo');
      if (id) {
        drawerTab = 'forgejo';
        void openFollow(id, false);
        const agent = currentData?.agents.find((a) => a.id === id);
        if (agent) void loadForgejoDetails(agent);
      }
    });
  });

  document.getElementById('toggleNotifBtn')?.addEventListener('click', () => {
    showNotifications = !showNotifications;
    render();
  });

  document.getElementById('closeNotifBtn')?.addEventListener('click', () => {
    showNotifications = false;
    render();
  });

  document.getElementById('markNotifReadBtn')?.addEventListener('click', () => {
    void markForgejoNotificationsRead();
  });

  document.getElementById('retryForgejoBtn')?.addEventListener('click', () => {
    void retryForgejoConnection();
  });

  document.getElementById('retryForgejoPanelBtn')?.addEventListener('click', () => {
    void retryForgejoConnection();
  });

  document.querySelectorAll('[data-merge-pr]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const prNum = Number(el.getAttribute('data-merge-pr') || '0');
      const agent = currentData?.agents.find((a) => a.id === followingAgentId);
      if (agent && prNum > 0) void mergeForgejoPr(agent, prNum);
    });
  });

  document.querySelectorAll('[data-dispatch-issue]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const issueNum = el.getAttribute('data-dispatch-issue') || '';
      const issueTitle = el.getAttribute('data-issue-title') || '';
      if (followingAgentId && issueNum) {
        void dispatchToAgent(followingAgentId, `Work on Forgejo issue #${issueNum}: ${issueTitle}`);
      }
    });
  });

  document.querySelectorAll('[data-select-workflow]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const wfId = el.getAttribute('data-select-workflow') || '';
      if (selectedDispatchWorkflow === wfId) {
        selectedDispatchWorkflow = null;
      } else {
        selectedDispatchWorkflow = wfId;
        const wf = (forgejoDetails?.workflows || []).find((w) => w.filename === wfId);
        dispatchBranch = wf?.defaultBranch || forgejoDetails?.defaultBranch || 'main';
        dispatchInputs = {};
        for (const inp of wf?.inputs || []) {
          dispatchInputs[inp.name] = inp.default ?? '';
        }
      }
      render();
    });
  });

  document.getElementById('wfCancelBtn')?.addEventListener('click', () => {
    selectedDispatchWorkflow = null;
    render();
  });

  const wfBranchEl = document.getElementById('wfBranchSelect') as HTMLSelectElement | HTMLInputElement | null;
  if (wfBranchEl) {
    wfBranchEl.addEventListener('change', () => {
      dispatchBranch = wfBranchEl.value;
    });
  }

  document.querySelectorAll('[data-wf-input]').forEach((el) => {
    const evName = el.tagName === 'SELECT' || (el as HTMLInputElement).type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(evName, () => {
      const key = el.getAttribute('data-wf-input') || '';
      if (!key) return;
      if ((el as HTMLInputElement).type === 'checkbox') {
        dispatchInputs[key] = (el as HTMLInputElement).checked ? 'true' : 'false';
      } else {
        dispatchInputs[key] = (el as HTMLInputElement | HTMLSelectElement).value;
      }
    });
  });

  document.getElementById('wfConfirmForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const agent = currentData?.agents.find((a) => a.id === followingAgentId);
    if (agent && selectedDispatchWorkflow) {
      void runForgejoWorkflowDispatch(agent, selectedDispatchWorkflow, dispatchBranch, dispatchInputs);
    }
  });

  document.querySelectorAll('[data-open-url]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const url = el.getAttribute('data-open-url');
      if (url) {
        const me = e as MouseEvent;
        void openWebUrl(url, Boolean(me.ctrlKey || me.metaKey));
      }
    });
  });

  document.querySelectorAll('[data-artifact-path]').forEach((el) => {
    el.addEventListener('click', () => {
      const p = el.getAttribute('data-artifact-path') || '';
      if (followingAgentId && p) void openArtifactPreview(followingAgentId, p);
    });
  });

  document.getElementById('artBackBtn')?.addEventListener('click', () => {
    activeArtifact = null;
    artifactImageZoomed = false;
    render();
  });

  document.getElementById('artDownloadBtn')?.addEventListener('click', () => {
    if (followingAgentId && activeArtifact) {
      void downloadActiveArtifact(followingAgentId, activeArtifact);
    }
  });

  document.getElementById('artCopyBtn')?.addEventListener('click', () => {
    if (activeArtifact) {
      void copyActiveArtifact(activeArtifact);
    }
  });

  document.getElementById('artOpenHostBtn')?.addEventListener('click', () => {
    if (!followingAgentId || !activeArtifact) return;
    const artPath = activeArtifact.path;
    const convId = followingAgentId;
    void (async () => {
      try {
        const reqFn = (app as any).request;
        if (typeof reqFn === 'function') {
          await reqFn.call(app, {
            method: 'com.google.antigravity/toggle-aux-pane',
            params: { tabType: 'fileView', uri: `file://${artPath}` },
          });
          return;
        }
      } catch {
        // Fall back to OS host opener below
      }
      await openFollow(convId, false, 'open_artifact', artPath);
    })();
  });

  document.getElementById('artImgPreview')?.addEventListener('click', () => {
    artifactImageZoomed = !artifactImageZoomed;
    render();
  });

  document.getElementById('closeDrawer')?.addEventListener('click', () => {
    followingAgentId = null;
    followEvents = [];
    followToast = '';
    activeArtifact = null;
    artifactImageZoomed = false;
    render();
  });

  document.getElementById('drawerBackdrop')?.addEventListener('click', (e) => {
    if ((e.target as HTMLElement)?.id === 'drawerBackdrop') {
      followingAgentId = null;
      followEvents = [];
      followToast = '';
      activeArtifact = null;
      artifactImageZoomed = false;
      render();
    }
  });

  document.getElementById('openFolderBtn')?.addEventListener('click', () => {
    if (followingAgentId) void openFollow(followingAgentId, true);
  });

  document.getElementById('replyForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (followingAgentId && replyDraft.trim()) {
      void dispatchToAgent(followingAgentId, replyDraft.trim());
    }
  });

  const replyEl = document.getElementById('replyInput') as HTMLInputElement | null;
  if (replyEl) {
    replyEl.addEventListener('input', (e) => {
      replyDraft = (e.target as HTMLInputElement).value;
    });
  }

  document.getElementById('clearErrorsBtn')?.addEventListener('click', () => {
    clientErrors = [];
    if (currentData) currentData.errors = [];
    render();
  });

  const searchEl = document.getElementById('searchInput') as HTMLInputElement | null;
  if (searchEl) {
    searchEl.addEventListener('input', (e) => {
      searchQuery = (e.target as HTMLInputElement).value;
      render();
      const restored = document.getElementById('searchInput') as HTMLInputElement | null;
      if (restored) {
        restored.focus();
        restored.setSelectionRange(searchQuery.length, searchQuery.length);
      }
    });
  }

  document.querySelectorAll('[data-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      selectedFilter = (el.getAttribute('data-tab') as typeof selectedFilter) || 'ALL';
      render();
    });
  });

  document.querySelectorAll('[data-role-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = (el.getAttribute('data-role-tab') as typeof selectedRoleFilter) || 'ALL';
      selectedRoleFilter = target;
      render();
    });
  });

  document.querySelectorAll('[data-host-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = (el.getAttribute('data-host-tab') as typeof selectedHostFilter) || 'ALL';
      selectedHostFilter = target;
      render();
    });
  });

  document.querySelectorAll('[data-filter]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = (el.getAttribute('data-filter') as typeof selectedFilter) || 'ALL';
      selectedFilter = selectedFilter === target && selectedRoleFilter === 'ALL' ? 'ALL' : target;
      selectedRoleFilter = 'ALL';
      render();
    });
  });

  document.querySelectorAll('[data-kpi-state]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const st = (el.getAttribute('data-kpi-state') as typeof selectedFilter) || 'ALL';
      const role = (el.getAttribute('data-kpi-role') as typeof selectedRoleFilter) || 'ALL';
      if (selectedFilter === st && selectedRoleFilter === role) {
        selectedFilter = 'ALL';
        selectedRoleFilter = 'ALL';
      } else {
        selectedFilter = st;
        selectedRoleFilter = role;
      }
      render();
    });
  });

  document.querySelectorAll('[data-project-filter]').forEach((el) => {
    el.addEventListener('click', () => {
      const proj = el.getAttribute('data-project-filter') || '';
      selectedProjectFilter = selectedProjectFilter === proj ? '' : proj;
      render();
    });
  });

  document.getElementById('clearProjectFilterBtn')?.addEventListener('click', () => {
    selectedProjectFilter = '';
    render();
  });
}

function renderForgejoDrawerTab(agent: AgentInfo): string {
  const forge = agent.forge;
  if (!forge || forge.provider !== 'forgejo') {
    return `<div class="empty">This project is not linked to a Forgejo remote.</div>`;
  }
  const key = `${forge.owner}/${forge.repo}`;
  if (forgejoDetailsLoading && (!forgejoDetails || forgejoDetailsKey !== key)) {
    return `<div class="empty">Loading Forgejo CI, PRs &amp; Issues for ${esc(key)}…</div>`;
  }
  const details = forgejoDetailsKey === key ? forgejoDetails : null;
  if (!details) {
    return `<div class="empty">Loading Forgejo telemetry…</div>`;
  }

  const runsHtml = details.runs.length > 0
    ? details.runs.slice(0, 6).map((r) => `
        <div class="fj-row" data-open-url="${esc(r.url)}" style="cursor:pointer">
          <div class="fj-row-main">
            <div class="fj-row-title">#${esc(String(r.runNumber ?? r.id))} · ${esc(r.name)}</div>
            <div class="fj-row-sub">${r.branch ? `<span>⎇ ${esc(r.branch)}</span>` : ''}</div>
          </div>
          <span class="fj-status ${esc(r.status)}">${esc(r.status)}</span>
        </div>
      `).join('')
    : `<div class="empty" style="padding:10px">No Actions runs found.</div>`;

  const pullsHtml = details.pulls.length > 0
    ? details.pulls.map((pr) => `
        <div class="fj-row">
          <div class="fj-row-main" data-open-url="${esc(pr.url)}" style="cursor:pointer">
            <div class="fj-row-title">#${pr.number} ${esc(pr.title)}</div>
            <div class="fj-row-sub"><span>${esc(pr.head)} → ${esc(pr.base)}</span>${pr.user ? `<span>@${esc(pr.user)}</span>` : ''}</div>
          </div>
          <div class="fj-row-actions">
            <button class="btn" data-fix-forgejo-kind="PR" data-fix-forgejo-num="${pr.number}" data-fix-forgejo-title="${esc(pr.title)}" data-fix-forgejo-url="${esc(pr.url)}" title="Start new conversation for PR #${pr.number}">⚡ Fix</button>
            <button class="btn forgejo-btn" data-merge-pr="${pr.number}" ${forgejoActionBusy ? 'disabled' : ''} title="Merge Pull Request #${pr.number}">Merge</button>
          </div>
        </div>
      `).join('')
    : `<div class="empty" style="padding:10px">No open pull requests.</div>`;

  const issuesHtml = details.issues.length > 0
    ? details.issues.map((iss) => `
        <div class="fj-row">
          <div class="fj-row-main" data-open-url="${esc(iss.url)}" style="cursor:pointer">
            <div class="fj-row-title">#${iss.number} ${esc(iss.title)}</div>
            <div class="fj-row-sub">${iss.labels.map((lb) => `<span>[${esc(lb)}]</span>`).join('')}</div>
          </div>
          <div class="fj-row-actions">
            <button class="btn" data-fix-forgejo-kind="Issue" data-fix-forgejo-num="${iss.number}" data-fix-forgejo-title="${esc(iss.title)}" data-fix-forgejo-url="${esc(iss.url)}" title="Start new conversation to fix Issue #${iss.number}">⚡ Fix</button>
            <button class="btn active" data-dispatch-issue="${iss.number}" data-issue-title="${esc(iss.title)}" ${isSending ? 'disabled' : ''} title="Send issue #${iss.number} to this agent">Send</button>
          </div>
        </div>
      `).join('')
    : `<div class="empty" style="padding:10px">No open issues.</div>`;

  const workflows = details.workflows || [];
  const branches = details.branches && details.branches.length > 0 ? details.branches : [details.defaultBranch || 'main'];
  const workflowsHtml = workflows.length > 0
    ? workflows.map((wf) => {
        const isSelected = selectedDispatchWorkflow === wf.filename;
        const confirmPanel = isSelected
          ? `<form class="wf-confirm" id="wfConfirmForm">
               <div class="wf-field">
                 <label for="wfBranchSelect">Branch / Ref</label>
                 <select class="wf-input" id="wfBranchSelect">
                   ${branches.map((b) => `<option value="${esc(b)}" ${b === dispatchBranch ? 'selected' : ''}>${esc(b)}</option>`).join('')}
                 </select>
               </div>
               ${(wf.inputs || []).map((inp) => {
                 const val = dispatchInputs[inp.name] ?? inp.default ?? '';
                 if (inp.type === 'choice' && inp.options && inp.options.length > 0) {
                   return `<div class="wf-field">
                     <label>${esc(inp.name)}${inp.required ? ' *' : ''}</label>
                     ${inp.description ? `<span>${esc(inp.description)}</span>` : ''}
                     <select class="wf-input" data-wf-input="${esc(inp.name)}">
                       ${inp.options.map((opt) => `<option value="${esc(opt)}" ${opt === val ? 'selected' : ''}>${esc(opt)}</option>`).join('')}
                     </select>
                   </div>`;
                 }
                 if (inp.type === 'boolean') {
                   const checked = val === 'true';
                   return `<div class="wf-field" style="flex-direction:row;align-items:center;gap:8px">
                     <input type="checkbox" data-wf-input="${esc(inp.name)}" ${checked ? 'checked' : ''} />
                     <label>${esc(inp.name)}${inp.description ? ` — ${esc(inp.description)}` : ''}</label>
                   </div>`;
                 }
                 return `<div class="wf-field">
                   <label>${esc(inp.name)}${inp.required ? ' *' : ''}</label>
                   ${inp.description ? `<span>${esc(inp.description)}</span>` : ''}
                   <input class="wf-input" type="text" data-wf-input="${esc(inp.name)}" value="${esc(val)}" ${inp.required ? 'required' : ''} />
                 </div>`;
               }).join('')}
               <div class="wf-confirm-actions">
                 <button type="button" class="btn" id="wfCancelBtn">Cancel</button>
                 <button type="submit" class="btn forgejo-btn" ${forgejoActionBusy ? 'disabled' : ''}>${forgejoActionBusy ? 'Running…' : '▶ Confirm & Run'}</button>
               </div>
             </form>`
          : '';
        return `
          <div>
            <div class="fj-row">
              <div class="fj-row-main">
                <div class="fj-row-title">${esc(wf.name)}</div>
                <div class="fj-row-sub"><span>${esc(wf.filename)}</span>${wf.inputs && wf.inputs.length > 0 ? `<span>${wf.inputs.length} input(s)</span>` : ''}</div>
              </div>
              <div class="fj-row-actions">
                <button class="btn forgejo-btn" data-select-workflow="${esc(wf.filename)}" ${forgejoActionBusy ? 'disabled' : ''}>${isSelected ? 'Close' : '▶ Run'}</button>
              </div>
            </div>
            ${confirmPanel}
          </div>
        `;
      }).join('')
    : `<div class="empty" style="padding:10px">No dispatchable workflows found.</div>`;

  return `
    <div class="fj-panel">
      ${details.error ? `<div class="toast" style="color:var(--error)">⚠ ${esc(details.error)}</div>` : ''}
      <div class="fj-section">
        <div class="fj-section-title">▶ Run Workflow (${workflows.length})</div>
        ${workflowsHtml}
      </div>
      <div class="fj-section">
        <div class="fj-section-title">${__FORGEJO_ACTIONS_ICON__ || '▶'} Actions Runs (${details.runs.length})</div>
        ${runsHtml}
      </div>
      <div class="fj-section">
        <div class="fj-section-title">${__PR_ICON__ || 'PR'} Open Pull Requests (${details.pulls.length})</div>
        ${pullsHtml}
      </div>
      <div class="fj-section">
        <div class="fj-section-title">${__ISSUE_ICON__ || '●'} Open Issues (${details.issues.length})</div>
        ${issuesHtml}
      </div>
    </div>
  `;
}

function renderArtifactViewer(mobile: boolean): string {
  if (artifactLoading) {
    return `<div class="art-viewer"><div class="empty">Loading artifact preview…</div></div>`;
  }
  const art = activeArtifact;
  if (!art) return '';
  if (!art.ok) {
    return `
      <div class="art-viewer">
        <div class="art-viewer-bar">
          <button class="btn" id="artBackBtn">← Back</button>
          <span class="art-viewer-name">Error</span>
        </div>
        <div class="empty" style="color:var(--error)">${esc(art.error || 'Could not read artifact')}</div>
      </div>
    `;
  }

  const lower = art.name.toLowerCase();
  const isMd = lower.endsWith('.md') || lower.endsWith('.markdown') || art.mimeType === 'text/markdown';
  const isImg = art.mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(lower);
  const isJson = lower.endsWith('.json') || art.mimeType === 'application/json';
  const sizeKb = `${(art.sizeBytes / 1024).toFixed(1)} KB`;

  let bodyInner = '';
  if (art.tooLarge) {
    bodyInner = `
      <div class="art-binary-card">
        <div style="font-size:24px">📦</div>
        <div style="font-weight:700;color:var(--text-0)">${esc(art.name)}</div>
        <div class="timestamp">${esc(art.mimeType)} · ${sizeKb} (too large for inline preview)</div>
        <button class="btn active" id="artDownloadBtn">⬇ Save to Downloads</button>
      </div>
    `;
  } else if (isImg && art.encoding === 'base64') {
    const src = `data:${art.mimeType};base64,${art.content}`;
    bodyInner = `<img class="art-img ${artifactImageZoomed ? 'zoomed' : ''}" id="artImgPreview" src="${src}" alt="${esc(art.name)}" title="Click to toggle zoom" />`;
  } else if (isMd && art.encoding === 'utf-8') {
    bodyInner = `<div class="md-root">${renderMarkdown(art.content)}</div>`;
  } else if (art.encoding === 'utf-8') {
    let textOut = art.content;
    if (isJson) {
      try {
        textOut = JSON.stringify(JSON.parse(art.content), null, 2);
      } catch {
        // leave raw
      }
    }
    bodyInner = `<pre class="art-code-pre">${esc(textOut)}</pre>`;
  } else {
    bodyInner = `
      <div class="art-binary-card">
        <div style="font-size:24px">📄</div>
        <div style="font-weight:700;color:var(--text-0)">${esc(art.name)}</div>
        <div class="timestamp">${esc(art.mimeType)} · ${sizeKb}</div>
        <button class="btn active" id="artDownloadBtn">⬇ Download</button>
      </div>
    `;
  }

  return `
    <div class="art-viewer">
      <div class="art-viewer-bar">
        <div style="display:flex;align-items:center;gap:8px;min-width:0">
          <button class="btn" id="artBackBtn">← Back</button>
          <span class="art-viewer-name" title="${esc(art.name)}">${esc(art.name)}</span>
          <span class="timestamp">${sizeKb}</span>
        </div>
        <div class="art-viewer-actions">
          <button class="btn" id="artDownloadBtn" title="Download artifact">⬇ Download</button>
          <button class="btn" id="artCopyBtn" title="Copy content">📋 Copy</button>
          ${!mobile ? `<button class="btn" id="artOpenHostBtn" title="Open on host OS">↗ Host</button>` : ''}
        </div>
      </div>
      <div class="art-viewer-body">${bodyInner}</div>
    </div>
  `;
}

async function openArtifactPreview(convId: string, artifactPath: string): Promise<void> {
  artifactLoading = true;
  activeArtifact = null;
  artifactImageZoomed = false;
  render();
  try {
    const res = await app.callServerTool({
      name: 'read_artifact',
      arguments: { convId, artifactPath },
    });
    const sc = res?.structuredContent as unknown as ArtifactPreview | undefined;
    activeArtifact = sc || {
      ok: false,
      name: '',
      path: artifactPath,
      mimeType: '',
      sizeBytes: 0,
      encoding: 'utf-8',
      content: '',
      error: 'Empty response from read_artifact',
    };
  } catch (err) {
    logClientError('read_artifact', err);
    activeArtifact = {
      ok: false,
      name: '',
      path: artifactPath,
      mimeType: '',
      sizeBytes: 0,
      encoding: 'utf-8',
      content: '',
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    artifactLoading = false;
    render();
  }
}

async function downloadActiveArtifact(convId: string, art: ArtifactPreview): Promise<void> {
  let browserTriggered = false;
  if (!art.tooLarge && art.content) {
    try {
      let blob: Blob;
      if (art.encoding === 'base64') {
        const bin = atob(art.content);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        blob = new Blob([bytes], { type: art.mimeType || 'application/octet-stream' });
      } else {
        blob = new Blob([art.content], { type: art.mimeType || 'text/plain;charset=utf-8' });
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = art.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      browserTriggered = true;
    } catch {
      browserTriggered = false;
    }
  }

  // Always offer / fall back to saving to ~/Downloads on host if browser download wasn't triggered or file tooLarge
  if (!browserTriggered) {
    try {
      const res = await app.callServerTool({
        name: 'save_artifact_to_downloads',
        arguments: { convId, artifactPath: art.path },
      });
      const sc = res?.structuredContent as { statusMsg?: string } | undefined;
      followToast = sc?.statusMsg || `Saved ${art.name} to ~/Downloads`;
    } catch (err) {
      logClientError('save_artifact_to_downloads', err);
      followToast = `Download failed: ${err instanceof Error ? err.message : String(err)}`;
    }
    render();
  } else {
    followToast = `Downloaded ${art.name}`;
    render();
  }
}

async function copyActiveArtifact(art: ArtifactPreview): Promise<void> {
  const payload = art.encoding === 'utf-8' && art.content ? art.content : art.path;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(payload);
      followToast = art.encoding === 'utf-8' ? `Copied ${art.name} to clipboard` : `Copied path: ${art.path}`;
      render();
      return;
    }
  } catch {
    // fallback
  }
  followToast = `Path: ${art.path}`;
  render();
}

function renderDrawer(mobile = false): string {
  if (!followingAgentId || !currentData) return '';
  const agent = currentData.agents.find((a) => a.id === followingAgentId);
  if (!agent) return '';

  const convName = getConversationName(agent);
  const pulseClass = agent.state === 'ACTIVE' || agent.state === 'ERROR' ? 'pulse' : '';
  const isForgejo = agent.forge?.provider === 'forgejo';
  const forgeUrl = agent.forge?.webUrl || agent.githubUrl || '';
  const forgeLabel = isForgejo ? 'Forgejo ↗' : 'GitHub ↗';

  const feedHtml = followEvents.length > 0
    ? [...followEvents].reverse().slice(0, mobile ? 10 : 20).map((ev) => `
        <div class="feed-item">
          <div class="feed-meta">
            <span>STEP #${ev.step ?? '?'} · ${esc(ev.type)}</span>
            <span>${esc(ev.status)}</span>
          </div>
          ${ev.tools.length > 0 ? `<div class="feed-tools">⚡ ${esc(ev.tools.join(' · '))}</div>` : ''}
          ${ev.text ? `<div class="feed-text">${esc(ev.text)}</div>` : ''}
        </div>
      `).join('')
    : `<div class="empty">Loading live conversation feed…</div>`;

  const artifacts = agent.artifacts || [];
  const artifactsHtml = artifacts.length > 0
    ? artifacts.map((art) => `
        <div class="artifact-row" data-artifact-path="${esc(art.path)}" title="Click to open ${esc(art.name)}">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            ${renderArtifactIcon()}
            <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(art.name)}</span>
          </div>
          <span class="timestamp">${(art.size / 1024).toFixed(1)} KB ↗</span>
        </div>
      `).join('')
    : `<div class="empty">No artifacts saved for this agent yet.</div>`;

  const bodyHtml =
    drawerTab === 'artifacts'
      ? (activeArtifact || artifactLoading ? renderArtifactViewer(mobile) : `<div class="artifact-list">${artifactsHtml}</div>`)
      : drawerTab === 'forgejo' && isForgejo
        ? renderForgejoDrawerTab(agent)
        : `<div class="feed">${feedHtml}</div>`;

  if (mobile) {
    return `
      <div class="drawer-backdrop m-drawer-backdrop" id="drawerBackdrop">
        <aside class="drawer m-drawer">
          <div class="drawer-head m-drawer-head">
            <div style="min-width:0;flex:1">
              <div class="m-drawer-badges">
                <div class="state-badge m-state ${esc(agent.state)}">
                  <span class="dot ${pulseClass}"></span>
                  <span>${esc(agent.state)}</span>
                </div>
                <span class="m-project">◈ ${esc(agent.project)}</span>
                ${renderHostBadge(agent, true)}
              </div>
              <div class="m-drawer-title">${esc(convName)}</div>
              ${renderAgentAndSkillBadges(agent, true, true)}
              ${followToast ? `<div class="toast" style="margin-top:6px">${esc(followToast)}</div>` : ''}
            </div>
            <div style="display:flex;align-items:center;gap:4px">
              <button class="btn m-icon-btn" id="drawerPrevBtn" title="Previous conversation ([)" aria-label="Previous">‹</button>
              <button class="btn m-icon-btn" id="drawerNextBtn" title="Next conversation (])" aria-label="Next">›</button>
              <button class="btn m-icon-btn" id="closeDrawer" aria-label="Close">✕</button>
            </div>
          </div>
          <div class="drawer-actions m-drawer-tabs">
            <button class="btn m-tab-btn ${drawerTab === 'feed' ? 'active' : ''}" id="drawerTabFeed">Activity</button>
            <button class="btn m-tab-btn ${drawerTab === 'artifacts' ? 'active' : ''}" id="drawerTabArtifacts">Artifacts (${artifacts.length})</button>
            ${isForgejo ? `<button class="btn m-tab-btn forgejo-btn ${drawerTab === 'forgejo' ? 'active' : ''}" id="drawerTabForgejo">${__FORGEJO_LOGO__ || ''} Forgejo</button>` : ''}
            ${forgeUrl ? `<button class="btn m-tab-btn ${isForgejo ? 'forgejo-btn' : ''}" data-open-url="${esc(forgeUrl)}">${forgeLabel}</button>` : ''}
          </div>
          ${bodyHtml}
          <form class="reply-form m-reply-form" id="replyForm">
            <input class="reply-input m-reply-input" id="replyInput" type="text" placeholder="Message this conversation…" value="${esc(replyDraft)}" ${isSending ? 'disabled' : ''} />
            <button class="btn active m-send-btn" type="submit" ${isSending ? 'disabled' : ''}>${isSending ? '…' : 'Send'}</button>
          </form>
        </aside>
      </div>
    `;
  }

  return `
    <div class="drawer-backdrop" id="drawerBackdrop">
      <aside class="drawer">
        <div class="drawer-head">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <div class="project-badge">◈ ${esc(agent.project)}</div>
              ${renderHostBadge(agent, false)}
              ${agent.host?.environmentId && agent.host.environmentId !== 'local' ? `<span class="timestamp">env: ${esc(agent.host.environmentId)}</span>` : ''}
            </div>
            <div class="conv-name" style="margin-top:8px">${esc(convName)}</div>
            ${renderAgentAndSkillBadges(agent, false, true) ? `<div class="drawer-meta-strip" style="margin-top:8px">${renderAgentAndSkillBadges(agent, false, true)}</div>` : ''}
            ${agent.task && agent.task !== convName ? `<div class="task-text" style="margin-top:4px;font-size:13px;color:var(--text-1)">${esc(agent.task)}</div>` : ''}
            <div class="timestamp" style="margin-top:4px">conversation://${esc(agent.id)}</div>
            ${followToast ? `<div class="toast" style="margin-top:4px">${esc(followToast)}</div>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            <button class="btn" id="drawerPrevBtn" title="Previous conversation ([)" aria-label="Previous">‹</button>
            <button class="btn" id="drawerNextBtn" title="Next conversation (])" aria-label="Next">›</button>
            <button class="btn" id="closeDrawer" title="Close (Esc)">✕</button>
          </div>
        </div>
        <div class="drawer-actions">
          <button class="btn active" id="gotoConvBtn">📋 Copy Link</button>
          <button class="btn" id="openTermBtn" title="Open conversation in terminal">⌘ Terminal</button>
          ${agent.projectPath ? `<button class="btn" id="openFolderBtn">📁 Project Folder</button>` : ''}
          ${forgeUrl ? `<button class="btn ${isForgejo ? 'forgejo-btn' : ''}" data-open-url="${esc(forgeUrl)}">${forgeLabel}</button>` : ''}
          <button class="btn ${agent.pinned ? 'active' : ''}" id="pinConvBtn" title="${agent.pinned ? 'Unpin' : 'Pin'}">${agent.pinned ? '📌 Pinned' : '📌 Pin'}</button>
          <button class="btn ${agent.starred ? 'active' : ''}" id="starConvBtn" title="${agent.starred ? 'Unstar' : 'Star'}">${agent.starred ? '★ Starred' : '☆ Star'}</button>
          <button class="btn" id="renameConvBtn">✎ Rename</button>
          <button class="btn" id="archiveConvBtn">🗄 Archive</button>
          <button class="btn danger" id="deleteConvBtn">${confirmDeleteId === agent.id ? 'Confirm Delete?' : '🗑 Delete'}</button>
        </div>
        ${renamingConvId === agent.id ? `
          <div class="drawer-actions" style="margin-top:6px">
            <input class="search" id="renameConvInput" type="text" value="${esc(renameDraft)}" placeholder="New conversation title…" style="flex:1;min-width:160px" />
            <button class="btn active" id="saveRenameBtn">Save</button>
            <button class="btn" id="cancelRenameBtn">Cancel</button>
          </div>
        ` : ''}
        <div class="drawer-actions">
          <button class="btn ${drawerTab === 'feed' ? 'active' : ''}" id="drawerTabFeed">Live Feed</button>
          <button class="artifact-btn" id="drawerTabArtifacts">
            ${renderArtifactIcon()}
            <span>Artifacts (${artifacts.length})</span>
          </button>
          ${isForgejo ? `<button class="btn forgejo-btn ${drawerTab === 'forgejo' ? 'active' : ''}" id="drawerTabForgejo">${__FORGEJO_LOGO__ || ''} Forgejo</button>` : ''}
        </div>
        ${renderTokenMeter(agent, true)}
        ${bodyHtml}
        <form class="reply-form" id="replyForm">
          <input class="reply-input" id="replyInput" type="text" placeholder="Send instruction directly to this agent…" value="${esc(replyDraft)}" ${isSending ? 'disabled' : ''} />
          <button class="btn active" type="submit" ${isSending ? 'disabled' : ''}>${isSending ? 'Sending…' : 'Send ↵'}</button>
        </form>
      </aside>
    </div>
  `;
}

async function loadForgejoDetails(agent: AgentInfo): Promise<void> {
  const forge = agent.forge;
  if (!forge || forge.provider !== 'forgejo') return;
  const key = `${forge.owner}/${forge.repo}`;
  forgejoDetailsLoading = true;
  forgejoDetailsKey = key;
  render();
  try {
    const res = await app.callServerTool({
      name: 'forgejo_repo_details',
      arguments: { owner: forge.owner, repo: forge.repo, host: forge.host, projectPath: agent.projectPath || '' },
    });
    const sc = res?.structuredContent as unknown as ForgejoRepoDetails | undefined;
    if (sc) forgejoDetails = sc;
  } catch (err) {
    logClientError('forgejo_repo_details', err);
  } finally {
    forgejoDetailsLoading = false;
    render();
  }
}

async function runForgejoWorkflowDispatch(
  agent: AgentInfo,
  workflow: string,
  ref: string,
  inputs: Record<string, string>,
): Promise<void> {
  const forge = agent.forge;
  if (!forge || forge.provider !== 'forgejo' || forgejoActionBusy) return;
  forgejoActionBusy = true;
  render();
  try {
    const res = await app.callServerTool({
      name: 'trigger_forgejo_workflow',
      arguments: {
        owner: forge.owner,
        repo: forge.repo,
        workflow,
        ref,
        inputs,
        host: forge.host,
      },
    });
    const sc = res?.structuredContent as { ok?: boolean; statusMsg?: string } | undefined;
    followToast = sc?.statusMsg || `Triggered ${workflow} on ${ref}`;
    if (sc?.ok !== false) {
      selectedDispatchWorkflow = null;
    }
    setTimeout(() => {
      void loadForgejoDetails(agent);
      void refreshNow();
    }, 1500);
  } catch (err) {
    logClientError('trigger_forgejo_workflow', err);
    followToast = `Dispatch failed: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    forgejoActionBusy = false;
    render();
  }
}

async function mergeForgejoPr(agent: AgentInfo, prNumber: number): Promise<void> {
  const forge = agent.forge;
  if (!forge || forge.provider !== 'forgejo' || forgejoActionBusy) return;
  forgejoActionBusy = true;
  render();
  try {
    const res = await app.callServerTool({
      name: 'forgejo_action',
      arguments: { op: 'merge_pr', owner: forge.owner, repo: forge.repo, index: prNumber, host: forge.host },
    });
    const sc = res?.structuredContent as { ok?: boolean; statusMsg?: string } | undefined;
    followToast = sc?.statusMsg || `Merged PR #${prNumber}`;
    await loadForgejoDetails(agent);
    void refreshNow();
  } catch (err) {
    logClientError('merge_pr', err);
    followToast = `Merge failed: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    forgejoActionBusy = false;
    render();
  }
}

async function markForgejoNotificationsRead(): Promise<void> {
  if (forgejoActionBusy) return;
  forgejoActionBusy = true;
  render();
  try {
    await app.callServerTool({
      name: 'forgejo_action',
      arguments: { op: 'mark_notifications_read' },
    });
    await refreshNow();
  } catch (err) {
    logClientError('mark_notifications_read', err);
  } finally {
    forgejoActionBusy = false;
    render();
  }
}

async function retryForgejoConnection(): Promise<void> {
  if (forgejoActionBusy) return;
  forgejoActionBusy = true;
  render();
  try {
    await app.callServerTool({
      name: 'forgejo_action',
      arguments: { op: 'retry_connection' },
    });
    await refreshNow();
  } catch (err) {
    logClientError('retry_forgejo', err);
  } finally {
    forgejoActionBusy = false;
    render();
  }
}

async function dispatchToAgent(agentId: string, message: string): Promise<void> {
  if (isSending) return;
  isSending = true;
  const agent = currentData?.agents.find((a) => a.id === agentId);
  render();
  try {
    const res = await app.callServerTool({
      name: 'send_to_agent',
      arguments: {
        id: agentId,
        message,
        projectPath: agent?.projectPath || '',
      },
    });
    const sc = res?.structuredContent as { ok?: boolean; statusMsg?: string } | undefined;
    followToast = sc?.statusMsg || 'Dispatched to agent';
    if (sc?.ok !== false) {
      replyDraft = '';
      drawerTab = 'feed';
    }
  } catch (err) {
    logClientError('send_to_agent', err);
    followToast = `Send failed: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    isSending = false;
    render();
    setTimeout(() => void refreshNow(), 1500);
  }
}

async function openFollow(agentId: string, openFolder: boolean, action = '', artifactPath = ''): Promise<void> {
  followingAgentId = agentId;
  const agent = currentData?.agents.find((a) => a.id === agentId);
  render();
  try {
    const res = await app.callServerTool({
      name: 'follow_agent',
      arguments: {
        id: agentId,
        projectPath: agent?.projectPath || '',
        openFolder,
        action,
        artifactPath,
      },
    });
    const sc = res?.structuredContent as { events?: FeedEvent[]; copied?: boolean; openedFolder?: boolean; statusMsg?: string } | undefined;
    if (sc?.events) followEvents = sc.events;
    if (sc?.statusMsg) {
      followToast = sc.statusMsg;
    } else if (sc?.openedFolder) {
      followToast = 'Opened project folder & copied conversation:// link';
    } else if (sc?.copied) {
      followToast = 'Copied conversation:// link to clipboard';
    }
  } catch (err) {
    logClientError('follow_agent', err);
    followToast = `Error: ${err instanceof Error ? err.message : String(err)}`;
  }
  render();
}

let lastTelemetryFp = '';
let lastPollIntervalMs = 0;

function computeTelemetryFingerprint(data: TelemetryPayload): string {
  const s = data.summary;
  const fj = data.forgejo;
  return JSON.stringify({
    s,
    err: data.errors || [],
    fj: fj ? [fj.configured, fj.offline, fj.unreadNotifications, fj.error] : null,
    a: (data.agents || []).map((a) => [
      a.id,
      a.state,
      a.entityRole,
      a.name,
      a.task,
      a.stepCount,
      a.lastTool,
      a.tokens?.input,
      a.tokens?.output,
      a.tokens?.cached,
      a.cost?.totalUsd,
      a.cost?.last24hUsd,
      a.artifactCount,
      a.pinned,
      a.starred,
      a.host?.kind,
      a.host?.label,
      a.forge?.actionsStatus,
      a.forge?.openPrs,
      a.forge?.openIssues,
    ]),
  });
}

function getDesiredPollIntervalMs(): number {
  const hasBusy =
    Boolean(followingAgentId) ||
    Boolean(currentData && ((currentData.summary?.active || 0) > 0 || (currentData.summary?.error || 0) > 0));
  if (!hasBusy) return 15000;
  return isMobileMode() ? 6000 : 4000;
}

async function refreshNow(manual = false): Promise<void> {
  if (isRefreshing) return;
  isRefreshing = true;
  if (manual || !currentData) {
    render();
  }
  let needsRender = manual || !currentData;
  try {
    const res = await app.callServerTool({ name: 'refresh_agents', arguments: { limit: fetchLimit } });
    if (res?.isError) {
      logClientError('refresh_agents', JSON.stringify(res.content));
      needsRender = true;
    } else if (res?.structuredContent) {
      const nextData = res.structuredContent as unknown as TelemetryPayload;
      const nextFp = computeTelemetryFingerprint(nextData);
      currentData = nextData;
      hydratePrefs(currentData.prefs);
      if (nextFp !== lastTelemetryFp) {
        lastTelemetryFp = nextFp;
        needsRender = true;
      }
    }
    if (followingAgentId) {
      const agent = currentData?.agents.find((a) => a.id === followingAgentId);
      const feedRes = await app.callServerTool({
        name: 'follow_agent',
        arguments: { id: followingAgentId, projectPath: agent?.projectPath || '', openFolder: false },
      });
      const sc = feedRes?.structuredContent as { events?: FeedEvent[] } | undefined;
      if (sc?.events) {
        const prevLen = followEvents.length;
        const prevLast = followEvents[prevLen - 1]?.step;
        const nextLast = sc.events[sc.events.length - 1]?.step;
        followEvents = sc.events;
        if (sc.events.length !== prevLen || nextLast !== prevLast) {
          needsRender = true;
        }
      }
    }
  } catch (err) {
    logClientError('refresh_agents', err);
    needsRender = true;
  } finally {
    isRefreshing = false;
    setupPolling();
    if (needsRender) {
      render();
    } else if (currentData?.timestamp) {
      const tsEl = document.querySelector('.topbar .timestamp');
      if (tsEl) {
        tsEl.textContent = `SYNC ${new Date(currentData.timestamp).toLocaleTimeString()}`;
      }
    }
  }
}

function setupPolling(): void {
  if (!autoRefresh) {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
      lastPollIntervalMs = 0;
    }
    return;
  }
  const intervalMs = getDesiredPollIntervalMs();
  if (pollTimer !== null && lastPollIntervalMs === intervalMs) {
    return;
  }
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
  lastPollIntervalMs = intervalMs;
  pollTimer = window.setInterval(() => {
    if (!document.hidden) {
      void refreshNow(false);
    }
  }, intervalMs);
}

let resizeDebounce: number | null = null;
window.addEventListener('resize', () => {
  if (viewModeOverride !== 'auto') return;
  if (resizeDebounce !== null) window.clearTimeout(resizeDebounce);
  resizeDebounce = window.setTimeout(() => {
    const nowMobile = detectMobile();
    if (nowMobile !== lastDetectedMobile) {
      lastDetectedMobile = nowMobile;
      setupPolling();
      render();
    }
  }, 150);
});

function cycleDrawer(delta: number): void {
  if (!followingAgentId || lastFilteredIds.length === 0) return;
  const idx = lastFilteredIds.indexOf(followingAgentId);
  const nextIdx = idx < 0 ? 0 : (idx + delta + lastFilteredIds.length) % lastFilteredIds.length;
  const nextId = lastFilteredIds[nextIdx];
  if (nextId && nextId !== followingAgentId) {
    focusedCardIndex = nextIdx;
    activeArtifact = null;
    artifactImageZoomed = false;
    void openFollow(nextId, false);
    const nextAgent = currentData?.agents.find((a) => a.id === nextId);
    if (drawerTab === 'forgejo' && nextAgent?.forge?.provider === 'forgejo') {
      void loadForgejoDetails(nextAgent);
    }
  }
}

function executeCmdPaletteItem(item: CmdItem): void {
  showCmdPalette = false;
  cmdPaletteQuery = '';
  if (item.kind === 'conv') {
    drawerTab = 'feed';
    void openFollow(item.id, false);
  } else if (item.kind === 'project') {
    selectedProjectFilter = selectedProjectFilter === item.id ? '' : item.id;
    render();
  } else if (item.kind === 'action') {
    if (item.id === 'new_conv') {
      newConvTitle = '';
      newConvPrompt = '';
      showNewConvModal = true;
      render();
      (document.getElementById('newConvPromptInput') as HTMLTextAreaElement | null)?.focus();
    } else if (item.id === 'toggle_boss') {
      activeVisualizer.destroy();
      bossMode = !bossMode;
      activeVisualizer = bossMode ? topology : galaga;
      savePrefs({ bossMode });
      render();
    } else if (item.id === 'toggle_cost') {
      costWindow = costWindow === '24h' ? 'total' : '24h';
      savePrefs({ costWindow });
      render();
    } else if (item.id === 'refresh') {
      void refreshNow();
    }
  }
}

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    showCmdPalette = !showCmdPalette;
    cmdPaletteQuery = '';
    cmdPaletteIndex = 0;
    contextMenuState = null;
    render();
    if (showCmdPalette) {
      (document.getElementById('cmdPaletteInput') as HTMLInputElement | null)?.focus();
    }
    return;
  }

  if (e.key === 'Escape') {
    if (showCmdPalette) {
      showCmdPalette = false;
      render();
      return;
    }
    if (contextMenuState) {
      contextMenuState = null;
      render();
      return;
    }
    if (showNewConvModal) {
      showNewConvModal = false;
      render();
      return;
    }
    if (followingAgentId) {
      followingAgentId = null;
      activeArtifact = null;
      artifactImageZoomed = false;
      render();
      return;
    }
    return;
  }

  const tag = ((e.target as HTMLElement | null)?.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (showCmdPalette || showNewConvModal || contextMenuState) return;

  if (e.key === '/') {
    e.preventDefault();
    (document.getElementById('searchInput') as HTMLInputElement | null)?.focus();
    return;
  }

  if (followingAgentId) {
    if (e.key === '[') {
      e.preventDefault();
      cycleDrawer(-1);
      return;
    }
    if (e.key === ']') {
      e.preventDefault();
      cycleDrawer(1);
      return;
    }
  }

  if ((e.key === 'j' || e.key === 'ArrowDown') && !followingAgentId && lastFilteredIds.length > 0) {
    e.preventDefault();
    focusedCardIndex = (focusedCardIndex + 1) % lastFilteredIds.length;
    render();
    document.querySelector(`[data-agent-id="${lastFilteredIds[focusedCardIndex]}"]`)?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if ((e.key === 'k' || e.key === 'ArrowUp') && !followingAgentId && lastFilteredIds.length > 0) {
    e.preventDefault();
    focusedCardIndex = focusedCardIndex <= 0 ? lastFilteredIds.length - 1 : focusedCardIndex - 1;
    render();
    document.querySelector(`[data-agent-id="${lastFilteredIds[focusedCardIndex]}"]`)?.scrollIntoView({ block: 'nearest' });
    return;
  }

  const targetId = followingAgentId || lastFilteredIds[focusedCardIndex];
  if (!targetId) return;
  const targetAgent = currentData?.agents.find((a) => a.id === targetId);
  if (!targetAgent) return;

  if (e.key === 'Enter' && !followingAgentId) {
    e.preventDefault();
    drawerTab = 'feed';
    void openFollow(targetId, false);
  } else if (e.key === 'a') {
    e.preventDefault();
    drawerTab = 'artifacts';
    void openFollow(targetId, false);
  } else if (e.key === 'f' && targetAgent.forge?.provider === 'forgejo') {
    e.preventDefault();
    drawerTab = 'forgejo';
    void openFollow(targetId, false);
    void loadForgejoDetails(targetAgent);
  } else if (e.key === 'c') {
    e.preventDefault();
    void openFollow(targetId, false, 'open_conversation');
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    activeVisualizer.stop();
  } else {
    activeVisualizer.start();
    if (autoRefresh) {
      void refreshNow();
    }
  }
});

// Register handlers BEFORE connect()
app.ontoolinput = () => {
  if (!currentData) render();
};

app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    currentData = result.structuredContent as unknown as TelemetryPayload;
    hydratePrefs(currentData.prefs);
    render();
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function init(): Promise<void> {
  lastDetectedMobile = detectMobile();
  render();
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  setupPolling();
  if (!currentData) {
    await refreshNow();
  }
}

void init();

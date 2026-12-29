import type { TelemetryVisualizer } from './visualizer';

export interface GalagaSubagent {
  type: string;
  role: string;
  model?: string;
}

export type EntityRole = 'swarm' | 'orchestrator' | 'agent' | 'subagent';
type SubagentSpriteKind = 'browser' | 'research' | 'image-generator' | 'generic';

export interface GalagaAgent {
  id: string;
  project: string;
  state: 'ACTIVE' | 'STANDBY' | 'IDLE' | 'ERROR';
  task: string;
  entityRole?: EntityRole;
  subagentType?: string;
  isSwarm?: boolean;
  leadModel?: string;
  swarmWorkerCount?: number;
  subagents?: GalagaSubagent[];
}

interface SpritePalette {
  '1': string; // Primary hull / state color
  '2': string; // Bright core / cockpit / visor accent
  '3': string; // Thruster / alert glow
}

interface EscortDrone {
  index: number;
  subagentKind: SubagentSpriteKind;
  rawType: string;
  roleLabel: string;
  x: number;
  y: number;
  alive: boolean;
  respawnTimer: number;
}

interface ShipSlot {
  id: string;
  project: string;
  state: 'ACTIVE' | 'STANDBY' | 'IDLE' | 'ERROR';
  task: string;
  role: EntityRole;
  subagentKind: SubagentSpriteKind;
  isSwarm: boolean;
  leadModel: string;
  subagentCount: number;
  swarmWorkerCount: number;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  mode: 'formation' | 'diving' | 'respawning';
  diveT: number;
  divePhase: number;
  diveAmp: number;
  diveSpeed: number;
  respawnDelay: number;
  shieldHits: number;
  shieldFlashTimer: number;
  escorts: EscortDrone[];
}

interface Laser {
  x: number;
  y: number;
  vy: number;
}

interface Explosion {
  x: number;
  y: number;
  frame: number;
  timer: number;
  color: string;
}

interface Star {
  x: number;
  y: number;
  speed: number;
  alpha: number;
  size: number;
}

const DEFAULT_W = 360;
const DEFAULT_H = 260;

const STATE_COLORS: Record<GalagaAgent['state'], string> = {
  ERROR: '#ef4444',
  ACTIVE: '#10b981',
  STANDBY: '#f59e0b',
  IDLE: '#64748b',
};

// 15x10 Heavy Swarm Mothership / Dreadnought (2-frame multi-tone)
const SWARM_SPRITES: [string[], string[]] = [
  [
    '.....11111.....',
    '...111222111...',
    '..11112221111..',
    '.111.12221.111.',
    '111111222111111',
    '112111111111211',
    '.1111111111111.',
    '..11.11111.11..',
    '...3..1.1..3...',
    '..3.........3..',
  ],
  [
    '.....11111.....',
    '...111222111...',
    '..11112221111..',
    '.111.12221.111.',
    '111111222111111',
    '111111222111111',
    '.1211111111121.',
    '..1.1111111.1..',
    '..3...1.1...3..',
    '...3.......3...',
  ],
];

// 13x9 Orchestrator Command Carrier / Flagship (2-frame multi-tone)
const ORCHESTRATOR_SPRITES: [string[], string[]] = [
  [
    '.....111.....',
    '...1122211...',
    '..112222211..',
    '1111122211111',
    '1121111111211',
    '.11111111111.',
    '..11.111.11..',
    '.11..3.3..11.',
    '.....3.3.....',
  ],
  [
    '.....111.....',
    '...1122211...',
    '..112222211..',
    '1111122211111',
    '1121111111211',
    '.11111111111.',
    '..11.111.11..',
    '..11.3.3.11..',
    '...3.....3...',
  ],
];

// 11x8 Classic Galaga Cruiser / Butterfly for Standard Agents (2-frame multi-tone)
const AGENT_SPRITES: [string[], string[]] = [
  [
    '...1...1...',
    '..112.211..',
    '.111222111.',
    '11.12221.11',
    '11111111111',
    '.1.11111.1.',
    '..3..1..3..',
    '.3.......3.',
  ],
  [
    '..1.....1..',
    '...12.21...',
    '.111222111.',
    '11.12221.11',
    '11111111111',
    '1..11111..1',
    '.3..1.1..3.',
    '..3.....3..',
  ],
];

// 7x6 Type-Specific Sub-Agent Micro-Sprites (2-frame multi-tone)
const SUBAGENT_SPRITES: Record<SubagentSpriteKind, [string[], string[]]> = {
  // UFO saucer with glowing visor ('2')
  browser: [
    [
      '..111..',
      '.12221.',
      '1122211',
      '1111111',
      '.3.1.3.',
      '.......',
    ],
    [
      '..111..',
      '.12221.',
      '1222221',
      '1111111',
      '..3.3..',
      '.3...3.',
    ],
  ],
  // Twin-wing scanner / radar-eye ('2')
  research: [
    [
      '1..2..1',
      '1112111',
      '.12221.',
      '1111111',
      '1..3..1',
      '...3...',
    ],
    [
      '.1.2.1.',
      '1122211',
      '.11211.',
      '1111111',
      '.1.3.1.',
      '..3.3..',
    ],
  ],
  // Crystalline prism / star-craft ('2')
  'image-generator': [
    [
      '...2...',
      '..121..',
      '2122212',
      '..121..',
      '.3.1.3.',
      '...3...',
    ],
    [
      '...1...',
      '.21212.',
      '1122211',
      '.21212.',
      '..3.3..',
      '...3...',
    ],
  ],
  // Sleek dart interceptor ('2' nose/core, '3' thruster)
  generic: [
    [
      '...2...',
      '..121..',
      '.11211.',
      '1111111',
      '1..3..1',
      '...3...',
    ],
    [
      '...2...',
      '..121..',
      '.11111.',
      '1112111',
      '.1.3.1.',
      '..3.3..',
    ],
  ],
};

// Multi-tone Autonomous Player Starfighter (9x8)
const FIGHTER_SPRITE = [
  '....2....',
  '....1....',
  '...121...',
  '...121...',
  '.1.111.1.',
  '111121111',
  '111.1.111',
  '3...3...3',
];

const EXPLOSION_FRAMES: string[][] = [
  [
    '..2..',
    '.121.',
    '22322',
    '.121.',
    '..2..',
  ],
  [
    '1..3..1',
    '.2.1.2.',
    '..121..',
    '31...13',
    '..121..',
    '.2.1.2.',
    '1..3..1',
  ],
  [
    '3.....3',
    '..1.1..',
    '.......',
    '3.....3',
    '.......',
    '..1.1..',
    '3.....3',
  ],
];

function classifySubagentType(rawType: string): SubagentSpriteKind {
  const t = (rawType || '').toLowerCase();
  if (t.includes('browser')) return 'browser';
  if (t.includes('research')) return 'research';
  if (t.includes('image')) return 'image-generator';
  return 'generic';
}

function getShipPalette(role: EntityRole, state: GalagaAgent['state'], elapsed: number): SpritePalette {
  const pulse = Math.sin(elapsed * 7) > 0;
  if (state === 'ERROR') {
    return {
      '1': '#ef4444',
      '2': pulse ? '#fef08a' : '#fca5a5',
      '3': pulse ? '#f97316' : '#ef4444',
    };
  }
  if (role === 'swarm') {
    return {
      '1': '#c084fc',
      '2': pulse ? '#38bdf8' : '#e0f2fe',
      '3': pulse ? '#f472b6' : '#a855f7',
    };
  }
  if (role === 'orchestrator') {
    return {
      '1': '#f59e0b',
      '2': pulse ? '#fef08a' : '#fde68a',
      '3': pulse ? '#38bdf8' : '#fb923c',
    };
  }
  const primary = STATE_COLORS[state];
  if (state === 'ACTIVE') {
    return {
      '1': primary,
      '2': '#a7f3d0',
      '3': pulse ? '#38bdf8' : '#34d399',
    };
  }
  if (state === 'STANDBY') {
    return {
      '1': primary,
      '2': '#fef08a',
      '3': pulse ? '#fb923c' : '#f59e0b',
    };
  }
  return {
    '1': primary,
    '2': '#cbd5e1',
    '3': '#475569',
  };
}

function getSubagentPalette(parent: ShipSlot, kind: SubagentSpriteKind, elapsed: number): SpritePalette {
  const pulse = Math.sin(elapsed * 8) > 0;
  if (parent.state === 'ERROR') {
    return { '1': '#ef4444', '2': '#fef08a', '3': '#f97316' };
  }
  if (parent.isSwarm) {
    return {
      '1': '#38bdf8',
      '2': pulse ? '#e0f2fe' : '#c084fc',
      '3': '#f472b6',
    };
  }
  if (kind === 'browser') {
    return { '1': STATE_COLORS[parent.state], '2': '#38bdf8', '3': '#94a3b8' };
  }
  if (kind === 'research') {
    return { '1': STATE_COLORS[parent.state], '2': '#fde047', '3': '#38bdf8' };
  }
  if (kind === 'image-generator') {
    return { '1': STATE_COLORS[parent.state], '2': '#f472b6', '3': '#c084fc' };
  }
  return {
    '1': STATE_COLORS[parent.state],
    '2': '#e6eefc',
    '3': '#38bdf8',
  };
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  bitmap: string[],
  cx: number,
  cy: number,
  palette: SpritePalette,
  scale = 2,
  alpha = 1,
): void {
  const rows = bitmap.length;
  const cols = bitmap[0]?.length || 0;
  const startX = Math.round(cx - (cols * scale) / 2);
  const startY = Math.round(cy - (rows * scale) / 2);
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let r = 0; r < rows; r++) {
    const row = bitmap[r];
    for (let c = 0; c < cols; c++) {
      const ch = row[c];
      if (ch === '1' || ch === '2' || ch === '3') {
        ctx.fillStyle = palette[ch];
        ctx.fillRect(startX + c * scale, startY + r * scale, scale, scale);
      }
    }
  }
  ctx.restore();
}

const ATTRACT_AGENTS: GalagaAgent[] = [
  { id: '__attract_1', project: 'S.H.I.E.L.D.', state: 'ACTIVE', task: 'Attract Mode' },
  { id: '__attract_2', project: 'S.H.I.E.L.D.', state: 'STANDBY', task: 'Attract Mode' },
  { id: '__attract_3', project: 'S.H.I.E.L.D.', state: 'STANDBY', task: 'Attract Mode' },
];

function buildEscorts(a: GalagaAgent, prevEscorts?: EscortDrone[]): EscortDrone[] {
  const subs = a.subagents || [];
  let count = 0;
  if (a.isSwarm) {
    const raw = Math.max(a.swarmWorkerCount || 0, subs.length);
    count = Math.max(2, Math.min(6, raw || 3));
  } else if (subs.length > 0) {
    count = Math.min(4, subs.length);
  }
  const out: EscortDrone[] = [];
  for (let i = 0; i < count; i++) {
    const sub = subs[i];
    const prev = prevEscorts?.[i];
    const rawType = sub?.type || (a.isSwarm ? 'worker' : 'generic');
    out.push({
      index: i,
      subagentKind: classifySubagentType(rawType),
      rawType,
      roleLabel: sub?.role || (a.isSwarm ? `Worker ${i + 1}` : `Sub-agent ${i + 1}`),
      x: prev ? prev.x : 0,
      y: prev ? prev.y : 0,
      alive: prev ? prev.alive : true,
      respawnTimer: prev ? prev.respawnTimer : 0,
    });
  }
  return out;
}

class GalagaController implements TelemetryVisualizer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private resizeObs: ResizeObserver | null = null;
  private width = DEFAULT_W;
  private height = DEFAULT_H;
  private spriteScale = 2;
  private lastTs = 0;
  private elapsed = 0;
  private lastAgents: GalagaAgent[] = [];
  private ships: ShipSlot[] = [];
  private lasers: Laser[] = [];
  private explosions: Explosion[] = [];
  private stars: Star[] = [];
  private fighterX = DEFAULT_W / 2;
  private fireCooldown = 0;
  private diveCooldown = 1.1;
  private busyCount = 0;
  private reducedMotion = false;
  private hoverHandler: ((e: MouseEvent) => void) | null = null;

  constructor() {
    this.seedStars(DEFAULT_W, DEFAULT_H);
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }

  private get fighterY(): number {
    return Math.max(80, this.height - (this.spriteScale >= 2 ? 22 : 16));
  }

  private seedStars(w: number, h: number): void {
    const count = Math.max(32, Math.min(64, Math.round((w * h) / 1600)));
    this.stars = [];
    for (let i = 0; i < count; i++) {
      this.stars.push({
        x: (i * 73 + 19) % Math.max(1, w),
        y: (i * 47 + 13) % Math.max(1, h),
        speed: 14 + (i % 4) * 11,
        alpha: 0.22 + (i % 4) * 0.16,
        size: i % 5 === 0 ? 2 : 1,
      });
    }
  }

  public resize(nextW: number, nextH: number): void {
    const w = Math.max(200, Math.min(900, Math.round(nextW)));
    const h = Math.max(150, Math.min(520, Math.round(nextH)));
    if (w === this.width && h === this.height && this.canvas?.width === w && this.canvas?.height === h) {
      return;
    }

    const oldW = Math.max(1, this.width);
    this.width = w;
    this.height = h;
    this.spriteScale = w >= 260 && h >= 175 ? 2 : 1;

    if (this.canvas) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.ctx) {
      this.ctx.imageSmoothingEnabled = false;
    }

    this.fighterX = Math.max(18, Math.min(w - 18, (this.fighterX / oldW) * w));
    this.seedStars(w, h);
    this.layoutShips(this.lastAgents);
    if (this.reducedMotion && this.ctx) {
      this.drawFrame();
    }
  }

  public updateAgents(rawAgents: GalagaAgent[]): void {
    this.lastAgents = rawAgents;
    this.layoutShips(rawAgents);
  }

  private layoutShips(rawAgents: GalagaAgent[]): void {
    // Only show non-IDLE agents (ACTIVE, STANDBY, ERROR); 0 running/idle shows 0 ships
    const source = rawAgents.filter((a) => a.state !== 'IDLE').slice(0, 18);
    this.busyCount = source.filter((a) => a.state === 'ACTIVE' || a.state === 'ERROR').length;

    const existing = new Map(this.ships.map((s) => [s.id, s]));

    type RowBucket = 'swarm' | 'error' | 'active' | 'standby' | 'idle';
    const buckets: Record<RowBucket, GalagaAgent[]> = {
      swarm: [],
      error: [],
      active: [],
      standby: [],
      idle: [],
    };
    for (const a of source) {
      if (a.isSwarm) buckets.swarm.push(a);
      else if (a.state === 'ERROR') buckets.error.push(a);
      else if (a.state === 'ACTIVE') buckets.active.push(a);
      else if (a.state === 'STANDBY') buckets.standby.push(a);
      else buckets.idle.push(a);
    }

    const rowDefs: RowBucket[] = ['swarm', 'error', 'active', 'standby', 'idle'];
    const scale = this.spriteScale;
    const minSlotW = scale >= 2 ? 34 : 22;
    const perRow = Math.max(6, Math.min(10, Math.floor((this.width - 36) / minSlotW)));
    const topPad = scale >= 2 ? 26 : 18;
    const maxFormY = Math.max(topPad + 28, Math.round(this.height * 0.56));

    let totalSubRows = 0;
    for (const b of rowDefs) {
      if (buckets[b].length > 0) {
        const cap = b === 'swarm' ? Math.max(2, Math.floor(perRow / 2)) : perRow;
        totalSubRows += Math.ceil(buckets[b].length / cap);
      }
    }
    const rowStep = totalSubRows > 1
      ? Math.min(scale >= 2 ? 30 : 20, Math.max(scale >= 2 ? 20 : 14, Math.floor((maxFormY - topPad) / (totalSubRows - 1))))
      : 0;

    const nextShips: ShipSlot[] = [];
    let activeRowIdx = 0;
    for (const b of rowDefs) {
      const list = buckets[b];
      if (list.length === 0) continue;
      const cap = b === 'swarm' ? Math.max(2, Math.floor(perRow / 2)) : perRow;
      for (let i = 0; i < list.length; i++) {
        const subRow = Math.floor(i / cap);
        const idxInRow = i % cap;
        const countInSubRow = Math.min(cap, list.length - subRow * cap);
        const maxSpacing = b === 'swarm' ? (scale >= 2 ? 82 : 46) : (scale >= 2 ? 44 : 26);
        const spacing = Math.min(maxSpacing, Math.floor((this.width - 48) / Math.max(1, countInSubRow)));
        const rowWidth = (countInSubRow - 1) * spacing;
        const homeX = this.width / 2 - rowWidth / 2 + idxInRow * spacing;
        const homeY = Math.min(maxFormY, topPad + (activeRowIdx + subRow) * rowStep);

        const a = list[i];
        const role: EntityRole = a.entityRole || (a.isSwarm ? 'swarm' : 'agent');
        const subKind: SubagentSpriteKind = classifySubagentType(a.subagentType || '');
        const prev = existing.get(a.id);
        const escorts = buildEscorts(a, prev?.escorts);
        if (prev) {
          prev.project = a.project;
          prev.state = a.state;
          prev.task = a.task;
          prev.role = role;
          prev.subagentKind = subKind;
          prev.isSwarm = role === 'swarm';
          prev.leadModel = a.leadModel || '';
          prev.subagentCount = (a.subagents || []).length;
          prev.swarmWorkerCount = a.swarmWorkerCount || 0;
          prev.homeX = homeX;
          prev.homeY = homeY;
          prev.diveAmp = Math.min(this.width * 0.24, 30 + (i % 3) * 14);
          prev.escorts = escorts;
          if (a.state === 'IDLE' && prev.mode === 'diving') {
            prev.mode = 'formation';
          }
          nextShips.push(prev);
        } else {
          nextShips.push({
            id: a.id,
            project: a.project,
            state: a.state,
            task: a.task,
            role,
            subagentKind: subKind,
            isSwarm: role === 'swarm',
            leadModel: a.leadModel || '',
            subagentCount: (a.subagents || []).length,
            swarmWorkerCount: a.swarmWorkerCount || 0,
            homeX,
            homeY,
            x: homeX,
            y: homeY,
            mode: 'formation',
            diveT: 0,
            divePhase: i * 1.1,
            diveAmp: Math.min(this.width * 0.24, 30 + (i % 3) * 14),
            diveSpeed: a.state === 'ERROR' ? 0.65 : 0.48,
            respawnDelay: 0,
            shieldHits: 0,
            shieldFlashTimer: 0,
            escorts,
          });
        }
      }
      activeRowIdx += Math.ceil(list.length / cap);
    }

    this.ships = nextShips;
    this.positionEscorts();
    if (this.reducedMotion && this.ctx) {
      this.drawFrame();
    }
  }

  private positionEscorts(): void {
    const scale = this.spriteScale;
    for (const s of this.ships) {
      const n = s.escorts.length;
      if (n === 0) continue;
      if (s.isSwarm) {
        const rx = scale >= 2 ? 30 : 18;
        const ry = scale >= 2 ? 16 : 10;
        const sweep = Math.sin(this.elapsed * 1.6 + s.divePhase) * 0.22;
        for (let i = 0; i < n; i++) {
          const frac = n === 1 ? 0.5 : i / (n - 1);
          const angle = Math.PI * (0.15 + frac * 0.7) + sweep;
          s.escorts[i].x = s.x + Math.cos(angle) * rx;
          s.escorts[i].y = s.y + Math.sin(angle) * ry + (scale >= 2 ? 4 : 2);
        }
      } else {
        const stepX = scale >= 2 ? 16 : 10;
        const stepY = scale >= 2 ? 9 : 6;
        for (let i = 0; i < n; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const rank = Math.floor(i / 2) + 1;
          s.escorts[i].x = s.x + side * rank * stepX;
          s.escorts[i].y = s.y + rank * stepY;
        }
      }
    }
  }

  public mount(canvas: HTMLCanvasElement, _onSelectAgent?: (id: string) => void): void {
    if (this.canvas === canvas && this.rafId !== null) return;
    this.detachListeners();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    const rect = canvas.getBoundingClientRect();
    const initW = rect.width > 40 ? rect.width : canvas.width || DEFAULT_W;
    const initH = rect.height > 40 ? rect.height : canvas.height || DEFAULT_H;
    this.resize(initW, initH);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const cr = entry.contentRect;
          if (cr.width > 40 && cr.height > 40) {
            this.resize(cr.width, cr.height);
          }
        }
      });
      this.resizeObs.observe(canvas);
    }

    this.hoverHandler = (e: MouseEvent) => {
      if (!this.canvas) return;
      const r = this.canvas.getBoundingClientRect();
      const mx = ((e.clientX - r.left) / Math.max(1, r.width)) * this.width;
      const my = ((e.clientY - r.top) / Math.max(1, r.height)) * this.height;

      // Check escorts first for explicit SUB-AGENT (<type>) tooltip
      const escortHitR = this.spriteScale >= 2 ? 10 : 7;
      for (const s of this.ships) {
        if (s.mode === 'respawning' && s.respawnDelay > 0) continue;
        for (const esc of s.escorts) {
          if (!esc.alive) continue;
          if (Math.hypot(esc.x - mx, esc.y - my) <= escortHitR) {
            this.canvas.title = `${s.project} — SUB-AGENT (${esc.rawType}) [${s.state}]: ${esc.roleLabel}`;
            return;
          }
        }
      }

      let hit: ShipSlot | null = null;
      let bestDist = this.spriteScale >= 2 ? 22 : 14;
      for (const s of this.ships) {
        if (s.mode === 'respawning' && s.respawnDelay > 0) continue;
        const d = Math.hypot(s.x - mx, s.y - my);
        if (d < bestDist) {
          bestDist = d;
          hit = s;
        }
      }
      if (!hit) {
        this.canvas.title = 'That man is playing Galaga!';
      } else if (hit.isSwarm) {
        const escortCount = hit.swarmWorkerCount || hit.subagentCount || hit.escorts.length;
        this.canvas.title = `${hit.project} — SWARM [${hit.state}]${hit.leadModel ? ` (${hit.leadModel})` : ''}: ${escortCount} escorts`;
      } else if (hit.subagentCount > 0) {
        this.canvas.title = `${hit.project} — AGENT [${hit.state}] (+${hit.subagentCount} sub-agents): ${hit.task}`;
      } else {
        this.canvas.title = `${hit.project} — AGENT [${hit.state}]: ${hit.task}`;
      }
    };
    canvas.addEventListener('mousemove', this.hoverHandler);

    if (this.reducedMotion) {
      this.drawFrame();
      return;
    }

    this.start();
  }

  public start(): void {
    if (this.reducedMotion || !this.canvas || !this.ctx || document.hidden) return;
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    const tick = (ts: number) => {
      if (!this.canvas || !this.canvas.isConnected || document.hidden) {
        this.stop();
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.step(dt);
      this.drawFrame();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public stop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public destroy(): void {
    this.stop();
    this.detachListeners();
    this.canvas = null;
    this.ctx = null;
  }

  private detachListeners(): void {
    if (this.resizeObs) {
      this.resizeObs.disconnect();
      this.resizeObs = null;
    }
    if (this.canvas) {
      if (this.hoverHandler) {
        this.canvas.removeEventListener('mousemove', this.hoverHandler);
      }
      // Explicitly release Skia 2D canvas backing store to prevent renderer memory buildup
      this.canvas.width = 0;
      this.canvas.height = 0;
    }
    this.hoverHandler = null;
  }

  private step(dt: number): void {
    this.elapsed += dt;
    const w = this.width;
    const h = this.height;
    const fy = this.fighterY;
    const scale = this.spriteScale;
    const activityScale = 1 + Math.min(2.2, this.busyCount * 0.35);

    // 1. Starfield
    for (const st of this.stars) {
      st.y += st.speed * activityScale * dt;
      if (st.y >= h) {
        st.y -= h;
        st.x = (st.x + 37) % Math.max(1, w);
      }
    }

    // 2. Formation sway & trigger dives (ERROR dives aggressively while keeping its role sprite)
    const sway = Math.sin(this.elapsed * 1.8) * Math.min(14, w * 0.035);
    const divingCount = this.ships.filter((s) => s.mode === 'diving').length;
    const maxDivers = this.busyCount >= 3 ? 3 : this.busyCount >= 1 ? 2 : 1;

    this.diveCooldown -= dt * activityScale;
    if (this.diveCooldown <= 0 && divingCount < maxDivers) {
      const candidates = this.ships.filter(
        (s) =>
          s.mode === 'formation' &&
          !s.isSwarm &&
          (s.state === 'ERROR' || s.state === 'ACTIVE' || (this.busyCount === 0 && s.state === 'STANDBY')),
      );
      if (candidates.length > 0) {
        candidates.sort((a, b) => (a.state === 'ERROR' ? -1 : 0) - (b.state === 'ERROR' ? -1 : 0));
        const pick = candidates[Math.floor(Math.random() * Math.min(3, candidates.length))];
        pick.mode = 'diving';
        pick.diveT = 0;
        pick.divePhase = Math.random() * Math.PI * 2;
        pick.diveSpeed = pick.state === 'ERROR' ? 0.68 : 0.46;
      }
      this.diveCooldown = Math.max(0.75, 2.1 / activityScale);
    }

    const padX = scale >= 2 ? 20 : 12;
    for (const s of this.ships) {
      if (s.shieldFlashTimer > 0) {
        s.shieldFlashTimer = Math.max(0, s.shieldFlashTimer - dt);
      }
      for (const esc of s.escorts) {
        if (!esc.alive) {
          esc.respawnTimer -= dt;
          if (esc.respawnTimer <= 0) {
            esc.alive = true;
            esc.respawnTimer = 0;
          }
        }
      }

      const targetX = s.homeX + sway;
      if (s.mode === 'formation') {
        s.x += (targetX - s.x) * Math.min(1, dt * 6);
        s.y += (s.homeY - s.y) * Math.min(1, dt * 6);
      } else if (s.mode === 'diving') {
        s.diveT += dt * s.diveSpeed * (s.state === 'ERROR' ? 1.2 : 1.0);
        const t = s.diveT;
        s.x = Math.max(padX, Math.min(w - padX, s.homeX + Math.sin(t * Math.PI * 2.2 + s.divePhase) * s.diveAmp));
        s.y = s.homeY + t * (fy - s.homeY + 24);
        if (s.y > h + 14) {
          s.mode = 'respawning';
          s.respawnDelay = 0.25;
          s.y = -12;
          s.x = targetX;
        }
      } else if (s.mode === 'respawning') {
        if (s.respawnDelay > 0) {
          s.respawnDelay -= dt;
        } else {
          s.x += (targetX - s.x) * Math.min(1, dt * 5);
          s.y += (s.homeY - s.y) * Math.min(1, dt * 5);
          if (Math.hypot(s.x - targetX, s.y - s.homeY) < 2) {
            s.x = targetX;
            s.y = s.homeY;
            s.mode = 'formation';
            s.shieldHits = 0;
          }
        }
      }
    }

    this.positionEscorts();

    // 3. Autonomous starfighter tracks diving ships (ERROR > ACTIVE > Swarm Mothership)
    const divers = this.ships.filter((s) => s.mode === 'diving' && s.y < fy - 18);
    divers.sort((a, b) => {
      const pa = a.state === 'ERROR' ? 0 : a.state === 'ACTIVE' ? 1 : 2;
      const pb = b.state === 'ERROR' ? 0 : b.state === 'ACTIVE' ? 1 : 2;
      if (pa !== pb) return pa - pb;
      return b.y - a.y;
    });

    const mothershipTarget = this.ships.find((s) => s.isSwarm && s.mode === 'formation');
    const targetShip =
      divers[0] ||
      mothershipTarget ||
      this.ships.find((s) => s.mode === 'formation' && (s.state === 'ERROR' || s.state === 'ACTIVE')) ||
      null;
    const desiredX = targetShip ? targetShip.x : w / 2 + Math.sin(this.elapsed * 0.9) * (w * 0.25);
    const maxStep = (Math.max(120, w * 0.42) + this.busyCount * 16) * dt;
    const dx = desiredX - this.fighterX;
    this.fighterX += Math.max(-maxStep, Math.min(maxStep, dx));
    this.fighterX = Math.max(padX, Math.min(w - padX, this.fighterX));

    this.fireCooldown -= dt;
    const alignTol = scale >= 2 ? 14 : 9;
    const hasShootableTarget = divers.length > 0 || Boolean(mothershipTarget);
    if (hasShootableTarget && Math.abs(dx) < alignTol && this.fireCooldown <= 0 && this.lasers.length < 4) {
      this.lasers.push({ x: this.fighterX, y: fy - 10, vy: -Math.max(220, h * 1.15) });
      this.fireCooldown = Math.max(0.24, (divers.length > 0 ? 0.48 : 0.85) / activityScale);
    }

    // 4. Lasers & protective escort interception
    const hitTol = scale >= 2 ? 12 : 7;
    const escortTol = scale >= 2 ? 9 : 6;
    const nextLasers: Laser[] = [];
    for (const lz of this.lasers) {
      lz.y += lz.vy * dt;
      if (lz.y < -10) continue;

      let intercepted = false;
      for (const s of this.ships) {
        if (s.mode === 'respawning' && s.respawnDelay > 0) continue;
        for (const esc of s.escorts) {
          if (!esc.alive) continue;
          if (Math.abs(lz.x - esc.x) <= escortTol && Math.abs(lz.y - esc.y) <= escortTol) {
            esc.alive = false;
            esc.respawnTimer = 2.2;
            this.explosions.push({
              x: esc.x,
              y: esc.y,
              frame: 0,
              timer: 0,
              color: s.isSwarm ? '#38bdf8' : STATE_COLORS[s.state],
            });
            intercepted = true;
            break;
          }
        }
        if (intercepted) break;
      }
      if (intercepted) continue;

      let hitShip: ShipSlot | null = null;
      for (const s of this.ships) {
        if (s.mode !== 'diving' && !s.isSwarm) continue;
        if (s.mode === 'respawning') continue;
        const tolX = s.isSwarm ? hitTol + 4 : hitTol;
        if (Math.abs(lz.x - s.x) <= tolX && Math.abs(lz.y - s.y) <= hitTol) {
          hitShip = s;
          break;
        }
      }
      if (hitShip) {
        if (hitShip.isSwarm && hitShip.shieldHits < 1) {
          hitShip.shieldHits += 1;
          hitShip.shieldFlashTimer = 0.38;
        } else {
          this.explosions.push({
            x: hitShip.x,
            y: hitShip.y,
            frame: 0,
            timer: 0,
            color: hitShip.isSwarm ? '#c084fc' : STATE_COLORS[hitShip.state],
          });
          hitShip.mode = 'respawning';
          hitShip.respawnDelay = 0.75;
          hitShip.shieldHits = 0;
          hitShip.x = hitShip.homeX;
          hitShip.y = -14;
        }
      } else {
        nextLasers.push(lz);
      }
    }
    this.lasers = nextLasers;

    // 5. Explosions (3-frame multi-tone pixel burst)
    const nextExplosions: Explosion[] = [];
    for (const ex of this.explosions) {
      ex.timer += dt;
      ex.frame = Math.floor(ex.timer / 0.09);
      if (ex.frame < EXPLOSION_FRAMES.length) {
        nextExplosions.push(ex);
      }
    }
    this.explosions = nextExplosions;
  }

  private drawFrame(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.width;
    const h = this.height;
    const scale = this.spriteScale;
    const fy = this.fighterY;

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    // Starfield
    for (const st of this.stars) {
      ctx.fillStyle = `rgba(148, 163, 184, ${st.alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(st.x), Math.round(st.y), st.size, st.size);
    }

    const flapFrame = Math.floor(this.elapsed * 3.2) % 2;
    const errorFlashOn = Math.floor(this.elapsed * 6) % 2 === 0;

    // Ships & Type-Specific Sub-Agent Escorts
    for (const s of this.ships) {
      if (s.mode === 'respawning' && s.respawnDelay > 0) continue;

      const sprite =
        s.role === 'swarm'
          ? SWARM_SPRITES[flapFrame]
          : s.role === 'orchestrator'
            ? ORCHESTRATOR_SPRITES[flapFrame]
            : s.role === 'subagent'
              ? SUBAGENT_SPRITES[s.subagentKind][flapFrame]
              : AGENT_SPRITES[flapFrame];
      const palette = getShipPalette(s.role, s.state, this.elapsed);
      const alpha = s.state === 'IDLE' && !s.isSwarm ? 0.65 : 1;

      // ERROR flashing pixel alert halo (preserves entity role silhouette)
      if (s.state === 'ERROR' && errorFlashOn) {
        ctx.save();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = scale;
        ctx.globalAlpha = 0.85;
        const rx = s.isSwarm ? (scale >= 2 ? 19 : 11) : (scale >= 2 ? 14 : 8);
        const ry = s.isSwarm ? (scale >= 2 ? 13 : 8) : (scale >= 2 ? 11 : 7);
        ctx.strokeRect(Math.round(s.x - rx), Math.round(s.y - ry), rx * 2, ry * 2);
        ctx.restore();
      }

      drawSprite(ctx, sprite, s.x, s.y, palette, scale, alpha);

      // 2-hit pixel shield flash ring on Swarm Mothership
      if (s.shieldFlashTimer > 0) {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = scale;
        ctx.globalAlpha = Math.min(1, s.shieldFlashTimer * 2.8);
        const rx = scale >= 2 ? 19 : 11;
        const ry = scale >= 2 ? 13 : 8;
        ctx.strokeRect(Math.round(s.x - rx), Math.round(s.y - ry), rx * 2, ry * 2);
        ctx.restore();
      }

      // Sub-Agent Micro-Sprites (7x6, 2-frame, type-specific)
      for (const esc of s.escorts) {
        if (!esc.alive) continue;
        const escSprite = SUBAGENT_SPRITES[esc.subagentKind][flapFrame];
        const escPal = getSubagentPalette(s, esc.subagentKind, this.elapsed);
        drawSprite(ctx, escSprite, esc.x, esc.y, escPal, 1, 0.96);
      }
    }

    // Lasers
    ctx.fillStyle = '#38bdf8';
    const lw = scale >= 2 ? 3 : 2;
    const lh = scale >= 2 ? 9 : 6;
    for (const lz of this.lasers) {
      ctx.fillRect(Math.round(lz.x - lw / 2), Math.round(lz.y - lh / 2), lw, lh);
    }

    // Multi-tone Explosions
    for (const ex of this.explosions) {
      const bm = EXPLOSION_FRAMES[ex.frame];
      if (bm) {
        drawSprite(ctx, bm, ex.x, ex.y, { '1': ex.color, '2': '#fef08a', '3': '#f97316' }, scale, 1);
      }
    }

    // Multi-tone Autonomous Starfighter
    drawSprite(
      ctx,
      FIGHTER_SPRITE,
      this.fighterX,
      fy,
      { '1': '#38bdf8', '2': '#e6eefc', '3': errorFlashOn ? '#f59e0b' : '#38bdf8' },
      scale,
      1,
    );
  }
}

export function renderRoleMiniSvg(role: EntityRole, subagentType = ''): string {
  let bitmap: string[];
  let pal: SpritePalette;
  if (role === 'swarm') {
    bitmap = SWARM_SPRITES[0];
    pal = { '1': '#c084fc', '2': '#38bdf8', '3': '#f472b6' };
  } else if (role === 'orchestrator') {
    bitmap = ORCHESTRATOR_SPRITES[0];
    pal = { '1': '#f59e0b', '2': '#fef08a', '3': '#38bdf8' };
  } else if (role === 'subagent') {
    const kind = classifySubagentType(subagentType);
    bitmap = SUBAGENT_SPRITES[kind][0];
    pal = { '1': '#818cf8', '2': '#38bdf8', '3': '#c084fc' };
  } else {
    bitmap = AGENT_SPRITES[0];
    pal = { '1': '#38bdf8', '2': '#e0f2fe', '3': '#10b981' };
  }

  const rows = bitmap.length;
  const cols = bitmap[0]?.length || 1;
  const rects: string[] = [];
  for (let r = 0; r < rows; r++) {
    const line = bitmap[r];
    for (let c = 0; c < cols; c++) {
      const ch = line[c];
      if (ch === '1' || ch === '2' || ch === '3') {
        rects.push(`<rect x="${c}" y="${r}" width="1" height="1" fill="${pal[ch]}"/>`);
      }
    }
  }
  return `<svg class="role-mini-svg" width="14" height="14" viewBox="0 0 ${cols} ${rows}" shape-rendering="crispEdges" aria-hidden="true">${rects.join('')}</svg>`;
}

export const galaga = new GalagaController();

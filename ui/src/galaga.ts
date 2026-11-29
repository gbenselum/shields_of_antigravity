export interface GalagaSubagent {
  type: string;
  role: string;
  model?: string;
}

export interface GalagaAgent {
  id: string;
  project: string;
  state: 'ACTIVE' | 'STANDBY' | 'IDLE' | 'ERROR';
  task: string;
  isSwarm?: boolean;
  leadModel?: string;
  swarmWorkerCount?: number;
  subagents?: GalagaSubagent[];
}

type ShipKind = 'mothership' | 'boss' | 'butterfly' | 'bee' | 'scout';

interface EscortDrone {
  index: number;
  subagentType: string;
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
  isSwarm: boolean;
  leadModel: string;
  subagentCount: number;
  swarmWorkerCount: number;
  kind: ShipKind;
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

const COLORS: Record<ShipKind, string> = {
  mothership: '#c084fc',
  boss: '#ef4444',
  butterfly: '#10b981',
  bee: '#f59e0b',
  scout: '#64748b',
};

const SPRITES: Record<ShipKind, [string[], string[]]> = {
  mothership: [
    [
      '.....11111.....',
      '...111111111...',
      '..11111111111..',
      '.111.11111.111.',
      '111111111111111',
      '111.1111111.111',
      '.1111111111111.',
      '..11.11111.11..',
      '...1..1.1..1...',
      '..1.........1..',
    ],
    [
      '.....11111.....',
      '...111111111...',
      '..11111111111..',
      '.111.11111.111.',
      '111111111111111',
      '11.111111111.11',
      '.1111111111111.',
      '..1.1111111.1..',
      '..1...1.1...1..',
      '...1.......1...',
    ],
  ],
  boss: [
    [
      '...1...1...',
      '..111.111..',
      '.111111111.',
      '11.11111.11',
      '11111111111',
      '.1.11111.1.',
      '..1..1..1..',
      '.1.......1.',
    ],
    [
      '...1...1...',
      '..111.111..',
      '.111111111.',
      '11.11111.11',
      '11111111111',
      '1..11111..1',
      '.1..1.1..1.',
      '..1.....1..',
    ],
  ],
  butterfly: [
    [
      '..1...1..',
      '.111.111.',
      '111111111',
      '11.111.11',
      '.1111111.',
      '..1.1.1..',
      '.1.....1.',
    ],
    [
      '.1.....1.',
      '..11.11..',
      '.1111111.',
      '11.111.11',
      '111111111',
      '..1.1.1..',
      '...1.1...',
    ],
  ],
  bee: [
    [
      '...1.1...',
      '..11111..',
      '.11.1.11.',
      '111111111',
      '.1111111.',
      '..1...1..',
    ],
    [
      '..1...1..',
      '..11111..',
      '111.1.111',
      '.1111111.',
      '..11111..',
      '...1.1...',
    ],
  ],
  scout: [
    [
      '...1...',
      '..111..',
      '.11111.',
      '1.111.1',
      '..1.1..',
    ],
    [
      '...1...',
      '..111..',
      '.11111.',
      '.1.1.1.',
      '..1.1..',
    ],
  ],
};

const ESCORT_SPRITE: [string[], string[]] = [
  [
    '..1..',
    '.111.',
    '11.11',
    '.111.',
    '..1..',
  ],
  [
    '..1..',
    '1.1.1',
    '.111.',
    '1.1.1',
    '..1..',
  ],
];

const FIGHTER_SPRITE = [
  '....1....',
  '....1....',
  '...111...',
  '...111...',
  '.1.111.1.',
  '111111111',
  '111.1.111',
  '1...1...1',
];

const EXPLOSION_FRAMES: string[][] = [
  [
    '..1..',
    '.111.',
    '11111',
    '.111.',
    '..1..',
  ],
  [
    '1..1..1',
    '.1.1.1.',
    '..111..',
    '11...11',
    '..111..',
    '.1.1.1.',
    '1..1..1',
  ],
  [
    '1.....1',
    '..1.1..',
    '.......',
    '1.....1',
    '.......',
    '..1.1..',
    '1.....1',
  ],
];

function agentToKind(a: GalagaAgent): ShipKind {
  if (a.isSwarm) return 'mothership';
  if (a.state === 'ERROR') return 'boss';
  if (a.state === 'ACTIVE') return 'butterfly';
  if (a.state === 'STANDBY') return 'bee';
  return 'scout';
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  bitmap: string[],
  cx: number,
  cy: number,
  color: string,
  scale = 2,
  alpha = 1,
): void {
  const rows = bitmap.length;
  const cols = bitmap[0]?.length || 0;
  const startX = Math.round(cx - (cols * scale) / 2);
  const startY = Math.round(cy - (rows * scale) / 2);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let r = 0; r < rows; r++) {
    const row = bitmap[r];
    for (let c = 0; c < cols; c++) {
      if (row[c] === '1') {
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
    out.push({
      index: i,
      subagentType: sub?.type || (a.isSwarm ? 'worker' : 'generic'),
      roleLabel: sub?.role || (a.isSwarm ? `Worker ${i + 1}` : `Sub-agent ${i + 1}`),
      x: prev ? prev.x : 0,
      y: prev ? prev.y : 0,
      alive: prev ? prev.alive : true,
      respawnTimer: prev ? prev.respawnTimer : 0,
    });
  }
  return out;
}

class GalagaController {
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
    const source = rawAgents.length > 0 ? rawAgents.slice(0, 18) : ATTRACT_AGENTS;
    this.busyCount = rawAgents.filter((a) => a.state === 'ACTIVE' || a.state === 'ERROR').length;

    const existing = new Map(this.ships.map((s) => [s.id, s]));

    const buckets: Record<ShipKind, GalagaAgent[]> = {
      mothership: [],
      boss: [],
      butterfly: [],
      bee: [],
      scout: [],
    };
    for (const a of source) {
      buckets[agentToKind(a)].push(a);
    }

    const rowDefs: ShipKind[] = ['mothership', 'boss', 'butterfly', 'bee', 'scout'];
    const scale = this.spriteScale;
    const minSlotW = scale >= 2 ? 34 : 22;
    const perRow = Math.max(6, Math.min(10, Math.floor((this.width - 36) / minSlotW)));
    const topPad = scale >= 2 ? 26 : 18;
    const maxFormY = Math.max(topPad + 28, Math.round(this.height * 0.56));

    let totalSubRows = 0;
    for (const kind of rowDefs) {
      if (buckets[kind].length > 0) {
        const cap = kind === 'mothership' ? Math.max(2, Math.floor(perRow / 2)) : perRow;
        totalSubRows += Math.ceil(buckets[kind].length / cap);
      }
    }
    const rowStep = totalSubRows > 1
      ? Math.min(scale >= 2 ? 30 : 20, Math.max(scale >= 2 ? 20 : 14, Math.floor((maxFormY - topPad) / (totalSubRows - 1))))
      : 0;

    const nextShips: ShipSlot[] = [];
    let activeRowIdx = 0;
    for (const kind of rowDefs) {
      const list = buckets[kind];
      if (list.length === 0) continue;
      const cap = kind === 'mothership' ? Math.max(2, Math.floor(perRow / 2)) : perRow;
      for (let i = 0; i < list.length; i++) {
        const subRow = Math.floor(i / cap);
        const idxInRow = i % cap;
        const countInSubRow = Math.min(cap, list.length - subRow * cap);
        const maxSpacing = kind === 'mothership' ? (scale >= 2 ? 78 : 44) : (scale >= 2 ? 42 : 24);
        const spacing = Math.min(maxSpacing, Math.floor((this.width - 48) / Math.max(1, countInSubRow)));
        const rowWidth = (countInSubRow - 1) * spacing;
        const homeX = this.width / 2 - rowWidth / 2 + idxInRow * spacing;
        const homeY = Math.min(maxFormY, topPad + (activeRowIdx + subRow) * rowStep);

        const a = list[i];
        const prev = existing.get(a.id);
        const escorts = buildEscorts(a, prev?.escorts);
        if (prev) {
          prev.project = a.project;
          prev.state = a.state;
          prev.task = a.task;
          prev.isSwarm = Boolean(a.isSwarm);
          prev.leadModel = a.leadModel || '';
          prev.subagentCount = (a.subagents || []).length;
          prev.swarmWorkerCount = a.swarmWorkerCount || 0;
          prev.kind = kind;
          prev.homeX = homeX;
          prev.homeY = homeY;
          prev.diveAmp = Math.min(this.width * 0.24, 30 + (i % 3) * 14);
          prev.escorts = escorts;
          if (kind === 'scout' && prev.mode === 'diving') {
            prev.mode = 'formation';
          }
          nextShips.push(prev);
        } else {
          nextShips.push({
            id: a.id,
            project: a.project,
            state: a.state,
            task: a.task,
            isSwarm: Boolean(a.isSwarm),
            leadModel: a.leadModel || '',
            subagentCount: (a.subagents || []).length,
            swarmWorkerCount: a.swarmWorkerCount || 0,
            kind,
            homeX,
            homeY,
            x: homeX,
            y: homeY,
            mode: 'formation',
            diveT: 0,
            divePhase: i * 1.1,
            diveAmp: Math.min(this.width * 0.24, 30 + (i % 3) * 14),
            diveSpeed: kind === 'boss' ? 0.62 : 0.48,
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
        // Defensive arc orbiting in front (below) of the Mothership
        const rx = scale >= 2 ? 28 : 17;
        const ry = scale >= 2 ? 15 : 10;
        const sweep = Math.sin(this.elapsed * 1.6 + s.divePhase) * 0.22;
        for (let i = 0; i < n; i++) {
          const frac = n === 1 ? 0.5 : i / (n - 1);
          const angle = Math.PI * (0.15 + frac * 0.7) + sweep;
          s.escorts[i].x = s.x + Math.cos(angle) * rx;
          s.escorts[i].y = s.y + Math.sin(angle) * ry + (scale >= 2 ? 4 : 2);
        }
      } else {
        // Tight V-formation wingmen flanking beside/in front of standard lead ship
        const stepX = scale >= 2 ? 15 : 9;
        const stepY = scale >= 2 ? 8 : 5;
        for (let i = 0; i < n; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const rank = Math.floor(i / 2) + 1;
          s.escorts[i].x = s.x + side * rank * stepX;
          s.escorts[i].y = s.y + rank * stepY;
        }
      }
    }
  }

  public mount(canvas: HTMLCanvasElement): void {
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
        this.canvas.title = `${hit.project} — SWARM${hit.leadModel ? ` (${hit.leadModel})` : ''}: ${escortCount} escorts`;
      } else if (hit.subagentCount > 0) {
        this.canvas.title = `${hit.project} — ${hit.state} (+${hit.subagentCount} sub-agents): ${hit.task}`;
      } else {
        this.canvas.title = `${hit.project} — ${hit.state}: ${hit.task}`;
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

  private detachListeners(): void {
    if (this.resizeObs) {
      this.resizeObs.disconnect();
      this.resizeObs = null;
    }
    if (this.canvas && this.hoverHandler) {
      this.canvas.removeEventListener('mousemove', this.hoverHandler);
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

    // 2. Formation sway & trigger dives
    const sway = Math.sin(this.elapsed * 1.8) * Math.min(14, w * 0.035);
    const divingCount = this.ships.filter((s) => s.mode === 'diving').length;
    const maxDivers = this.busyCount >= 3 ? 3 : this.busyCount >= 1 ? 2 : 1;

    this.diveCooldown -= dt * activityScale;
    if (this.diveCooldown <= 0 && divingCount < maxDivers) {
      const candidates = this.ships.filter(
        (s) =>
          s.mode === 'formation' &&
          (s.kind === 'boss' || s.kind === 'butterfly' || (this.busyCount === 0 && s.kind === 'bee')),
      );
      if (candidates.length > 0) {
        candidates.sort((a, b) => (a.kind === 'boss' ? -1 : 0) - (b.kind === 'boss' ? -1 : 0));
        const pick = candidates[Math.floor(Math.random() * Math.min(3, candidates.length))];
        pick.mode = 'diving';
        pick.diveT = 0;
        pick.divePhase = Math.random() * Math.PI * 2;
        pick.diveSpeed = pick.kind === 'boss' ? 0.62 : 0.46;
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
        s.diveT += dt * s.diveSpeed * (s.kind === 'boss' ? 1.15 : 1.0);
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

    // 3. Autonomous starfighter tracks diving ships (Boss > Butterfly > Swarm Mothership)
    const divers = this.ships.filter((s) => s.mode === 'diving' && s.y < fy - 18);
    divers.sort((a, b) => {
      const pa = a.kind === 'boss' ? 0 : a.kind === 'butterfly' ? 1 : 2;
      const pb = b.kind === 'boss' ? 0 : b.kind === 'butterfly' ? 1 : 2;
      if (pa !== pb) return pa - pb;
      return b.y - a.y;
    });

    const mothershipTarget = this.ships.find((s) => s.isSwarm && s.mode === 'formation');
    const targetShip =
      divers[0] ||
      mothershipTarget ||
      this.ships.find((s) => s.mode === 'formation' && (s.kind === 'boss' || s.kind === 'butterfly')) ||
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
      // Check active escorts FIRST so they protect their parent ship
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
              color: s.isSwarm ? '#38bdf8' : COLORS[s.kind],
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
          // 2-hit pixel shield flash on Swarm Mothership
          hitShip.shieldHits += 1;
          hitShip.shieldFlashTimer = 0.38;
        } else {
          this.explosions.push({
            x: hitShip.x,
            y: hitShip.y,
            frame: 0,
            timer: 0,
            color: COLORS[hitShip.kind],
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

    // 5. Explosions (3-frame pixel burst)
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

    // Ships & Escorts
    for (const s of this.ships) {
      if (s.mode === 'respawning' && s.respawnDelay > 0) continue;
      const sprite = SPRITES[s.kind][flapFrame];
      const alpha = s.kind === 'scout' ? 0.65 : 1;
      const hullColor = s.isSwarm && s.state === 'ERROR' ? '#ef4444' : COLORS[s.kind];
      drawSprite(ctx, sprite, s.x, s.y, hullColor, scale, alpha);

      // Pulsing cyan core on Swarm Mothership
      if (s.isSwarm) {
        const corePulse = 0.65 + 0.35 * Math.sin(this.elapsed * 6);
        ctx.save();
        ctx.globalAlpha = corePulse;
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(Math.round(s.x - scale), Math.round(s.y - scale), scale * 2, scale * 2);
        ctx.restore();
      }

      // 2-hit pixel shield flash ring on Mothership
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

      // Escort / Wingman Drones
      const escortColor = s.isSwarm ? '#38bdf8' : hullColor;
      const escScale = Math.max(1, scale >= 2 ? 1 : 1);
      for (const esc of s.escorts) {
        if (!esc.alive) continue;
        drawSprite(ctx, ESCORT_SPRITE[flapFrame], esc.x, esc.y, escortColor, escScale, 0.92);
      }
    }

    // Lasers
    ctx.fillStyle = '#38bdf8';
    const lw = scale >= 2 ? 3 : 2;
    const lh = scale >= 2 ? 9 : 6;
    for (const lz of this.lasers) {
      ctx.fillRect(Math.round(lz.x - lw / 2), Math.round(lz.y - lh / 2), lw, lh);
    }

    // Explosions
    for (const ex of this.explosions) {
      const bm = EXPLOSION_FRAMES[ex.frame];
      if (bm) drawSprite(ctx, bm, ex.x, ex.y, ex.color, scale, 1);
    }

    // Autonomous Starfighter
    drawSprite(ctx, FIGHTER_SPRITE, this.fighterX, fy, '#38bdf8', scale, 1);
    ctx.fillStyle = '#e6eefc';
    ctx.fillRect(Math.round(this.fighterX - (scale >= 2 ? 1 : 0)), fy - scale, scale, scale * 2);
  }
}

export const galaga = new GalagaController();

export interface GalagaAgent {
  id: string;
  project: string;
  state: 'ACTIVE' | 'STANDBY' | 'IDLE' | 'ERROR';
  task: string;
}

type ShipKind = 'boss' | 'butterfly' | 'bee' | 'scout';

interface ShipSlot {
  id: string;
  project: string;
  state: 'ACTIVE' | 'STANDBY' | 'IDLE' | 'ERROR';
  task: string;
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
}

const W = 156;
const H = 156;
const FIGHTER_Y = 140;

const COLORS: Record<ShipKind, string> = {
  boss: '#ef4444',
  butterfly: '#10b981',
  bee: '#f59e0b',
  scout: '#64748b',
};

const SPRITES: Record<ShipKind, [string[], string[]]> = {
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

function stateToKind(state: GalagaAgent['state']): ShipKind {
  if (state === 'ERROR') return 'boss';
  if (state === 'ACTIVE') return 'butterfly';
  if (state === 'STANDBY') return 'bee';
  return 'scout';
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  bitmap: string[],
  cx: number,
  cy: number,
  color: string,
  scale = 1,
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

class GalagaController {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private lastTs = 0;
  private elapsed = 0;
  private ships: ShipSlot[] = [];
  private lasers: Laser[] = [];
  private explosions: Explosion[] = [];
  private stars: Star[] = [];
  private fighterX = W / 2;
  private fireCooldown = 0;
  private diveCooldown = 1.1;
  private busyCount = 0;
  private reducedMotion = false;
  private hoverHandler: ((e: MouseEvent) => void) | null = null;

  constructor() {
    for (let i = 0; i < 28; i++) {
      this.stars.push({
        x: (i * 53 + 17) % W,
        y: (i * 37 + 11) % H,
        speed: 10 + (i % 4) * 9,
        alpha: 0.2 + (i % 4) * 0.16,
      });
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }

  public updateAgents(rawAgents: GalagaAgent[]): void {
    const source = rawAgents.length > 0 ? rawAgents.slice(0, 18) : ATTRACT_AGENTS;
    this.busyCount = rawAgents.filter((a) => a.state === 'ACTIVE' || a.state === 'ERROR').length;

    const existing = new Map(this.ships.map((s) => [s.id, s]));

    // Group by priority row: boss (ERROR), butterfly (ACTIVE), bee (STANDBY), scout (IDLE)
    const buckets: Record<ShipKind, GalagaAgent[]> = {
      boss: [],
      butterfly: [],
      bee: [],
      scout: [],
    };
    for (const a of source) {
      buckets[stateToKind(a.state)].push(a);
    }

    const rowDefs: Array<{ kind: ShipKind; y: number }> = [
      { kind: 'boss', y: 18 },
      { kind: 'butterfly', y: 38 },
      { kind: 'bee', y: 58 },
      { kind: 'scout', y: 78 },
    ];

    const nextShips: ShipSlot[] = [];
    let activeRowIdx = 0;
    for (const def of rowDefs) {
      const list = buckets[def.kind];
      if (list.length === 0) continue;
      // Split long rows (>6) into 2 sub-rows
      const perRow = 6;
      for (let i = 0; i < list.length; i++) {
        const subRow = Math.floor(i / perRow);
        const idxInRow = i % perRow;
        const countInSubRow = Math.min(perRow, list.length - subRow * perRow);
        const spacing = Math.min(22, Math.floor((W - 24) / Math.max(1, countInSubRow)));
        const rowWidth = (countInSubRow - 1) * spacing;
        const homeX = W / 2 - rowWidth / 2 + idxInRow * spacing;
        const homeY = Math.min(96, 18 + (activeRowIdx + subRow) * 19);

        const a = list[i];
        const prev = existing.get(a.id);
        if (prev) {
          prev.project = a.project;
          prev.state = a.state;
          prev.task = a.task;
          prev.kind = def.kind;
          prev.homeX = homeX;
          prev.homeY = homeY;
          if (def.kind === 'scout' && prev.mode === 'diving') {
            prev.mode = 'formation';
          }
          nextShips.push(prev);
        } else {
          nextShips.push({
            id: a.id,
            project: a.project,
            state: a.state,
            task: a.task,
            kind: def.kind,
            homeX,
            homeY,
            x: homeX,
            y: homeY,
            mode: 'formation',
            diveT: 0,
            divePhase: i * 1.1,
            diveAmp: 22 + (i % 3) * 10,
            diveSpeed: def.kind === 'boss' ? 0.62 : 0.48,
            respawnDelay: 0,
          });
        }
      }
      activeRowIdx += Math.ceil(list.length / perRow);
    }

    this.ships = nextShips;
    if (this.reducedMotion && this.ctx) {
      this.drawFrame();
    }
  }

  public mount(canvas: HTMLCanvasElement): void {
    if (this.canvas === canvas && this.rafId !== null) return;
    this.detachHover();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    if (this.ctx) {
      this.ctx.imageSmoothingEnabled = false;
    }

    this.hoverHandler = (e: MouseEvent) => {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
      const my = ((e.clientY - rect.top) / Math.max(1, rect.height)) * H;
      let hit: ShipSlot | null = null;
      let bestDist = 13;
      for (const s of this.ships) {
        if (s.mode === 'respawning' && s.respawnDelay > 0) continue;
        const d = Math.hypot(s.x - mx, s.y - my);
        if (d < bestDist) {
          bestDist = d;
          hit = s;
        }
      }
      this.canvas.title = hit
        ? `${hit.project} — ${hit.state}: ${hit.task}`
        : 'That man is playing Galaga!';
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

  private detachHover(): void {
    if (this.canvas && this.hoverHandler) {
      this.canvas.removeEventListener('mousemove', this.hoverHandler);
    }
    this.hoverHandler = null;
  }

  private step(dt: number): void {
    this.elapsed += dt;
    const activityScale = 1 + Math.min(2.2, this.busyCount * 0.35);

    // 1. Starfield
    for (const st of this.stars) {
      st.y += st.speed * activityScale * dt;
      if (st.y >= H) {
        st.y -= H;
        st.x = (st.x + 29) % W;
      }
    }

    // 2. Formation sway & trigger dives
    const sway = Math.sin(this.elapsed * 1.9) * 6;
    const divingCount = this.ships.filter((s) => s.mode === 'diving').length;
    const maxDivers = this.busyCount >= 3 ? 3 : this.busyCount >= 1 ? 2 : 1;

    this.diveCooldown -= dt * activityScale;
    if (this.diveCooldown <= 0 && divingCount < maxDivers) {
      const candidates = this.ships.filter(
        (s) => s.mode === 'formation' && (s.kind === 'boss' || s.kind === 'butterfly' || (this.busyCount === 0 && s.kind === 'bee')),
      );
      if (candidates.length > 0) {
        candidates.sort((a, b) => (a.kind === 'boss' ? -1 : 0) - (b.kind === 'boss' ? -1 : 0));
        const pick = candidates[Math.floor(Math.random() * Math.min(3, candidates.length))];
        pick.mode = 'diving';
        pick.diveT = 0;
        pick.divePhase = Math.random() * Math.PI * 2;
        pick.diveSpeed = pick.kind === 'boss' ? 0.65 : 0.48;
      }
      this.diveCooldown = Math.max(0.75, 2.2 / activityScale);
    }

    for (const s of this.ships) {
      const targetX = s.homeX + sway;
      if (s.mode === 'formation') {
        s.x += (targetX - s.x) * Math.min(1, dt * 6);
        s.y += (s.homeY - s.y) * Math.min(1, dt * 6);
      } else if (s.mode === 'diving') {
        s.diveT += dt * s.diveSpeed * (s.kind === 'boss' ? 1.15 : 1.0);
        const t = s.diveT;
        s.x = Math.max(12, Math.min(W - 12, s.homeX + Math.sin(t * Math.PI * 2.2 + s.divePhase) * s.diveAmp));
        s.y = s.homeY + t * (FIGHTER_Y - s.homeY + 18);
        if (s.y > H + 10) {
          s.mode = 'respawning';
          s.respawnDelay = 0.25;
          s.y = -8;
          s.x = targetX;
        }
      } else if (s.mode === 'respawning') {
        if (s.respawnDelay > 0) {
          s.respawnDelay -= dt;
        } else {
          s.x += (targetX - s.x) * Math.min(1, dt * 5);
          s.y += (s.homeY - s.y) * Math.min(1, dt * 5);
          if (Math.hypot(s.x - targetX, s.y - s.homeY) < 1.5) {
            s.x = targetX;
            s.y = s.homeY;
            s.mode = 'formation';
          }
        }
      }
    }

    // 3. Autonomous starfighter tracks diving ships (Boss > Butterfly > nearest)
    const divers = this.ships.filter((s) => s.mode === 'diving' && s.y < FIGHTER_Y - 12);
    divers.sort((a, b) => {
      const pa = a.kind === 'boss' ? 0 : a.kind === 'butterfly' ? 1 : 2;
      const pb = b.kind === 'boss' ? 0 : b.kind === 'butterfly' ? 1 : 2;
      if (pa !== pb) return pa - pb;
      return b.y - a.y;
    });

    const targetShip = divers[0] || this.ships.find((s) => s.mode === 'formation' && (s.kind === 'boss' || s.kind === 'butterfly')) || null;
    const desiredX = targetShip ? targetShip.x : W / 2 + Math.sin(this.elapsed * 0.9) * 32;
    const maxStep = (78 + this.busyCount * 10) * dt;
    const dx = desiredX - this.fighterX;
    this.fighterX += Math.max(-maxStep, Math.min(maxStep, dx));
    this.fighterX = Math.max(12, Math.min(W - 12, this.fighterX));

    this.fireCooldown -= dt;
    if (divers.length > 0 && Math.abs(dx) < 9 && this.fireCooldown <= 0 && this.lasers.length < 3) {
      this.lasers.push({ x: this.fighterX, y: FIGHTER_Y - 7, vy: -185 });
      this.fireCooldown = Math.max(0.28, 0.52 / activityScale);
    }

    // 4. Lasers & hits
    const nextLasers: Laser[] = [];
    for (const lz of this.lasers) {
      lz.y += lz.vy * dt;
      if (lz.y < -6) continue;
      let hitShip: ShipSlot | null = null;
      for (const s of this.ships) {
        if (s.mode !== 'diving') continue;
        if (Math.abs(lz.x - s.x) <= 7 && Math.abs(lz.y - s.y) <= 7) {
          hitShip = s;
          break;
        }
      }
      if (hitShip) {
        this.explosions.push({
          x: hitShip.x,
          y: hitShip.y,
          frame: 0,
          timer: 0,
          color: COLORS[hitShip.kind],
        });
        hitShip.mode = 'respawning';
        hitShip.respawnDelay = 0.65;
        hitShip.x = hitShip.homeX;
        hitShip.y = -10;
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

    // Dark space background matching dashboard
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    // Starfield
    for (const st of this.stars) {
      ctx.fillStyle = `rgba(148, 163, 184, ${st.alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(st.x), Math.round(st.y), 1, 1);
    }

    // Wing flap frame
    const flapFrame = Math.floor(this.elapsed * 3.2) % 2;

    // Ships
    for (const s of this.ships) {
      if (s.mode === 'respawning' && s.respawnDelay > 0) continue;
      const sprite = SPRITES[s.kind][flapFrame];
      const alpha = s.kind === 'scout' ? 0.65 : 1;
      drawSprite(ctx, sprite, s.x, s.y, COLORS[s.kind], 1, alpha);
    }

    // Lasers
    ctx.fillStyle = '#38bdf8';
    for (const lz of this.lasers) {
      ctx.fillRect(Math.round(lz.x) - 1, Math.round(lz.y) - 3, 2, 6);
    }

    // Explosions
    for (const ex of this.explosions) {
      const bm = EXPLOSION_FRAMES[ex.frame];
      if (bm) drawSprite(ctx, bm, ex.x, ex.y, ex.color, 1, 1);
    }

    // Autonomous Starfighter
    drawSprite(ctx, FIGHTER_SPRITE, this.fighterX, FIGHTER_Y, '#38bdf8', 1, 1);
    // Cockpit accent pixel
    ctx.fillStyle = '#e6eefc';
    ctx.fillRect(Math.round(this.fighterX), FIGHTER_Y - 1, 1, 2);
  }
}

export const galaga = new GalagaController();

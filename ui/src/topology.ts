import type { GalagaAgent, EntityRole } from './galaga';
import type { TelemetryVisualizer } from './visualizer';

interface TopoSatellite {
  label: string;
  kind: string;
  x: number;
  y: number;
}

interface TopoNode {
  id: string;
  project: string;
  state: GalagaAgent['state'];
  role: EntityRole;
  task: string;
  leadModel: string;
  x: number;
  y: number;
  r: number;
  phase: number;
  satellites: TopoSatellite[];
}

const DEFAULT_W = 360;
const DEFAULT_H = 260;

const STATE_HEX: Record<GalagaAgent['state'], string> = {
  ACTIVE: '#10b981',
  STANDBY: '#f59e0b',
  IDLE: '#64748b',
  ERROR: '#ef4444',
};

class TopologyController implements TelemetryVisualizer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private resizeObs: ResizeObserver | null = null;
  private width = DEFAULT_W;
  private height = DEFAULT_H;
  private lastTs = 0;
  private elapsed = 0;
  private lastAgents: GalagaAgent[] = [];
  private nodes: TopoNode[] = [];
  private reducedMotion = false;
  private onSelectAgent?: (id: string) => void;
  private hoverHandler: ((e: MouseEvent) => void) | null = null;
  private clickHandler: ((e: MouseEvent) => void) | null = null;

  constructor() {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }

  public resize(nextW: number, nextH: number): void {
    const w = Math.max(200, Math.min(900, Math.round(nextW)));
    const h = Math.max(150, Math.min(520, Math.round(nextH)));
    if (w === this.width && h === this.height && this.canvas?.width === w && this.canvas?.height === h) {
      return;
    }
    this.width = w;
    this.height = h;
    if (this.canvas) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.layoutNodes(this.lastAgents);
    if (this.reducedMotion && this.ctx) {
      this.drawFrame();
    }
  }

  public updateAgents(rawAgents: GalagaAgent[]): void {
    this.lastAgents = rawAgents;
    this.layoutNodes(rawAgents);
  }

  private layoutNodes(rawAgents: GalagaAgent[]): void {
    const list = rawAgents.slice(0, 18);
    // Priority order: ERROR -> SWARM -> ORCHESTRATOR -> ACTIVE -> STANDBY -> IDLE
    const priority = (a: GalagaAgent): number => {
      if (a.state === 'ERROR') return 0;
      if (a.entityRole === 'swarm' || a.isSwarm) return 1;
      if (a.entityRole === 'orchestrator') return 2;
      if (a.state === 'ACTIVE') return 3;
      if (a.state === 'STANDBY') return 4;
      return 5;
    };
    const sorted = [...list].sort((a, b) => priority(a) - priority(b));

    const w = this.width;
    const h = this.height;
    const cx = w / 2;
    const cy = h / 2;
    const n = sorted.length;

    this.nodes = sorted.map((a, idx) => {
      const role: EntityRole = a.entityRole || (a.isSwarm ? 'swarm' : 'agent');
      const isSwarm = role === 'swarm';
      const isOrch = role === 'orchestrator';
      const baseR = isSwarm ? 13 : isOrch ? 11 : role === 'subagent' ? 6.5 : 9;

      // Concentric constellation layout (priority nodes near center, others on outer ring)
      let x = cx;
      let y = cy;
      if (n === 1) {
        x = cx;
        y = cy;
      } else if (n <= 6) {
        const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
        const rx = Math.min(w * 0.34, 120);
        const ry = Math.min(h * 0.32, 76);
        x = cx + Math.cos(angle) * rx;
        y = cy + Math.sin(angle) * ry;
      } else {
        const innerCount = Math.min(5, Math.ceil(n * 0.35));
        if (idx < innerCount) {
          const angle = (idx / innerCount) * Math.PI * 2 - Math.PI / 2;
          const rx = Math.min(w * 0.19, 68);
          const ry = Math.min(h * 0.19, 44);
          x = cx + Math.cos(angle) * rx;
          y = cy + Math.sin(angle) * ry;
        } else {
          const outerIdx = idx - innerCount;
          const outerN = Math.max(1, n - innerCount);
          const angle = (outerIdx / outerN) * Math.PI * 2 - Math.PI / 2 + 0.25;
          const rx = Math.min(w * 0.39, 148);
          const ry = Math.min(h * 0.37, 94);
          x = cx + Math.cos(angle) * rx;
          y = cy + Math.sin(angle) * ry;
        }
      }

      const subs = a.subagents || [];
      const satCount = isSwarm
        ? Math.max(2, Math.min(6, Math.max(a.swarmWorkerCount || 0, subs.length) || 3))
        : Math.min(4, subs.length);
      const satellites: TopoSatellite[] = [];
      for (let s = 0; s < satCount; s++) {
        satellites.push({
          label: subs[s]?.role || (isSwarm ? `Worker ${s + 1}` : `Sub-agent ${s + 1}`),
          kind: subs[s]?.type || 'generic',
          x,
          y,
        });
      }

      return {
        id: a.id,
        project: a.project,
        state: a.state,
        role,
        task: a.task,
        leadModel: a.leadModel || '',
        x,
        y,
        r: baseR,
        phase: idx * 0.9,
        satellites,
      };
    });

    this.updateSatellites();
    if (this.reducedMotion && this.ctx) {
      this.drawFrame();
    }
  }

  private updateSatellites(): void {
    for (const node of this.nodes) {
      const m = node.satellites.length;
      if (m === 0) continue;
      const orbitR = node.role === 'swarm' ? 25 : 19;
      for (let i = 0; i < m; i++) {
        const ang = (i / m) * Math.PI * 2 + this.elapsed * (node.state === 'ACTIVE' ? 0.7 : 0.25) + node.phase;
        node.satellites[i].x = node.x + Math.cos(ang) * orbitR;
        node.satellites[i].y = node.y + Math.sin(ang) * orbitR;
      }
    }
  }

  private hitTest(clientX: number, clientY: number): TopoNode | null {
    if (!this.canvas) return null;
    const r = this.canvas.getBoundingClientRect();
    const mx = ((clientX - r.left) / Math.max(1, r.width)) * this.width;
    const my = ((clientY - r.top) / Math.max(1, r.height)) * this.height;
    let best: TopoNode | null = null;
    let bestD = 18;
    for (const node of this.nodes) {
      const d = Math.hypot(node.x - mx, node.y - my);
      if (d <= Math.max(bestD, node.r + 6) && d < bestD) {
        bestD = d;
        best = node;
      }
    }
    return best;
  }

  public mount(canvas: HTMLCanvasElement, onSelectAgent?: (id: string) => void): void {
    if (this.canvas === canvas && this.rafId !== null) {
      this.onSelectAgent = onSelectAgent;
      return;
    }
    this.detachListeners();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectAgent = onSelectAgent;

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
      const hit = this.hitTest(e.clientX, e.clientY);
      if (hit) {
        this.canvas.style.cursor = 'pointer';
        this.canvas.title = `${hit.project} · ${hit.role.toUpperCase()} · ${hit.state} · ${hit.task}`;
      } else {
        this.canvas.style.cursor = 'default';
        this.canvas.title = 'Live Agent Topology — click a node to inspect';
      }
    };
    this.clickHandler = (e: MouseEvent) => {
      const hit = this.hitTest(e.clientX, e.clientY);
      if (hit && this.onSelectAgent) {
        this.onSelectAgent(hit.id);
      }
    };
    canvas.addEventListener('mousemove', this.hoverHandler);
    canvas.addEventListener('click', this.clickHandler);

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
      this.elapsed += dt;
      this.updateSatellites();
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
    this.onSelectAgent = undefined;
  }

  private detachListeners(): void {
    if (this.resizeObs) {
      this.resizeObs.disconnect();
      this.resizeObs = null;
    }
    if (this.canvas) {
      if (this.hoverHandler) this.canvas.removeEventListener('mousemove', this.hoverHandler);
      if (this.clickHandler) this.canvas.removeEventListener('click', this.clickHandler);
      this.canvas.style.cursor = 'default';
      // Explicitly release Skia 2D canvas backing store to prevent renderer memory buildup
      this.canvas.width = 0;
      this.canvas.height = 0;
    }
    this.hoverHandler = null;
    this.clickHandler = null;
  }

  private drawFrame(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.width;
    const h = this.height;
    const cx = w / 2;
    const cy = h / 2;

    // Clean enterprise dark slate background
    ctx.fillStyle = '#090f1d';
    ctx.fillRect(0, 0, w, h);

    // Subtle coordinate grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    const step = 28;
    for (let gx = step; gx < w; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = step; gy < h; gy += step) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Subtle concentric telemetry rings
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
    for (const frac of [0.22, 0.42]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, w * frac, h * frac, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Center hub marker
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();

    // Connect active/swarm nodes gently to center control plane
    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.lineDashOffset = -this.elapsed * 18;
    for (const node of this.nodes) {
      if (node.state === 'IDLE') continue;
      ctx.strokeStyle =
        node.state === 'ERROR'
          ? 'rgba(239, 68, 68, 0.38)'
          : node.role === 'swarm'
            ? 'rgba(192, 132, 252, 0.36)'
            : node.role === 'orchestrator'
              ? 'rgba(245, 158, 11, 0.36)'
              : 'rgba(56, 189, 248, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(node.x, node.y);
      ctx.stroke();
    }
    ctx.restore();

    // Draw nodes and tethered satellites
    for (const node of this.nodes) {
      const color =
        node.state === 'ERROR'
          ? STATE_HEX.ERROR
          : node.role === 'swarm'
            ? '#c084fc'
            : node.role === 'orchestrator'
              ? '#f59e0b'
              : STATE_HEX[node.state];
      const alpha = node.state === 'IDLE' ? 0.48 : 1;

      // Tethered satellites
      if (node.satellites.length > 0) {
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.lineDashOffset = -this.elapsed * 14;
        ctx.strokeStyle = node.role === 'swarm' ? 'rgba(192, 132, 252, 0.45)' : 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 1;
        for (const sat of node.satellites) {
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(sat.x, sat.y);
          ctx.stroke();
        }
        ctx.restore();

        for (const sat of node.satellites) {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = node.role === 'swarm' ? '#38bdf8' : '#818cf8';
          ctx.beginPath();
          ctx.arc(sat.x, sat.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Pulse ripple for ACTIVE or ERROR
      if (node.state === 'ACTIVE' || node.state === 'ERROR') {
        const pulseT = (this.elapsed * (node.state === 'ERROR' ? 1.8 : 0.9) + node.phase) % 1;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.globalAlpha = (1 - pulseT) * 0.65;
        ctx.lineWidth = node.state === 'ERROR' ? 2 : 1.4;
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.r + pulseT * 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Primary geometric node
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = color;
      ctx.lineWidth = node.role === 'swarm' ? 2.2 : 1.8;

      if (node.role === 'swarm') {
        // Hexagon Cluster Hub
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 - Math.PI / 6;
          const px = node.x + Math.cos(a) * node.r;
          const py = node.y + Math.sin(a) * node.r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (node.role === 'orchestrator') {
        // Diamond Staged Pipeline Hub
        ctx.beginPath();
        ctx.moveTo(node.x, node.y - node.r);
        ctx.lineTo(node.x + node.r, node.y);
        ctx.lineTo(node.x, node.y + node.r);
        ctx.lineTo(node.x - node.r, node.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Inner core dot
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(node.x, node.y, Math.max(2.5, node.r * 0.36), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (this.nodes.length === 0) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.font = '11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('NO ACTIVE TELEMETRY NODES', cx, cy + 24);
    }
  }
}

export const topology = new TopologyController();

import type { GalagaAgent } from './galaga';

export interface TelemetryVisualizer {
  mount(canvas: HTMLCanvasElement, onSelectAgent?: (id: string) => void): void;
  updateAgents(agents: GalagaAgent[]): void;
  resize(width: number, height: number): void;
  start(): void;
  stop(): void;
  destroy(): void;
}

/**
 * Simulação da arena: física 2D própria, determinística e leve.
 *
 * Mecânica:
 *   - Bolinhas vagam sozinhas, colidem e quicam dentro de uma arena circular.
 *   - A parede tem uma ABERTURA que gira: quem sai por ela é eliminado.
 *   - Obstáculos: bumpers (arremessam), espinhos (tiram vida) e barras giratórias.
 *   - Um controlador de ritmo abre mais a parede quando a partida está "atrasada",
 *     para terminar perto da duração-alvo, com muitas eliminações no início e drama no fim.
 *   - Prorrogação: passado o tempo-alvo, ninguém é eliminado "pelo relógio". A abertura da parede
 *     e os espinhos crescem aos poucos até alguém cair ou estourar de verdade; o campeão é
 *     sempre quem sobreviveu dentro do jogo.
 *   - O raio das bolinhas cresce conforme a arena esvazia: o top 3 fica grande e legível.
 *
 * Determinismo: passo fixo, RNG com seed, iteração sempre na mesma ordem, nenhum relógio nem
 * aleatoriedade do sistema, e trigonometria própria (dmath.ts) com resultado idêntico em
 * Node e em qualquer navegador. Mesma seed + mesmos participantes + mesma versão = mesma partida.
 */
import { createRng } from "@follower-arena/shared";
import { datan2, dcos, dhypot, dlog, dpow, dsin } from "./dmath";
import {
  ENGINE_VERSION,
  TICK_RATE,
  WORLD,
  type Elimination,
  type EliminationCause,
  type EngineParticipant,
  type Impact,
  type ImpactKind,
  type MatchConfig,
  type MatchOutcome,
  type Obstacle,
  type ResolvedConfig,
  type Standing,
  type StepResult,
} from "./types";

const TAU = Math.PI * 2;
const MAX_SPEED = 620;
const WANDER_ACCEL = 420;
const DAMPING = 0.996;
const BALL_RESTITUTION = 0.92;
const WALL_RESTITUTION = 1.0;
const SPIKE_DAMAGE = 50;
const SPIKE_COOLDOWN_TICKS = 30;
const MAX_IMPACTS_PER_STEP = 24;
const IMPACT_MIN_STRENGTH = 140;

export function resolveConfig(config: MatchConfig): ResolvedConfig {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return {
    seed: config.seed >>> 0,
    speed: clamp(config.speed ?? 1, 0.25, 3),
    obstacleCount: Math.round(clamp(config.obstacleCount ?? 6, 0, 30)),
    battleSeconds: clamp(config.battleSeconds ?? 45, 10, 600),
  };
}

/** Raio-alvo das bolinhas para a quantidade de vivas (ocupam ~28% da arena). */
export function targetRadius(alive: number): number {
  return Math.min(95, Math.max(3, WORLD.arenaRadius * Math.sqrt(0.28 / Math.max(1, alive))));
}

function angleDiff(a: number, b: number): number {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return Math.abs(d);
}

export class ArenaSimulation {
  readonly config: ResolvedConfig;
  readonly participants: readonly EngineParticipant[];
  readonly n: number;

  // Estado das bolinhas (arrays tipados: rápidos e sem coleta de lixo)
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  readonly r: Float64Array;
  readonly hp: Float64Array;
  readonly alive: Uint8Array;
  private readonly heading: Float64Array;
  private readonly spikeCooldown: Int32Array;

  readonly obstacles: Obstacle[] = [];
  readonly eliminations: Elimination[] = [];

  tick = 0;
  aliveCount: number;
  finished = false;
  finalThreeTick: number | null = null;

  /** Abertura da parede (centro e largura, em radianos). */
  gapAngle: number;
  gapWidth = 0.35;
  /** Pressão do controlador de ritmo (para efeitos visuais). */
  pressure = 0;
  /** Segundos além da duração-alvo (prorrogação). */
  overtime = 0;
  private readonly spikeBaseRadius = new Map<Obstacle, number>();

  private readonly rng: () => number;
  private readonly dt: number;
  private maxRadius = 0;

  // Grade espacial
  private gridHead = new Int32Array(0);
  private readonly gridNext: Int32Array;
  private gridCols = 0;
  private gridRows = 0;
  private gridCell = 0;
  private gridMinX = 0;
  private gridMinY = 0;

  private impacts: Impact[] = [];
  private pending: Array<{ slot: number; cause: EliminationCause }> = [];

  /** `participants` já na ordem dos slots (use prepareRoster). */
  constructor(participants: readonly EngineParticipant[], config: MatchConfig) {
    this.config = resolveConfig(config);
    this.participants = participants;
    this.n = participants.length;
    this.rng = createRng((this.config.seed ^ 0x9e3779b9) >>> 0);
    this.dt = this.config.speed / TICK_RATE;

    const n = this.n;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    this.r = new Float64Array(n);
    this.hp = new Float64Array(n).fill(100);
    this.alive = new Uint8Array(n).fill(1);
    this.heading = new Float64Array(n);
    this.spikeCooldown = new Int32Array(n);
    this.gridNext = new Int32Array(n);
    this.aliveCount = n;
    this.gapAngle = this.rng() * TAU;

    this.placeObstacles();
    this.placeBalls();

    if (n <= 3) this.finalThreeTick = 0;
    if (n <= 1) this.finished = true;
  }

  get elapsedSeconds(): number {
    return this.tick / TICK_RATE;
  }

  // ---------------------------------------------------------------------------
  // Montagem
  // ---------------------------------------------------------------------------

  private placeObstacles() {
    const R = WORLD.arenaRadius;
    const kinds: Obstacle["kind"][] = ["bumper", "spinner", "spike"];
    const count = this.config.obstacleCount;
    for (let k = 0; k < count; k++) {
      const kind = kinds[k % kinds.length]!;
      const size = kind === "spinner" ? 130 : kind === "bumper" ? 34 : 20;
      let placed = false;
      for (let attempt = 0; attempt < 60 && !placed; attempt++) {
        const dist = R * (0.22 + this.rng() * 0.5);
        const ang = this.rng() * TAU;
        const ox = WORLD.centerX + dcos(ang) * dist;
        const oy = WORLD.centerY + dsin(ang) * dist;
        const clear = this.obstacles.every((o) => {
          const reach = (o.kind === "spinner" ? o.halfLength : o.radius) + size + 40;
          return dhypot(o.x - ox, o.y - oy) > reach;
        });
        if (!clear) continue;
        this.obstacles.push({
          kind,
          x: ox,
          y: oy,
          radius: kind === "spinner" ? 9 : size,
          halfLength: kind === "spinner" ? size : 0,
          angle: this.rng() * TAU,
          angularSpeed: kind === "spinner" ? (this.rng() < 0.5 ? -1 : 1) * (1.4 + this.rng() * 1.2) : 0,
        });
        placed = true;
      }
    }
  }

  private placeBalls() {
    const n = this.n;
    const r0 = targetRadius(n);
    const fill = WORLD.arenaRadius * 0.86;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      // Espiral de Vogel: distribuição uniforme no disco
      const rr = fill * Math.sqrt((i + 0.5) / n);
      const th = i * golden;
      const jitter = r0 * 0.4;
      this.x[i] = WORLD.centerX + dcos(th) * rr + (this.rng() - 0.5) * jitter;
      this.y[i] = WORLD.centerY + dsin(th) * rr + (this.rng() - 0.5) * jitter;
      this.r[i] = r0;
      this.heading[i] = this.rng() * TAU;
      const s = 80 + this.rng() * 120;
      this.vx[i] = dcos(this.heading[i]!) * s;
      this.vy[i] = dsin(this.heading[i]!) * s;
    }
    this.maxRadius = r0;
  }

  // ---------------------------------------------------------------------------
  // Passo
  // ---------------------------------------------------------------------------

  step(): StepResult {
    if (this.finished) return { eliminations: [], impacts: [], reachedFinalThree: false, finished: true };
    this.impacts = [];
    this.pending = [];

    this.updatePacing();
    this.updateRadii();
    this.integrate();
    this.collideBalls();
    this.collideObstacles();
    this.collideWall();

    const eliminations = this.commitEliminations();
    let reachedFinalThree = false;
    if (this.finalThreeTick === null && this.aliveCount <= 3) {
      this.finalThreeTick = this.tick;
      reachedFinalThree = true;
    }
    if (this.aliveCount <= 1) this.finished = true;

    this.tick++;
    return { eliminations, impacts: this.impacts, reachedFinalThree, finished: this.finished };
  }

  private updatePacing() {
    const t = this.elapsedSeconds;
    const T = this.config.battleSeconds;
    const progress = Math.min(1, t / T);
    // Curva-alvo: N → 3 de forma geométrica até 80% do tempo (muitas eliminações no começo),
    // depois 3 → 1 devagar, para o duelo final ter tempo de tela.
    const FINAL = 0.8;
    const target =
      progress < FINAL
        ? 3 * dpow(Math.max(1, this.n / 3), 1 - progress / FINAL)
        : 3 - 2 * ((progress - FINAL) / (1 - FINAL));
    // Os 3 finalistas ficam protegidos até a reta final (arenas pequenas não acabam cedo)
    this.pressure =
      this.aliveCount <= 3 && progress < FINAL
        ? -1
        : Math.min(3, Math.max(-1, dlog(this.aliveCount / Math.max(1, target))));

    // Prorrogação: a arena fica mais perigosa aos poucos (abertura maior, espinhos maiores,
    // empurrão para fora), mas quem elimina continua sendo o jogo, nunca o relógio.
    this.overtime = Math.max(0, t - T);
    const over = this.overtime;

    const base = (this.aliveCount <= 3 ? 0.45 : 0.35 + 0.85 * progress) + 0.06 * over;
    // Adiantada (pressão negativa) a abertura pode quase fechar; atrasada, abre até 2.6 rad
    const desired = Math.min(2.6, Math.max(this.pressure < 0 ? 0.04 : 0.2, base + 0.6 * this.pressure));
    this.gapWidth += (desired - this.gapWidth) * 0.05;

    const spin = 0.45 + 0.35 * dsin(t * 0.35);
    this.gapAngle = (this.gapAngle + spin * this.dt) % TAU;

    const spikeGrowth = 1 + Math.min(1.5, 0.05 * over);
    for (const o of this.obstacles) {
      if (o.kind === "spinner") o.angle = (o.angle + o.angularSpeed * this.dt) % TAU;
      else if (o.kind === "spike") {
        let baseR = this.spikeBaseRadius.get(o);
        if (baseR === undefined) this.spikeBaseRadius.set(o, (baseR = o.radius));
        o.radius = baseR * spikeGrowth;
      }
    }
  }

  private updateRadii() {
    const tr = targetRadius(this.aliveCount);
    let max = 0;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      this.r[i]! += (tr - this.r[i]!) * 0.03;
      if (this.r[i]! > max) max = this.r[i]!;
    }
    this.maxRadius = max;
  }

  private integrate() {
    const dt = this.dt;
    const cx = WORLD.centerX;
    const cy = WORLD.centerY;
    const outward = 70 * Math.max(0, this.pressure) + 25 * this.overtime;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      if (this.spikeCooldown[i]! > 0) this.spikeCooldown[i]!--;
      this.heading[i]! += (this.rng() - 0.5) * 0.5;
      const h = this.heading[i]!;
      let ax = dcos(h) * WANDER_ACCEL;
      let ay = dsin(h) * WANDER_ACCEL;
      if (outward > 0) {
        const dx = this.x[i]! - cx;
        const dy = this.y[i]! - cy;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        ax += (dx / d) * outward;
        ay += (dy / d) * outward;
      }
      let vx = (this.vx[i]! + ax * dt) * DAMPING;
      let vy = (this.vy[i]! + ay * dt) * DAMPING;
      const sp2 = vx * vx + vy * vy;
      if (sp2 > MAX_SPEED * MAX_SPEED) {
        const k = MAX_SPEED / Math.sqrt(sp2);
        vx *= k;
        vy *= k;
      }
      this.vx[i] = vx;
      this.vy[i] = vy;
      this.x[i]! += vx * dt;
      this.y[i]! += vy * dt;
    }
  }

  private buildGrid() {
    const cell = Math.max(8, this.maxRadius * 2);
    const margin = cell * 2;
    const span = WORLD.arenaRadius * 2 + margin * 2;
    const cols = Math.ceil(span / cell);
    if (cols * cols > this.gridHead.length) this.gridHead = new Int32Array(cols * cols);
    this.gridHead.fill(-1, 0, cols * cols);
    this.gridCols = cols;
    this.gridRows = cols;
    this.gridCell = cell;
    this.gridMinX = WORLD.centerX - WORLD.arenaRadius - margin;
    this.gridMinY = WORLD.centerY - WORLD.arenaRadius - margin;

    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      const c = this.cellOf(this.x[i]!, this.y[i]!);
      this.gridNext[i] = this.gridHead[c]!;
      this.gridHead[c] = i;
    }
  }

  private cellOf(x: number, y: number): number {
    const cx = Math.min(this.gridCols - 1, Math.max(0, Math.floor((x - this.gridMinX) / this.gridCell)));
    const cy = Math.min(this.gridRows - 1, Math.max(0, Math.floor((y - this.gridMinY) / this.gridCell)));
    return cy * this.gridCols + cx;
  }

  private collideBalls() {
    this.buildGrid();
    const cols = this.gridCols;
    const rows = this.gridRows;
    // Vizinhança "para frente": cada par é testado uma única vez
    const offsets: Array<[number, number]> = [[1, 0], [-1, 1], [0, 1], [1, 1]];
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const head = this.gridHead[cy * cols + cx]!;
        if (head < 0) continue;
        for (let i = head; i >= 0; i = this.gridNext[i]!) {
          for (let j = this.gridNext[i]!; j >= 0; j = this.gridNext[j]!) this.resolvePair(i, j);
          for (const [ox, oy] of offsets) {
            const nx = cx + ox;
            const ny = cy + oy;
            if (nx < 0 || nx >= cols || ny >= rows) continue;
            for (let j = this.gridHead[ny * cols + nx]!; j >= 0; j = this.gridNext[j]!) this.resolvePair(i, j);
          }
        }
      }
    }
  }

  private resolvePair(i: number, j: number) {
    let dx = this.x[j]! - this.x[i]!;
    let dy = this.y[j]! - this.y[i]!;
    const minD = this.r[i]! + this.r[j]!;
    let d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD) return;
    if (d2 < 1e-9) {
      dx = 1;
      dy = 0;
      d2 = 1;
    }
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    const mi = this.r[i]! * this.r[i]!;
    const mj = this.r[j]! * this.r[j]!;
    const total = mi + mj;
    const overlap = minD - d;
    this.x[i]! -= nx * overlap * (mj / total);
    this.y[i]! -= ny * overlap * (mj / total);
    this.x[j]! += nx * overlap * (mi / total);
    this.y[j]! += ny * overlap * (mi / total);

    const vn = (this.vx[j]! - this.vx[i]!) * nx + (this.vy[j]! - this.vy[i]!) * ny;
    if (vn >= 0) return;
    const impulse = (-(1 + BALL_RESTITUTION) * vn) / (1 / mi + 1 / mj);
    this.vx[i]! -= (impulse / mi) * nx;
    this.vy[i]! -= (impulse / mi) * ny;
    this.vx[j]! += (impulse / mj) * nx;
    this.vy[j]! += (impulse / mj) * ny;
    this.recordImpact(this.x[i]! + nx * this.r[i]!, this.y[i]! + ny * this.r[i]!, -vn, "ball");
  }

  private collideObstacles() {
    for (const o of this.obstacles) {
      for (let i = 0; i < this.n; i++) {
        if (!this.alive[i]) continue;
        if (o.kind === "spinner") this.hitSpinner(o, i);
        else this.hitRound(o, i);
      }
    }
  }

  private hitRound(o: Obstacle, i: number) {
    const dx = this.x[i]! - o.x;
    const dy = this.y[i]! - o.y;
    const minD = o.radius + this.r[i]!;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD) return;
    const d = Math.sqrt(d2) || 1;
    const nx = d2 ? dx / d : 1;
    const ny = d2 ? dy / d : 0;
    this.x[i] = o.x + nx * minD;
    this.y[i] = o.y + ny * minD;
    const vn = this.vx[i]! * nx + this.vy[i]! * ny;
    if (vn < 0) {
      const bounce = o.kind === "bumper" ? 1.35 : 1.0;
      this.vx[i]! -= (1 + bounce) * vn * nx;
      this.vy[i]! -= (1 + bounce) * vn * ny;
    }
    if (o.kind === "bumper") {
      // Garante um arremesso mínimo
      const out = this.vx[i]! * nx + this.vy[i]! * ny;
      if (out < 360) {
        this.vx[i]! += (360 - out) * nx;
        this.vy[i]! += (360 - out) * ny;
      }
      this.recordImpact(o.x + nx * o.radius, o.y + ny * o.radius, Math.max(300, -vn), "bumper");
    } else if (this.spikeCooldown[i] === 0) {
      this.spikeCooldown[i] = SPIKE_COOLDOWN_TICKS;
      // Dano acompanha o ritmo: partida adiantada → espinho machuca menos
      const p = this.pressure;
      this.hp[i]! -= SPIKE_DAMAGE * (p < 0 ? Math.max(0.02, (1 + p) * (1 + p)) : Math.min(1.5, 1 + 0.8 * p));
      this.recordImpact(o.x + nx * o.radius, o.y + ny * o.radius, 400, "spike");
      if (this.hp[i]! <= 0) this.markEliminated(i, "spike");
    }
  }

  private hitSpinner(o: Obstacle, i: number) {
    const cos = dcos(o.angle);
    const sin = dsin(o.angle);
    const rx = this.x[i]! - o.x;
    const ry = this.y[i]! - o.y;
    const s = Math.max(-o.halfLength, Math.min(o.halfLength, rx * cos + ry * sin));
    const px = o.x + cos * s;
    const py = o.y + sin * s;
    const dx = this.x[i]! - px;
    const dy = this.y[i]! - py;
    const minD = o.radius + this.r[i]!;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD) return;
    const d = Math.sqrt(d2) || 1;
    const nx = d2 ? dx / d : -sin;
    const ny = d2 ? dy / d : cos;
    this.x[i] = px + nx * minD;
    this.y[i] = py + ny * minD;
    // Velocidade da barra no ponto de contato (rotação)
    const bvx = -o.angularSpeed * s * sin;
    const bvy = o.angularSpeed * s * cos;
    const rvx = this.vx[i]! - bvx;
    const rvy = this.vy[i]! - bvy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      this.vx[i]! -= 2 * vn * nx;
      this.vy[i]! -= 2 * vn * ny;
      this.recordImpact(px, py, -vn, "spinner");
    }
  }

  private collideWall() {
    const R = WORLD.arenaRadius;
    const halfGap = this.gapWidth / 2;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      const dx = this.x[i]! - WORLD.centerX;
      const dy = this.y[i]! - WORLD.centerY;
      const r = this.r[i]!;
      const d2 = dx * dx + dy * dy;
      if (d2 <= (R - r) * (R - r)) continue;
      const d = Math.sqrt(d2);
      // Totalmente fora: caiu da arena
      if (d - r > R) {
        this.markEliminated(i, "fell");
        continue;
      }
      const inGap = angleDiff(datan2(dy, dx), this.gapAngle) < halfGap;
      if (inGap) continue; // atravessando a abertura
      if (d + r <= R) continue;
      const nx = dx / d;
      const ny = dy / d;
      if (d > R) {
        // Já passou da linha da parede fora da abertura (a abertura girou): empurra de volta
        this.x[i] = WORLD.centerX + nx * (R - r);
        this.y[i] = WORLD.centerY + ny * (R - r);
      } else {
        this.x[i] = WORLD.centerX + nx * (R - r);
        this.y[i] = WORLD.centerY + ny * (R - r);
      }
      const vn = this.vx[i]! * nx + this.vy[i]! * ny;
      if (vn > 0) {
        this.vx[i]! -= (1 + WALL_RESTITUTION) * vn * nx;
        this.vy[i]! -= (1 + WALL_RESTITUTION) * vn * ny;
        this.recordImpact(WORLD.centerX + nx * R, WORLD.centerY + ny * R, vn, "wall");
      }
    }
  }

  private markEliminated(i: number, cause: EliminationCause) {
    if (this.alive[i] !== 1) return;
    this.alive[i] = 2; // 2 = eliminado neste passo (confirmado em commitEliminations)
    this.pending.push({ slot: i, cause });
  }

  private commitEliminations(): Elimination[] {
    if (!this.pending.length) return [];
    // Nunca eliminar todo mundo no mesmo passo: o último da lista sobrevive
    if (this.pending.length >= this.aliveCount) {
      const spared = this.pending.pop()!;
      this.alive[spared.slot] = 1;
      this.hp[spared.slot] = Math.max(1, this.hp[spared.slot]!);
      const R = WORLD.arenaRadius - this.r[spared.slot]!;
      const dx = this.x[spared.slot]! - WORLD.centerX;
      const dy = this.y[spared.slot]! - WORLD.centerY;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d > R) {
        this.x[spared.slot] = WORLD.centerX + (dx / d) * R;
        this.y[spared.slot] = WORLD.centerY + (dy / d) * R;
        this.vx[spared.slot]! *= -1;
        this.vy[spared.slot]! *= -1;
      }
    }
    const out: Elimination[] = [];
    for (const { slot, cause } of this.pending) {
      this.alive[slot] = 0;
      this.aliveCount--;
      const e: Elimination = {
        tick: this.tick,
        slot,
        order: this.eliminations.length + 1,
        x: this.x[slot]!,
        y: this.y[slot]!,
        vx: this.vx[slot]!,
        vy: this.vy[slot]!,
        radius: this.r[slot]!,
        cause,
      };
      this.eliminations.push(e);
      out.push(e);
    }
    return out;
  }

  private recordImpact(x: number, y: number, strength: number, kind: ImpactKind) {
    if (strength < IMPACT_MIN_STRENGTH || this.impacts.length >= MAX_IMPACTS_PER_STEP) return;
    this.impacts.push({ x, y, strength, kind });
  }

  // ---------------------------------------------------------------------------
  // Resultado
  // ---------------------------------------------------------------------------

  /** Slots vivos (ordem crescente). */
  aliveSlots(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.n; i++) if (this.alive[i]) out.push(i);
    return out;
  }

  outcome(): MatchOutcome {
    if (!this.finished) throw new Error("a partida ainda não terminou");
    const standings: Standing[] = this.participants.map((p, slot) => ({
      id: p.id,
      username: p.username,
      slot,
      position: 1,
      eliminatedOrder: null,
      eliminatedTick: null,
      cause: null,
    }));
    for (const e of this.eliminations) {
      const s = standings[e.slot]!;
      s.position = this.n - e.order + 1;
      s.eliminatedOrder = e.order;
      s.eliminatedTick = e.tick;
      s.cause = e.cause;
    }
    const sorted = [...standings].sort((a, b) => a.position - b.position);
    return {
      engineVersion: ENGINE_VERSION,
      seed: this.config.seed,
      participantCount: this.n,
      ticks: this.tick,
      durationSeconds: this.tick / TICK_RATE,
      finalThreeTick: this.finalThreeTick,
      podium: sorted.slice(0, 3).map((s) => s.id),
      standings: sorted,
    };
  }
}

/** Roda a partida inteira sem desenhar (usado pelo servidor para decidir os vencedores). */
export function simulateMatch(participants: readonly EngineParticipant[], config: MatchConfig): MatchOutcome {
  const sim = new ArenaSimulation(participants, config);
  const maxTicks = (sim.config.battleSeconds + 180) * TICK_RATE;
  while (!sim.finished) {
    if (sim.tick > maxTicks) throw new Error("a simulação passou do limite de tempo");
    sim.step();
  }
  return sim.outcome();
}

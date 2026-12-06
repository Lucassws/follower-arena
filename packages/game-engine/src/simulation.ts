/**
 * Simulação da arena: física 2D própria, determinística e leve.
 *
 * Mecânica:
 *   - Bolinhas vagam sozinhas, colidem e quicam dentro de uma arena circular.
 *   - Cada bolinha tem 100 de vida. Batidas fortes, espinhos e bombas tiram vida; quem zera é nocauteado.
 *   - A parede tem uma ABERTURA que gira: quem sai por ela é eliminado.
 *   - Obstáculos fixos: bumpers (arremessam), espinhos (tiram vida) e barras giratórias.
 *   - Eventos que aparecem no meio da partida, cada vez mais frequentes perto do fim:
 *     bomba (explode e empurra), buraco negro (puxa todo mundo), coração (devolve vida),
 *     nova barra giratória e a arena que fecha.
 *   - Um controlador de ritmo abre mais a parede (e deixa os golpes mais fortes) quando a partida
 *     está "atrasada", para terminar perto da duração-alvo, com muitas eliminações no início e drama no fim.
 *   - Prorrogação: passado o tempo-alvo, ninguém é eliminado "pelo relógio". A arena fica mais perigosa
 *     aos poucos até alguém cair ou ser nocauteado de verdade; o campeão é sempre quem sobreviveu no jogo.
 *   - O raio das bolinhas cresce conforme a arena esvazia: o top 3 fica grande e legível.
 *   - Multidões: com muitas bolinhas vivas elas são só "poeira" (sem colisão entre si); a colisão
 *     liga quando a arena esvazia. Os laços percorrem só as vivas.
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
  type ArenaEvent,
  type ArenaEventKind,
  type Elimination,
  type EliminationCause,
  type EngineParticipant,
  type EventNotice,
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

/** Batida entre bolinhas: abaixo desta velocidade não machuca. */
const BALL_DAMAGE_MIN_SPEED = 280;
const BALL_DAMAGE = 8;
/** Acima disto as bolinhas vivas não colidem entre si (multidão = poeira). */
export const COLLIDE_MAX = 20000;

const BOMB_FUSE_TICKS = 100;
const BOMB_RADIUS = 165;
const BOMB_PUSH = 1100;
const BOMB_DAMAGE = 55;
const BLACKHOLE_TICKS = 210;
const BLACKHOLE_PULL = 1500;
const HEART_TICKS = 420;
const HEART_RADIUS = 24;
const HEART_HEAL = 50;
const SPINNER_LENGTH = 110;
/** A arena fecha em duas etapas: 78% do raio e, na reta final, 60%. */
const SHRINK_STEPS = [0.78, 0.6];
const SHRINK_FINAL_ALIVE = 15;
const MAX_ACTIVE_EVENTS = 3;

export function resolveConfig(config: MatchConfig): ResolvedConfig {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return {
    seed: config.seed >>> 0,
    speed: clamp(config.speed ?? 1, 0.25, 3),
    obstacleCount: Math.round(clamp(config.obstacleCount ?? 6, 0, 30)),
    battleSeconds: clamp(config.battleSeconds ?? 45, 10, 600),
  };
}

/**
 * Raio-alvo das bolinhas para a quantidade de vivas (ocupam ~28% da arena), com teto de MAX_BALL_RADIUS:
 * no fim elas não crescem demais (quem fecha é a arena), e obstáculos, bombas e corações continuam visíveis.
 */
export const MAX_BALL_RADIUS = 40;
export function targetRadius(alive: number): number {
  return Math.min(MAX_BALL_RADIUS, Math.max(1, WORLD.arenaRadius * Math.sqrt(0.28 / Math.max(1, alive))));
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
  /** Slots vivos em ordem crescente (os laços só passam por eles). */
  private live: Int32Array;
  private liveCount: number;

  readonly obstacles: Obstacle[] = [];
  readonly eliminations: Elimination[] = [];
  /** Bombas, buracos negros e corações ativos. */
  readonly activeEvents: ArenaEvent[] = [];

  tick = 0;
  aliveCount: number;
  finished = false;
  finalThreeTick: number | null = null;

  /** Raio atual da arena (diminui quando a arena fecha). */
  arenaRadius: number = WORLD.arenaRadius;
  private arenaTarget: number = WORLD.arenaRadius;
  /** Abertura da parede (centro e largura, em radianos). */
  gapAngle: number;
  gapWidth = 0.35;
  /** Pressão do controlador de ritmo (para efeitos visuais). */
  pressure = 0;
  /** Segundos além da duração-alvo (prorrogação). */
  overtime = 0;
  private readonly spikeBaseRadius = new Map<Obstacle, number>();
  private readonly spinnerGrowth = new Map<Obstacle, number>();

  private readonly rng: () => number;
  /** Sorteio dos eventos (separado: não mexe no movimento das bolinhas). */
  private readonly erng: () => number;
  private readonly dt: number;
  private maxRadius = 0;
  private nextEventTick = -1;
  private nextEventId = 1;
  private spawnedSpinners = 0;

  // Grade espacial
  private gridHead = new Int32Array(0);
  private readonly gridNext: Int32Array;
  private gridCols = 0;
  private gridRows = 0;
  private gridCell = 0;
  private gridMinX = 0;
  private gridMinY = 0;

  private impacts: Impact[] = [];
  private notices: EventNotice[] = [];
  private pending: Array<{ slot: number; cause: EliminationCause }> = [];

  /** `participants` já na ordem dos slots (use prepareRoster). */
  constructor(participants: readonly EngineParticipant[], config: MatchConfig) {
    this.config = resolveConfig(config);
    this.participants = participants;
    this.n = participants.length;
    this.rng = createRng((this.config.seed ^ 0x9e3779b9) >>> 0);
    this.erng = createRng((this.config.seed ^ 0x2545f491) >>> 0);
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
    this.live = new Int32Array(n);
    for (let i = 0; i < n; i++) this.live[i] = i;
    this.liveCount = n;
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

  /** Colisão entre bolinhas ligada? (desligada enquanto a arena está lotada) */
  get collisions(): boolean {
    return this.aliveCount <= COLLIDE_MAX;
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
        if (!this.clearSpot(ox, oy, size)) continue;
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

  private clearSpot(x: number, y: number, size: number): boolean {
    return this.obstacles.every((o) => {
      const reach = (o.kind === "spinner" ? Math.max(o.halfLength, this.spinnerGrowth.get(o) ?? 0) : o.radius) + size + 40;
      return dhypot(o.x - x, o.y - y) > reach;
    });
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
    if (this.finished) return { eliminations: [], impacts: [], events: [], reachedFinalThree: false, finished: true };
    this.impacts = [];
    this.notices = [];
    this.pending = [];

    this.updatePacing();
    this.updateEvents();
    this.updateRadii();
    this.integrate();
    if (this.collisions) this.collideBalls();
    this.collideObstacles();
    this.collideEvents();
    this.collideWall();

    const eliminations = this.commitEliminations();
    let reachedFinalThree = false;
    if (this.finalThreeTick === null && this.aliveCount <= 3) {
      this.finalThreeTick = this.tick;
      reachedFinalThree = true;
    }
    if (this.aliveCount <= 1) this.finished = true;

    this.tick++;
    return { eliminations, impacts: this.impacts, events: this.notices, reachedFinalThree, finished: this.finished };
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

    this.arenaRadius += (this.arenaTarget - this.arenaRadius) * 0.02;

    const spikeGrowth = 1 + Math.min(1.5, 0.05 * over);
    for (const o of this.obstacles) {
      if (o.kind === "spinner") {
        o.angle = (o.angle + o.angularSpeed * this.dt) % TAU;
        const grow = this.spinnerGrowth.get(o);
        if (grow !== undefined) o.halfLength += (grow - o.halfLength) * 0.06;
      } else if (o.kind === "spike") {
        let baseR = this.spikeBaseRadius.get(o);
        if (baseR === undefined) this.spikeBaseRadius.set(o, (baseR = o.radius));
        o.radius = baseR * spikeGrowth;
      }
    }
  }

  /** Quanto os golpes machucam agora: acompanha o ritmo (adiantada → quase nada). */
  private damageScale(): number {
    const p = this.pressure;
    const base = p < 0 ? Math.max(0.02, (1 + p) * (1 + p) * (1 + p)) : Math.min(1.5, 1 + 0.8 * p);
    return base * (1 + Math.min(1.5, 0.05 * this.overtime));
  }

  // ---------------------------------------------------------------------------
  // Eventos
  // ---------------------------------------------------------------------------

  private updateEvents() {
    // Fim dos eventos com prazo (a bomba explode; buraco negro e coração somem)
    for (let k = this.activeEvents.length - 1; k >= 0; k--) {
      const ev = this.activeEvents[k]!;
      if (this.tick < ev.endTick) continue;
      this.activeEvents.splice(k, 1);
      if (ev.kind === "bomb") this.explode(ev);
      else this.notices.push({ kind: ev.kind, phase: "end", id: ev.id, x: ev.x, y: ev.y });
    }

    const progress = Math.min(1, this.elapsedSeconds / this.config.battleSeconds);
    if (this.aliveCount < 2 || (progress < 0.3 && this.aliveCount > 150)) return;
    if (this.nextEventTick < 0) this.nextEventTick = this.tick + Math.round(TICK_RATE * (0.5 + this.erng()));
    if (this.tick < this.nextEventTick) return;

    const intensity = this.aliveCount <= 10 ? 1 : Math.min(1, Math.max(0, (progress - 0.3) / 0.5));
    const seconds = (6.5 - 4 * intensity) * (0.75 + 0.5 * this.erng());
    this.nextEventTick = this.tick + Math.round(seconds * TICK_RATE);
    if (this.activeEvents.length >= MAX_ACTIVE_EVENTS) return;

    const has = (kind: ArenaEventKind) => this.activeEvents.some((e) => e.kind === kind);
    const options: Array<[ArenaEventKind, number]> = [
      ["bomb", 3],
      ["blackhole", has("blackhole") ? 0 : 2],
      ["heart", this.aliveCount <= 50 ? 3 : 1],
      ["spinner", this.spawnedSpinners < 3 ? 1.5 : 0],
      ["shrink", this.nextShrink() !== null ? (this.aliveCount <= SHRINK_FINAL_ALIVE ? 3 : 1.5) : 0],
    ];
    const total = options.reduce((a, [, w]) => a + w, 0);
    let pick = this.erng() * total;
    let kind: ArenaEventKind = "bomb";
    for (const [k, w] of options) {
      if (pick < w) {
        kind = k;
        break;
      }
      pick -= w;
    }
    this.spawnEvent(kind);
  }

  private spawnEvent(kind: ArenaEventKind) {
    const ang = this.erng() * TAU;
    const dist = this.arenaRadius * 0.55 * Math.sqrt(this.erng());
    const x = WORLD.centerX + dcos(ang) * dist;
    const y = WORLD.centerY + dsin(ang) * dist;
    const id = this.nextEventId++;

    if (kind === "shrink") {
      this.arenaTarget = WORLD.arenaRadius * this.nextShrink()!;
      this.notices.push({ kind, phase: "spawn", id, x: WORLD.centerX, y: WORLD.centerY });
      return;
    }
    if (kind === "spinner") {
      // Procura um lugar livre; sem lugar, vira bomba
      for (let attempt = 0; attempt < 20; attempt++) {
        const a = this.erng() * TAU;
        const d = this.arenaRadius * (0.2 + 0.4 * this.erng());
        const sx = WORLD.centerX + dcos(a) * d;
        const sy = WORLD.centerY + dsin(a) * d;
        if (!this.clearSpot(sx, sy, SPINNER_LENGTH)) continue;
        const o: Obstacle = {
          kind: "spinner",
          x: sx,
          y: sy,
          radius: 9,
          halfLength: 0,
          angle: this.erng() * TAU,
          angularSpeed: (this.erng() < 0.5 ? -1 : 1) * (1.8 + this.erng() * 1.0),
        };
        this.obstacles.push(o);
        this.spinnerGrowth.set(o, SPINNER_LENGTH);
        this.spawnedSpinners++;
        this.notices.push({ kind, phase: "spawn", id, x: sx, y: sy });
        return;
      }
      kind = "bomb";
    }

    const ticks = kind === "bomb" ? BOMB_FUSE_TICKS : kind === "blackhole" ? BLACKHOLE_TICKS : HEART_TICKS;
    const radius = kind === "bomb" ? BOMB_RADIUS : kind === "blackhole" ? this.arenaRadius * 0.95 : HEART_RADIUS;
    const ev: ArenaEvent = { id, kind, x, y, radius, startTick: this.tick, endTick: this.tick + ticks };
    this.activeEvents.push(ev);
    this.notices.push({ kind, phase: "spawn", id, x, y });
  }

  /** Próxima etapa de fechamento (a segunda só na reta final), ou null. */
  private nextShrink(): number | null {
    const done = SHRINK_STEPS.filter((s) => this.arenaTarget <= WORLD.arenaRadius * s + 1).length;
    if (done >= SHRINK_STEPS.length) return null;
    if (done === 1 && this.aliveCount > SHRINK_FINAL_ALIVE) return null;
    return SHRINK_STEPS[done]!;
  }

  private explode(ev: ArenaEvent) {
    const scale = this.damageScale();
    for (let k = 0; k < this.liveCount; k++) {
      const i = this.live[k]!;
      if (!this.alive[i]) continue;
      let dx = this.x[i]! - ev.x;
      let dy = this.y[i]! - ev.y;
      const reach = ev.radius + this.r[i]!;
      const d2 = dx * dx + dy * dy;
      if (d2 >= reach * reach) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-6) {
        dx = 1;
        dy = 0;
        d = 1;
      }
      const f = 1 - d / reach;
      this.vx[i]! += (dx / d) * BOMB_PUSH * f;
      this.vy[i]! += (dy / d) * BOMB_PUSH * f;
      this.hurt(i, BOMB_DAMAGE * f * scale, "knockout");
    }
    this.recordImpact(ev.x, ev.y, 1200, "bomb", true);
    this.notices.push({ kind: "bomb", phase: "explode", id: ev.id, x: ev.x, y: ev.y });
  }

  /** Coração: o primeiro que encostar (na ordem dos slots) recupera vida. */
  private collideEvents() {
    for (let k = this.activeEvents.length - 1; k >= 0; k--) {
      const ev = this.activeEvents[k]!;
      if (ev.kind !== "heart") continue;
      for (let m = 0; m < this.liveCount; m++) {
        const i = this.live[m]!;
        if (this.alive[i] !== 1) continue;
        const dx = this.x[i]! - ev.x;
        const dy = this.y[i]! - ev.y;
        const reach = ev.radius + this.r[i]!;
        if (dx * dx + dy * dy >= reach * reach) continue;
        this.hp[i] = Math.min(100, this.hp[i]! + HEART_HEAL);
        this.activeEvents.splice(k, 1);
        this.notices.push({ kind: "heart", phase: "pickup", id: ev.id, x: ev.x, y: ev.y, slot: i });
        break;
      }
    }
  }

  private hurt(i: number, damage: number, cause: EliminationCause) {
    if (damage <= 0 || this.alive[i] !== 1) return;
    this.hp[i]! -= damage;
    if (this.hp[i]! <= 0) this.markEliminated(i, cause);
  }

  // ---------------------------------------------------------------------------
  // Movimento e colisões
  // ---------------------------------------------------------------------------

  private updateRadii() {
    const tr = targetRadius(this.aliveCount);
    let max = 0;
    for (let k = 0; k < this.liveCount; k++) {
      const i = this.live[k]!;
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
    const holes = this.activeEvents.filter((e) => e.kind === "blackhole");
    for (let k = 0; k < this.liveCount; k++) {
      const i = this.live[k]!;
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
      for (const hole of holes) {
        const dx = hole.x - this.x[i]!;
        const dy = hole.y - this.y[i]!;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < 1 || d > hole.radius) continue;
        const pull = BLACKHOLE_PULL * (1 - d / hole.radius);
        ax += (dx / d) * pull;
        ay += (dy / d) * pull;
      }
      let vx = (this.vx[i]! + ax * dt) * DAMPING;
      let vy = (this.vy[i]! + ay * dt) * DAMPING;
      const sp2 = vx * vx + vy * vy;
      if (sp2 > MAX_SPEED * MAX_SPEED) {
        const s = MAX_SPEED / Math.sqrt(sp2);
        vx *= s;
        vy *= s;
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

    for (let k = 0; k < this.liveCount; k++) {
      const i = this.live[k]!;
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
    const scale = this.damageScale();
    // Vizinhança "para frente": cada par é testado uma única vez
    const offsets: Array<[number, number]> = [[1, 0], [-1, 1], [0, 1], [1, 1]];
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const head = this.gridHead[cy * cols + cx]!;
        if (head < 0) continue;
        for (let i = head; i >= 0; i = this.gridNext[i]!) {
          for (let j = this.gridNext[i]!; j >= 0; j = this.gridNext[j]!) this.resolvePair(i, j, scale);
          for (const [ox, oy] of offsets) {
            const nx = cx + ox;
            const ny = cy + oy;
            if (nx < 0 || nx >= cols || ny >= rows) continue;
            for (let j = this.gridHead[ny * cols + nx]!; j >= 0; j = this.gridNext[j]!) this.resolvePair(i, j, scale);
          }
        }
      }
    }
  }

  private resolvePair(i: number, j: number, scale: number) {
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
    // Batida forte tira vida dos dois
    const hit = -vn - BALL_DAMAGE_MIN_SPEED;
    if (hit > 0) {
      const dmg = BALL_DAMAGE * (hit / 500) * scale;
      this.hurt(i, dmg, "knockout");
      this.hurt(j, dmg, "knockout");
    }
  }

  private collideObstacles() {
    for (const o of this.obstacles) {
      for (let k = 0; k < this.liveCount; k++) {
        const i = this.live[k]!;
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
      this.recordImpact(o.x + nx * o.radius, o.y + ny * o.radius, 400, "spike");
      this.hurt(i, SPIKE_DAMAGE * this.damageScale() / (1 + Math.min(1.5, 0.05 * this.overtime)), "spike");
    }
  }

  private hitSpinner(o: Obstacle, i: number) {
    if (o.halfLength < 1) return;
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
    const R = this.arenaRadius;
    const halfGap = this.gapWidth / 2;
    for (let k = 0; k < this.liveCount; k++) {
      const i = this.live[k]!;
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
      // Finalistas protegidos (pressão -1): a abertura não deixa ninguém sair antes da reta final
      const inGap = this.pressure > -1 && angleDiff(datan2(dy, dx), this.gapAngle) < halfGap;
      if (inGap) continue; // atravessando a abertura
      if (d + r <= R) continue;
      const nx = dx / d;
      const ny = dy / d;
      // Encostou (ou já passou da linha da parede fora da abertura): volta para dentro
      this.x[i] = WORLD.centerX + nx * (R - r);
      this.y[i] = WORLD.centerY + ny * (R - r);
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
      const R = this.arenaRadius - this.r[spared.slot]!;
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
    // Lista de vivas compactada, mantendo a ordem crescente
    let w = 0;
    for (let k = 0; k < this.liveCount; k++) {
      const i = this.live[k]!;
      if (this.alive[i]) this.live[w++] = i;
    }
    this.liveCount = w;
    return out;
  }

  private recordImpact(x: number, y: number, strength: number, kind: ImpactKind, force = false) {
    if (!force && (strength < IMPACT_MIN_STRENGTH || this.impacts.length >= MAX_IMPACTS_PER_STEP)) return;
    this.impacts.push({ x, y, strength, kind });
  }

  // ---------------------------------------------------------------------------
  // Resultado
  // ---------------------------------------------------------------------------

  /** Slots vivos (ordem crescente). */
  aliveSlots(): number[] {
    return Array.from(this.live.subarray(0, this.liveCount));
  }

  /** Slots vivos sem copiar (válido só até o próximo passo). */
  liveView(): Int32Array {
    return this.live.subarray(0, this.liveCount);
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

/**
 * Acima disto o vídeo mostra só "poeira" colorida: as fotos aparecem quando restam até PHOTO_LIMIT.
 * Assim só é preciso baixar as fotos de quem chega até lá.
 */
export const PHOTO_LIMIT = 3000;

/** Quem ainda está vivo quando restam `alive` (para baixar só essas fotos). */
export function survivorsAt(participants: readonly EngineParticipant[], config: MatchConfig, alive = PHOTO_LIMIT): number[] {
  if (participants.length <= alive) return participants.map((_, slot) => slot);
  const sim = new ArenaSimulation(participants, config);
  while (!sim.finished && sim.aliveCount > alive) sim.step();
  return sim.aliveSlots();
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

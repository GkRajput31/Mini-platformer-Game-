import { audio } from './audio';
import { countCoins, tilesToGrid } from './levels';
import type {
  EnemyKind,
  HudSnapshot,
  LevelData,
  LevelTheme,
  RunResult,
  TileCode,
} from '../types/game';

export const TILE_SIZE = 36;

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
}

interface Afterimage {
  x: number;
  y: number;
  w: number;
  h: number;
  facing: 1 | -1;
  alpha: number;
  color: string;
}

interface EnemyState {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  spawnX: number;
  spawnY: number;
  alive: boolean;
  facing: 1 | -1;
  timer: number;
  telegraph: number;
  grounded: boolean;
}

interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

interface PowerUpCooldown {
  key: string;
  col: number;
  row: number;
  code: TileCode;
  timer: number;
}

interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onVictory: (result: RunResult) => void;
  onGameOver: (hud: HudSnapshot) => void;
  onPauseRequest: () => void;
}

interface ThemePalette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  sunColor: string;
  cloudColor: string;
  mountainBack: string;
  mountainFront: string;
  solidFill: string;
  solidBorder: string;
  mossColor: string;
  stars: boolean;
}

const THEMES: Record<LevelTheme, ThemePalette> = {
  dawn: {
    skyTop: '#0f1b2e',
    skyMid: '#243b5e',
    skyBot: '#d97757',
    sunColor: '#fbbf24',
    cloudColor: 'rgba(255, 237, 213, 0.14)',
    mountainBack: '#1c2b45',
    mountainFront: '#132033',
    solidFill: '#2b374b',
    solidBorder: '#475569',
    mossColor: '#34d399',
    stars: false,
  },
  noon: {
    skyTop: '#0c2340',
    skyMid: '#1e4b7a',
    skyBot: '#60a5fa',
    sunColor: '#fef08a',
    cloudColor: 'rgba(255, 255, 255, 0.2)',
    mountainBack: '#1b3a5c',
    mountainFront: '#142a44',
    solidFill: '#334155',
    solidBorder: '#64748b',
    mossColor: '#10b981',
    stars: false,
  },
  dusk: {
    skyTop: '#13162b',
    skyMid: '#372b52',
    skyBot: '#c2593f',
    sunColor: '#fb923c',
    cloudColor: 'rgba(251, 191, 36, 0.12)',
    mountainBack: '#211f3d',
    mountainFront: '#16172c',
    solidFill: '#272c42',
    solidBorder: '#4c5270',
    mossColor: '#38bdf8',
    stars: true,
  },
  night: {
    skyTop: '#070b14',
    skyMid: '#111b30',
    skyBot: '#1d3254',
    sunColor: '#e2e8f0',
    cloudColor: 'rgba(148, 163, 184, 0.08)',
    mountainBack: '#0d1526',
    mountainFront: '#090f1c',
    solidFill: '#1e293b',
    solidBorder: '#3b4b66',
    mossColor: '#2dd4bf',
    stars: true,
  },
};

export class KestrelEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private level: LevelData;
  private callbacks: EngineCallbacks;

  private grid: TileCode[][] = [];
  private collectedCoins = new Set<string>();
  private brokenBricks = new Set<string>();
  private powerCooldowns = new Map<string, PowerUpCooldown>();
  private totalCoins = 0;

  private spawnX = 64;
  private spawnY = 200;
  private checkpointX = 64;
  private checkpointY = 200;
  private checkpointLit = false;

  // Player state
  private px = 64;
  private py = 200;
  private readonly pw = 24;
  private readonly ph = 30;
  private vx = 0;
  private vy = 0;
  private facing: 1 | -1 = 1;
  private grounded = false;
  private onIce = false;
  private wallDir: -1 | 0 | 1 = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private canAirDash = false;
  private canDoubleJump = false;
  private dashDirX = 1;
  private dashDirY = 0;
  private invulnTimer = 0;
  private squashX = 1;
  private squashY = 1;
  private runAnimPhase = 0;

  // Power-ups & stats
  private hearts = 3;
  private readonly maxHearts = 3;
  private hasShield = false;
  private powerDashTimer = 0;
  private powerDoubleJumpTimer = 0;
  private powerSpeedTimer = 0;

  private elapsedMs = 0;
  private score = 0;
  private deaths = 0;
  private coinCombo = 0;
  private coinComboTimer = 0;
  private finished = false;
  private paused = false;
  private gameOver = false;

  // Juice: hitstop, camera, shake, particles
  private hitstopTimer = 0;
  private shakeMag = 0;
  private camX = 0;
  private camY = 0;
  private worldTime = 0;
  private hudEmitAccum = 0;

  private particles: Particle[] = [];
  private afterimages: Afterimage[] = [];
  private enemies: EnemyState[] = [];
  private projectiles: Projectile[] = [];
  private springAnim = new Map<string, number>();

  // Input state
  private held = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
  };
  private jumpPressedEdge = false;
  private dashPressedEdge = false;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private viewW = 960;
  private viewH = 540;
  private dpr = 1;

  constructor(
    canvas: HTMLCanvasElement,
    level: LevelData,
    callbacks: EngineCallbacks,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.level = level;
    this.callbacks = callbacks;

    for (let i = 0; i < 160; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 3,
        color: '#fff',
        gravity: 0,
      });
    }

    this.loadLevel(level);
    this.handleResize();
    this.bindEvents();
  }

  public loadLevel(level: LevelData): void {
    this.level = level;
    this.grid = tilesToGrid(level.tiles, level.width, level.height);
    this.totalCoins = countCoins(level.tiles);
    this.resetRun();
  }

  public resetRun(): void {
    this.collectedCoins.clear();
    this.brokenBricks.clear();
    this.powerCooldowns.clear();
    this.springAnim.clear();
    this.projectiles = [];
    this.afterimages = [];
    this.particles.forEach((p) => {
      p.active = false;
    });

    this.spawnX = 2 * TILE_SIZE;
    this.spawnY = (this.level.height - 5) * TILE_SIZE;

    for (let y = 0; y < this.level.height; y++) {
      for (let x = 0; x < this.level.width; x++) {
        if (this.grid[y][x] === 'P') {
          this.spawnX = x * TILE_SIZE + (TILE_SIZE - this.pw) / 2;
          this.spawnY = y * TILE_SIZE + (TILE_SIZE - this.ph);
        }
      }
    }

    this.checkpointX = this.spawnX;
    this.checkpointY = this.spawnY;
    this.checkpointLit = false;

    this.px = this.spawnX;
    this.py = this.spawnY;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.grounded = false;
    this.wallDir = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.canAirDash = false;
    this.canDoubleJump = false;
    this.invulnTimer = 0;
    this.squashX = 1;
    this.squashY = 1;

    this.hearts = this.maxHearts;
    this.hasShield = false;
    this.powerDashTimer = 0;
    this.powerDoubleJumpTimer = 0;
    this.powerSpeedTimer = 0;

    this.elapsedMs = 0;
    this.score = 0;
    this.deaths = 0;
    this.coinCombo = 0;
    this.coinComboTimer = 0;
    this.finished = false;
    this.paused = false;
    this.gameOver = false;
    this.hitstopTimer = 0;
    this.shakeMag = 0;

    this.enemies = this.level.enemies.map((e, idx) => ({
      id: idx,
      kind: e.kind,
      x: e.x * TILE_SIZE + 4,
      y: e.y * TILE_SIZE + 4,
      w: 28,
      h: 28,
      vx: e.kind === 'patrol' ? 78 : e.kind === 'flyer' ? 95 : 0,
      vy: 0,
      spawnX: e.x * TILE_SIZE + 4,
      spawnY: e.y * TILE_SIZE + 4,
      alive: true,
      facing: 1,
      timer: (idx * 0.4) % 2,
      telegraph: 0,
      grounded: false,
    }));

    this.camX = this.px - this.viewW * 0.35;
    this.camY = this.py - this.viewH * 0.55;
    this.clampCamera();
    this.emitHud();
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) {
      this.clearInputs();
    }
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      if (!this.paused && !this.finished && !this.gameOver) {
        this.update(dt);
      } else {
        this.worldTime += dt * 0.4;
      }
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
  }

  public setVirtualInput(
    action: 'left' | 'right' | 'up' | 'down' | 'jump' | 'dash',
    pressed: boolean,
  ): void {
    if (action === 'dash') {
      if (pressed) this.dashPressedEdge = true;
      return;
    }
    if (action === 'jump') {
      if (pressed && !this.held.jump) this.jumpPressedEdge = true;
      this.held.jump = pressed;
      return;
    }
    this.held[action] = pressed;
  }

  private handleResize = (): void => {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(320, rect.width);
    const h = Math.max(240, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);

    // Maintain consistent vertical world view (~16 tiles tall = 576px)
    const targetH = 560;
    const aspect = w / h;
    this.viewH = targetH;
    this.viewW = targetH * aspect;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return;
    }
    const code = e.code;
    if (code === 'Escape') {
      e.preventDefault();
      this.callbacks.onPauseRequest();
      return;
    }
    if (code === 'KeyR' && !this.paused && !this.finished) {
      e.preventDefault();
      this.resetRun();
      return;
    }
    if (code === 'ArrowLeft' || code === 'KeyA') this.held.left = true;
    if (code === 'ArrowRight' || code === 'KeyD') this.held.right = true;
    if (code === 'ArrowUp' || code === 'KeyW') this.held.up = true;
    if (code === 'ArrowDown' || code === 'KeyS') this.held.down = true;
    if (code === 'Space' || code === 'KeyZ' || code === 'KeyJ') {
      e.preventDefault();
      if (!this.held.jump) this.jumpPressedEdge = true;
      this.held.jump = true;
    }
    if (
      code === 'ShiftLeft' ||
      code === 'ShiftRight' ||
      code === 'KeyK' ||
      code === 'KeyX'
    ) {
      e.preventDefault();
      if (!e.repeat) this.dashPressedEdge = true;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') this.held.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') this.held.right = false;
    if (code === 'ArrowUp' || code === 'KeyW') this.held.up = false;
    if (code === 'ArrowDown' || code === 'KeyS') this.held.down = false;
    if (code === 'Space' || code === 'KeyZ' || code === 'KeyJ') {
      this.held.jump = false;
    }
  };

  private clearInputs = (): void => {
    this.held.left = false;
    this.held.right = false;
    this.held.up = false;
    this.held.down = false;
    this.held.jump = false;
    this.jumpPressedEdge = false;
    this.dashPressedEdge = false;
  };

  private resizeObserver: ResizeObserver | null = null;

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearInputs);
    if (this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.canvas.parentElement);
    }
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearInputs);
    this.resizeObserver?.disconnect();
  }

  private update(dt: number): void {
    this.worldTime += dt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateParticles(dt * 0.35);
      return;
    }

    this.elapsedMs += dt * 1000;
    this.shakeMag = Math.max(0, this.shakeMag - dt * 28);

    // Recover squash & stretch smoothly
    this.squashX += (1 - this.squashX) * Math.min(1, dt * 16);
    this.squashY += (1 - this.squashY) * Math.min(1, dt * 16);

    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.coinComboTimer > 0) {
      this.coinComboTimer -= dt;
      if (this.coinComboTimer <= 0) this.coinCombo = 0;
    }
    if (this.powerDashTimer > 0) this.powerDashTimer = Math.max(0, this.powerDashTimer - dt);
    if (this.powerDoubleJumpTimer > 0)
      this.powerDoubleJumpTimer = Math.max(0, this.powerDoubleJumpTimer - dt);
    if (this.powerSpeedTimer > 0) this.powerSpeedTimer = Math.max(0, this.powerSpeedTimer - dt);

    // Update power-up respawn cooldowns
    for (const [key, item] of this.powerCooldowns) {
      item.timer -= dt;
      if (item.timer <= 0) {
        this.powerCooldowns.delete(key);
        this.spawnBurst(
          item.col * TILE_SIZE + TILE_SIZE / 2,
          item.row * TILE_SIZE + TILE_SIZE / 2,
          '#7dd3fc',
          8,
        );
      }
    }

    // Spring animations
    for (const [key, t] of this.springAnim) {
      const next = t - dt * 4;
      if (next <= 0) this.springAnim.delete(key);
      else this.springAnim.set(key, next);
    }

    // Edge inputs
    if (this.jumpPressedEdge) {
      this.jumpBufferTimer = 0.12;
      this.jumpPressedEdge = false;
    } else if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    const wantDash = this.dashPressedEdge;
    this.dashPressedEdge = false;

    const moveInput = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0);
    if (moveInput !== 0 && this.dashTimer <= 0) {
      this.facing = moveInput > 0 ? 1 : -1;
    }

    // Trigger Dash
    if (
      wantDash &&
      this.powerDashTimer > 0 &&
      this.dashCooldown <= 0 &&
      (this.grounded || this.canAirDash)
    ) {
      this.dashTimer = 0.16;
      this.dashCooldown = 0.28;
      if (!this.grounded) this.canAirDash = false;
      const dy = (this.held.down ? 1 : 0) - (this.held.up ? 1 : 0);
      const dx = moveInput !== 0 ? moveInput : dy === 0 ? this.facing : 0;
      const len = Math.hypot(dx, dy) || 1;
      this.dashDirX = dx / len;
      this.dashDirY = dy / len;
      this.vx = this.dashDirX * 720;
      this.vy = this.dashDirY * 720;
      this.squashX = 1.35;
      this.squashY = 0.7;
      this.shakeMag = Math.max(this.shakeMag, 4.5);
      audio.dash();
      this.spawnBurst(
        this.px + this.pw / 2,
        this.py + this.ph / 2,
        '#38bdf8',
        12,
      );
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.vx = this.dashDirX * 720;
      this.vy = this.dashDirY * 720;
      this.afterimages.push({
        x: this.px,
        y: this.py,
        w: this.pw,
        h: this.ph,
        facing: this.facing,
        alpha: 0.55,
        color: '#38bdf8',
      });
      if (this.dashTimer <= 0) {
        this.vx *= 0.55;
        this.vy *= 0.55;
      }
    } else {
      // Standard horizontal acceleration
      const speedMult = this.powerSpeedTimer > 0 ? 1.34 : 1;
      const maxSpeed = 310 * speedMult;
      const accel = this.grounded
        ? this.onIce
          ? 700
          : 2600
        : 1800;
      const decel = this.grounded
        ? this.onIce
          ? 240
          : 2400
        : 1100;

      if (moveInput !== 0) {
        const target = moveInput * maxSpeed;
        if (this.vx < target) {
          this.vx = Math.min(target, this.vx + accel * dt);
        } else if (this.vx > target) {
          this.vx = Math.max(target, this.vx - accel * dt);
        }
      } else {
        if (this.vx > 0) this.vx = Math.max(0, this.vx - decel * dt);
        else if (this.vx < 0) this.vx = Math.min(0, this.vx + decel * dt);
      }

      // Gravity & wall slide
      const grav = 1750;
      this.vy = Math.min(880, this.vy + grav * dt);
      if (
        !this.grounded &&
        this.wallDir !== 0 &&
        this.vy > 135 &&
        moveInput === this.wallDir
      ) {
        this.vy = 135;
        if (Math.random() < 0.35) {
          this.spawnParticle(
            this.wallDir === 1 ? this.px + this.pw : this.px,
            this.py + 8,
            -this.wallDir * 25,
            -20,
            0.25,
            3,
            '#cbd5e1',
            0,
          );
        }
      }
    }

    // Coyote time
    if (this.grounded) {
      this.coyoteTimer = 0.11;
      this.canAirDash = true;
      this.canDoubleJump = this.powerDoubleJumpTimer > 0;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // Jump execution (Ground/Coyote -> Wall Jump -> Double Jump)
    if (this.jumpBufferTimer > 0) {
      const jumpMult = this.powerSpeedTimer > 0 ? 1.09 : 1;
      if (this.coyoteTimer > 0) {
        this.vy = -610 * jumpMult;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.squashX = 0.74;
        this.squashY = 1.28;
        audio.jump(false);
        this.spawnBurst(
          this.px + this.pw / 2,
          this.py + this.ph,
          '#e2e8f0',
          6,
        );
      } else if (this.wallDir !== 0) {
        this.vy = -575 * jumpMult;
        this.vx = -this.wallDir * 350;
        this.facing = (-this.wallDir) as 1 | -1;
        this.wallDir = 0;
        this.jumpBufferTimer = 0;
        this.squashX = 0.76;
        this.squashY = 1.24;
        audio.wallJump();
        this.spawnBurst(
          this.px + this.pw / 2,
          this.py + this.ph / 2,
          '#94a3b8',
          7,
        );
      } else if (this.powerDoubleJumpTimer > 0 && this.canDoubleJump) {
        this.vy = -560 * jumpMult;
        this.canDoubleJump = false;
        this.jumpBufferTimer = 0;
        this.squashX = 0.72;
        this.squashY = 1.3;
        audio.jump(true);
        this.spawnBurst(
          this.px + this.pw / 2,
          this.py + this.ph,
          '#34d399',
          12,
        );
      }
    }

    // Variable jump height cut when releasing jump button
    if (!this.held.jump && this.vy < -220 && this.dashTimer <= 0) {
      this.vy *= Math.pow(0.45, dt * 15);
    }

    // Move & Collide X
    this.moveAndCollideX(dt);
    // Move & Collide Y
    this.moveAndCollideY(dt);

    if (this.grounded && Math.abs(this.vx) > 25) {
      this.runAnimPhase += dt * (Math.abs(this.vx) / 36);
    } else {
      this.runAnimPhase = 0;
    }

    // Check pickups, hazards, springs, checkpoints, goal
    this.checkTileInteractions();

    // Update enemies & projectiles
    this.updateEnemies(dt);
    this.updateProjectiles(dt);

    // Update afterimages & particles
    this.afterimages.forEach((a) => {
      a.alpha -= dt * 3.4;
    });
    this.afterimages = this.afterimages.filter((a) => a.alpha > 0.02);
    this.updateParticles(dt);

    // Check pit fall
    if (this.py > this.level.height * TILE_SIZE + 90) {
      this.damagePlayer(true);
    }

    // Smooth camera lead
    const targetCamX =
      this.px + this.pw / 2 + this.facing * 75 - this.viewW * 0.45;
    const targetCamY = this.py + this.ph / 2 - this.viewH * 0.54;
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 7.5);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 6);
    this.clampCamera();

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.06) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private isSolidAt(col: number, row: number): boolean {
    if (col < 0 || col >= this.level.width) return true;
    if (row < 0) return false;
    if (row >= this.level.height) return false;
    const ch = this.grid[row][col];
    if (ch === 'B' && this.brokenBricks.has(`${col},${row}`)) return false;
    return ch === '#' || ch === 'B' || ch === 'I' || ch === 'S';
  }

  private isOneWayAt(col: number, row: number): boolean {
    if (col < 0 || col >= this.level.width || row < 0 || row >= this.level.height)
      return false;
    return this.grid[row][col] === '-';
  }

  private moveAndCollideX(dt: number): void {
    const nextX = this.px + this.vx * dt;
    const topRow = Math.floor((this.py + 3) / TILE_SIZE);
    const botRow = Math.floor((this.py + this.ph - 3) / TILE_SIZE);
    this.wallDir = 0;

    if (this.vx > 0) {
      const rightCol = Math.floor((nextX + this.pw) / TILE_SIZE);
      for (let r = topRow; r <= botRow; r++) {
        if (this.isSolidAt(rightCol, r)) {
          if (this.dashTimer > 0 && this.grid[r]?.[rightCol] === 'B') {
            this.breakBrick(rightCol, r);
            continue;
          }
          this.px = rightCol * TILE_SIZE - this.pw - 0.01;
          this.vx = 0;
          this.wallDir = 1;
          return;
        }
      }
    } else if (this.vx < 0) {
      const leftCol = Math.floor(nextX / TILE_SIZE);
      for (let r = topRow; r <= botRow; r++) {
        if (this.isSolidAt(leftCol, r)) {
          if (this.dashTimer > 0 && this.grid[r]?.[leftCol] === 'B') {
            this.breakBrick(leftCol, r);
            continue;
          }
          this.px = (leftCol + 1) * TILE_SIZE + 0.01;
          this.vx = 0;
          this.wallDir = -1;
          return;
        }
      }
    }

    // Also sense adjacent walls for wall-slide even when vx == 0
    if (this.wallDir === 0) {
      const rCol = Math.floor((nextX + this.pw + 2) / TILE_SIZE);
      const lCol = Math.floor((nextX - 2) / TILE_SIZE);
      for (let r = topRow; r <= botRow; r++) {
        if (this.held.right && this.isSolidAt(rCol, r)) {
          this.wallDir = 1;
          break;
        }
        if (this.held.left && this.isSolidAt(lCol, r)) {
          this.wallDir = -1;
          break;
        }
      }
    }

    this.px = nextX;
  }

  private moveAndCollideY(dt: number): void {
    const prevBottom = this.py + this.ph;
    const nextY = this.py + this.vy * dt;
    const leftCol = Math.floor((this.px + 3) / TILE_SIZE);
    const rightCol = Math.floor((this.px + this.pw - 3) / TILE_SIZE);

    const wasGrounded = this.grounded;
    this.grounded = false;
    this.onIce = false;

    if (this.vy >= 0) {
      const botRow = Math.floor((nextY + this.ph) / TILE_SIZE);
      for (let c = leftCol; c <= rightCol; c++) {
        const solid = this.isSolidAt(c, botRow);
        const oneWay =
          !this.held.down &&
          this.isOneWayAt(c, botRow) &&
          prevBottom <= botRow * TILE_SIZE + 7;

        if (solid || oneWay) {
          const tileCode = this.grid[botRow]?.[c];
          if (tileCode === 'S') {
            this.py = botRow * TILE_SIZE - this.ph - 0.01;
            this.vy = -820;
            this.grounded = false;
            this.canAirDash = true;
            this.canDoubleJump = this.powerDoubleJumpTimer > 0;
            this.squashX = 0.72;
            this.squashY = 1.35;
            this.springAnim.set(`${c},${botRow}`, 1);
            audio.bounce();
            this.spawnBurst(
              c * TILE_SIZE + TILE_SIZE / 2,
              botRow * TILE_SIZE,
              '#fbbf24',
              10,
            );
            return;
          }
          if (tileCode === 'B' && this.dashTimer > 0 && this.dashDirY > 0.3) {
            this.breakBrick(c, botRow);
            continue;
          }
          this.py = botRow * TILE_SIZE - this.ph - 0.01;
          if (!wasGrounded && this.vy > 280) {
            this.squashX = 1.24;
            this.squashY = 0.78;
            this.spawnBurst(
              this.px + this.pw / 2,
              this.py + this.ph,
              '#cbd5e1',
              5,
            );
          }
          this.vy = 0;
          this.grounded = true;
          if (tileCode === 'I') this.onIce = true;
          return;
        }
      }
    } else if (this.vy < 0) {
      const topRow = Math.floor(nextY / TILE_SIZE);
      for (let c = leftCol; c <= rightCol; c++) {
        if (this.isSolidAt(c, topRow)) {
          if (this.grid[topRow]?.[c] === 'B') {
            this.breakBrick(c, topRow);
            if (this.dashTimer > 0) continue;
          }
          this.py = (topRow + 1) * TILE_SIZE + 0.01;
          this.vy = 0;
          return;
        }
      }
    }

    this.py = nextY;
  }

  private breakBrick(col: number, row: number): void {
    const key = `${col},${row}`;
    if (this.brokenBricks.has(key)) return;
    this.brokenBricks.add(key);
    this.score += 50;
    this.hitstopTimer = 0.035;
    this.shakeMag = Math.max(this.shakeMag, 5);
    audio.brickBreak();
    this.spawnBurst(
      col * TILE_SIZE + TILE_SIZE / 2,
      row * TILE_SIZE + TILE_SIZE / 2,
      '#d97706',
      14,
    );
  }

  private checkTileInteractions(): void {
    const c0 = Math.max(0, Math.floor((this.px - 6) / TILE_SIZE));
    const c1 = Math.min(
      this.level.width - 1,
      Math.floor((this.px + this.pw + 6) / TILE_SIZE),
    );
    const r0 = Math.max(0, Math.floor((this.py - 6) / TILE_SIZE));
    const r1 = Math.min(
      this.level.height - 1,
      Math.floor((this.py + this.ph + 6) / TILE_SIZE),
    );

    // Magnet coin pull when Windrunner Elixir is active
    if (this.powerSpeedTimer > 0) {
      const mc0 = Math.max(0, c0 - 2);
      const mc1 = Math.min(this.level.width - 1, c1 + 2);
      const mr0 = Math.max(0, r0 - 2);
      const mr1 = Math.min(this.level.height - 1, r1 + 2);
      for (let r = mr0; r <= mr1; r++) {
        for (let c = mc0; c <= mc1; c++) {
          if (this.grid[r][c] === 'o') {
            this.collectCoin(c, r);
          }
        }
      }
    }

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const ch = this.grid[r][c];
        const tx = c * TILE_SIZE;
        const ty = r * TILE_SIZE;

        if (ch === 'o') {
          if (
            this.rectOverlap(
              this.px,
              this.py,
              this.pw,
              this.ph,
              tx + 7,
              ty + 7,
              TILE_SIZE - 14,
              TILE_SIZE - 14,
            )
          ) {
            this.collectCoin(c, r);
          }
        } else if (ch === '^') {
          if (
            this.rectOverlap(
              this.px + 4,
              this.py + 4,
              this.pw - 8,
              this.ph - 6,
              tx + 6,
              ty + TILE_SIZE * 0.45,
              TILE_SIZE - 12,
              TILE_SIZE * 0.55,
            )
          ) {
            this.damagePlayer(false);
            return;
          }
        } else if (ch === 'C') {
          if (
            this.rectOverlap(
              this.px,
              this.py,
              this.pw,
              this.ph,
              tx + 4,
              ty,
              TILE_SIZE - 8,
              TILE_SIZE,
            )
          ) {
            const newX = tx + (TILE_SIZE - this.pw) / 2;
            const newY = ty + (TILE_SIZE - this.ph);
            if (
              !this.checkpointLit ||
              Math.abs(this.checkpointX - newX) > 4 ||
              Math.abs(this.checkpointY - newY) > 4
            ) {
              this.checkpointX = newX;
              this.checkpointY = newY;
              this.checkpointLit = true;
              audio.checkpoint();
              this.spawnBurst(tx + TILE_SIZE / 2, ty + 10, '#fbbf24', 16);
              this.emitHud();
            }
          }
        } else if (ch === 'G') {
          if (
            this.rectOverlap(
              this.px,
              this.py,
              this.pw,
              this.ph,
              tx + 4,
              ty + 2,
              TILE_SIZE - 8,
              TILE_SIZE - 2,
            )
          ) {
            this.triggerVictory();
            return;
          }
        } else if (ch === '1' || ch === '2' || ch === '3' || ch === '4') {
          const key = `${c},${r}`;
          if (
            !this.powerCooldowns.has(key) &&
            this.rectOverlap(
              this.px,
              this.py,
              this.pw,
              this.ph,
              tx + 4,
              ty + 4,
              TILE_SIZE - 8,
              TILE_SIZE - 8,
            )
          ) {
            this.collectPowerUp(c, r, ch);
          }
        }
      }
    }
  }

  private collectCoin(col: number, row: number): void {
    const key = `${col},${row}`;
    if (this.collectedCoins.has(key)) return;
    this.collectedCoins.add(key);
    this.coinCombo++;
    this.coinComboTimer = 1.4;
    this.score += 100 + Math.min(this.coinCombo - 1, 5) * 20;
    audio.coin(this.coinCombo - 1);
    this.spawnBurst(
      col * TILE_SIZE + TILE_SIZE / 2,
      row * TILE_SIZE + TILE_SIZE / 2,
      '#fbbf24',
      9,
    );
    this.emitHud();
  }

  private collectPowerUp(col: number, row: number, code: TileCode): void {
    const key = `${col},${row}`;
    this.powerCooldowns.set(key, { key, col, row, code, timer: 4.5 });
    this.score += 150;
    audio.powerup();

    let color = '#38bdf8';
    if (code === '1') {
      this.powerDashTimer = 18;
      this.canAirDash = true;
      this.dashCooldown = 0;
      color = '#38bdf8';
    } else if (code === '2') {
      this.powerDoubleJumpTimer = 18;
      this.canDoubleJump = true;
      color = '#34d399';
    } else if (code === '3') {
      this.hasShield = true;
      color = '#fbbf24';
    } else if (code === '4') {
      this.powerSpeedTimer = 14;
      color = '#fb7185';
    }
    this.spawnBurst(
      col * TILE_SIZE + TILE_SIZE / 2,
      row * TILE_SIZE + TILE_SIZE / 2,
      color,
      16,
    );
    this.emitHud();
  }

  private updateEnemies(dt: number): void {
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      enemy.timer += dt;

      if (enemy.kind === 'patrol') {
        enemy.vy = Math.min(700, enemy.vy + 1500 * dt);
        const nextX = enemy.x + enemy.vx * dt;
        const nextCol =
          enemy.vx > 0
            ? Math.floor((nextX + enemy.w) / TILE_SIZE)
            : Math.floor(nextX / TILE_SIZE);
        const midRow = Math.floor((enemy.y + enemy.h / 2) / TILE_SIZE);
        const footRow = Math.floor((enemy.y + enemy.h + 4) / TILE_SIZE);

        if (
          this.isSolidAt(nextCol, midRow) ||
          (!this.isSolidAt(nextCol, footRow) && !this.isOneWayAt(nextCol, footRow))
        ) {
          enemy.vx = -enemy.vx;
          enemy.facing = enemy.vx > 0 ? 1 : -1;
        } else {
          enemy.x = nextX;
        }

        // Simple gravity settle
        const nextY = enemy.y + enemy.vy * dt;
        const botRow = Math.floor((nextY + enemy.h) / TILE_SIZE);
        const c0 = Math.floor((enemy.x + 4) / TILE_SIZE);
        const c1 = Math.floor((enemy.x + enemy.w - 4) / TILE_SIZE);
        let hitFloor = false;
        for (let c = c0; c <= c1; c++) {
          if (this.isSolidAt(c, botRow) || this.isOneWayAt(c, botRow)) {
            enemy.y = botRow * TILE_SIZE - enemy.h;
            enemy.vy = 0;
            hitFloor = true;
            break;
          }
        }
        if (!hitFloor) enemy.y = nextY;
      } else if (enemy.kind === 'jumper') {
        enemy.vy = Math.min(750, enemy.vy + 1550 * dt);
        const cycle = enemy.timer % 2.1;
        if (enemy.grounded && cycle > 1.35 && cycle < 1.8) {
          enemy.telegraph = (cycle - 1.35) / 0.45;
        } else {
          enemy.telegraph = 0;
        }
        if (enemy.grounded && cycle >= 1.8) {
          enemy.timer = 0;
          enemy.vy = -490;
          const dir = this.px < enemy.x ? -1 : 1;
          enemy.vx = dir * 135;
          enemy.facing = dir;
          enemy.grounded = false;
        }

        // X move
        const nextX = enemy.x + enemy.vx * dt;
        const checkCol =
          enemy.vx > 0
            ? Math.floor((nextX + enemy.w) / TILE_SIZE)
            : Math.floor(nextX / TILE_SIZE);
        const r = Math.floor((enemy.y + enemy.h / 2) / TILE_SIZE);
        if (this.isSolidAt(checkCol, r)) {
          enemy.vx = -enemy.vx * 0.5;
        } else {
          enemy.x = nextX;
        }

        // Y move
        const nextY = enemy.y + enemy.vy * dt;
        const botRow = Math.floor((nextY + enemy.h) / TILE_SIZE);
        const c0 = Math.floor((enemy.x + 4) / TILE_SIZE);
        const c1 = Math.floor((enemy.x + enemy.w - 4) / TILE_SIZE);
        enemy.grounded = false;
        if (enemy.vy >= 0) {
          for (let c = c0; c <= c1; c++) {
            if (this.isSolidAt(c, botRow) || this.isOneWayAt(c, botRow)) {
              enemy.y = botRow * TILE_SIZE - enemy.h;
              enemy.vy = 0;
              enemy.vx = 0;
              enemy.grounded = true;
              break;
            }
          }
        }
        if (!enemy.grounded) enemy.y = nextY;
      } else if (enemy.kind === 'flyer') {
        enemy.x += enemy.vx * dt;
        if (Math.abs(enemy.x - enemy.spawnX) > 105) {
          enemy.vx = -enemy.vx;
          enemy.facing = enemy.vx > 0 ? 1 : -1;
        }
        enemy.y = enemy.spawnY + Math.sin(enemy.timer * 3.2) * 24;
      } else if (enemy.kind === 'turret') {
        enemy.facing = this.px < enemy.x ? -1 : 1;
        const cycle = enemy.timer % 2.4;
        enemy.telegraph = cycle > 1.75 ? (cycle - 1.75) / 0.65 : 0;
        if (cycle >= 2.35) {
          enemy.timer = 0;
          const dist = Math.abs(this.px - enemy.x);
          if (dist < 560) {
            this.projectiles.push({
              x: enemy.x + enemy.w / 2 + enemy.facing * 14,
              y: enemy.y + enemy.h / 2 - 2,
              vx: enemy.facing * 265,
              vy: 0,
              life: 2.5,
            });
          }
        }
      }

      // Check collision with player
      if (
        this.rectOverlap(
          this.px + 2,
          this.py + 2,
          this.pw - 4,
          this.ph - 2,
          enemy.x + 2,
          enemy.y + 2,
          enemy.w - 4,
          enemy.h - 4,
        )
      ) {
        const stomping =
          this.vy > 0 &&
          this.py + this.ph - this.vy * dt <= enemy.y + enemy.h * 0.55;
        const dashingKill = this.dashTimer > 0;
        if ((stomping || dashingKill) && enemy.kind !== 'turret') {
          enemy.alive = false;
          this.score += 200;
          this.hitstopTimer = 0.045;
          this.shakeMag = Math.max(this.shakeMag, 6);
          if (stomping) {
            this.vy = -500;
            this.canAirDash = true;
            this.canDoubleJump = this.powerDoubleJumpTimer > 0;
          }
          audio.stomp();
          this.spawnBurst(
            enemy.x + enemy.w / 2,
            enemy.y + enemy.h / 2,
            '#f43f5e',
            16,
          );
          this.emitHud();
        } else {
          this.damagePlayer(false);
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const alive: Projectile[] = [];
    for (const p of this.projectiles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) continue;

      const col = Math.floor(p.x / TILE_SIZE);
      const row = Math.floor(p.y / TILE_SIZE);
      if (this.isSolidAt(col, row)) {
        this.spawnBurst(p.x, p.y, '#fb923c', 6);
        continue;
      }

      if (
        this.rectOverlap(
          this.px + 2,
          this.py + 2,
          this.pw - 4,
          this.ph - 4,
          p.x - 6,
          p.y - 6,
          12,
          12,
        )
      ) {
        this.spawnBurst(p.x, p.y, '#fb923c', 8);
        this.damagePlayer(false);
        continue;
      }
      alive.push(p);
    }
    this.projectiles = alive;
  }

  private damagePlayer(pitFall: boolean): void {
    if (!pitFall && this.invulnTimer > 0) return;

    if (!pitFall && this.hasShield) {
      this.hasShield = false;
      this.invulnTimer = 1.3;
      this.vy = -340;
      this.hitstopTimer = 0.05;
      this.shakeMag = 8;
      audio.hurt(true);
      this.spawnBurst(
        this.px + this.pw / 2,
        this.py + this.ph / 2,
        '#fbbf24',
        20,
      );
      this.emitHud();
      return;
    }

    this.deaths++;
    this.hearts--;
    this.hitstopTimer = 0.06;
    this.shakeMag = 10;
    audio.hurt(false);
    this.spawnBurst(
      this.px + this.pw / 2,
      this.py + this.ph / 2,
      '#ef4444',
      18,
    );

    if (this.hearts <= 0) {
      this.gameOver = true;
      this.emitHud();
      this.callbacks.onGameOver(this.snapshotHud());
      return;
    }

    // Respawn at last checkpoint
    this.px = this.checkpointX;
    this.py = this.checkpointY;
    this.vx = 0;
    this.vy = 0;
    this.dashTimer = 0;
    this.invulnTimer = 1.4;
    this.emitHud();
  }

  private triggerVictory(): void {
    if (this.finished) return;
    this.finished = true;
    audio.win();
    const coinBonus =
      this.totalCoins > 0 && this.collectedCoins.size === this.totalCoins
        ? 500
        : 0;
    const finalScore = this.score + coinBonus + Math.max(0, 1000 - Math.floor(this.elapsedMs / 100));
    this.score = finalScore;
    this.emitHud();
    this.callbacks.onVictory({
      levelId: this.level.id,
      isCampaign: Boolean(this.level.isCampaign),
      timeMs: Math.max(200, Math.round(this.elapsedMs)),
      score: finalScore,
      coinsCollected: this.collectedCoins.size,
      totalCoins: this.totalCoins,
      deaths: this.deaths,
    });
  }

  private snapshotHud(): HudSnapshot {
    return {
      elapsedMs: this.elapsedMs,
      score: this.score,
      coins: this.collectedCoins.size,
      totalCoins: this.totalCoins,
      deaths: this.deaths,
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      hasShield: this.hasShield,
      dashTimer: this.powerDashTimer,
      doubleJumpTimer: this.powerDoubleJumpTimer,
      speedTimer: this.powerSpeedTimer,
      checkpointLit: this.checkpointLit,
    };
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(this.snapshotHud());
  }

  private clampCamera(): void {
    const worldW = this.level.width * TILE_SIZE;
    const worldH = this.level.height * TILE_SIZE;
    this.camX = Math.max(0, Math.min(Math.max(0, worldW - this.viewW), this.camX));
    this.camY = Math.max(0, Math.min(Math.max(0, worldH - this.viewH), this.camY));
  }

  private rectOverlap(
    ax: number,
    ay: number,
    aw: number,
    ah: number,
    bx: number,
    by: number,
    bw: number,
    bh: number,
  ): boolean {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    maxLife: number,
    size: number,
    color: string,
    gravity: number,
  ): void {
    for (const p of this.particles) {
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.life = maxLife;
        p.maxLife = maxLife;
        p.size = size;
        p.color = color;
        p.gravity = gravity;
        return;
      }
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 70 + Math.random() * 190;
      this.spawnParticle(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 40,
        0.3 + Math.random() * 0.28,
        2.5 + Math.random() * 2.5,
        color,
        360,
      );
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const scaleX = cw / this.viewW;
    const scaleY = ch / this.viewH;

    ctx.save();
    ctx.scale(scaleX, scaleY);

    const theme = THEMES[this.level.theme] || THEMES.dawn;

    // 1. Sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, this.viewH);
    skyGrad.addColorStop(0, theme.skyTop);
    skyGrad.addColorStop(0.62, theme.skyMid);
    skyGrad.addColorStop(1, theme.skyBot);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Stars for dusk/night
    if (theme.stars) {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.55)';
      for (let i = 0; i < 42; i++) {
        const sx = ((i * 173) % this.viewW);
        const sy = ((i * 97) % (this.viewH * 0.55));
        const twinkle = 0.5 + 0.5 * Math.sin(this.worldTime * 2 + i);
        ctx.globalAlpha = twinkle * 0.65;
        ctx.fillRect(sx, sy, i % 3 === 0 ? 2 : 1.3, i % 3 === 0 ? 2 : 1.3);
      }
      ctx.globalAlpha = 1;
    }

    // Sun / Moon orb
    const sunX = this.viewW * 0.78 - this.camX * 0.03;
    const sunY = this.viewH * 0.24;
    ctx.fillStyle = theme.sunColor;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Parallax mountain ridge 1
    ctx.fillStyle = theme.mountainBack;
    ctx.beginPath();
    ctx.moveTo(0, this.viewH);
    for (let x = -40; x <= this.viewW + 60; x += 60) {
      const worldOffset = x + this.camX * 0.14;
      const peak =
        this.viewH * 0.62 -
        Math.abs(Math.sin(worldOffset * 0.0055)) * 120 -
        Math.cos(worldOffset * 0.012) * 35;
      ctx.lineTo(x, peak);
    }
    ctx.lineTo(this.viewW, this.viewH);
    ctx.closePath();
    ctx.fill();

    // Drifting clouds
    ctx.fillStyle = theme.cloudColor;
    for (let i = 0; i < 6; i++) {
      const cx =
        ((i * 240 - this.camX * 0.22 - this.worldTime * 12) %
          (this.viewW + 260) +
          this.viewW +
          260) %
          (this.viewW + 260) -
        130;
      const cy = 85 + (i % 3) * 65;
      ctx.beginPath();
      ctx.roundRect(cx, cy, 120, 22, 11);
      ctx.roundRect(cx + 22, cy - 12, 64, 20, 10);
      ctx.fill();
    }

    // Parallax mountain ridge 2
    ctx.fillStyle = theme.mountainFront;
    ctx.beginPath();
    ctx.moveTo(0, this.viewH);
    for (let x = -40; x <= this.viewW + 50; x += 50) {
      const worldOffset = x + this.camX * 0.3;
      const peak =
        this.viewH * 0.76 -
        Math.abs(Math.sin(worldOffset * 0.008 + 1.4)) * 85 -
        Math.sin(worldOffset * 0.02) * 18;
      ctx.lineTo(x, peak);
    }
    ctx.lineTo(this.viewW, this.viewH);
    ctx.closePath();
    ctx.fill();

    // Apply camera + screen shake
    const shakeX =
      this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const shakeY =
      this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    ctx.save();
    ctx.translate(
      Math.round(-this.camX + shakeX),
      Math.round(-this.camY + shakeY),
    );

    // Visible tile range
    const startCol = Math.max(0, Math.floor(this.camX / TILE_SIZE) - 1);
    const endCol = Math.min(
      this.level.width - 1,
      Math.ceil((this.camX + this.viewW) / TILE_SIZE) + 1,
    );
    const startRow = Math.max(0, Math.floor(this.camY / TILE_SIZE) - 1);
    const endRow = Math.min(
      this.level.height - 1,
      Math.ceil((this.camY + this.viewH) / TILE_SIZE) + 1,
    );

    // Render tiles
    for (let r = startRow; r <= endRow; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const ch = this.grid[r][c];
        if (ch === '.') continue;
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;

        if (ch === '#') {
          ctx.fillStyle = theme.solidFill;
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = theme.solidBorder;
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
          // Top moss/grass highlight if air above
          if (r === 0 || !this.isSolidAt(c, r - 1)) {
            ctx.fillStyle = theme.mossColor;
            ctx.fillRect(x, y, TILE_SIZE, 5);
          }
        } else if (ch === 'B') {
          if (this.brokenBricks.has(`${c},${r}`)) continue;
          ctx.fillStyle = '#78350f';
          ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          // Cracks
          ctx.strokeStyle = '#451a03';
          ctx.beginPath();
          ctx.moveTo(x + 6, y + 8);
          ctx.lineTo(x + 18, y + 16);
          ctx.lineTo(x + 13, y + 28);
          ctx.moveTo(x + 18, y + 16);
          ctx.lineTo(x + 28, y + 20);
          ctx.stroke();
        } else if (ch === 'I') {
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#bae6fd';
          ctx.fillRect(x, y, TILE_SIZE, 6);
          ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + 7, y + 14);
          ctx.lineTo(x + 15, y + 22);
          ctx.moveTo(x + 20, y + 12);
          ctx.lineTo(x + 28, y + 20);
          ctx.stroke();
        } else if (ch === '-') {
          ctx.fillStyle = '#92400e';
          ctx.fillRect(x, y, TILE_SIZE, 8);
          ctx.fillStyle = '#d97706';
          ctx.fillRect(x, y, TILE_SIZE, 3);
          ctx.fillStyle = '#451a03';
          ctx.fillRect(x + 4, y + 8, 4, 6);
          ctx.fillRect(x + TILE_SIZE - 8, y + 8, 4, 6);
        } else if (ch === '^') {
          ctx.fillStyle = '#cbd5e1';
          for (let s = 0; s < 3; s++) {
            const sx = x + s * (TILE_SIZE / 3);
            ctx.beginPath();
            ctx.moveTo(sx + 1, y + TILE_SIZE);
            ctx.lineTo(sx + TILE_SIZE / 6, y + 14);
            ctx.lineTo(sx + TILE_SIZE / 3 - 1, y + TILE_SIZE);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = '#ef4444';
          for (let s = 0; s < 3; s++) {
            const sx = x + s * (TILE_SIZE / 3);
            ctx.fillRect(sx + TILE_SIZE / 6 - 1.5, y + 14, 3, 4);
          }
        } else if (ch === 'S') {
          const anim = this.springAnim.get(`${c},${r}`) ?? 0;
          const lift = anim * 8;
          ctx.fillStyle = '#334155';
          ctx.fillRect(x + 4, y + TILE_SIZE - 8, TILE_SIZE - 8, 8);
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x + 10, y + TILE_SIZE - 8);
          ctx.lineTo(x + 26, y + 18 - lift);
          ctx.lineTo(x + 10, y + 12 - lift);
          ctx.stroke();
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(x + 3, y + 8 - lift, TILE_SIZE - 6, 7);
        } else if (ch === 'C') {
          const active =
            this.checkpointLit &&
            Math.abs(this.checkpointX - (x + (TILE_SIZE - this.pw) / 2)) < 6 &&
            Math.abs(this.checkpointY - (y + (TILE_SIZE - this.ph))) < 6;
          ctx.fillStyle = '#64748b';
          ctx.fillRect(x + 16, y + 6, 4, TILE_SIZE - 6);
          ctx.fillStyle = active ? '#fbbf24' : '#475569';
          ctx.beginPath();
          ctx.arc(x + 18, y + 8, 7, 0, Math.PI * 2);
          ctx.fill();
          if (active) {
            ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
            ctx.beginPath();
            ctx.arc(x + 18, y + 8, 16 + Math.sin(this.worldTime * 5) * 3, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (ch === 'P') {
          ctx.fillStyle = '#64748b';
          ctx.fillRect(x + 8, y + 6, 3, TILE_SIZE - 6);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(x + 11, y + 6);
          ctx.lineTo(x + 27, y + 12);
          ctx.lineTo(x + 11, y + 18);
          ctx.closePath();
          ctx.fill();
        } else if (ch === 'G') {
          const cx = x + TILE_SIZE / 2;
          const cy = y + TILE_SIZE / 2;
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 13, 17, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
          ctx.fill();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(
            cx,
            cy,
            8 + Math.sin(this.worldTime * 4) * 2,
            this.worldTime * 2,
            this.worldTime * 2 + Math.PI * 1.4,
          );
          ctx.stroke();
        } else if (ch === 'o') {
          if (this.collectedCoins.has(`${c},${r}`)) continue;
          const bob = Math.sin(this.worldTime * 4 + c * 0.6) * 3;
          const spinW = 4 + Math.abs(Math.cos(this.worldTime * 3.5 + c)) * 6;
          const cx = x + TILE_SIZE / 2;
          const cy = y + TILE_SIZE / 2 + bob;
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.ellipse(cx, cy, spinW, 10, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef3c7';
          ctx.fillRect(cx - spinW * 0.35, cy - 4, spinW * 0.4, 7);
        } else if (ch === '1' || ch === '2' || ch === '3' || ch === '4') {
          const onCd = this.powerCooldowns.has(`${c},${r}`);
          const bob = Math.sin(this.worldTime * 3.5 + c) * 3;
          const cx = x + TILE_SIZE / 2;
          const cy = y + TILE_SIZE / 2 + bob;
          ctx.save();
          if (onCd) ctx.globalAlpha = 0.25;
          const colMap: Record<string, string> = {
            '1': '#38bdf8',
            '2': '#34d399',
            '3': '#fbbf24',
            '4': '#fb7185',
          };
          const color = colMap[ch];
          ctx.fillStyle = color;
          ctx.beginPath();
          if (ch === '1') {
            // Diamond crystal (Sky-Dash)
            ctx.moveTo(cx, cy - 12);
            ctx.lineTo(cx + 10, cy);
            ctx.lineTo(cx, cy + 12);
            ctx.lineTo(cx - 10, cy);
            ctx.closePath();
          } else if (ch === '2') {
            // Winged orb (Double Jump)
            ctx.arc(cx, cy, 9, 0, Math.PI * 2);
          } else if (ch === '3') {
            // Shield emblem
            ctx.moveTo(cx - 9, cy - 9);
            ctx.lineTo(cx + 9, cy - 9);
            ctx.lineTo(cx + 9, cy + 1);
            ctx.lineTo(cx, cy + 11);
            ctx.lineTo(cx - 9, cy + 1);
            ctx.closePath();
          } else {
            // Speed bolt triangle
            ctx.moveTo(cx + 3, cy - 12);
            ctx.lineTo(cx - 9, cy + 2);
            ctx.lineTo(cx, cy + 2);
            ctx.lineTo(cx - 3, cy + 12);
            ctx.lineTo(cx + 9, cy - 2);
            ctx.lineTo(cx, cy - 2);
            ctx.closePath();
          }
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Render Enemies
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      ctx.save();
      if (enemy.kind === 'patrol') {
        ctx.fillStyle = '#e11d48';
        ctx.beginPath();
        ctx.roundRect(enemy.x, enemy.y + 6, enemy.w, enemy.h - 6, 8);
        ctx.fill();
        ctx.fillStyle = '#fff1f2';
        const eyeX = enemy.facing === 1 ? enemy.x + 17 : enemy.x + 5;
        ctx.fillRect(eyeX, enemy.y + 12, 5, 5);
      } else if (enemy.kind === 'jumper') {
        const squish = enemy.telegraph * 6;
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.roundRect(
          enemy.x - squish * 0.5,
          enemy.y + squish,
          enemy.w + squish,
          enemy.h - squish,
          7,
        );
        ctx.fill();
        ctx.fillStyle = '#fff7ed';
        ctx.fillRect(enemy.x + 6, enemy.y + 8 + squish * 0.5, 5, 5);
        ctx.fillRect(enemy.x + 17, enemy.y + 8 + squish * 0.5, 5, 5);
      } else if (enemy.kind === 'flyer') {
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.arc(
          enemy.x + enemy.w / 2,
          enemy.y + enemy.h / 2,
          enemy.w / 2,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        // Wings
        const flap = Math.sin(this.worldTime * 18) * 6;
        ctx.fillStyle = '#e9d5ff';
        ctx.fillRect(enemy.x - 6, enemy.y + 6 + flap, 8, 5);
        ctx.fillRect(enemy.x + enemy.w - 2, enemy.y + 6 + flap, 8, 5);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(enemy.x + 9, enemy.y + 10, 4, 4);
        ctx.fillRect(enemy.x + 16, enemy.y + 10, 4, 4);
      } else if (enemy.kind === 'turret') {
        ctx.fillStyle = '#475569';
        ctx.fillRect(enemy.x + 2, enemy.y + 8, enemy.w - 4, enemy.h - 8);
        ctx.fillStyle = '#1e293b';
        const barrelX = enemy.facing === 1 ? enemy.x + 14 : enemy.x - 4;
        ctx.fillRect(barrelX, enemy.y + 12, 18, 9);
        if (enemy.telegraph > 0) {
          ctx.strokeStyle = '#fb923c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(
            enemy.facing === 1 ? enemy.x + enemy.w + 2 : enemy.x - 2,
            enemy.y + 16,
            4 + enemy.telegraph * 6,
            0,
            Math.PI * 2,
          );
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Projectiles
    for (const p of this.projectiles) {
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Afterimages
    for (const a of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = a.alpha;
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.roundRect(a.x, a.y, a.w, a.h, 6);
      ctx.fill();
      ctx.restore();
    }

    // Player Sprite
    if (this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 18) % 2 === 0) {
      ctx.save();
      const footX = this.px + this.pw / 2;
      const footY = this.py + this.ph;
      ctx.translate(footX, footY);
      ctx.scale(this.squashX, this.squashY);

      // Flowing scarf trail
      ctx.fillStyle = this.powerDashTimer > 0 ? '#38bdf8' : '#f43f5e';
      const scarfSwing = Math.sin(this.worldTime * 10) * 3;
      ctx.beginPath();
      ctx.moveTo(-this.facing * 4, -22);
      ctx.lineTo(-this.facing * 18, -19 + scarfSwing);
      ctx.lineTo(-this.facing * 15, -13 + scarfSwing);
      ctx.lineTo(-this.facing * 4, -17);
      ctx.closePath();
      ctx.fill();

      // Cloak & body
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-this.pw / 2, -this.ph, this.pw, this.ph - 4, 6);
      ctx.fill();

      // Hood highlight
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(-this.pw / 2 + 2, -this.ph + 1, this.pw - 4, 14, 5);
      ctx.fill();

      // Eyes
      ctx.fillStyle = '#0f172a';
      const eyeOffset = this.facing === 1 ? 3 : -7;
      ctx.fillRect(eyeOffset, -this.ph + 6, 4, 5);

      // Boots
      const stride = this.grounded ? Math.sin(this.runAnimPhase) * 3 : 2;
      ctx.fillStyle = this.powerDoubleJumpTimer > 0 ? '#34d399' : '#f59e0b';
      ctx.fillRect(-8 + stride, -5, 6, 5);
      ctx.fillRect(2 - stride, -5, 6, 5);

      // Active Shield Aura
      if (this.hasShield) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -this.ph / 2, 21, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      if (!p.active) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }
}

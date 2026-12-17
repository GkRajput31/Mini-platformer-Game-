export type TileCode =
  | '.' // Air
  | '#' // Solid carved slate
  | 'B' // Breakable ruin brick (dash or stomp)
  | '-' // One-way wooden sky-bridge
  | '^' // Iron spikes
  | 'S' // Bounce spring pad
  | 'I' // Frosted ice block
  | 'C' // Checkpoint lantern
  | 'P' // Player spawn
  | 'G' // Sky-Gate goal
  | 'o' // Sun-coin
  | '1' // Power-up: Sky-Dash Crystal
  | '2' // Power-up: Gale Feather (Double Jump)
  | '3' // Power-up: Aegis Shield
  | '4'; // Power-up: Windrunner Elixir (Speed + Magnet)

export type EnemyKind = 'patrol' | 'jumper' | 'flyer' | 'turret';

export interface EnemySpawn {
  x: number;
  y: number;
  kind: EnemyKind;
}

export type LevelTheme = 'dawn' | 'noon' | 'dusk' | 'night';
export type Difficulty = 'Easy' | 'Medium' | 'Hard' | 'Expert';

export type PowerUpType = 'dash' | 'doublejump' | 'shield' | 'speed';

export interface LevelData {
  id: string;
  title: string;
  description: string;
  difficulty: Difficulty;
  theme: LevelTheme;
  width: number;
  height: number;
  tiles: string;
  enemies: EnemySpawn[];
  authorId?: string;
  authorName?: string;
  isCampaign?: boolean;
  isPublished?: boolean;
  isVerified?: boolean;
  playsCount?: number;
  likesCount?: number;
  clearsCount?: number;
  createdAt?: number;
  updatedAt?: number;
}

export type GameScreen = 'TITLE' | 'PLAYING' | 'EDITOR' | 'COMMUNITY';

export interface HudSnapshot {
  elapsedMs: number;
  score: number;
  coins: number;
  totalCoins: number;
  deaths: number;
  hearts: number;
  maxHearts: number;
  hasShield: boolean;
  dashTimer: number;
  doubleJumpTimer: number;
  speedTimer: number;
  checkpointLit: boolean;
}

export interface RunResult {
  levelId: string;
  isCampaign: boolean;
  timeMs: number;
  score: number;
  coinsCollected: number;
  totalCoins: number;
  deaths: number;
}

export interface LeaderboardScore {
  userId: string;
  levelId: string;
  playerName: string;
  playerPhoto?: string;
  bestTimeMs: number;
  bestScore: number;
  coinsCollected: number;
  totalCoins: number;
  updatedAtMs?: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL?: string;
  totalClears: number;
  levelsPublished: number;
}

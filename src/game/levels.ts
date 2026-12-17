import type {
  Difficulty,
  EnemySpawn,
  LevelData,
  LevelTheme,
  TileCode,
} from '../types/game';

export const VALID_TILE_CODES = new Set<string>([
  '.',
  '#',
  'B',
  '-',
  '^',
  'S',
  'I',
  'C',
  'P',
  'G',
  'o',
  '1',
  '2',
  '3',
  '4',
]);

export function tilesToGrid(
  tiles: string,
  width: number,
  height: number,
): TileCode[][] {
  const grid: TileCode[][] = [];
  for (let y = 0; y < height; y++) {
    const row: TileCode[] = [];
    for (let x = 0; x < width; x++) {
      const ch = tiles[y * width + x] ?? '.';
      row.push((VALID_TILE_CODES.has(ch) ? ch : '.') as TileCode);
    }
    grid.push(row);
  }
  return grid;
}

export function gridToTiles(grid: TileCode[][]): string {
  return grid.map((row) => row.join('')).join('');
}

export function countCoins(tiles: string): number {
  let count = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] === 'o') count++;
  }
  return count;
}

export function validateLevelPlayable(level: LevelData): {
  valid: boolean;
  reason?: string;
} {
  if (!level.title.trim() || level.title.trim().length < 2) {
    return { valid: false, reason: 'Level title must be at least 2 characters.' };
  }
  let hasSpawn = false;
  let hasGoal = false;
  for (let i = 0; i < level.tiles.length; i++) {
    if (level.tiles[i] === 'P') hasSpawn = true;
    if (level.tiles[i] === 'G') hasGoal = true;
  }
  if (!hasSpawn) {
    return { valid: false, reason: 'Place a Player Spawn (P) flag on the map.' };
  }
  if (!hasGoal) {
    return { valid: false, reason: 'Place a Sky-Gate Goal (G) on the map.' };
  }
  return { valid: true };
}

export function createBlankLevel(
  width = 54,
  height = 18,
  title = 'Untitled Skyway',
  theme: LevelTheme = 'dawn',
  difficulty: Difficulty = 'Medium',
): LevelData {
  const grid: TileCode[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => '.' as TileCode),
  );
  // Build starter floor at left and goal island at right
  for (let x = 1; x <= 7; x++) {
    grid[height - 3][x] = '#';
    grid[height - 2][x] = '#';
    grid[height - 1][x] = '#';
  }
  grid[height - 4][3] = 'P';

  for (let x = width - 8; x <= width - 2; x++) {
    grid[height - 3][x] = '#';
    grid[height - 2][x] = '#';
    grid[height - 1][x] = '#';
  }
  grid[height - 4][width - 4] = 'G';

  return {
    id: `draft_${Date.now()}`,
    title,
    description: 'Custom sky-ruins course forged in the Kestrel Editor.',
    difficulty,
    theme,
    width,
    height,
    tiles: gridToTiles(grid),
    enemies: [],
    isVerified: false,
  };
}

function buildFromRows(
  id: string,
  title: string,
  description: string,
  difficulty: Difficulty,
  theme: LevelTheme,
  rows: string[],
  enemies: EnemySpawn[],
): LevelData {
  const height = rows.length;
  const width = rows[0].length;
  const tiles = rows.map((r) => r.padEnd(width, '.').slice(0, width)).join('');
  return {
    id,
    title,
    description,
    difficulty,
    theme,
    width,
    height,
    tiles,
    enemies,
    isCampaign: true,
    isPublished: true,
    isVerified: true,
    authorName: 'Kestrel Studio',
  };
}

export const CAMPAIGN_LEVELS: LevelData[] = [
  // 1. Sunlit Terraces (56x18, Dawn, Easy)
  buildFromRows(
    'campaign_1',
    'Sunlit Terraces',
    'Warm up your stride across mossy sky-bridges, bounce springs, and ancient terraces.',
    'Easy',
    'dawn',
    [
      '........................................................',
      '........................................................',
      '........................................................',
      '........................................................',
      '........................................................',
      '...............................o.o.o....................',
      '..............................-------...................',
      '..................o.o...................................',
      '...........o.....-----...........2........o.o.....G.....',
      '..........---...........................------..#####...',
      '........................o.o.......C............######...',
      '.....o.o...............#####....#####..........######...',
      '....-----.......S.......................o.o....######...',
      '..P............###.....#####...........#####...######...',
      '######...###...###..^..#####...#####...#####...######...',
      '######...###...###.###.#####...#####...#####...######...',
      '######...###...###.###.#####...#####...#####...######...',
      '######...###...###.###.#####...#####...#####...######...',
    ],
    [
      { x: 24, y: 13, kind: 'patrol' },
      { x: 40, y: 12, kind: 'patrol' },
    ],
  ),

  // 2. Windspire Crossing (64x20, Noon, Medium)
  buildFromRows(
    'campaign_2',
    'Windspire Crossing',
    'Grab the Sky-Dash Crystal to shatter masonry walls and leap the wind-carved chasms.',
    'Medium',
    'noon',
    [
      '................................................................',
      '................................................................',
      '................................................................',
      '...........................................o.o.o................',
      '..........................................#######...............',
      '.....................................o...........B..............',
      '....................o.o.o...........---..........B......o..G....',
      '...................#######.......................B....######....',
      '............1........................C...........#....######....',
      '...........###..........o.o.......#######........#....######....',
      '.................---....---.............B........#....######....',
      '.......o.o..............................B...o.o..#....######....',
      '......-----.................S...........B..#####.#....######....',
      '...........................###.....^....#........#....######....',
      '..P.......o.o.....................###...#........#....######....',
      '######...#####..^..#####................#....S...#....######....',
      '######...#####.###.#####................#...###..#....######....',
      '######...#####.###.#####................#........#....######....',
      '######...#####.###.#####................#........#....######....',
      '######...#####.###.#####................#........#....######....',
    ],
    [
      { x: 20, y: 14, kind: 'patrol' },
      { x: 37, y: 8, kind: 'jumper' },
      { x: 52, y: 6, kind: 'flyer' },
    ],
  ),

  // 3. Frostbound Aqueduct (68x20, Dusk, Hard)
  buildFromRows(
    'campaign_3',
    'Frostbound Aqueduct',
    'Carry momentum across frosted aqueducts while dodging Rune Cannons with your Aegis Shield.',
    'Hard',
    'dusk',
    [
      '....................................................................',
      '....................................................................',
      '....................................................................',
      '.......................................................o.o.o........',
      '......................................................#######.......',
      '.......................................o.o.o........................',
      '........................3.............-------.......................',
      '................o.o...#####...............................4.....G...',
      '...............-----..........C..........................###..######',
      '.............................###.....B......o.o...............######',
      '..........4.........................###....-----......S.......######',
      '..P......###....o.o.................................#####.....######',
      '#####..........IIIII..^..IIIII...........IIIII................######',
      '#####..^......IIIIII.###.IIIIII...S.....IIIIII...^^...........######',
      '#####.###.....IIIIII.###.IIIIII..###....IIIIII..####..........######',
      '#####.###.....IIIIII.###.IIIIII..###....IIIIII..####..........######',
      '#####.###.....IIIIII.###.IIIIII..###....IIIIII..####..........######',
      '#####.###.....IIIIII.###.IIIIII..###....IIIIII..####..........######',
      '#####.###.....IIIIII.###.IIIIII..###....IIIIII..####..........######',
      '#####.###.....IIIIII.###.IIIIII..###....IIIIII..####..........######',
    ],
    [
      { x: 25, y: 11, kind: 'turret' },
      { x: 43, y: 11, kind: 'jumper' },
      { x: 33, y: 6, kind: 'flyer' },
      { x: 56, y: 8, kind: 'patrol' },
    ],
  ),

  // 4. Citadel Gauntlet (76x22, Night, Expert)
  buildFromRows(
    'campaign_4',
    'Citadel Gauntlet',
    'Combine Aero Dash, Double-Jump, and wall-kicks through the nocturnal Citadel spire.',
    'Expert',
    'night',
    [
      '............................................................................',
      '............................................................................',
      '............................................................................',
      '....................................................o.o.o...................',
      '...................................................-------..................',
      '............................................1................o.o......G.....',
      '...........................o.o.o...........###..............#####...#####...',
      '..........................#######................B..................#####...',
      '...................2.............................B.....C............#####...',
      '..................###............o.o......S......#...#####..........#####...',
      '............o.o.................-----....###.....#...........o.o....#####...',
      '...........#####........C........................#..........-----...#####...',
      '.......................###..........^............#..................#####...',
      '......1............................###...........#.......S..........#####...',
      '..P..###........S............o.o.................#......###.........#####...',
      '#####..........###....^^....#####.......3........#.............^^...#####...',
      '#####...^^...........####..............###.......#............####..#####...',
      '#####..####......................................#..................#####...',
      '#####..####......................................#..................#####...',
      '#####..####......................................#..................#####...',
      '#####..####......................................#..................#####...',
      '#####..####......................................#..................#####...',
    ],
    [
      { x: 29, y: 5, kind: 'patrol' },
      { x: 38, y: 8, kind: 'flyer' },
      { x: 56, y: 6, kind: 'turret' },
      { x: 63, y: 10, kind: 'jumper' },
      { x: 23, y: 13, kind: 'flyer' },
    ],
  ),
];

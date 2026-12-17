import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Eraser,
  FolderOpen,
  Paintbrush,
  Pipette,
  Play,
  Redo2,
  Save,
  Square,
  Trash2,
  Undo2,
  UploadCloud,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  createBlankLevel,
  gridToTiles,
  tilesToGrid,
  validateLevelPlayable,
} from '../game/levels';
import {
  deleteCloudDraft,
  fetchCloudDrafts,
  publishCommunityLevel,
  saveCloudDraft,
} from '../firebase/service';
import type {
  Difficulty,
  EnemyKind,
  EnemySpawn,
  LevelData,
  LevelTheme,
  TileCode,
} from '../types/game';

const LOCAL_DRAFTS_KEY = 'kestrel_local_drafts_v1';

type ToolMode = 'brush' | 'eraser' | 'rect' | 'eyedropper';

type PaletteItem =
  | {
      kind: 'tile';
      code: TileCode;
      label: string;
      color: string;
      group: 'Terrain' | 'Mechanics' | 'Power-Ups';
    }
  | {
      kind: 'enemy';
      enemyKind: EnemyKind;
      label: string;
      color: string;
      group: 'Enemies';
    };

const PALETTE: PaletteItem[] = [
  { kind: 'tile', code: '#', label: 'Slate Block', color: '#475569', group: 'Terrain' },
  { kind: 'tile', code: 'B', label: 'Break Brick', color: '#b45309', group: 'Terrain' },
  { kind: 'tile', code: '-', label: 'Sky Bridge', color: '#d97706', group: 'Terrain' },
  { kind: 'tile', code: 'I', label: 'Ice Block', color: '#0284c7', group: 'Terrain' },
  { kind: 'tile', code: 'P', label: 'Spawn Flag', color: '#38bdf8', group: 'Mechanics' },
  { kind: 'tile', code: 'G', label: 'Sky-Gate Goal', color: '#22d3ee', group: 'Mechanics' },
  { kind: 'tile', code: 'C', label: 'Checkpoint', color: '#fbbf24', group: 'Mechanics' },
  { kind: 'tile', code: 'S', label: 'Bounce Spring', color: '#f59e0b', group: 'Mechanics' },
  { kind: 'tile', code: '^', label: 'Iron Spikes', color: '#ef4444', group: 'Mechanics' },
  { kind: 'tile', code: 'o', label: 'Sun-Coin', color: '#facc15', group: 'Power-Ups' },
  { kind: 'tile', code: '1', label: 'Sky-Dash', color: '#38bdf8', group: 'Power-Ups' },
  { kind: 'tile', code: '2', label: 'Double Jump', color: '#34d399', group: 'Power-Ups' },
  { kind: 'tile', code: '3', label: 'Aegis Shield', color: '#fbbf24', group: 'Power-Ups' },
  { kind: 'tile', code: '4', label: 'Gale Elixir', color: '#fb7185', group: 'Power-Ups' },
  { kind: 'enemy', enemyKind: 'patrol', label: 'Stone Beetle', color: '#e11d48', group: 'Enemies' },
  { kind: 'enemy', enemyKind: 'jumper', label: 'Crag Hopper', color: '#f97316', group: 'Enemies' },
  { kind: 'enemy', enemyKind: 'flyer', label: 'Sky Drone', color: '#a855f7', group: 'Enemies' },
  { kind: 'enemy', enemyKind: 'turret', label: 'Rune Cannon', color: '#64748b', group: 'Enemies' },
];

interface HistorySnapshot {
  grid: TileCode[][];
  enemies: EnemySpawn[];
}

interface LevelEditorProps {
  initialLevel?: LevelData | null;
  user: User | null;
  onTestPlay: (level: LevelData) => void;
  onPublished: (levelId: string) => void;
  onBack: () => void;
  onSignInRequest: () => Promise<void>;
}

export const LevelEditor: React.FC<LevelEditorProps> = ({
  initialLevel,
  user,
  onTestPlay,
  onPublished,
  onBack,
  onSignInRequest,
}) => {
  const [levelMeta, setLevelMeta] = useState<LevelData>(() =>
    initialLevel ? { ...initialLevel } : createBlankLevel(),
  );
  const [grid, setGrid] = useState<TileCode[][]>(() =>
    tilesToGrid(
      (initialLevel ?? createBlankLevel()).tiles,
      (initialLevel ?? createBlankLevel()).width,
      (initialLevel ?? createBlankLevel()).height,
    ),
  );
  const [enemies, setEnemies] = useState<EnemySpawn[]>(
    () => initialLevel?.enemies ?? [],
  );

  // Sync if returning from playtest with verified flag updated
  useEffect(() => {
    if (initialLevel) {
      setLevelMeta(initialLevel);
      setGrid(tilesToGrid(initialLevel.tiles, initialLevel.width, initialLevel.height));
      setEnemies(initialLevel.enemies);
    }
  }, [initialLevel]);

  const [tool, setTool] = useState<ToolMode>('brush');
  const [selectedPalette, setSelectedPalette] = useState<PaletteItem>(PALETTE[0]);
  const [tileSize, setTileSize] = useState(28);
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null);
  const [rectStart, setRectStart] = useState<{ x: number; y: number } | null>(null);

  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);

  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [showDraftsModal, setShowDraftsModal] = useState(false);
  const [localDrafts, setLocalDrafts] = useState<LevelData[]>([]);
  const [cloudDrafts, setCloudDrafts] = useState<LevelData[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintingRef = useRef<'paint' | 'erase' | null>(null);
  const dirtyStrokeRef = useRef(false);

  const buildCurrentLevel = useCallback((): LevelData => {
    return {
      ...levelMeta,
      width: grid[0]?.length ?? levelMeta.width,
      height: grid.length,
      tiles: gridToTiles(grid),
      enemies,
    };
  }, [levelMeta, grid, enemies]);

  const pushHistory = useCallback(
    (g: TileCode[][], e: EnemySpawn[]) => {
      setHistory((prev) => [
        ...prev.slice(-34),
        {
          grid: g.map((r) => [...r]),
          enemies: e.map((item) => ({ ...item })),
        },
      ]);
      setRedoStack([]);
    },
    [],
  );

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setRedoStack((r) => [
      ...r,
      { grid: grid.map((row) => [...row]), enemies: enemies.map((e) => ({ ...e })) },
    ]);
    setGrid(prev.grid);
    setEnemies(prev.enemies);
    setHistory((h) => h.slice(0, -1));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setHistory((h) => [
      ...h,
      { grid: grid.map((row) => [...row]), enemies: enemies.map((e) => ({ ...e })) },
    ]);
    setGrid(next.grid);
    setEnemies(next.enemies);
    setRedoStack((r) => r.slice(0, -1));
  };

  const applyCellAction = useCallback(
    (cx: number, cy: number, mode: 'paint' | 'erase') => {
      const h = grid.length;
      const w = grid[0]?.length ?? 0;
      if (cx < 0 || cx >= w || cy < 0 || cy >= h) return;

      if (mode === 'erase') {
        setGrid((prev) => {
          if (prev[cy][cx] === '.') return prev;
          const next = prev.map((r) => [...r]);
          next[cy][cx] = '.';
          return next;
        });
        setEnemies((prev) => prev.filter((e) => !(e.x === cx && e.y === cy)));
        setLevelMeta((m) => (m.isVerified ? { ...m, isVerified: false } : m));
        return;
      }

      if (selectedPalette.kind === 'enemy') {
        setEnemies((prev) => {
          if (prev.some((e) => e.x === cx && e.y === cy && e.kind === selectedPalette.enemyKind)) {
            return prev;
          }
          const filtered = prev.filter((e) => !(e.x === cx && e.y === cy));
          if (filtered.length >= 60) return prev;
          return [...filtered, { x: cx, y: cy, kind: selectedPalette.enemyKind }];
        });
        setGrid((prev) => {
          if (prev[cy][cx] === '.') return prev;
          const next = prev.map((r) => [...r]);
          next[cy][cx] = '.';
          return next;
        });
        setLevelMeta((m) => (m.isVerified ? { ...m, isVerified: false } : m));
      } else {
        const code = selectedPalette.code;
        setEnemies((prev) => prev.filter((e) => !(e.x === cx && e.y === cy)));
        setGrid((prev) => {
          if (prev[cy][cx] === code) return prev;
          const next = prev.map((r) => [...r]);
          // Ensure only 1 spawn ('P') and 1 goal ('G') exist
          if (code === 'P' || code === 'G') {
            for (let y = 0; y < next.length; y++) {
              for (let x = 0; x < next[y].length; x++) {
                if (next[y][x] === code) next[y][x] = '.';
              }
            }
          }
          next[cy][cx] = code;
          return next;
        });
        setLevelMeta((m) => (m.isVerified ? { ...m, isVerified: false } : m));
      }
    },
    [grid, selectedPalette],
  );

  // Render Editor Grid Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = grid[0]?.length ?? levelMeta.width;
    const h = grid.length;
    canvas.width = w * tileSize;
    canvas.height = h * tileSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background theme tint
    const bgMap: Record<LevelTheme, string> = {
      dawn: '#142035',
      noon: '#162d4c',
      dusk: '#1b1b33',
      night: '#0b1120',
    };
    ctx.fillStyle = bgMap[levelMeta.theme] ?? '#142035';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x++) {
      ctx.beginPath();
      ctx.moveTo(x * tileSize + 0.5, 0);
      ctx.lineTo(x * tileSize + 0.5, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * tileSize + 0.5);
      ctx.lineTo(canvas.width, y * tileSize + 0.5);
      ctx.stroke();
    }

    // Draw Tiles
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ch = grid[y][x];
        if (ch === '.') continue;
        const px = x * tileSize;
        const py = y * tileSize;

        if (ch === '#') {
          ctx.fillStyle = '#334155';
          ctx.fillRect(px + 1, py + 1, tileSize - 2, tileSize - 2);
          if (y === 0 || grid[y - 1][x] !== '#') {
            ctx.fillStyle = '#34d399';
            ctx.fillRect(px + 1, py + 1, tileSize - 2, Math.max(3, tileSize * 0.16));
          }
        } else if (ch === 'B') {
          ctx.fillStyle = '#92400e';
          ctx.fillRect(px + 1, py + 1, tileSize - 2, tileSize - 2);
          ctx.strokeStyle = '#f59e0b';
          ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
        } else if (ch === '-') {
          ctx.fillStyle = '#d97706';
          ctx.fillRect(px + 1, py + 2, tileSize - 2, Math.max(5, tileSize * 0.25));
        } else if (ch === 'I') {
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(px + 1, py + 1, tileSize - 2, tileSize - 2);
          ctx.fillStyle = '#bae6fd';
          ctx.fillRect(px + 1, py + 1, tileSize - 2, Math.max(3, tileSize * 0.18));
        } else if (ch === '^') {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.moveTo(px + 3, py + tileSize - 2);
          ctx.lineTo(px + tileSize / 2, py + 5);
          ctx.lineTo(px + tileSize - 3, py + tileSize - 2);
          ctx.closePath();
          ctx.fill();
        } else if (ch === 'S') {
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(px + 3, py + tileSize * 0.35, tileSize - 6, tileSize * 0.3);
          ctx.fillStyle = '#475569';
          ctx.fillRect(px + 5, py + tileSize * 0.65, tileSize - 10, tileSize * 0.3);
        } else if (ch === 'P' || ch === 'G' || ch === 'C') {
          ctx.fillStyle =
            ch === 'P' ? '#38bdf8' : ch === 'G' ? '#22d3ee' : '#fbbf24';
          ctx.beginPath();
          ctx.roundRect(px + 4, py + 4, tileSize - 8, tileSize - 8, 5);
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.font = `bold ${Math.max(10, Math.floor(tileSize * 0.45))}px Outfit, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ch, px + tileSize / 2, py + tileSize / 2 + 1);
        } else {
          // Coins & Power-Ups
          const colorMap: Record<string, string> = {
            o: '#facc15',
            '1': '#38bdf8',
            '2': '#34d399',
            '3': '#fbbf24',
            '4': '#fb7185',
          };
          ctx.fillStyle = colorMap[ch] ?? '#fff';
          ctx.beginPath();
          ctx.arc(px + tileSize / 2, py + tileSize / 2, tileSize * 0.3, 0, Math.PI * 2);
          ctx.fill();
          if (ch !== 'o') {
            ctx.fillStyle = '#0f172a';
            ctx.font = `bold ${Math.max(9, Math.floor(tileSize * 0.38))}px Outfit, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(ch, px + tileSize / 2, py + tileSize / 2 + 1);
          }
        }
      }
    }

    // Draw Enemies
    for (const enemy of enemies) {
      const px = enemy.x * tileSize;
      const py = enemy.y * tileSize;
      const colorMap: Record<EnemyKind, string> = {
        patrol: '#e11d48',
        jumper: '#f97316',
        flyer: '#a855f7',
        turret: '#94a3b8',
      };
      ctx.fillStyle = colorMap[enemy.kind];
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 3, tileSize - 6, tileSize - 6, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(9, Math.floor(tileSize * 0.38))}px Outfit, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(enemy.kind[0].toUpperCase(), px + tileSize / 2, py + tileSize / 2 + 1);
    }

    // Draw Rect Fill Preview
    if (tool === 'rect' && rectStart && hoverCell) {
      const x0 = Math.min(rectStart.x, hoverCell.x);
      const x1 = Math.max(rectStart.x, hoverCell.x);
      const y0 = Math.min(rectStart.y, hoverCell.y);
      const y1 = Math.max(rectStart.y, hoverCell.y);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.fillRect(
        x0 * tileSize,
        y0 * tileSize,
        (x1 - x0 + 1) * tileSize,
        (y1 - y0 + 1) * tileSize,
      );
      ctx.strokeRect(
        x0 * tileSize,
        y0 * tileSize,
        (x1 - x0 + 1) * tileSize,
        (y1 - y0 + 1) * tileSize,
      );
    } else if (hoverCell) {
      ctx.strokeStyle = tool === 'eraser' ? '#fb7185' : '#fbbf24';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        hoverCell.x * tileSize + 1,
        hoverCell.y * tileSize + 1,
        tileSize - 2,
        tileSize - 2,
      );
    }
  }, [grid, enemies, tileSize, levelMeta.theme, levelMeta.width, hoverCell, rectStart, tool]);

  const getCellFromMouse = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) / tileSize);
    const y = Math.floor((e.clientY - rect.top) / tileSize);
    if (x < 0 || y < 0 || y >= grid.length || x >= (grid[0]?.length ?? 0)) {
      return null;
    }
    return { x, y };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cell = getCellFromMouse(e);
    if (!cell) return;

    if (e.button === 2 || tool === 'eraser') {
      pushHistory(grid, enemies);
      paintingRef.current = 'erase';
      dirtyStrokeRef.current = true;
      applyCellAction(cell.x, cell.y, 'erase');
      return;
    }

    if (tool === 'eyedropper') {
      const enemy = enemies.find((en) => en.x === cell.x && en.y === cell.y);
      if (enemy) {
        const found = PALETTE.find(
          (p) => p.kind === 'enemy' && p.enemyKind === enemy.kind,
        );
        if (found) setSelectedPalette(found);
      } else {
        const code = grid[cell.y][cell.x];
        const found = PALETTE.find((p) => p.kind === 'tile' && p.code === code);
        if (found) setSelectedPalette(found);
      }
      setTool('brush');
      return;
    }

    if (tool === 'rect') {
      setRectStart(cell);
      return;
    }

    pushHistory(grid, enemies);
    paintingRef.current = 'paint';
    dirtyStrokeRef.current = true;
    applyCellAction(cell.x, cell.y, 'paint');
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cell = getCellFromMouse(e);
    setHoverCell(cell);
    if (!cell || !paintingRef.current) return;
    applyCellAction(cell.x, cell.y, paintingRef.current);
  };

  const handleMouseUp = () => {
    if (tool === 'rect' && rectStart && hoverCell && selectedPalette.kind === 'tile') {
      pushHistory(grid, enemies);
      const x0 = Math.min(rectStart.x, hoverCell.x);
      const x1 = Math.max(rectStart.x, hoverCell.x);
      const y0 = Math.min(rectStart.y, hoverCell.y);
      const y1 = Math.max(rectStart.y, hoverCell.y);
      const code = selectedPalette.code;
      if (code !== 'P' && code !== 'G') {
        setGrid((prev) => {
          const next = prev.map((r) => [...r]);
          for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              next[y][x] = code;
            }
          }
          return next;
        });
        setEnemies((prev) =>
          prev.filter((en) => en.x < x0 || en.x > x1 || en.y < y0 || en.y > y1),
        );
      }
    }
    setRectStart(null);
    paintingRef.current = null;
    dirtyStrokeRef.current = false;
  };

  const resizeMap = (newW: number, newH: number) => {
    const clampedW = Math.max(30, Math.min(120, newW));
    const clampedH = Math.max(15, Math.min(32, newH));
    pushHistory(grid, enemies);
    const nextGrid: TileCode[][] = Array.from({ length: clampedH }, (_, y) =>
      Array.from({ length: clampedW }, (_, x) => grid[y]?.[x] ?? '.'),
    );
    setGrid(nextGrid);
    setEnemies((prev) => prev.filter((e) => e.x < clampedW && e.y < clampedH));
    setLevelMeta((m) => ({ ...m, width: clampedW, height: clampedH, isVerified: false }));
  };

  const loadLocalDrafts = (): LevelData[] => {
    try {
      const raw = localStorage.getItem(LOCAL_DRAFTS_KEY);
      return raw ? (JSON.parse(raw) as LevelData[]) : [];
    } catch {
      return [];
    }
  };

  const handleSaveDraft = async () => {
    const current = buildCurrentLevel();
    setSaving(true);
    setStatusMsg(null);
    try {
      const drafts = loadLocalDrafts().filter((d) => d.id !== current.id);
      const updatedLocal = [{ ...current, updatedAt: Date.now() }, ...drafts].slice(0, 20);
      localStorage.setItem(LOCAL_DRAFTS_KEY, JSON.stringify(updatedLocal));

      if (user) {
        const cloudId = await saveCloudDraft(user, current);
        setLevelMeta((m) => ({ ...m, id: cloudId }));
        setStatusMsg({ text: 'Saved to device & cloud drafts.', tone: 'ok' });
      } else {
        setStatusMsg({ text: 'Saved locally to this browser.', tone: 'ok' });
      }
    } catch (err) {
      console.error(err);
      setStatusMsg({ text: 'Failed to save draft.', tone: 'err' });
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDrafts = async () => {
    setLocalDrafts(loadLocalDrafts());
    setShowDraftsModal(true);
    if (user) {
      try {
        const cDrafts = await fetchCloudDrafts(user.uid);
        setCloudDrafts(cDrafts);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleLoadDraft = (draft: LevelData) => {
    pushHistory(grid, enemies);
    setLevelMeta(draft);
    setGrid(tilesToGrid(draft.tiles, draft.width, draft.height));
    setEnemies(draft.enemies ?? []);
    setShowDraftsModal(false);
    setStatusMsg({ text: `Loaded "${draft.title}".`, tone: 'ok' });
  };

  const handleTest = () => {
    const current = buildCurrentLevel();
    const check = validateLevelPlayable(current);
    if (!check.valid) {
      setStatusMsg({ text: check.reason ?? 'Invalid level.', tone: 'err' });
      return;
    }
    onTestPlay(current);
  };

  const handlePublish = async () => {
    const current = buildCurrentLevel();
    const check = validateLevelPlayable(current);
    if (!check.valid) {
      setStatusMsg({ text: check.reason ?? 'Invalid level.', tone: 'err' });
      return;
    }
    if (!user) {
      await onSignInRequest();
      return;
    }
    setPublishing(true);
    setStatusMsg(null);
    try {
      const publishedId = await publishCommunityLevel(user, current);
      setStatusMsg({ text: 'Published live to Community Levels!', tone: 'ok' });
      onPublished(publishedId);
    } catch (err) {
      console.error(err);
      setStatusMsg({ text: 'Publish failed. Please check sign-in & try again.', tone: 'err' });
    } finally {
      setPublishing(false);
    }
  };

  const groups: Array<'Terrain' | 'Mechanics' | 'Power-Ups' | 'Enemies'> = useMemo(
    () => ['Terrain', 'Mechanics', 'Power-Ups', 'Enemies'],
    [],
  );

  return (
    <div className="flex flex-col w-full h-full bg-[#0e1726] text-slate-100">
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#131d31] border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Menu
          </button>

          <input
            type="text"
            value={levelMeta.title}
            maxLength={48}
            onChange={(e) =>
              setLevelMeta((m) => ({ ...m, title: e.target.value }))
            }
            placeholder="Level Title..."
            className="w-44 sm:w-56 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:border-amber-500"
          />

          <select
            value={levelMeta.difficulty}
            onChange={(e) =>
              setLevelMeta((m) => ({
                ...m,
                difficulty: e.target.value as Difficulty,
              }))
            }
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none"
          >
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
            <option value="Expert">Expert</option>
          </select>

          <select
            value={levelMeta.theme}
            onChange={(e) =>
              setLevelMeta((m) => ({ ...m, theme: e.target.value as LevelTheme }))
            }
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none"
          >
            <option value="dawn">Dawn Sky</option>
            <option value="noon">Noon Sky</option>
            <option value="dusk">Dusk Sky</option>
            <option value="night">Night Citadel</option>
          </select>

          {levelMeta.isVerified && (
            <span className="hidden md:flex items-center gap-1 text-xs text-emerald-400 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Verified Clear
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => void handleOpenDrafts()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 transition-colors whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Drafts
          </button>
          <button
            onClick={() => void handleSaveDraft()}
            disabled={saving}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Draft'}
          </button>
          <button
            onClick={handleTest}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            Test Play
          </button>
          <button
            onClick={() => void handlePublish()}
            disabled={publishing}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            {publishing ? 'Publishing...' : user ? 'Publish' : 'Sign In & Publish'}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex flex-1 min-h-0">
        {/* Left Tool & Tile Palette Sidebar */}
        <aside className="w-64 shrink-0 bg-[#131d31] border-r border-slate-800 flex flex-col overflow-y-auto kestrel-scroll p-3 gap-4">
          {/* Tools */}
          <div>
            <div className="text-xs font-semibold text-slate-400 mb-2">Tools</div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => setTool('brush')}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-medium border transition-colors ${
                  tool === 'brush'
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5" />
                Paint
              </button>
              <button
                onClick={() => setTool('eraser')}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-medium border transition-colors ${
                  tool === 'eraser'
                    ? 'bg-rose-500 text-white border-rose-400'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                Erase
              </button>
              <button
                onClick={() => setTool('rect')}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-medium border transition-colors ${
                  tool === 'rect'
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                <Square className="w-3.5 h-3.5" />
                Rect
              </button>
              <button
                onClick={() => setTool('eyedropper')}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-medium border transition-colors ${
                  tool === 'eyedropper'
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                <Pipette className="w-3.5 h-3.5" />
                Pick
              </button>
              <button
                onClick={handleUndo}
                disabled={history.length === 0}
                className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-medium bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-600 disabled:opacity-35"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo
              </button>
              <button
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-medium bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-600 disabled:opacity-35"
              >
                <Redo2 className="w-3.5 h-3.5" />
                Redo
              </button>
            </div>
          </div>

          {/* Tile & Entity Groups */}
          {groups.map((grp) => (
            <div key={grp}>
              <div className="text-xs font-semibold text-slate-400 mb-1.5">
                {grp}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PALETTE.filter((item) => item.group === grp).map((item) => {
                  const isActive =
                    tool !== 'eraser' &&
                    ((item.kind === 'tile' &&
                      selectedPalette.kind === 'tile' &&
                      item.code === selectedPalette.code) ||
                      (item.kind === 'enemy' &&
                        selectedPalette.kind === 'enemy' &&
                        item.enemyKind === selectedPalette.enemyKind));
                  return (
                    <button
                      key={item.label}
                      onClick={() => {
                        setSelectedPalette(item);
                        if (tool === 'eraser' || tool === 'eyedropper') {
                          setTool('brush');
                        }
                      }}
                      className={`flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-left border transition-colors ${
                        isActive
                          ? 'bg-slate-800 border-amber-400 text-white font-semibold'
                          : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Map Dimensions & Description */}
          <div className="pt-2 border-t border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-slate-400">
              Map Size & Notes
            </div>
            <div className="flex items-center gap-2 text-xs">
              <label className="text-slate-400">W</label>
              <input
                type="number"
                min={30}
                max={120}
                value={grid[0]?.length ?? levelMeta.width}
                onChange={(e) =>
                  resizeMap(Number(e.target.value), grid.length)
                }
                className="w-16 px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono-num text-white"
              />
              <label className="text-slate-400">H</label>
              <input
                type="number"
                min={15}
                max={32}
                value={grid.length}
                onChange={(e) =>
                  resizeMap(grid[0]?.length ?? 54, Number(e.target.value))
                }
                className="w-16 px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono-num text-white"
              />
            </div>
            <textarea
              value={levelMeta.description}
              maxLength={200}
              rows={2}
              onChange={(e) =>
                setLevelMeta((m) => ({ ...m, description: e.target.value }))
              }
              placeholder="Short description for community browser..."
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 resize-none focus:outline-none focus:border-amber-500"
            />
          </div>
        </aside>

        {/* Scrollable Grid Canvas */}
        <main className="relative flex-1 flex flex-col min-w-0 bg-[#0b1220]">
          {/* Sub-bar: coordinates, zoom, status message */}
          <div className="flex items-center justify-between px-4 py-1.5 bg-[#0e1726] border-b border-slate-800/80 text-xs">
            <div className="flex items-center gap-3 text-slate-400">
              <span className="font-mono-num">
                {hoverCell ? `X:${hoverCell.x} Y:${hoverCell.y}` : 'Hover grid to paint'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Left-click Paint · Right-click Erase</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{enemies.length}/60 Enemies</span>
            </div>

            <div className="flex items-center gap-3">
              {statusMsg && (
                <span
                  className={`font-medium ${
                    statusMsg.tone === 'ok' ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {statusMsg.text}
                </span>
              )}
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setTileSize((s) => Math.max(18, s - 4))}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-num w-10 text-center text-slate-300">
                  {Math.round((tileSize / 28) * 100)}%
                </span>
                <button
                  onClick={() => setTileSize((s) => Math.min(44, s + 4))}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-auto kestrel-scroll p-6">
            <canvas
              ref={canvasRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={() => {
                setHoverCell(null);
                handleMouseUp();
              }}
              onContextMenu={(e) => e.preventDefault()}
              className="rounded-lg border border-slate-700 shadow-2xl cursor-crosshair block"
            />
          </div>
        </main>
      </div>

      {/* Drafts Drawer Modal */}
      {showDraftsModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-lg rounded-xl bg-[#131d31] border border-slate-700 p-6 shadow-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-xl font-bold text-white">
                Saved Drafts
              </h3>
              <button
                onClick={() => setShowDraftsModal(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="overflow-y-auto kestrel-scroll space-y-4 pr-1">
              {user && (
                <div>
                  <div className="text-xs font-semibold text-sky-400 mb-2">
                    Cloud Drafts
                  </div>
                  {cloudDrafts.length === 0 ? (
                    <p className="text-xs text-slate-400">No cloud drafts yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {cloudDrafts.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-white truncate">
                              {d.title}
                            </div>
                            <div className="text-xs text-slate-400">
                              {d.difficulty} · {d.width}x{d.height}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => handleLoadDraft(d)}
                              className="px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
                            >
                              Load
                            </button>
                            <button
                              onClick={async () => {
                                await deleteCloudDraft(user.uid, d.id);
                                setCloudDrafts((prev) =>
                                  prev.filter((item) => item.id !== d.id),
                                );
                              }}
                              className="p-1.5 rounded bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="text-xs font-semibold text-amber-400 mb-2">
                  Local Browser Drafts
                </div>
                {localDrafts.length === 0 ? (
                  <p className="text-xs text-slate-400">No local drafts saved.</p>
                ) : (
                  <div className="space-y-2">
                    {localDrafts.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white truncate">
                            {d.title}
                          </div>
                          <div className="text-xs text-slate-400">
                            {d.difficulty} · {d.width}x{d.height}
                          </div>
                        </div>
                        <button
                          onClick={() => handleLoadDraft(d)}
                          className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold shrink-0"
                        >
                          Load
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

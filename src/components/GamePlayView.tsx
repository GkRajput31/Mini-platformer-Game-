import React, { useEffect, useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Trophy,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Shield,
  Zap,
  Feather,
  Flame,
} from 'lucide-react';
import { KestrelEngine } from '../game/engine';
import { audio } from '../game/audio';
import {
  fetchLevelLeaderboard,
  recordLevelPlay,
  submitLevelRun,
} from '../firebase/service';
import { formatTimeMs } from '../utils/format';
import type {
  HudSnapshot,
  LeaderboardScore,
  LevelData,
  RunResult,
} from '../types/game';

interface GamePlayViewProps {
  level: LevelData;
  user: User | null;
  isPlaytest?: boolean;
  hasNextCampaignLevel?: boolean;
  onNextCampaignLevel?: () => void;
  onPlaytestVerified?: () => void;
  onExit: () => void;
  onSignInRequest: () => Promise<void>;
}

export const GamePlayView: React.FC<GamePlayViewProps> = ({
  level,
  user,
  isPlaytest = false,
  hasNextCampaignLevel = false,
  onNextCampaignLevel,
  onPlaytestVerified,
  onExit,
  onSignInRequest,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<KestrelEngine | null>(null);
  const playRecordedRef = useRef<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>({
    elapsedMs: 0,
    score: 0,
    coins: 0,
    totalCoins: 0,
    deaths: 0,
    hearts: 3,
    maxHearts: 3,
    hasShield: false,
    dashTimer: 0,
    doubleJumpTimer: 0,
    speedTimer: 0,
    checkpointLit: false,
  });

  const [paused, setPaused] = useState(false);
  const [victory, setVictory] = useState<RunResult | null>(null);
  const [gameOver, setGameOver] = useState(false);
  const [muted, setMuted] = useState(audio.isMuted());

  const [submittingScore, setSubmittingScore] = useState(false);
  const [isNewPB, setIsNewPB] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardScore[]>([]);
  const [scoreSubmitError, setScoreSubmitError] = useState<string | null>(null);

  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    setIsTouchDevice(
      typeof window !== 'undefined' &&
        ('ontouchstart' in window || navigator.maxTouchPoints > 0),
    );
  }, []);

  // Keep latest callbacks in refs so engine never restarts unnecessarily
  const userRef = useRef(user);
  userRef.current = user;
  const isPlaytestRef = useRef(isPlaytest);
  isPlaytestRef.current = isPlaytest;
  const onPlaytestVerifiedRef = useRef(onPlaytestVerified);
  onPlaytestVerifiedRef.current = onPlaytestVerified;

  useEffect(() => {
    if (!canvasRef.current) return;
    setVictory(null);
    setGameOver(false);
    setPaused(false);
    setIsNewPB(false);
    setScoreSubmitError(null);
    setLeaderboard([]);

    const engine = new KestrelEngine(canvasRef.current, level, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onPauseRequest: () => {
        setPaused((prev) => {
          const next = !prev;
          engine.setPaused(next);
          return next;
        });
      },
      onGameOver: (snapshot) => {
        setHud(snapshot);
        setGameOver(true);
      },
      onVictory: (result) => {
        setVictory(result);
        if (isPlaytestRef.current) {
          onPlaytestVerifiedRef.current?.();
          return;
        }
        void handleScoreFlow(result);
      },
    });

    engineRef.current = engine;
    engine.start();

    if (!isPlaytest && !level.isCampaign && playRecordedRef.current !== level.id) {
      playRecordedRef.current = level.id;
      void recordLevelPlay(userRef.current, level.id, false);
    }

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level.id, level.tiles, isPlaytest]);

  const handleScoreFlow = async (result: RunResult) => {
    const activeUser = userRef.current;
    if (activeUser && !isPlaytestRef.current) {
      setSubmittingScore(true);
      try {
        const res = await submitLevelRun(activeUser, result);
        setIsNewPB(res.isNewPersonalBest);
      } catch (err) {
        console.error(err);
        setScoreSubmitError('Could not upload run to leaderboard.');
      } finally {
        setSubmittingScore(false);
      }
    }
    try {
      const rows = await fetchLevelLeaderboard(result.levelId, result.isCampaign);
      setLeaderboard(rows.slice(0, 6));
    } catch (err) {
      console.error(err);
    }
  };

  const handleRestart = () => {
    setVictory(null);
    setGameOver(false);
    setPaused(false);
    setIsNewPB(false);
    setScoreSubmitError(null);
    engineRef.current?.resetRun();
  };

  const handleResume = () => {
    setPaused(false);
    engineRef.current?.setPaused(false);
  };

  const handleToggleMute = () => {
    setMuted(audio.toggleMute());
  };

  const handleSignInAndSubmit = async () => {
    await onSignInRequest();
    if (victory && userRef.current) {
      await handleScoreFlow(victory);
    }
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0e1726]">
      {/* Isolated Canvas Mount */}
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Low-Occlusion Perimeter HUD (no backdrop-filter over active gameplay) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-10 flex items-start justify-between px-4 py-3 sm:px-6">
        {/* Left Cluster: Hearts + Active Power-Ups */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 rounded-lg bg-[#0f172a]/85 px-3 py-1.5 border border-slate-700/60">
            <div className="flex items-center gap-1" aria-label={`Health ${hud.hearts} of ${hud.maxHearts}`}>
              {Array.from({ length: hud.maxHearts }).map((_, idx) => (
                <svg
                  key={idx}
                  viewBox="0 0 20 20"
                  className={`w-4 h-4 ${
                    idx < hud.hearts ? 'text-rose-500' : 'text-slate-600'
                  }`}
                  fill="currentColor"
                >
                  <path d="M10 17.5l-1.3-1.18C4.2 12.24 1.5 9.78 1.5 6.75 1.5 4.28 3.44 2.35 5.9 2.35c1.4 0 2.74.66 3.6 1.7.86-1.04 2.2-1.7 3.6-1.7 2.46 0 4.4 1.93 4.4 4.4 0 3.03-2.7 5.49-7.2 9.57L10 17.5z" />
                </svg>
              ))}
            </div>
            {hud.hasShield && (
              <span className="flex items-center gap-1 text-xs font-medium text-amber-400 pl-2 border-l border-slate-700">
                <Shield className="w-3.5 h-3.5" />
                Aegis
              </span>
            )}
            {hud.checkpointLit && (
              <span className="text-xs text-amber-300 pl-2 border-l border-slate-700">
                Flag
              </span>
            )}
          </div>

          {/* Active Timed Power-Ups */}
          <div className="flex flex-wrap gap-1.5">
            {hud.dashTimer > 0 && (
              <div className="flex items-center gap-1.5 rounded bg-[#0f172a]/85 px-2.5 py-1 border border-sky-500/40 text-xs text-sky-300">
                <Zap className="w-3.5 h-3.5 text-sky-400" />
                <span>Dash</span>
                <span className="font-mono-num text-sky-200">
                  {Math.ceil(hud.dashTimer)}s
                </span>
              </div>
            )}
            {hud.doubleJumpTimer > 0 && (
              <div className="flex items-center gap-1.5 rounded bg-[#0f172a]/85 px-2.5 py-1 border border-emerald-500/40 text-xs text-emerald-300">
                <Feather className="w-3.5 h-3.5 text-emerald-400" />
                <span>2x Jump</span>
                <span className="font-mono-num text-emerald-200">
                  {Math.ceil(hud.doubleJumpTimer)}s
                </span>
              </div>
            )}
            {hud.speedTimer > 0 && (
              <div className="flex items-center gap-1.5 rounded bg-[#0f172a]/85 px-2.5 py-1 border border-rose-500/40 text-xs text-rose-300">
                <Flame className="w-3.5 h-3.5 text-rose-400" />
                <span>Gale</span>
                <span className="font-mono-num text-rose-200">
                  {Math.ceil(hud.speedTimer)}s
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Center Cluster: Level Title & Timer */}
        <div className="flex flex-col items-center rounded-lg bg-[#0f172a]/85 px-4 py-1.5 border border-slate-700/60">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span className="font-medium text-slate-100 truncate max-w-[180px]">
              {level.title}
            </span>
            {isPlaytest && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400">Playtest</span>
              </>
            )}
          </div>
          <div className="font-mono-num text-lg font-bold text-white tracking-tight">
            {formatTimeMs(hud.elapsedMs)}
          </div>
        </div>

        {/* Right Cluster: Coins, Score & Utility Buttons */}
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-3 rounded-lg bg-[#0f172a]/85 px-3 py-1.5 border border-slate-700/60 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-400" />
              <span className="font-mono-num font-semibold text-amber-200">
                {hud.coins}/{hud.totalCoins}
              </span>
            </div>
            <span className="text-slate-600">|</span>
            <div className="font-mono-num font-semibold text-slate-100">
              {hud.score.toLocaleString()} pts
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              onClick={handleToggleMute}
              title={muted ? 'Unmute audio' : 'Mute audio'}
              className="p-2 rounded-lg bg-[#0f172a]/90 border border-slate-700/70 text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              onClick={handleRestart}
              title="Quick Restart (R)"
              className="p-2 rounded-lg bg-[#0f172a]/90 border border-slate-700/70 text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                setPaused(true);
                engineRef.current?.setPaused(true);
              }}
              title="Pause (Esc)"
              className="p-2 rounded-lg bg-[#0f172a]/90 border border-slate-700/70 text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Subtle Bottom Control Hint during active play */}
      {!paused && !victory && !gameOver && !isTouchDevice && (
        <div className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-10 text-[11px] text-slate-300/75 bg-[#0f172a]/70 px-3 py-1 rounded border border-slate-800/70 whitespace-nowrap">
          AD / Arrows Move · Space Jump · Shift Dash · R Restart · Esc Pause
        </div>
      )}

      {/* Touch Controls for Mobile Viewports */}
      {isTouchDevice && !paused && !victory && !gameOver && (
        <div className="fixed inset-x-0 bottom-4 z-20 flex items-end justify-between px-5 pointer-events-none">
          <div className="flex gap-2 pointer-events-auto">
            <button
              onTouchStart={() => engineRef.current?.setVirtualInput('left', true)}
              onTouchEnd={() => engineRef.current?.setVirtualInput('left', false)}
              className="w-14 h-14 rounded-xl bg-slate-900/80 border border-slate-600 text-white flex items-center justify-center active:bg-slate-700"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <button
              onTouchStart={() => engineRef.current?.setVirtualInput('right', true)}
              onTouchEnd={() => engineRef.current?.setVirtualInput('right', false)}
              className="w-14 h-14 rounded-xl bg-slate-900/80 border border-slate-600 text-white flex items-center justify-center active:bg-slate-700"
            >
              <ArrowRight className="w-6 h-6" />
            </button>
          </div>
          <div className="flex gap-2 pointer-events-auto">
            <button
              onTouchStart={() => engineRef.current?.setVirtualInput('dash', true)}
              onTouchEnd={() => engineRef.current?.setVirtualInput('dash', false)}
              className="w-14 h-14 rounded-xl bg-sky-600/85 border border-sky-400 text-white text-xs font-bold active:bg-sky-500"
            >
              Dash
            </button>
            <button
              onTouchStart={() => engineRef.current?.setVirtualInput('jump', true)}
              onTouchEnd={() => engineRef.current?.setVirtualInput('jump', false)}
              className="w-16 h-16 rounded-xl bg-amber-500/90 border border-amber-300 text-slate-950 text-xs font-bold active:bg-amber-400"
            >
              Jump
            </button>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && !victory && !gameOver && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#131d31] border border-slate-700 p-6 shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">Paused</h2>
            <p className="mt-1 text-sm text-slate-400">{level.title}</p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={handleResume}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-2.5 px-4 transition-colors whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                Resume
              </button>
              <button
                onClick={handleRestart}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium py-2.5 px-4 border border-slate-700 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                Restart Level
              </button>
              <button
                onClick={onExit}
                className="w-full rounded-lg bg-transparent hover:bg-slate-800/70 text-slate-300 font-medium py-2.5 px-4 border border-slate-700/70 transition-colors whitespace-nowrap"
              >
                {isPlaytest ? 'Back to Editor' : 'Exit to Menu'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {gameOver && !victory && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#131d31] border border-rose-500/40 p-6 shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">
              Out of Hearts
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {level.title} · {formatTimeMs(hud.elapsedMs)}
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={handleRestart}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-2.5 px-4 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                Try Again
              </button>
              <button
                onClick={onExit}
                className="w-full rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium py-2.5 px-4 border border-slate-700 transition-colors whitespace-nowrap"
              >
                {isPlaytest ? 'Back to Editor' : 'Exit to Menu'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory Modal + Live Leaderboard */}
      {victory && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-lg rounded-xl bg-[#131d31] border border-slate-700 p-6 shadow-2xl max-h-[90vh] overflow-y-auto kestrel-scroll">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isPlaytest ? 'Playtest Verified' : 'Course Cleared'}</span>
                  {isNewPB && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-400">New Personal Best</span>
                    </>
                  )}
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">
                  {level.title}
                </h2>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">Clear Time</div>
                <div className="font-mono-num text-2xl font-bold text-amber-400">
                  {formatTimeMs(victory.timeMs)}
                </div>
              </div>
            </div>

            {/* Stats Row */}
            <div className="mt-5 grid grid-cols-3 gap-3 rounded-lg bg-slate-900/70 p-3.5 border border-slate-800">
              <div>
                <div className="text-xs text-slate-400">Score</div>
                <div className="font-mono-num text-base font-bold text-white">
                  {victory.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Coins</div>
                <div className="font-mono-num text-base font-bold text-amber-300">
                  {victory.coinsCollected}/{victory.totalCoins}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Falls</div>
                <div className="font-mono-num text-base font-bold text-slate-200">
                  {victory.deaths}
                </div>
              </div>
            </div>

            {/* Leaderboard Section (non-playtest) */}
            {!isPlaytest && (
              <div className="mt-5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-200">
                    <Trophy className="w-4 h-4 text-amber-400" />
                    <span>Community Leaderboard</span>
                  </div>
                  {submittingScore && (
                    <span className="text-xs text-slate-400">Saving run...</span>
                  )}
                </div>

                {!user && (
                  <div className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5">
                    <span className="text-xs text-slate-300">
                      Sign in with Google to record your time on the leaderboard.
                    </span>
                    <button
                      onClick={() => void handleSignInAndSubmit()}
                      className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                    >
                      Sign In
                    </button>
                  </div>
                )}

                {scoreSubmitError && (
                  <p className="mb-2 text-xs text-rose-400">{scoreSubmitError}</p>
                )}

                <div className="rounded-lg border border-slate-800 bg-slate-900/50 divide-y divide-slate-800/80">
                  {leaderboard.length === 0 ? (
                    <div className="px-3.5 py-4 text-xs text-slate-400 text-center">
                      No leaderboard records yet. Set the first benchmark!
                    </div>
                  ) : (
                    leaderboard.map((row, index) => (
                      <div
                        key={row.userId}
                        className={`flex items-center justify-between px-3.5 py-2 text-xs ${
                          user && row.userId === user.uid
                            ? 'bg-amber-500/10 text-amber-200'
                            : 'text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono-num w-5 text-slate-400 font-semibold">
                            #{index + 1}
                          </span>
                          <span className="truncate font-medium">
                            {row.playerName}
                          </span>
                        </div>
                        <div className="flex items-center gap-4 shrink-0 font-mono-num">
                          <span className="text-slate-400">
                            {row.coinsCollected}/{row.totalCoins} coins
                          </span>
                          <span className="font-bold text-white">
                            {formatTimeMs(row.bestTimeMs)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
              <button
                onClick={onExit}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium border border-slate-700 transition-colors whitespace-nowrap"
              >
                {isPlaytest ? 'Back to Editor' : 'Menu'}
              </button>
              <button
                onClick={handleRestart}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium border border-slate-700 transition-colors whitespace-nowrap"
              >
                Play Again
              </button>
              {hasNextCampaignLevel && onNextCampaignLevel && !isPlaytest && (
                <button
                  onClick={onNextCampaignLevel}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Next Level
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

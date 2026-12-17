import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Compass, Hammer, LogIn, LogOut, Play, Trophy } from 'lucide-react';
import { auth, signInWithGoogle, signOutUser } from './firebase/config';
import { ensureUserProfile } from './firebase/service';
import { CAMPAIGN_LEVELS } from './game/levels';
import { GamePlayView } from './components/GamePlayView';
import { LevelEditor } from './components/LevelEditor';
import { CommunityHub } from './components/CommunityHub';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { GameScreen, LevelData } from './types/game';

const TITLE_BACKDROP =
  '/src/assets/images/kestrel_title_backdrop_1797494699243.jpg';

export default function App() {
  const [screen, setScreen] = useState<GameScreen>('TITLE');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [activeLevel, setActiveLevel] = useState<LevelData>(CAMPAIGN_LEVELS[0]);
  const [isPlaytest, setIsPlaytest] = useState(false);
  const [editorDraft, setEditorDraft] = useState<LevelData | null>(null);
  const [communityTab, setCommunityTab] = useState<
    'campaign' | 'community' | 'runners'
  >('community');
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void ensureUserProfile(nextUser).catch((err) =>
          console.error('Profile sync error:', err),
        );
      }
    });
    return unsub;
  }, []);

  const handleSignIn = async () => {
    try {
      const signed = await signInWithGoogle();
      await ensureUserProfile(signed);
    } catch (err) {
      console.error('Sign in cancelled or failed:', err);
    }
  };

  // Enter / Space on Title Screen starts Campaign immediately
  useEffect(() => {
    if (screen !== 'TITLE') return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLButtonElement ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        setActiveLevel(CAMPAIGN_LEVELS[0]);
        setIsPlaytest(false);
        setScreen('PLAYING');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen]);

  const activeCampaignIdx = CAMPAIGN_LEVELS.findIndex(
    (l) => l.id === activeLevel.id,
  );
  const hasNextCampaign =
    activeLevel.isCampaign &&
    activeCampaignIdx >= 0 &&
    activeCampaignIdx < CAMPAIGN_LEVELS.length - 1;

  return (
    <ErrorBoundary>
      <div className="w-screen h-screen overflow-hidden bg-[#0e1726]">
        {screen === 'TITLE' && (
          <div className="relative w-full h-full overflow-hidden flex flex-col justify-between p-6 sm:p-12">
            {/* Illustrated Key-Art Backdrop with Safe Fallback */}
            {!imgFailed ? (
              <img
                src={TITLE_BACKDROP}
                alt="Sunlit alpine sky-ruins and floating slate terraces"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#0e1726] via-[#1c2e4a] to-[#364f6b]" />
            )}

            {/* Contrast Scrim protecting left-third negative space */}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0b1322]/90 via-[#0b1322]/55 to-transparent pointer-events-none" />

            {/* Top-Right Compact Account Control */}
            <div className="relative z-10 flex items-center justify-end">
              {authReady && (
                <div>
                  {user ? (
                    <div className="flex items-center gap-3 rounded-lg bg-[#0f172a]/85 border border-slate-700/70 px-3.5 py-2 text-xs">
                      <span className="font-medium text-slate-100">
                        {user.displayName || 'Skyrunner'}
                      </span>
                      <button
                        onClick={() => void signOutUser()}
                        className="flex items-center gap-1 text-slate-400 hover:text-white transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign Out
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => void handleSignIn()}
                      className="flex items-center gap-2 rounded-lg bg-[#0f172a]/85 hover:bg-slate-800 border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors"
                    >
                      <LogIn className="w-3.5 h-3.5 text-amber-400" />
                      Sign In with Google
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Left-Third Title Lockup & Primary Actions */}
            <div className="relative z-10 max-w-lg my-auto">
              {/* Bespoke Inline SVG Title Lockup */}
              <svg
                viewBox="0 0 360 88"
                className="w-72 sm:w-80 h-auto overflow-visible"
                aria-label="Kestrel"
              >
                <defs>
                  <linearGradient id="kestrelGold" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#fde68a" />
                    <stop offset="55%" stopColor="#f59e0b" />
                    <stop offset="100%" stopColor="#ea580c" />
                  </linearGradient>
                </defs>
                {/* Wing emblem */}
                <path
                  d="M6 54 L34 18 L28 42 L48 28 L24 64 L18 48 Z"
                  fill="url(#kestrelGold)"
                />
                <text
                  x="62"
                  y="58"
                  fill="#f8fafc"
                  fontFamily="Outfit, sans-serif"
                  fontWeight="800"
                  fontSize="52"
                  letterSpacing="3"
                >
                  KESTREL
                </text>
              </svg>

              <p className="mt-3 text-sm sm:text-base text-slate-200 leading-relaxed max-w-md">
                Precision sky-ruins platformer with tactical power-ups, an
                interactive level forge, and live community speedrun leaderboards.
              </p>

              <div className="mt-7 flex flex-col sm:flex-row sm:items-center gap-3">
                <button
                  onClick={() => {
                    setActiveLevel(CAMPAIGN_LEVELS[0]);
                    setIsPlaytest(false);
                    setScreen('PLAYING');
                  }}
                  className="flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base shadow-lg transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start Campaign
                </button>

                <button
                  onClick={() => {
                    setCommunityTab('community');
                    setScreen('COMMUNITY');
                  }}
                  className="flex items-center justify-center gap-2 px-5 py-3.5 rounded-lg bg-[#131d31]/90 hover:bg-slate-800 text-slate-100 border border-slate-700 font-semibold text-sm transition-colors whitespace-nowrap"
                >
                  <Compass className="w-4 h-4 text-sky-400" />
                  Community Levels
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  onClick={() => {
                    setEditorDraft(null);
                    setScreen('EDITOR');
                  }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#131d31]/85 hover:bg-slate-800 text-slate-200 border border-slate-700/80 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Hammer className="w-3.5 h-3.5 text-amber-400" />
                  Level Editor
                </button>
                <button
                  onClick={() => {
                    setCommunityTab('campaign');
                    setScreen('COMMUNITY');
                  }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#131d31]/85 hover:bg-slate-800 text-slate-200 border border-slate-700/80 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Trophy className="w-3.5 h-3.5 text-emerald-400" />
                  Leaderboards
                </button>
              </div>
            </div>

            {/* Single Flat Control-Hint Line */}
            <div className="relative z-10 text-xs text-slate-300/85">
              AD / Arrows Move · Space Jump · Shift Dash · Esc Pause
            </div>
          </div>
        )}

        {screen === 'PLAYING' && (
          <GamePlayView
            level={activeLevel}
            user={user}
            isPlaytest={isPlaytest}
            hasNextCampaignLevel={Boolean(hasNextCampaign)}
            onNextCampaignLevel={() => {
              if (hasNextCampaign) {
                setActiveLevel(CAMPAIGN_LEVELS[activeCampaignIdx + 1]);
              }
            }}
            onPlaytestVerified={() => {
              setEditorDraft((prev) =>
                prev ? { ...prev, isVerified: true } : prev,
              );
            }}
            onExit={() => {
              if (isPlaytest) {
                setScreen('EDITOR');
              } else {
                setScreen('TITLE');
              }
            }}
            onSignInRequest={handleSignIn}
          />
        )}

        {screen === 'EDITOR' && (
          <LevelEditor
            initialLevel={editorDraft}
            user={user}
            onTestPlay={(draft) => {
              setEditorDraft(draft);
              setActiveLevel(draft);
              setIsPlaytest(true);
              setScreen('PLAYING');
            }}
            onPublished={() => {
              setCommunityTab('community');
              setScreen('COMMUNITY');
            }}
            onBack={() => setScreen('TITLE')}
            onSignInRequest={handleSignIn}
          />
        )}

        {screen === 'COMMUNITY' && (
          <CommunityHub
            user={user}
            initialTab={communityTab}
            onPlayLevel={(lvl) => {
              setActiveLevel(lvl);
              setIsPlaytest(false);
              setScreen('PLAYING');
            }}
            onEditLevel={(lvl) => {
              setEditorDraft(lvl);
              setScreen('EDITOR');
            }}
            onBack={() => setScreen('TITLE')}
            onSignInRequest={handleSignIn}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}

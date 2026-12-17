import React, { useEffect, useMemo, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  ArrowLeft,
  Heart,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Trophy,
} from 'lucide-react';
import { CAMPAIGN_LEVELS } from '../game/levels';
import {
  deleteCommunityLevel,
  fetchCommunityLevels,
  fetchLevelLeaderboard,
  fetchTopRunners,
  hasUserLikedLevel,
  toggleLevelLike,
} from '../firebase/service';
import { formatTimeMs } from '../utils/format';
import type {
  Difficulty,
  LeaderboardScore,
  LevelData,
  UserProfile,
} from '../types/game';

interface CommunityHubProps {
  user: User | null;
  initialTab?: 'campaign' | 'community' | 'runners';
  onPlayLevel: (level: LevelData) => void;
  onEditLevel: (level: LevelData) => void;
  onBack: () => void;
  onSignInRequest: () => Promise<void>;
}

export const CommunityHub: React.FC<CommunityHubProps> = ({
  user,
  initialTab = 'community',
  onPlayLevel,
  onEditLevel,
  onBack,
  onSignInRequest,
}) => {
  const [tab, setTab] = useState<'campaign' | 'community' | 'runners'>(initialTab);
  const [communityLevels, setCommunityLevels] = useState<LevelData[]>([]);
  const [topRunners, setTopRunners] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [diffFilter, setDiffFilter] = useState<'All' | Difficulty>('All');
  const [sortBy, setSortBy] = useState<'newest' | 'likes' | 'plays'>('newest');

  const [selectedLevel, setSelectedLevel] = useState<LevelData>(
    CAMPAIGN_LEVELS[0],
  );
  const [leaderboard, setLeaderboard] = useState<LeaderboardScore[]>([]);
  const [loadingLb, setLoadingLb] = useState(false);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});

  const loadData = async () => {
    setLoading(true);
    try {
      const [levels, runners] = await Promise.all([
        fetchCommunityLevels(),
        fetchTopRunners(),
      ]);
      setCommunityLevels(levels);
      setTopRunners(runners);
      if (tab === 'community' && levels.length > 0 && selectedLevel.isCampaign) {
        setSelectedLevel(levels[0]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadLb = async () => {
      setLoadingLb(true);
      try {
        const rows = await fetchLevelLeaderboard(
          selectedLevel.id,
          Boolean(selectedLevel.isCampaign),
        );
        if (!cancelled) setLeaderboard(rows);

        if (user && !selectedLevel.isCampaign) {
          const liked = await hasUserLikedLevel(user.uid, selectedLevel.id);
          if (!cancelled) {
            setLikedMap((m) => ({ ...m, [selectedLevel.id]: liked }));
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setLoadingLb(false);
      }
    };
    void loadLb();
    return () => {
      cancelled = true;
    };
  }, [selectedLevel.id, selectedLevel.isCampaign, user]);

  const filteredCommunity = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = communityLevels.filter((lvl) => {
      if (diffFilter !== 'All' && lvl.difficulty !== diffFilter) return false;
      if (
        q &&
        !lvl.title.toLowerCase().includes(q) &&
        !(lvl.authorName ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'likes') return (b.likesCount ?? 0) - (a.likesCount ?? 0);
      if (sortBy === 'plays') return (b.playsCount ?? 0) - (a.playsCount ?? 0);
      return (b.createdAt ?? 0) - (a.createdAt ?? 0);
    });
  }, [communityLevels, search, diffFilter, sortBy]);

  const handleToggleLike = async (lvl: LevelData) => {
    if (!user) {
      await onSignInRequest();
      return;
    }
    const currentlyLiked = Boolean(likedMap[lvl.id]);
    try {
      const nextLiked = await toggleLevelLike(user, lvl.id, currentlyLiked);
      setLikedMap((m) => ({ ...m, [lvl.id]: nextLiked }));
      setCommunityLevels((prev) =>
        prev.map((item) =>
          item.id === lvl.id
            ? {
                ...item,
                likesCount: Math.max(
                  0,
                  (item.likesCount ?? 0) + (nextLiked ? 1 : -1),
                ),
              }
            : item,
        ),
      );
      if (selectedLevel.id === lvl.id) {
        setSelectedLevel((s) => ({
          ...s,
          likesCount: Math.max(0, (s.likesCount ?? 0) + (nextLiked ? 1 : -1)),
        }));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteLevel = async (lvl: LevelData) => {
    if (!user || lvl.authorId !== user.uid) return;
    try {
      await deleteCommunityLevel(lvl.id);
      setCommunityLevels((prev) => prev.filter((item) => item.id !== lvl.id));
      if (selectedLevel.id === lvl.id) {
        setSelectedLevel(CAMPAIGN_LEVELS[0]);
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="flex flex-col w-full h-full bg-[#0e1726] text-slate-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5 bg-[#131d31] border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Title
          </button>
          <h1 className="font-display text-lg font-bold text-white whitespace-nowrap">
            Courses & Leaderboards
          </h1>
        </div>

        {/* Segmented Navigation */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
          <button
            onClick={() => {
              setTab('campaign');
              setSelectedLevel(CAMPAIGN_LEVELS[0]);
            }}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'campaign'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Campaign
          </button>
          <button
            onClick={() => {
              setTab('community');
              if (communityLevels.length > 0) setSelectedLevel(communityLevels[0]);
            }}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'community'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Community Levels
          </button>
          <button
            onClick={() => setTab('runners')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'runners'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Top Runners
          </button>
        </div>

        <button
          onClick={() => void loadData()}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 border border-slate-700 transition-colors whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      {/* Main Content Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Left List Panel */}
        <section className="flex-1 min-w-0 flex flex-col overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-800">
          {tab === 'community' && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 bg-[#101a2c] border-b border-slate-800">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search title or creator..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-900 border border-slate-800">
                  {(['All', 'Easy', 'Medium', 'Hard', 'Expert'] as const).map(
                    (d) => (
                      <button
                        key={d}
                        onClick={() => setDiffFilter(d)}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                          diffFilter === d
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {d}
                      </button>
                    ),
                  )}
                </div>

                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as 'newest' | 'likes' | 'plays')
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none"
                >
                  <option value="newest">Newest</option>
                  <option value="likes">Most Liked</option>
                  <option value="plays">Most Played</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto kestrel-scroll p-6">
            {tab === 'campaign' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {CAMPAIGN_LEVELS.map((lvl, idx) => {
                  const isSelected = selectedLevel.id === lvl.id;
                  return (
                    <div
                      key={lvl.id}
                      onClick={() => setSelectedLevel(lvl)}
                      className={`cursor-pointer rounded-xl p-5 border transition-colors ${
                        isSelected
                          ? 'bg-[#17253e] border-amber-500/70'
                          : 'bg-[#131d31] border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs text-slate-400">
                        Course 0{idx + 1} · {lvl.difficulty} · {lvl.theme}
                      </div>
                      <h3 className="mt-1 font-display text-lg font-bold text-white">
                        {lvl.title}
                      </h3>
                      <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                        {lvl.description}
                      </p>
                      <div className="mt-4 flex items-center justify-between">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlayLevel(lvl);
                          }}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Play Course
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditLevel({
                              ...lvl,
                              id: `draft_${Date.now()}`,
                              title: `${lvl.title} Remix`,
                              isCampaign: false,
                              isPublished: false,
                            });
                          }}
                          className="flex items-center gap-1 text-xs text-slate-400 hover:text-white"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Remix
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'community' && (
              <>
                {loading && communityLevels.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-400">
                    Loading community courses...
                  </div>
                ) : filteredCommunity.length === 0 ? (
                  <div className="py-12 text-center rounded-xl border border-slate-800 bg-[#131d31] p-8">
                    <h3 className="font-display text-base font-bold text-white">
                      No Community Courses Found
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Open the Level Editor to build and publish the first sky-ruins course.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredCommunity.map((lvl) => {
                      const isSelected = selectedLevel.id === lvl.id;
                      const isAuthor = Boolean(user && lvl.authorId === user.uid);
                      return (
                        <div
                          key={lvl.id}
                          onClick={() => setSelectedLevel(lvl)}
                          className={`cursor-pointer rounded-xl p-5 border transition-colors ${
                            isSelected
                              ? 'bg-[#17253e] border-amber-500/70'
                              : 'bg-[#131d31] border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-xs text-slate-400 truncate">
                            by {lvl.authorName ?? 'Runner'} · {lvl.difficulty}
                            {lvl.isVerified ? ' · Verified Clear' : ''}
                          </div>
                          <h3 className="mt-1 font-display text-lg font-bold text-white truncate">
                            {lvl.title}
                          </h3>
                          {lvl.description && (
                            <p className="mt-1 text-xs text-slate-300 line-clamp-2">
                              {lvl.description}
                            </p>
                          )}

                          <div className="mt-3 text-xs text-slate-400 tabular-nums">
                            {lvl.playsCount ?? 0} plays · {lvl.clearsCount ?? 0} clears ·{' '}
                            {lvl.likesCount ?? 0} likes
                          </div>

                          <div className="mt-4 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onPlayLevel(lvl);
                                }}
                                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
                              >
                                <Play className="w-3.5 h-3.5" />
                                Play
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleToggleLike(lvl);
                                }}
                                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                                  likedMap[lvl.id]
                                    ? 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                                    : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                                }`}
                              >
                                <Heart className="w-3.5 h-3.5" />
                                <span className="tabular-nums">{lvl.likesCount ?? 0}</span>
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {isAuthor && (
                                <>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onEditLevel(lvl);
                                    }}
                                    title="Edit your level"
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleDeleteLevel(lvl);
                                    }}
                                    title="Delete your level"
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {tab === 'runners' && (
              <div className="rounded-xl border border-slate-800 bg-[#131d31] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                  <span className="font-display font-bold text-white">
                    Global Speedrunner Standings
                  </span>
                  <span className="text-xs text-slate-400">
                    Ranked by Total Course Clears
                  </span>
                </div>
                {topRunners.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Complete a course while signed in to appear on the global standings.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/80">
                    {topRunners.map((runner, idx) => (
                      <div
                        key={runner.uid}
                        className={`flex items-center justify-between px-5 py-3 text-sm ${
                          user && runner.uid === user.uid
                            ? 'bg-amber-500/10'
                            : ''
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono-num w-7 text-xs font-bold text-slate-400">
                            #{idx + 1}
                          </span>
                          <span className="font-medium text-white truncate">
                            {runner.displayName}
                          </span>
                        </div>
                        <div className="flex items-center gap-6 shrink-0 text-xs font-mono-num">
                          <span className="text-slate-400">
                            {runner.levelsPublished} created
                          </span>
                          <span className="font-bold text-amber-400">
                            {runner.totalClears} clears
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right Side Leaderboard Inspector */}
        <aside className="w-full lg:w-96 shrink-0 bg-[#111a2c] flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs text-amber-400 font-semibold">
              <Trophy className="w-4 h-4" />
              <span>Course Leaderboard</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-white truncate">
              {selectedLevel.title}
            </h2>
            <p className="text-xs text-slate-400">
              {selectedLevel.isCampaign ? 'Official Campaign' : `by ${selectedLevel.authorName ?? 'Runner'}`} ·{' '}
              {selectedLevel.difficulty}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto kestrel-scroll p-4">
            {loadingLb ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Loading times...
              </div>
            ) : leaderboard.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No speedrun records submitted for this course yet.
              </div>
            ) : (
              <div className="space-y-2">
                {leaderboard.map((row, idx) => (
                  <div
                    key={row.userId}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-xs ${
                      user && row.userId === user.uid
                        ? 'bg-amber-500/10 border-amber-500/40'
                        : 'bg-[#152138] border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono-num w-6 font-bold ${
                          idx === 0
                            ? 'text-amber-400'
                            : idx === 1
                              ? 'text-slate-200'
                              : idx === 2
                                ? 'text-amber-600'
                                : 'text-slate-500'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">
                          {row.playerName}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {row.coinsCollected}/{row.totalCoins} coins ·{' '}
                          {row.bestScore.toLocaleString()} pts
                        </div>
                      </div>
                    </div>
                    <div className="font-mono-num font-bold text-sm text-amber-300 shrink-0">
                      {formatTimeMs(row.bestTimeMs)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-4 border-t border-slate-800">
            <button
              onClick={() => onPlayLevel(selectedLevel)}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors"
            >
              <Play className="w-4 h-4" />
              Play {selectedLevel.title}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};

import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Flame,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  PlayerSummary,
} from '../../types/nba';
import { playGameSound } from '../../utils/gamesAudioFx';
import {
  buildHigherLowerShareText,
  evaluateHigherLowerChoice,
  generateHigherLowerRound,
} from '../../utils/gamesExpansionEngine';
import type { GamesStorageState } from '../../utils/gamesStorage';
import { buildMysteryPlayerProfile } from '../../utils/mysteryPlayerEngine';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';

interface HigherLowerGameProps {
  players: PlayerSummary[];
  contractsData: LeagueContractsPayload | null;
  draftData: DraftHistoryPayload | null;
  todayIso: string;
  storageState: GamesStorageState;
  onUpdateStorage: (updater: (prev: GamesStorageState) => GamesStorageState) => void;
}

export function HigherLowerGame({
  players,
  contractsData,
  draftData,
  todayIso,
  storageState,
  onUpdateStorage,
}: HigherLowerGameProps) {
  const [runSeed, setRunSeed] = useState(() => `hl-${Date.now()}`);
  const [roundIndex, setRoundIndex] = useState(0);
  const [streak, setStreak] = useState(0);
  const [prevRightId, setPrevRightId] = useState<string | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [roundResult, setRoundResult] = useState<{
    choice: 'higher' | 'lower';
    correct: boolean;
  } | null>(null);
  const [gameOver, setGameOver] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const profiles = useMemo(() => {
    const allBuilt = players
      .filter((p) => p && p.id && p.name && p.teamAbbr)
      .map((p) => buildMysteryPlayerProfile(p, contractsData, draftData));
    const rotation = allBuilt.filter((prof) => prof.mpg >= 14 && prof.gp >= 3);
    if (rotation.length >= 10) return rotation;
    const active = allBuilt.filter((prof) => prof.mpg >= 8 || prof.ppg >= 4);
    return active.length >= 4 ? active : allBuilt;
  }, [players, contractsData, draftData]);

  const matchup = useMemo(
    () =>
      generateHigherLowerRound({
        profiles,
        roundIndex,
        seedBase: runSeed,
        previousRightId: prevRightId,
        recentIds: new Set(recentIds.slice(-12)),
      }),
    [profiles, roundIndex, runSeed, prevRightId, recentIds]
  );

  const bestStreak = Math.max(streak, storageState.higherLowerStats.bestStreak);

  const handleChoose = (choice: 'higher' | 'lower') => {
    if (!matchup || roundResult || gameOver) return;
    const correct = evaluateHigherLowerChoice(matchup, choice);
    setRoundResult({ choice, correct });

    if (correct) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      playGameSound('hit', storageState.soundEnabled);
      onUpdateStorage((prev) => ({
        ...prev,
        higherLowerStats: {
          ...prev.higherLowerStats,
          bestStreak: Math.max(prev.higherLowerStats.bestStreak, nextStreak),
          totalCorrect: prev.higherLowerStats.totalCorrect + 1,
          lastPlayedDate: todayIso,
        },
      }));
    } else {
      setGameOver(true);
      playGameSound('miss', storageState.soundEnabled);
      onUpdateStorage((prev) => ({
        ...prev,
        higherLowerStats: {
          ...prev.higherLowerStats,
          gamesPlayed: prev.higherLowerStats.gamesPlayed + 1,
          bestStreak: Math.max(prev.higherLowerStats.bestStreak, streak),
          lastPlayedDate: todayIso,
        },
      }));
    }
  };

  const handleAdvanceRound = () => {
    if (!matchup) return;
    setPrevRightId(matchup.rightPlayer.id);
    setRecentIds((prev) => [...prev.slice(-16), matchup.leftPlayer.id, matchup.rightPlayer.id]);
    setRoundIndex((r) => r + 1);
    setRoundResult(null);
  };

  const handleRestart = () => {
    setRunSeed(`hl-${Date.now()}-${Math.floor(Math.random() * 1000)}`);
    setRoundIndex(0);
    setStreak(0);
    setPrevRightId(null);
    setRecentIds([]);
    setRoundResult(null);
    setGameOver(false);
    playGameSound('tap', storageState.soundEnabled);
  };

  const handleCopyShare = async () => {
    const text = buildHigherLowerShareText({
      streak,
      bestStreak,
      dateIso: todayIso,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (!matchup) {
    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-6 text-sm text-slate-400">
        Preparando duelo Mayor o Menor 2026-27...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Strip */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-100 tracking-tight">
              Mayor o Menor (Higher / Lower)
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Encadena aciertos comparando métricas reales 2026-27 entre dos jugadores NBA.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3.5 py-2 rounded-lg bg-[#080E1B] border border-[#1E293B] text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Racha actual</div>
            <div className="font-mono tabular-nums text-lg font-bold text-orange-400 inline-flex items-center gap-1">
              <Flame className="w-4 h-4" />
              <span>{streak}</span>
            </div>
          </div>
          <div className="px-3.5 py-2 rounded-lg bg-[#080E1B] border border-[#1E293B] text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Récord</div>
            <div className="font-mono tabular-nums text-lg font-bold text-amber-300 inline-flex items-center gap-1">
              <Trophy className="w-4 h-4" />
              <span>{bestStreak}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Active Metric Banner */}
      <div className="bg-[#0D1526] border border-[#1E293B] rounded-xl px-4 py-3 text-center">
        <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-400 block">
          Métrica en juego · Ronda #{roundIndex + 1}
        </span>
        <span className="font-display text-base sm:text-lg font-bold text-amber-300">
          {matchup.metric.label}
        </span>
      </div>

      {/* Duel Arena */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left Player (Known) */}
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 flex flex-col items-center text-center space-y-3">
          <PlayerAvatar
            playerId={matchup.leftPlayer.id}
            name={matchup.leftPlayer.name}
            headshotUrl={matchup.leftPlayer.player.headshotUrl}
            size="lg"
          />
          <div>
            <div className="font-display text-lg font-bold text-slate-100">
              {matchup.leftPlayer.name}
            </div>
            <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400 mt-0.5">
              <TeamLogo abbr={matchup.leftPlayer.teamAbbr} size="xs" />
              <span>{matchup.leftPlayer.teamName}</span>
            </div>
          </div>
          <div className="pt-2 border-t border-[#1E293B] w-full">
            <div className="text-[11px] text-slate-400">{matchup.metric.shortLabel}</div>
            <div className="font-mono tabular-nums text-3xl font-extrabold text-sky-300 mt-0.5">
              {matchup.metric.format(matchup.leftValue)}
            </div>
          </div>
        </div>

        {/* Right Player (Guess Higher or Lower) */}
        <div
          className={`bg-[#131C2E] border rounded-xl p-5 flex flex-col items-center text-center space-y-3 transition-colors ${
            roundResult
              ? roundResult.correct
                ? 'border-emerald-400/60 bg-emerald-500/8'
                : 'border-rose-400/60 bg-rose-500/8'
              : 'border-[#1E293B]'
          }`}
        >
          <PlayerAvatar
            playerId={matchup.rightPlayer.id}
            name={matchup.rightPlayer.name}
            headshotUrl={matchup.rightPlayer.player.headshotUrl}
            size="lg"
          />
          <div>
            <div className="font-display text-lg font-bold text-slate-100">
              {matchup.rightPlayer.name}
            </div>
            <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400 mt-0.5">
              <TeamLogo abbr={matchup.rightPlayer.teamAbbr} size="xs" />
              <span>{matchup.rightPlayer.teamName}</span>
            </div>
          </div>

          <div className="pt-2 border-t border-[#1E293B] w-full">
            {!roundResult ? (
              <div className="space-y-2.5">
                <div className="text-xs text-slate-300">
                  ¿Tiene <strong className="text-slate-100">{matchup.metric.shortLabel}</strong>{' '}
                  mayor o menor que {matchup.leftPlayer.name}?
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleChoose('higher')}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/50 text-emerald-200 text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ArrowUp className="w-4 h-4" />
                    <span>Mayor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChoose('lower')}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl bg-rose-500/18 hover:bg-rose-500/28 border border-rose-400/50 text-rose-200 text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ArrowDown className="w-4 h-4" />
                    <span>Menor</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <div className="text-[11px] text-slate-400">{matchup.metric.shortLabel} real</div>
                  <div
                    className={`font-mono tabular-nums text-3xl font-extrabold mt-0.5 ${
                      roundResult.correct ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {matchup.metric.format(matchup.rightValue)}
                  </div>
                </div>

                {roundResult.correct ? (
                  <button
                    type="button"
                    onClick={handleAdvanceRound}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <span>¡Correcto! Siguiente duelo</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyShare()}
                      className="min-h-[40px] px-3.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      {copiedShare ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedShare ? 'Copiado' : 'Compartir racha'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="min-h-[40px] px-4 rounded-xl bg-[#182338] hover:bg-[#1E293B] border border-[#283548] text-slate-100 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                      <span>Jugar de nuevo</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

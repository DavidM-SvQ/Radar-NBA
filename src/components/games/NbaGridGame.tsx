import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Grid3X3,
  HelpCircle,
  Info,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  PlayerSummary,
} from '../../types/nba';
import { normalizeSearchText } from '../../utils/analytics';
import { playGameSound } from '../../utils/gamesAudioFx';
import {
  buildGridConfigSignature,
  GRID_SEASON_OPTIONS,
  normalizeGamesConfig,
  type GamesConfig,
  type GridHistoryIndexPayload,
} from '../../utils/gamesConfig';
import {
  areConsecutiveIsoDates,
  type GamesStorageState,
  type GridCellAnswer,
  type GridDailyRecord,
} from '../../utils/gamesStorage';
import {
  buildGridShareText,
  computeGridRarityScore,
  generateNbaGrid,
  validateGridCellGuess,
  type GridCriterion,
  type GridPlayerProfile,
} from '../../utils/nbaGridEngine';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';

interface NbaGridGameProps {
  players: PlayerSummary[];
  contractsData: LeagueContractsPayload | null;
  draftData: DraftHistoryPayload | null;
  historyIndex?: GridHistoryIndexPayload | null;
  historyLoading?: boolean;
  gamesConfig: GamesConfig;
  todayIso: string;
  storageState: GamesStorageState;
  onUpdateStorage: (updater: (prev: GamesStorageState) => GamesStorageState) => void;
  onInspectPlayer: (playerId: string) => void;
}

const MAX_GRID_LIVES = 9;

function CriterionHeaderCell({ criterion }: { criterion: GridCriterion }) {
  const seasonToneClass =
    criterion.seasonTag === '25-26'
      ? 'text-sky-300'
      : criterion.seasonTag === 'Carrera'
      ? 'text-emerald-300'
      : 'text-amber-400/95';

  const groupLabel =
    criterion.group === 'geo'
      ? 'Zona'
      : criterion.group === 'stat'
      ? criterion.seasonTag || '26-27'
      : criterion.group === 'nationality'
      ? 'País'
      : criterion.group === 'salary'
      ? 'Salario'
      : criterion.group === 'draft'
      ? 'Draft'
      : 'Perfil';

  return (
    <div
      title={criterion.hint}
      className="flex flex-col items-center justify-center text-center p-2 sm:p-3 rounded-xl bg-[#0D1526] border border-[#1E293B] min-h-[76px] sm:min-h-[88px] gap-1"
    >
      {criterion.teamAbbr ? (
        <>
          <TeamLogo abbr={criterion.teamAbbr} size="sm" />
          <span className="text-[11px] sm:text-xs font-bold text-slate-100 leading-tight">
            {criterion.shortLabel}
          </span>
        </>
      ) : (
        <>
          <span
            className={`text-[10px] font-semibold uppercase tracking-wider font-mono ${
              criterion.group === 'stat' ? seasonToneClass : 'text-amber-400/90'
            }`}
          >
            {groupLabel}
          </span>
          <span className="text-xs sm:text-[13px] font-bold text-slate-100 leading-tight">
            {criterion.flag ? `${criterion.flag} ${criterion.shortLabel}` : criterion.shortLabel}
          </span>
        </>
      )}
    </div>
  );
}

export function NbaGridGame({
  players,
  contractsData,
  draftData,
  historyIndex = null,
  historyLoading = false,
  gamesConfig,
  todayIso,
  storageState,
  onUpdateStorage,
  onInspectPlayer,
}: NbaGridGameProps) {
  const [mode, setMode] = useState<'daily' | 'practice'>('daily');
  const [practiceNonce, setPracticeNonce] = useState(1);
  const [practiceCells, setPracticeCells] = useState<Record<string, GridCellAnswer>>({});
  const [practiceGuessesUsed, setPracticeGuessesUsed] = useState(0);
  const [practiceFinished, setPracticeFinished] = useState(false);

  const [activeCell, setActiveCell] = useState<{ r: number; c: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [solutionsCellKey, setSolutionsCellKey] = useState<string | null>(null);

  const modalInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedConfig = useMemo(() => normalizeGamesConfig(gamesConfig), [gamesConfig]);
  const configSig = useMemo(
    () => buildGridConfigSignature(normalizedConfig),
    [normalizedConfig]
  );

  const activeSeasonsLabel = useMemo(
    () =>
      normalizedConfig.gridSeasons
        .map((s) => GRID_SEASON_OPTIONS.find((opt) => opt.id === s)?.shortTag ?? s)
        .join(' · '),
    [normalizedConfig.gridSeasons]
  );

  const seedKey =
    mode === 'daily'
      ? `daily:${todayIso}:${configSig}:${
          contractsData && normalizedConfig.gridCategories.salary ? 'c1' : 'c0'
        }:${draftData && normalizedConfig.gridCategories.draft ? 'd1' : 'd0'}:${
          historyIndex ? 'h1' : 'h0'
        }`
      : `practice:${todayIso}:${configSig}:${practiceNonce}`;

  const { grid, profilesById } = useMemo(
    () =>
      generateNbaGrid({
        allPlayers: players,
        contractsData,
        draftData,
        historyIndex,
        gamesConfig: normalizedConfig,
        seedKey,
        dateIso: mode === 'daily' ? todayIso : null,
        isPractice: mode === 'practice',
      }),
    [players, contractsData, draftData, historyIndex, normalizedConfig, seedKey, mode, todayIso]
  );

  // Sync focus when cell picker opens
  useEffect(() => {
    if (activeCell) {
      setSearchQuery('');
      setHighlightedIdx(0);
      setTimeout(() => modalInputRef.current?.focus(), 40);
    }
  }, [activeCell]);

  const dailyRecord = storageState.gridDailyByDate[todayIso];
  const isDailySameSeed = dailyRecord && dailyRecord.seedKey === seedKey;

  const cells = mode === 'daily' ? (isDailySameSeed ? dailyRecord.cells : {}) : practiceCells;
  const guessesUsed =
    mode === 'daily' ? (isDailySameSeed ? dailyRecord.guessesUsed : 0) : practiceGuessesUsed;
  const solvedCount = Object.keys(cells).length;
  const livesLeft = Math.max(0, MAX_GRID_LIVES - guessesUsed);
  const isFinished =
    mode === 'daily'
      ? Boolean(isDailySameSeed && dailyRecord.status === 'finished') ||
        solvedCount >= 9 ||
        livesLeft <= 0
      : practiceFinished || solvedCount >= 9 || livesLeft <= 0;

  const rarityScore = useMemo(() => computeGridRarityScore(cells), [cells]);

  const usedPlayerIds = useMemo(
    () => new Set(Object.values(cells).map((c) => c.playerId)),
    [cells]
  );

  const allSearchableProfiles = useMemo(
    () => Array.from(profilesById.values()),
    [profilesById]
  );

  const searchResults = useMemo(() => {
    const q = normalizeSearchText(searchQuery.trim());
    if (q.length < 1) return [];
    return allSearchableProfiles
      .filter((p) => !usedPlayerIds.has(p.id) && normalizeSearchText(p.name).includes(q))
      .sort((a, b) => b.effectivePpg - a.effectivePpg)
      .slice(0, 10);
  }, [allSearchableProfiles, searchQuery, usedPlayerIds]);

  const commitCellResult = (
    nextCells: Record<string, GridCellAnswer>,
    nextGuessesUsed: number,
    forceFinish = false
  ) => {
    const nextSolved = Object.keys(nextCells).length;
    const nowFinished = forceFinish || nextSolved >= 9 || nextGuessesUsed >= MAX_GRID_LIVES;

    if (mode === 'practice') {
      setPracticeCells(nextCells);
      setPracticeGuessesUsed(nextGuessesUsed);
      if (nowFinished) setPracticeFinished(true);
      return;
    }

    onUpdateStorage((prev) => {
      const prevRec = prev.gridDailyByDate[todayIso];
      const wasAlreadyFinished =
        prevRec && prevRec.seedKey === seedKey && prevRec.status === 'finished';

      const nextRec: GridDailyRecord = {
        dateIso: todayIso,
        seedKey,
        cells: nextCells,
        guessesUsed: nextGuessesUsed,
        status: nowFinished ? 'finished' : 'in_progress',
        updatedAt: Date.now(),
      };

      let nextStats = { ...prev.gridStats };
      if (nowFinished && !wasAlreadyFinished) {
        const finalRarity = computeGridRarityScore(nextCells);
        const passed = nextSolved >= 5;
        const consecutive = areConsecutiveIsoDates(nextStats.lastCompletedDate, todayIso);
        const nextStreak = passed
          ? consecutive
            ? nextStats.currentStreak + 1
            : 1
          : 0;

        nextStats = {
          played: nextStats.played + 1,
          perfectGrids: nextStats.perfectGrids + (nextSolved === 9 ? 1 : 0),
          totalCellsSolved: nextStats.totalCellsSolved + nextSolved,
          currentStreak: nextStreak,
          maxStreak: Math.max(nextStats.maxStreak, nextStreak),
          bestRarityScore:
            nextSolved === 9
              ? nextStats.bestRarityScore === null
                ? finalRarity
                : Math.min(nextStats.bestRarityScore, finalRarity)
              : nextStats.bestRarityScore,
          lastCompletedDate: todayIso,
        };
      }

      return {
        ...prev,
        gridDailyByDate: {
          ...prev.gridDailyByDate,
          [todayIso]: nextRec,
        },
        gridStats: nextStats,
      };
    });
  };

  const handleSelectCandidate = (profile: GridPlayerProfile) => {
    if (!grid || !activeCell || isFinished) return;

    const cellKey = `${activeCell.r}-${activeCell.c}`;
    if (cells[cellKey]) return;

    const validation = validateGridCellGuess({
      grid,
      rowIdx: activeCell.r,
      colIdx: activeCell.c,
      playerProfile: profile,
      alreadyUsedPlayerIds: usedPlayerIds,
    });

    const nextGuessesUsed = guessesUsed + 1;

    if (validation.valid) {
      const nextCells: Record<string, GridCellAnswer> = {
        ...cells,
        [cellKey]: {
          playerId: profile.id,
          playerName: profile.name,
          teamAbbr: profile.teamAbbr,
          rarityPct: validation.rarityPct ?? 25,
        },
      };
      setFeedbackError(null);
      setActiveCell(null);
      playGameSound(
        Object.keys(nextCells).length === 9 ? 'victory' : 'hit',
        storageState.soundEnabled
      );
      commitCellResult(nextCells, nextGuessesUsed);
    } else {
      setFeedbackError(validation.reason || 'Este jugador no cumple ambos criterios.');
      setActiveCell(null);
      playGameSound('miss', storageState.soundEnabled);
      commitCellResult(cells, nextGuessesUsed);
    }
  };

  const handleNewPracticeGrid = () => {
    setPracticeNonce((n) => n + 1);
    setPracticeCells({});
    setPracticeGuessesUsed(0);
    setPracticeFinished(false);
    setFeedbackError(null);
    setSolutionsCellKey(null);
    playGameSound('tap', storageState.soundEnabled);
  };

  const handleGiveUp = () => {
    if (isFinished) return;
    playGameSound('miss', storageState.soundEnabled);
    commitCellResult(cells, MAX_GRID_LIVES, true);
  };

  const handleCopyShare = async () => {
    const text = buildGridShareText({
      dateIso: mode === 'daily' ? todayIso : null,
      isPractice: mode === 'practice',
      cells,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (!grid) {
    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-6 text-sm text-slate-400">
        Preparando criterios cruzados de la Rejilla NBA 3×3...
      </div>
    );
  }

  const activeSolutionsList = solutionsCellKey
    ? (grid.candidatesByCell[solutionsCellKey] || [])
        .map((pid) => profilesById.get(pid))
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
    : [];

  return (
    <div className="space-y-5">
      {/* Header Control Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-100 tracking-tight">
              Rejilla NBA 3×3
            </h2>
            <span className="text-xs font-mono text-amber-300">
              · {mode === 'daily' ? `Tablero Diario (${todayIso})` : 'Tablero de Práctica'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Coloca 9 jugadores distintos 2026-27 que cumplan a la vez el criterio de su fila y columna.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-[#080E1B] border border-[#1E293B]">
            <button
              type="button"
              onClick={() => {
                setMode('daily');
                setFeedbackError(null);
                setSolutionsCellKey(null);
              }}
              className={`min-h-[36px] px-3 text-xs font-semibold rounded-md transition-colors ${
                mode === 'daily'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Rejilla Diaria
            </button>
            {gamesConfig.practiceModeEnabled && (
              <button
                type="button"
                onClick={() => {
                  setMode('practice');
                  setFeedbackError(null);
                  setSolutionsCellKey(null);
                }}
                className={`min-h-[36px] px-3 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'practice'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Práctica ilimitada
              </button>
            )}
          </div>

          {mode === 'practice' && (
            <button
              type="button"
              onClick={handleNewPracticeGrid}
              className="min-h-[36px] px-3 text-xs font-semibold rounded-lg bg-[#182338] hover:bg-[#1E293B] border border-[#283548] text-slate-100 inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-orange-400" />
              <span>Nuevo tablero</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className="min-h-[36px] px-2.5 text-xs font-medium rounded-lg bg-[#080E1B] border border-[#1E293B] text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
            <span>Reglas</span>
          </button>
        </div>
      </div>

      {showHelp && (
        <div className="bg-[#0E1627] border border-[#1E293B] rounded-xl p-4 text-xs text-slate-300 space-y-1.5 leading-relaxed">
          <p className="font-semibold text-slate-100">Reglas de la Rejilla NBA 3×3</p>
          <p>
            • Dispones de <span className="font-mono font-semibold text-amber-300">9 intentos</span>{' '}
            para rellenar las 9 casillas. No puedes repetir el mismo jugador en dos casillas.
          </p>
          <p>
            • <span className="font-semibold text-slate-100">¿Qué es la Rareza (%)?</span> Mide lo
            poco habitual que es el jugador elegido entre todos los candidatos válidos de esa casilla
            (estilo <em>Immaculate Grid</em>). Una estrella muy obvia da un % alto (~50–70%) y un
            jugador de rotación menos evidente da un % bajo (~1–15%).{' '}
            <span className="font-semibold text-emerald-300">Cuanto menor sea el %, mejor.</span>
          </p>
          <p>
            • Cada casilla estadística indica en su cabecera el ámbito exacto (
            <span className="font-mono text-amber-300">{activeSeasonsLabel}</span>). Esta rejilla
            garantiza al menos{' '}
            <span className="font-mono text-sky-300">
              {grid.effectiveMinCandidates}{' '}
              {grid.effectiveMinCandidates === 1 ? 'opción válida' : 'opciones válidas'}
            </span>{' '}
            por casilla y 9 jugadores distintos posibles.
          </p>
          <p>
            • Al terminar (o rendirte) puedes pulsar cualquier casilla para explorar todas las
            respuestas posibles y abrir la ficha de cada jugador.
          </p>
        </div>
      )}

      {/* Scoreboard Strip */}
      <div className="grid grid-cols-3 bg-[#131C2E] border border-[#1E293B] rounded-xl divide-x divide-[#1E293B]">
        <div className="p-3 sm:p-4 text-center">
          <div className="text-[11px] text-slate-400">Casillas resueltas</div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-emerald-400 mt-0.5">
            {solvedCount}/9
          </div>
        </div>
        <div className="p-3 sm:p-4 text-center">
          <div className="text-[11px] text-slate-400">Intentos restantes</div>
          <div
            className={`font-mono tabular-nums text-xl sm:text-2xl font-bold mt-0.5 ${
              livesLeft <= 2 ? 'text-rose-400' : 'text-amber-300'
            }`}
          >
            {livesLeft}
          </div>
        </div>
        <div className="p-3 sm:p-4 text-center relative group" tabIndex={0}>
          <div className="text-[11px] text-slate-400 inline-flex items-center justify-center gap-1">
            <span>Rareza total</span>
            <Info className="w-3 h-3 text-sky-400/80" />
          </div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-sky-300 mt-0.5">
            {rarityScore}
          </div>
          <div
            role="tooltip"
            className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 absolute right-2 sm:right-4 top-full mt-2 z-30 w-64 rounded-lg bg-[#080E1B] border border-[#283548] p-2.5 text-left text-[11px] leading-relaxed text-slate-200 shadow-xl"
          >
            <div className="font-semibold text-sky-300 mb-0.5">Índice de Rareza (menor = mejor)</div>
            Suma el % de rareza de tus casillas acertadas (cada casilla vacía suma 100). Elegir
            jugadores válidos menos obvios reduce tu puntuación total.
          </div>
        </div>
      </div>

      {/* Feedback Banner on Miss */}
      {feedbackError && (
        <div className="px-4 py-3 rounded-xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{feedbackError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackError(null)}
            className="text-rose-300 hover:text-white shrink-0"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3x3 Board */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-3 sm:p-5">
        <div className="max-w-2xl mx-auto">
          <div className="grid grid-cols-4 gap-2 sm:gap-3">
            {/* Top-left corner badge */}
            <div
              title={`Temporadas activas: ${activeSeasonsLabel} · Mínimo ≥${grid.effectiveMinCandidates} opciones por casilla`}
              className="flex flex-col items-center justify-center rounded-xl bg-[#080E1B] border border-[#1E293B] p-2 text-center"
            >
              <Grid3X3 className="w-5 h-5 text-orange-400 mb-1" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-300 leading-tight">
                {normalizedConfig.gridSeasons.length === 1 ? activeSeasonsLabel : 'Multi-temp.'}
              </span>
              {historyLoading ? (
                <span className="text-[9px] font-mono text-sky-400 mt-0.5">Cargando…</span>
              ) : (
                <span className="text-[9px] font-mono tabular-nums text-slate-500 mt-0.5">
                  ≥{grid.effectiveMinCandidates} opc.
                </span>
              )}
            </div>

            {/* 3 Column Criteria Headers */}
            {grid.cols.map((col) => (
              <CriterionHeaderCell key={col.id} criterion={col} />
            ))}

            {/* 3 Rows x (1 Row Header + 3 Interactive Cells) */}
            {grid.rows.map((row, rIdx) => (
              <div key={row.id} className="contents">
                <CriterionHeaderCell criterion={row} />
                {grid.cols.map((col, cIdx) => {
                  const key = `${rIdx}-${cIdx}`;
                  const answer = cells[key];
                  const cellCandidates = grid.candidatesByCell[key] || [];
                  const candCount = cellCandidates.length;
                  const availableCandCount = cellCandidates.filter(
                    (pid) => !usedPlayerIds.has(pid)
                  ).length;
                  const answerRank = answer
                    ? Math.max(1, cellCandidates.indexOf(answer.playerId) + 1)
                    : null;
                  const isInspectingSolutions = solutionsCellKey === key;

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        if (isFinished) {
                          setSolutionsCellKey((prev) => (prev === key ? null : key));
                          return;
                        }
                        if (!answer) {
                          setActiveCell({ r: rIdx, c: cIdx });
                          playGameSound('tap', storageState.soundEnabled);
                        }
                      }}
                      className={`group relative min-h-[96px] sm:min-h-[116px] p-2 rounded-xl border flex flex-col items-center justify-center text-center transition-all duration-150 ${
                        answer
                          ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-100'
                          : isFinished
                          ? 'bg-[#080E1B] border-[#283548] hover:border-sky-400/50 text-slate-400'
                          : 'bg-[#080E1B] border-[#1E293B] hover:border-orange-500/60 hover:bg-[#0D1628] text-slate-300 cursor-pointer active:scale-[0.98]'
                      } ${isInspectingSolutions ? 'ring-2 ring-sky-400' : ''}`}
                      aria-label={
                        answer
                          ? `${answer.playerName} (${answer.teamAbbr}), Rareza ${answer.rarityPct}%, ${candCount} alternativas en ${row.label} y ${col.label}`
                          : `Casilla ${row.label} y ${col.label}, ${availableCandCount} alternativas`
                      }
                    >
                      {answer ? (
                        <>
                          <PlayerAvatar
                            playerId={answer.playerId}
                            name={answer.playerName}
                            headshotUrl={profilesById.get(answer.playerId)?.player.headshotUrl}
                            size="sm"
                          />
                          <span className="mt-1 text-[11px] sm:text-xs font-bold text-slate-100 leading-tight line-clamp-2">
                            {answer.playerName}
                          </span>
                          <span className="mt-0.5 font-mono tabular-nums text-[10px] text-emerald-300 inline-flex items-center gap-1">
                            <span>✓ {answer.teamAbbr}</span>
                            <span className="text-emerald-400/50">·</span>
                            <span className="underline decoration-dotted decoration-emerald-400/60 underline-offset-2">
                              Rareza {answer.rarityPct}%
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-[9px] text-emerald-300/75">
                            {candCount} {candCount === 1 ? 'alternativa' : 'alternativas'}
                          </span>
                          {/* Rarity Explanation Tooltip on Hover / Keyboard Focus */}
                          <div
                            role="tooltip"
                            className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-30 w-56 rounded-lg bg-[#080E1B] border border-[#283548] p-2.5 text-left text-[11px] leading-snug text-slate-200 shadow-xl"
                          >
                            <div className="font-semibold text-emerald-300 font-mono tabular-nums mb-0.5">
                              Rareza {answer.rarityPct}%{' '}
                              {answerRank ? `(#${answerRank} de ${candCount})` : ''}
                            </div>
                            <p className="text-slate-300">
                              Indica lo habitual que es este acierto entre las {candCount}{' '}
                              alternativas válidas de esta casilla.{' '}
                              <span className="text-slate-100 font-semibold">
                                Menor % = elección más rara y mejor puntuación.
                              </span>
                            </p>
                          </div>
                        </>
                      ) : isFinished ? (
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-sky-300 block">
                            Ver respuestas
                          </span>
                          <span className="font-mono tabular-nums text-[10px] text-slate-400 block">
                            {candCount} {candCount === 1 ? 'alternativa' : 'alternativas'}
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <span className="text-xs font-medium text-slate-400 group-hover:text-slate-200 block transition-colors">
                            + Elegir
                          </span>
                          <span className="font-mono tabular-nums text-[10px] text-slate-500 group-hover:text-amber-300/90 block transition-colors">
                            {availableCandCount !== candCount
                              ? `${availableCandCount}/${candCount} alt.`
                              : `${candCount} ${candCount === 1 ? 'alternativa' : 'alternativas'}`}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Bottom Actions */}
          <div className="mt-4 pt-3.5 border-t border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
            {!isFinished ? (
              <>
                <span className="text-xs text-slate-400">
                  Pulsa una casilla vacía para buscar un jugador que cumpla ambos criterios.
                </span>
                <button
                  type="button"
                  onClick={handleGiveUp}
                  className="min-h-[36px] px-3 text-xs font-medium rounded-lg bg-[#080E1B] hover:bg-rose-500/15 border border-[#1E293B] hover:border-rose-500/40 text-slate-300 hover:text-rose-300 transition-colors"
                >
                  Finalizar y ver soluciones
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  {solvedCount === 9 ? (
                    <>
                      <Trophy className="w-4 h-4 text-amber-400" />
                      <span>¡Rejilla perfecta 9/9! Pulsa cualquier casilla para ver alternativas.</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-sky-400" />
                      <span>
                        Completaste {solvedCount}/9. Pulsa cualquier casilla del tablero para ver todas las soluciones válidas.
                      </span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyShare()}
                    className="min-h-[38px] px-3.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    {copiedShare ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedShare ? 'Copiado' : 'Compartir 3×3'}</span>
                  </button>
                  {gamesConfig.practiceModeEnabled && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('practice');
                        handleNewPracticeGrid();
                      }}
                      className="min-h-[38px] px-3 rounded-lg bg-[#182338] hover:bg-[#1E293B] border border-[#283548] text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                      <span>Otra Rejilla</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Post-Game Solutions Drawer */}
      {isFinished && solutionsCellKey && (
        <div className="bg-[#131C2E] border border-sky-500/35 rounded-xl p-4 sm:p-5 space-y-3">
          {(() => {
            const [rStr, cStr] = solutionsCellKey.split('-');
            const rowC = grid.rows[Number(rStr)];
            const colC = grid.cols[Number(cStr)];
            return (
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1E293B]">
                <div>
                  <h3 className="text-sm font-bold text-slate-100">
                    Soluciones válidas: {rowC.label} × {colC.label}
                  </h3>
                  <p className="text-xs text-slate-400 font-mono tabular-nums">
                    {activeSolutionsList.length} jugadores cumplen ambos criterios ({activeSeasonsLabel})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSolutionsCellKey(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#182338]"
                  aria-label="Cerrar soluciones"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
            {activeSolutionsList.slice(0, 24).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onInspectPlayer(p.id)}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#080E1B] border border-[#1E293B] hover:border-sky-400/40 text-left transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <PlayerAvatar
                    playerId={p.id}
                    name={p.name}
                    headshotUrl={p.player.headshotUrl}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">{p.name}</div>
                    <div className="text-[10px] font-mono tabular-nums text-slate-400">
                      {p.gp > 0
                        ? `${p.teamAbbr} · ${p.ppg.toFixed(1)}P · ${p.rpg.toFixed(1)}R · ${p.apg.toFixed(1)}A`
                        : p.prev2526
                        ? `${p.teamAbbr} (25-26) · ${p.prev2526.ppg.toFixed(1)}P · ${p.prev2526.fg3mPg.toFixed(1)} 3PM`
                        : p.career
                        ? `${p.teamAbbr} (Carr.) · ${p.career.ppg.toFixed(1)}P · ${p.career.rpg.toFixed(1)}R`
                        : p.teamAbbr}
                    </div>
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Contextual Cell Search Modal */}
      {activeCell && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]">
          <div
            className="w-full max-w-md bg-[#0F172A] border border-[#283548] rounded-2xl shadow-2xl overflow-hidden mt-12 sm:mt-0"
            role="dialog"
            aria-modal="true"
            aria-label="Seleccionar jugador para la casilla"
          >
            <div className="px-4 py-3.5 border-b border-[#1E293B] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-orange-400">
                  Cruce seleccionado
                </div>
                <div className="text-sm font-bold text-slate-100 truncate">
                  {grid.rows[activeCell.r].label} × {grid.cols[activeCell.c].label}
                </div>
                {(() => {
                  const modalCandidates =
                    grid.candidatesByCell[`${activeCell.r}-${activeCell.c}`] || [];
                  const modalAvail = modalCandidates.filter((pid) => !usedPlayerIds.has(pid)).length;
                  return (
                    <div className="font-mono tabular-nums text-[11px] text-slate-400 mt-0.5">
                      {modalAvail}{' '}
                      {modalAvail === 1 ? 'alternativa disponible' : 'alternativas disponibles'}
                      {modalAvail !== modalCandidates.length
                        ? ` (${modalCandidates.length} totales)`
                        : ''}
                    </div>
                  );
                })()}
              </div>
              <button
                type="button"
                onClick={() => setActiveCell(null)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#182338]"
                aria-label="Cerrar selector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-orange-400 absolute left-3 pointer-events-none" />
                <input
                  ref={modalInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setHighlightedIdx(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setHighlightedIdx((i) => Math.min(Math.max(0, searchResults.length - 1), i + 1));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setHighlightedIdx((i) => Math.max(0, i - 1));
                    } else if (e.key === 'Enter' && searchResults[highlightedIdx]) {
                      e.preventDefault();
                      handleSelectCandidate(searchResults[highlightedIdx]);
                    } else if (e.key === 'Escape') {
                      setActiveCell(null);
                    }
                  }}
                  placeholder={
                    normalizedConfig.gridSeasons.length > 1 ||
                    !normalizedConfig.gridSeasons.includes('2026-27')
                      ? 'Busca cualquier jugador NBA (26-27, 25-26 o carrera)...'
                      : 'Busca cualquier jugador NBA 2026-27...'
                  }
                  autoComplete="off"
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-[#080E1B] border border-[#283548] focus:border-orange-500 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75"
                />
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-[#1E293B] rounded-lg border border-[#1E293B] bg-[#080E1B]">
                {searchQuery.trim().length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    Empieza a escribir un nombre para filtrar jugadores NBA ({activeSeasonsLabel}).
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    No se encontraron jugadores disponibles con «{searchQuery}».
                  </div>
                ) : (
                  searchResults.map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectCandidate(p)}
                      onMouseEnter={() => setHighlightedIdx(idx)}
                      className={`w-full min-h-[46px] px-3 py-2 flex items-center justify-between gap-2.5 text-left transition-colors ${
                        idx === highlightedIdx ? 'bg-[#182338]' : 'hover:bg-[#131C2E]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlayerAvatar
                          playerId={p.id}
                          name={p.name}
                          headshotUrl={p.player.headshotUrl}
                          size="xs"
                        />
                        <span className="text-sm font-semibold text-slate-100 truncate">
                          {p.name}
                        </span>
                      </div>
                      <span className="text-xs font-mono text-slate-400 shrink-0">
                        {p.positionRaw || 'NBA'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

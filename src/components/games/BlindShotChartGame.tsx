import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  ExternalLink,
  Lock,
  RotateCcw,
  Search,
  Trophy,
} from 'lucide-react';
import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  NbaPlayerDossierAdvancedResponse,
  NbaShotZonesEntry,
  PlayerSummary,
  ShotZoneMetric,
  TeamSummary,
} from '../../types/nba';
import { normalizeSearchText } from '../../utils/analytics';
import { playGameSound } from '../../utils/gamesAudioFx';
import {
  computePlayerSeason27Averages,
  filterPlayersByGamesConfig,
  type GamesConfig,
} from '../../utils/gamesConfig';
import {
  buildBlindShotShareText,
  pickBlindShotTarget,
} from '../../utils/gamesExpansionEngine';
import {
  areConsecutiveIsoDates,
  type BlindShotDailyRecord,
  type GamesStorageState,
} from '../../utils/gamesStorage';
import { buildInstantPlayerAdvancedDossier } from '../../utils/inspectorKpis/kpiBenchmarksAndDossier';
import { buildMysteryPlayerProfile } from '../../utils/mysteryPlayerEngine';
import { PlayerAvatar } from '../NbaVisuals';

interface BlindShotChartGameProps {
  players: PlayerSummary[];
  teams: TeamSummary[];
  contractsData: LeagueContractsPayload | null;
  draftData: DraftHistoryPayload | null;
  gamesConfig: GamesConfig;
  todayIso: string;
  storageState: GamesStorageState;
  onUpdateStorage: (updater: (prev: GamesStorageState) => GamesStorageState) => void;
  onInspectPlayer: (playerId: string) => void;
}

const MAX_BLIND_ATTEMPTS = 5;

const NBA_ZONE_LEAGUE_FG_BASELINE: Record<string, number> = {
  restrictedArea: 65.5,
  paintNonRa: 43.5,
  midRange: 42.0,
  leftCorner3: 39.0,
  rightCorner3: 39.0,
  aboveBreak3: 35.8,
};

function zoneHeatColor(zone: ShotZoneMetric | undefined, zoneKey: string): {
  fill: string;
  stroke: string;
  text: string;
} {
  if (!zone || zone.fga <= 0) {
    return {
      fill: 'rgba(15, 23, 42, 0.72)',
      stroke: 'rgba(51, 65, 85, 0.7)',
      text: '#94A3B8',
    };
  }
  const baseline = NBA_ZONE_LEAGUE_FG_BASELINE[zoneKey] ?? 45;
  const diff = zone.fgPct - baseline;
  if (diff >= 3.5) {
    return {
      fill: 'rgba(16, 185, 129, 0.34)',
      stroke: 'rgba(52, 211, 153, 0.85)',
      text: '#6EE7B7',
    };
  }
  if (diff >= 0.8) {
    return {
      fill: 'rgba(56, 189, 248, 0.24)',
      stroke: 'rgba(56, 189, 248, 0.72)',
      text: '#7DD3FC',
    };
  }
  if (diff <= -3.5) {
    return {
      fill: 'rgba(244, 63, 94, 0.28)',
      stroke: 'rgba(251, 113, 133, 0.82)',
      text: '#FDA4AF',
    };
  }
  return {
    fill: 'rgba(245, 158, 11, 0.22)',
    stroke: 'rgba(251, 191, 36, 0.7)',
    text: '#FDE68A',
  };
}

function BlindSixZoneCourtSvg({ zones }: { zones: NbaShotZonesEntry }) {
  const cells: Array<{
    key: string;
    label: string;
    metric?: ShotZoneMetric;
    x: number;
    y: number;
    w: number;
    h: number;
  }> = [
    { key: 'leftCorner3', label: 'Esq. Izq. 3P', metric: zones.leftCorner3, x: 14, y: 18, w: 94, h: 98 },
    { key: 'restrictedArea', label: 'Aro / Zona Rest.', metric: zones.restrictedArea, x: 120, y: 18, w: 120, h: 68 },
    { key: 'paintNonRa', label: 'Pintura No-RA', metric: zones.paintNonRa, x: 120, y: 94, w: 120, h: 64 },
    { key: 'rightCorner3', label: 'Esq. Der. 3P', metric: zones.rightCorner3, x: 252, y: 18, w: 94, h: 98 },
    { key: 'midRange', label: 'Media Distancia', metric: zones.midRange, x: 48, y: 168, w: 264, h: 52 },
    { key: 'aboveBreak3', label: 'Triple Frontal (Above Break)', metric: zones.aboveBreak3, x: 24, y: 230, w: 312, h: 54 },
  ];

  const totalZoneFga = cells.reduce((sum, c) => sum + Math.max(0, c.metric?.fga ?? 0), 0);

  return (
    <div className="space-y-2.5">
      <svg
        viewBox="0 0 360 296"
        className="w-full max-w-[440px] mx-auto rounded-xl bg-[#080E1B] border border-[#1E293B]"
        role="img"
        aria-label="Mapa de tiro anónimo de 6 zonas"
      >
        {/* Subtle half-court line accents */}
        <rect x="8" y="8" width="344" height="280" rx="10" fill="none" stroke="#1E293B" strokeWidth="1.5" />
        <circle cx="180" cy="36" r="7" fill="none" stroke="#FB923C" strokeWidth="1.5" opacity="0.6" />

        {cells.map((c) => {
          const tone = zoneHeatColor(c.metric, c.key);
          const fg = c.metric && c.metric.fga > 0 ? `${c.metric.fgPct.toFixed(1)}%` : '—';
          const freqPct =
            c.metric && c.metric.fga > 0 && totalZoneFga > 0
              ? (c.metric.fga / totalZoneFga) * 100
              : 0;
          const freq = c.metric && c.metric.fga > 0 ? `${freqPct.toFixed(0)}% vol` : '0%';
          return (
            <g key={c.key}>
              <rect
                x={c.x}
                y={c.y}
                width={c.w}
                height={c.h}
                rx="8"
                fill={tone.fill}
                stroke={tone.stroke}
                strokeWidth="1.2"
              />
              <text
                x={c.x + c.w / 2}
                y={c.y + c.h / 2 - 9}
                textAnchor="middle"
                fill="#CBD5E1"
                fontSize="9.5"
                fontWeight="600"
                fontFamily="system-ui, sans-serif"
              >
                {c.label}
              </text>
              <text
                x={c.x + c.w / 2}
                y={c.y + c.h / 2 + 7}
                textAnchor="middle"
                fill={tone.text}
                fontSize="14"
                fontWeight="800"
                fontFamily="ui-monospace, monospace"
              >
                {fg}
              </text>
              <text
                x={c.x + c.w / 2}
                y={c.y + c.h / 2 + 20}
                textAnchor="middle"
                fill="#94A3B8"
                fontSize="9"
                fontFamily="ui-monospace, monospace"
              >
                {freq}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="flex items-center justify-center gap-4 text-[10px] font-mono text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400/50 border border-emerald-400" />
          Élite (+3.5% vs NBA)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-400/40 border border-amber-400" />
          Media liga
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-rose-400/45 border border-rose-400" />
          Frío (-3.5%)
        </span>
      </div>
    </div>
  );
}

export function BlindShotChartGame({
  players,
  teams,
  contractsData,
  draftData,
  gamesConfig,
  todayIso,
  storageState,
  onUpdateStorage,
  onInspectPlayer,
}: BlindShotChartGameProps) {
  const [mode, setMode] = useState<'daily' | 'practice'>('daily');
  const [practiceTargetId, setPracticeTargetId] = useState<string | null>(null);
  const [practiceGuesses, setPracticeGuesses] = useState<string[]>([]);
  const [practicePlayedIds, setPracticePlayedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [shotZones, setShotZones] = useState<NbaShotZonesEntry | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const pool = useMemo(() => filterPlayersByGamesConfig(players, gamesConfig), [players, gamesConfig]);

  const dailyTarget = useMemo(
    () => pickBlindShotTarget({ pool, dateIso: todayIso, isPractice: false }),
    [pool, todayIso]
  );

  useEffect(() => {
    if (mode === 'practice' && !practiceTargetId && pool.length > 0) {
      const picked = pickBlindShotTarget({
        pool,
        dateIso: todayIso,
        isPractice: true,
        excludeIds: new Set(practicePlayedIds),
      });
      if (picked) setPracticeTargetId(picked.id);
    }
  }, [mode, practiceTargetId, pool, todayIso, practicePlayedIds]);

  const targetPlayer = useMemo(() => {
    if (mode === 'daily') return dailyTarget;
    return pool.find((p) => p.id === practiceTargetId) || pool[0] || null;
  }, [mode, dailyTarget, pool, practiceTargetId]);

  const targetProfile = useMemo(
    () => (targetPlayer ? buildMysteryPlayerProfile(targetPlayer, contractsData, draftData) : null),
    [targetPlayer, contractsData, draftData]
  );

  // Instant offline shot zones + live official hydration
  useEffect(() => {
    if (!targetPlayer) {
      setShotZones(null);
      return;
    }
    let cancelled = false;
    const instant = buildInstantPlayerAdvancedDossier(targetPlayer, players, teams);
    setShotZones(instant?.shotZones || null);

    void fetch(`/api/nba/advanced/player/${encodeURIComponent(targetPlayer.id)}?season=2027`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NbaPlayerDossierAdvancedResponse | null) => {
        if (!cancelled && data?.shotZones) setShotZones(data.shotZones);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [targetPlayer, players, teams]);

  const dailyRec = storageState.blindShotDailyByDate[todayIso];
  const isSameDaily = Boolean(
    dailyRec && targetPlayer && dailyRec.targetPlayerId === targetPlayer.id
  );
  const guesses = mode === 'daily' ? (isSameDaily ? dailyRec.guesses : []) : practiceGuesses;

  const won = Boolean(targetPlayer && guesses.includes(targetPlayer.id));
  const lost = !won && guesses.length >= MAX_BLIND_ATTEMPTS;
  const finished = won || lost;
  const missesCount = guesses.filter((id) => id !== targetPlayer?.id).length;

  const guessedSet = useMemo(() => new Set(guesses), [guesses]);

  const searchResults = useMemo(() => {
    const q = normalizeSearchText(searchQuery.trim());
    if (q.length < 1) return [];
    return players
      .filter((p) => !guessedSet.has(p.id) && normalizeSearchText(p.name).includes(q))
      .sort(
        (a, b) =>
          computePlayerSeason27Averages(b).ppg - computePlayerSeason27Averages(a).ppg
      )
      .slice(0, 7);
  }, [players, searchQuery, guessedSet]);

  const handleSubmitGuess = (candidate: PlayerSummary) => {
    if (!targetPlayer || finished || guessedSet.has(candidate.id)) return;
    const nextGuesses = [...guesses, candidate.id];
    const hit = candidate.id === targetPlayer.id;
    const nowLost = !hit && nextGuesses.length >= MAX_BLIND_ATTEMPTS;
    const nowFinished = hit || nowLost;

    setSearchQuery('');
    setHighlightedIdx(0);
    playGameSound(hit ? 'victory' : 'miss', storageState.soundEnabled);

    if (mode === 'practice') {
      setPracticeGuesses(nextGuesses);
      return;
    }

    onUpdateStorage((prev) => {
      const prevRec = prev.blindShotDailyByDate[todayIso];
      const wasDone =
        prevRec &&
        prevRec.targetPlayerId === targetPlayer.id &&
        prevRec.status !== 'in_progress';

      const nextRec: BlindShotDailyRecord = {
        dateIso: todayIso,
        targetPlayerId: targetPlayer.id,
        guesses: nextGuesses,
        status: hit ? 'won' : nowLost ? 'lost' : 'in_progress',
        updatedAt: Date.now(),
      };

      let nextStats = { ...prev.blindShotStats };
      if (nowFinished && !wasDone) {
        const consecutive = areConsecutiveIsoDates(nextStats.lastCompletedDate, todayIso);
        const nextStreak = hit ? (consecutive ? nextStats.currentStreak + 1 : 1) : 0;
        nextStats = {
          played: nextStats.played + 1,
          won: nextStats.won + (hit ? 1 : 0),
          currentStreak: nextStreak,
          maxStreak: Math.max(nextStats.maxStreak, nextStreak),
          lastCompletedDate: todayIso,
        };
      }

      return {
        ...prev,
        blindShotDailyByDate: {
          ...prev.blindShotDailyByDate,
          [todayIso]: nextRec,
        },
        blindShotStats: nextStats,
      };
    });
  };

  const handleNewPractice = () => {
    const nextPlayed = targetPlayer ? [...practicePlayedIds, targetPlayer.id] : practicePlayedIds;
    setPracticePlayedIds(nextPlayed);
    const picked = pickBlindShotTarget({
      pool,
      dateIso: todayIso,
      isPractice: true,
      excludeIds: new Set(nextPlayed),
    });
    setPracticeTargetId(picked?.id || null);
    setPracticeGuesses([]);
    setSearchQuery('');
    playGameSound('tap', storageState.soundEnabled);
  };

  const handleCopyShare = async () => {
    const text = buildBlindShotShareText({
      dateIso: mode === 'daily' ? todayIso : null,
      isPractice: mode === 'practice',
      won,
      attemptsUsed: guesses.length,
      maxAttempts: MAX_BLIND_ATTEMPTS,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (!targetProfile || !shotZones) {
    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-6 text-sm text-slate-400">
        Generando mapa de tiro anónimo de 6 zonas...
      </div>
    );
  }

  const clues = [
    {
      step: 1,
      label: 'Posición, Altura y Conferencia',
      value: `Pos. ${targetProfile.positionBucket} · Altura ${targetProfile.height} · Conf. ${targetProfile.conference}`,
    },
    {
      step: 2,
      label: 'Porcentajes y Minutos 26-27',
      value: `${targetProfile.mpg.toFixed(1)} MIN · ${targetProfile.fgPct.toFixed(1)}% TC · ${targetProfile.fg3Pct.toFixed(1)}% 3P · ${targetProfile.tsPct.toFixed(1)}% TS`,
    },
    {
      step: 3,
      label: 'Anotación y Salario 26-27',
      value: `${targetProfile.ppg.toFixed(1)} PTS/P · ${targetProfile.salaryDisplay}`,
    },
    {
      step: 4,
      label: 'Última Pista · Franquicia',
      value: `${targetProfile.teamName} (${targetProfile.teamAbbr})`,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-100 tracking-tight">
              Mapa de Tiro a Ciegas
            </h2>
            <span className="text-xs font-mono text-sky-300">
              · {mode === 'daily' ? `Reto Diario (${todayIso})` : 'Modo Práctica'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Identifica al jugador viendo únicamente su carta oficial de 6 zonas (5 intentos).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-[#080E1B] border border-[#1E293B]">
            <button
              type="button"
              onClick={() => setMode('daily')}
              className={`min-h-[36px] px-3 text-xs font-semibold rounded-md transition-colors ${
                mode === 'daily'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Reto Diario
            </button>
            {gamesConfig.practiceModeEnabled && (
              <button
                type="button"
                onClick={() => setMode('practice')}
                className={`min-h-[36px] px-3 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'practice'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Práctica
              </button>
            )}
          </div>
          {mode === 'practice' && (
            <button
              type="button"
              onClick={handleNewPractice}
              className="min-h-[36px] px-3 text-xs font-semibold rounded-lg bg-[#182338] hover:bg-[#1E293B] border border-[#283548] text-slate-100 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
              <span>Otro mapa</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Stage: Shot Chart + Clues */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#1E293B]">
            <span className="text-xs font-bold text-slate-100 inline-flex items-center gap-1.5">
              <Crosshair className="w-4 h-4 text-sky-400" />
              <span>Carta de Tiro 2026-27 (6 Zonas)</span>
            </span>
            <span className="font-mono tabular-nums text-xs text-slate-400">
              Intento {Math.min(MAX_BLIND_ATTEMPTS, guesses.length + (finished ? 0 : 1))}/{MAX_BLIND_ATTEMPTS}
            </span>
          </div>
          <BlindSixZoneCourtSvg zones={shotZones} />
        </div>

        <div className="xl:col-span-5 bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#1E293B]">
            <h3 className="text-sm font-bold text-slate-100">Pistas al Fallar</h3>
            <span className="font-mono tabular-nums text-xs text-slate-400">
              {Math.min(4, finished ? 4 : missesCount)}/4
            </span>
          </div>
          <div className="space-y-2">
            {clues.map((c) => {
              const open = finished || missesCount >= c.step;
              return (
                <div
                  key={c.step}
                  className={`px-3 py-2.5 rounded-lg border ${
                    open
                      ? 'bg-[#0B1120] border-sky-500/35 text-slate-100'
                      : 'bg-[#080E1B]/70 border-[#1E293B] text-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className={open ? 'text-sky-300' : 'text-slate-500'}>
                      #{c.step} · {c.label}
                    </span>
                    {!open && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                        <Lock className="w-3 h-3" />
                        Fallo {c.step}
                      </span>
                    )}
                  </div>
                  {open && (
                    <div className="mt-1 text-xs font-mono tabular-nums text-slate-200">
                      {c.value}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Input or Reveal Result */}
      {!finished ? (
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-3">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-sky-400 absolute left-3 pointer-events-none" />
            <input
              ref={inputRef}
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
                  handleSubmitGuess(searchResults[highlightedIdx]);
                }
              }}
              placeholder="Escribe el nombre del tirador..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-[#080E1B] border border-[#283548] focus:border-sky-400 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </div>

          {searchResults.length > 0 && (
            <div className="divide-y divide-[#1E293B] rounded-lg border border-[#1E293B] bg-[#080E1B] overflow-hidden">
              {searchResults.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSubmitGuess(p)}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  className={`w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                    idx === highlightedIdx ? 'bg-[#182338]' : 'hover:bg-[#131C2E]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlayerAvatar playerId={p.id} name={p.name} headshotUrl={p.headshotUrl} size="xs" />
                    <span className="text-sm font-semibold text-slate-100 truncate">{p.name}</span>
                  </div>
                  <span className="text-xs font-mono text-slate-400">{p.teamAbbr} · {p.position}</span>
                </button>
              ))}
            </div>
          )}

          {guesses.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {guesses.map((gid) => {
                const p = players.find((x) => x.id === gid);
                return (
                  <span
                    key={gid}
                    className="px-2.5 py-1 rounded-md bg-rose-500/12 border border-rose-500/35 text-xs text-rose-200 font-medium"
                  >
                    ✕ {p?.name || gid}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <PlayerAvatar
              playerId={targetProfile.id}
              name={targetProfile.name}
              headshotUrl={targetProfile.player.headshotUrl}
              size="md"
            />
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5" />
                <span>{won ? `¡Acertado en ${guesses.length}/${MAX_BLIND_ATTEMPTS}!` : 'Jugador revelado'}</span>
              </div>
              <div className="font-display text-lg font-bold text-slate-100">
                {targetProfile.name} ({targetProfile.teamAbbr})
              </div>
              <div className="font-mono tabular-nums text-xs text-slate-400">
                {targetProfile.ppg.toFixed(1)} PTS · {targetProfile.fgPct.toFixed(1)}% TC · {targetProfile.fg3Pct.toFixed(1)}% 3P
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyShare()}
              className="min-h-[38px] px-3.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {copiedShare ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedShare ? 'Copiado' : 'Compartir (Wordle)'}</span>
            </button>
            <button
              type="button"
              onClick={() => onInspectPlayer(targetProfile.id)}
              className="min-h-[38px] px-3 rounded-lg bg-[#0B1120] hover:bg-[#182338] border border-[#283548] text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
              <span>Ver ficha</span>
            </button>
            {gamesConfig.practiceModeEnabled && (
              <button
                type="button"
                onClick={() => {
                  setMode('practice');
                  handleNewPractice();
                }}
                className="min-h-[38px] px-3 rounded-lg bg-[#182338] hover:bg-[#1E293B] border border-[#283548] text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                <span>Otro mapa</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

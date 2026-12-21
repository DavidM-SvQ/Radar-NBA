import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Copy,
  Crosshair,
  ExternalLink,
  HelpCircle,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  NbaPlayerDossierAdvancedResponse,
  NbaShotZonesEntry,
  PlayerCareerProfile,
  PlayerSummary,
  ShotZoneMetric,
  TeamSummary,
} from '../../types/nba';
import { normalizeSearchText } from '../../utils/analytics';
import { resolveCountryMeta } from '../../utils/countryFlags';
import { playGameSound } from '../../utils/gamesAudioFx';
import {
  filterPlayersByGamesConfig,
  getGamesDifficultyLabel,
  type GamesConfig,
} from '../../utils/gamesConfig';
import {
  areConsecutiveIsoDates,
  type GamesStorageState,
  type MysteryDailyRecord,
} from '../../utils/gamesStorage';
import { buildInstantPlayerAdvancedDossier } from '../../utils/inspectorKpis/kpiBenchmarksAndDossier';
import {
  buildMysteryPlayerProfile,
  buildMysteryShareText,
  evaluateMysteryGuess,
  extractCareerTrajectoryPoints,
  getMysteryDifficultyKey,
  pickDailyMysteryPlayer,
  pickPracticeMysteryPlayer,
  resolveMysteryOpeningClueMode,
  type GuessCellStatus,
  type GuessDirection,
  type MysteryGuessCellEvaluation,
  type MysteryGuessRow,
  type MysteryPlayerFactProfile,
} from '../../utils/mysteryPlayerEngine';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';

interface MysteryPlayerGameProps {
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

const MAX_ATTEMPTS = 6;

function getZoneColorStyle(zoneId: string, pct: number): { fill: string; stroke: string; text: string } {
  const avg =
    zoneId === 'restrictedArea'
      ? 66.0
      : zoneId === 'paintNonRa'
      ? 43.5
      : zoneId === 'midRange'
      ? 42.0
      : zoneId === 'leftCorner3' || zoneId === 'rightCorner3'
      ? 38.5
      : 35.8;
  const diff = pct - avg;
  if (diff >= 3.5) return { fill: 'rgba(16, 185, 129, 0.30)', stroke: '#34D399', text: '#6EE7B7' };
  if (diff >= 0.5) return { fill: 'rgba(16, 185, 129, 0.16)', stroke: '#6EE7B7', text: '#A7F3D0' };
  if (diff >= -2.5) return { fill: 'rgba(245, 158, 11, 0.18)', stroke: '#FBBF24', text: '#FDE68A' };
  return { fill: 'rgba(244, 63, 94, 0.22)', stroke: '#FB7185', text: '#FDA4AF' };
}

function AnonymousShotChartSvg({
  zones,
  compact = false,
}: {
  zones: NbaShotZonesEntry;
  compact?: boolean;
}) {
  const totalFga = Math.max(
    0.1,
    zones.restrictedArea.fga +
      zones.paintNonRa.fga +
      zones.midRange.fga +
      zones.leftCorner3.fga +
      zones.rightCorner3.fga +
      zones.aboveBreak3.fga
  );

  const defs: Array<{
    id: string;
    label: string;
    pathD: string;
    fillRule?: 'evenodd' | 'nonzero';
    x: number;
    y: number;
    metric: ShotZoneMetric;
    compact?: boolean;
  }> = [
    {
      id: 'aboveBreak3',
      label: 'Triple Frontal',
      pathD: 'M 10,95.19 L 28,95.19 A 142.5,142.5 0 0,0 292,95.19 L 310,95.19 L 310,292 L 10,292 Z',
      x: 160,
      y: 226,
      metric: zones.aboveBreak3,
    },
    {
      id: 'leftCorner3',
      label: 'Esq. Izq.',
      pathD: 'M 10,10 H 28 V 95.19 H 10 Z',
      x: 19,
      y: 53,
      metric: zones.leftCorner3,
      compact: true,
    },
    {
      id: 'rightCorner3',
      label: 'Esq. Der.',
      pathD: 'M 292,10 H 310 V 95.19 H 292 Z',
      x: 301,
      y: 53,
      metric: zones.rightCorner3,
      compact: true,
    },
    {
      id: 'midRange',
      label: 'Media Dist.',
      pathD: 'M 28,10 H 292 V 95.19 A 142.5,142.5 0 0,1 28,95.19 Z M 112,10 H 208 V 124 H 112 Z',
      fillRule: 'evenodd',
      x: 160,
      y: 152,
      metric: zones.midRange,
    },
    {
      id: 'paintNonRa',
      label: 'Pintura',
      pathD: 'M 112,10 H 208 V 124 H 112 Z M 136,34 H 184 V 41.5 A 24,24 0 0,1 136,41.5 Z',
      fillRule: 'evenodd',
      x: 160,
      y: 95,
      metric: zones.paintNonRa,
    },
    {
      id: 'restrictedArea',
      label: 'Aro',
      pathD: 'M 136,34 H 184 V 41.5 A 24,24 0 0,1 136,41.5 Z',
      x: 160,
      y: 55,
      metric: zones.restrictedArea,
    },
  ];

  return (
    <div
      className={
        compact
          ? 'grid grid-cols-1 sm:grid-cols-12 gap-3 items-center pt-1'
          : 'grid grid-cols-1 md:grid-cols-12 gap-4 items-center'
      }
    >
      <div className={compact ? 'sm:col-span-6 flex justify-center' : 'md:col-span-6 flex justify-center'}>
        <svg
          viewBox="0 0 320 302"
          className={`w-full h-auto rounded-lg bg-[#080E1B] border border-[#1E293B] select-none ${
            compact ? 'max-w-[210px]' : 'max-w-[300px]'
          }`}
          role="img"
          aria-label="Silueta anónima de mapa de tiro por zonas NBA"
        >
          {defs.map((z) => {
            const c = getZoneColorStyle(z.id, z.metric.fgPct);
            const sharePct = Math.round((z.metric.fga / totalFga) * 100);
            return (
              <g key={z.id}>
                <path
                  d={z.pathD}
                  fillRule={z.fillRule}
                  fill={c.fill}
                  stroke={c.stroke}
                  strokeOpacity={0.35}
                  strokeWidth={1}
                />
                {!z.compact ? (
                  <>
                    <text
                      x={z.x}
                      y={z.y - 4}
                      textAnchor="middle"
                      fill={c.text}
                      fontSize="11"
                      fontWeight="700"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      {z.metric.fgPct.toFixed(0)}%
                    </text>
                    <text
                      x={z.x}
                      y={z.y + 9}
                      textAnchor="middle"
                      fill="#94A3B8"
                      fontSize="8.5"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      {sharePct}% vol
                    </text>
                  </>
                ) : (
                  <text
                    x={z.x}
                    y={z.y + 3}
                    textAnchor="middle"
                    fill={c.text}
                    fontSize="8"
                    fontWeight="700"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {z.metric.fgPct.toFixed(0)}%
                  </text>
                )}
              </g>
            );
          })}
          {/* Court Lines */}
          <rect x="10" y="10" width="300" height="282" fill="none" stroke="#334155" strokeWidth="1.5" />
          <rect x="112" y="10" width="96" height="114" fill="none" stroke="#475569" strokeWidth="1.2" />
          <circle cx="160" cy="124" r="36" fill="none" stroke="#475569" strokeWidth="1" strokeDasharray="3 3" />
          <path d="M 28,10 V 95.19 A 142.5,142.5 0 0,0 292,95.19 V 10" fill="none" stroke="#64748B" strokeWidth="1.4" />
          <path d="M 136,41.5 A 24,24 0 0,0 184,41.5" fill="none" stroke="#64748B" strokeWidth="1.2" />
          <line x1="142" y1="34" x2="178" y2="34" stroke="#94A3B8" strokeWidth="1.8" />
          <circle cx="160" cy="41.5" r="5" fill="none" stroke="#F97316" strokeWidth="1.8" />
        </svg>
      </div>

      <div className={compact ? 'sm:col-span-6 space-y-1.5' : 'md:col-span-6 space-y-2.5'}>
        {!compact && (
          <div className="text-xs text-slate-400">
            Distribución real por zonas 2026-27 (verde: sobre media NBA · ámbar: en media · rojo: por debajo).
          </div>
        )}
        <div className={`grid grid-cols-2 ${compact ? 'gap-1.5' : 'gap-2'}`}>
          {[
            { label: 'Bajo el Aro', m: zones.restrictedArea },
            { label: 'Pintura', m: zones.paintNonRa },
            { label: 'Media Dist.', m: zones.midRange },
            { label: 'Triple Frontal', m: zones.aboveBreak3 },
            {
              label: 'Esq. 3P',
              m: {
                fga: zones.leftCorner3.fga + zones.rightCorner3.fga,
                fgm: zones.leftCorner3.fgm + zones.rightCorner3.fgm,
                fgPct:
                  zones.leftCorner3.fga + zones.rightCorner3.fga > 0
                    ? ((zones.leftCorner3.fgm + zones.rightCorner3.fgm) /
                        (zones.leftCorner3.fga + zones.rightCorner3.fga)) *
                      100
                    : 0,
              },
            },
            {
              label: 'T3 vs Aro',
              customValue: `${zones.totalThreeFga.toFixed(1)} · ${zones.totalRimFga.toFixed(1)}`,
            },
          ].map((item) => (
            <div
              key={item.label}
              className={`${
                compact ? 'px-2 py-1.5' : 'px-2.5 py-2'
              } rounded-lg bg-[#080E1B] border border-[#1E293B]`}
            >
              <div className="text-[10px] text-slate-400 truncate">{item.label}</div>
              {'customValue' in item && item.customValue ? (
                <div className="font-mono tabular-nums text-[11px] font-semibold text-orange-300 mt-0.5">
                  {item.customValue}
                </div>
              ) : (
                <div className="font-mono tabular-nums text-[11px] font-bold text-slate-100 mt-0.5">
                  {item.m!.fgPct.toFixed(1)}%{' '}
                  <span className="text-[10px] font-normal text-slate-400">
                    ({Math.round((item.m!.fga / totalFga) * 100)}%)
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function AnonymousStatLineStrip({
  profile,
  compact = false,
}: {
  profile: MysteryPlayerFactProfile;
  compact?: boolean;
}) {
  const items = [
    { label: 'PTS', value: profile.ppg.toFixed(1), accent: true },
    { label: 'REB', value: profile.rpg.toFixed(1) },
    { label: 'AST', value: profile.apg.toFixed(1) },
    { label: '%TC', value: `${profile.fgPct.toFixed(1)}%` },
    { label: '%T3', value: `${profile.fg3Pct.toFixed(1)}%` },
    { label: 'TS%', value: `${profile.tsPct.toFixed(1)}%` },
    { label: 'MIN', value: profile.mpg.toFixed(1) },
  ];
  return (
    <div className={compact ? 'space-y-1.5 pt-1' : 'space-y-2'}>
      <div
        className={
          compact
            ? 'grid grid-cols-4 gap-1.5'
            : 'grid grid-cols-4 sm:grid-cols-7 gap-2'
        }
      >
        {items.map((it) => (
          <div
            key={it.label}
            className={`${
              compact ? 'px-2 py-1.5' : 'px-2.5 py-2.5'
            } rounded-lg bg-[#080E1B] border border-[#1E293B] text-center`}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {it.label}
            </div>
            <div
              className={`font-mono tabular-nums font-bold mt-0.5 ${
                compact ? 'text-xs' : 'text-base sm:text-lg'
              } ${it.accent ? 'text-amber-300' : 'text-slate-100'}`}
            >
              {it.value}
            </div>
          </div>
        ))}
      </div>
      <p className={compact ? 'text-[11px] text-slate-400' : 'text-xs text-slate-400'}>
        Promedios 2026-27 · {profile.gp} PJ · Máxima:{' '}
        <span className="font-mono tabular-nums text-slate-200 font-semibold">
          {profile.season27MaxPts} PTS
        </span>
      </p>
    </div>
  );
}

function CareerSparklineMini({
  points,
  careerHighPts,
  seasonsCount,
}: {
  points: Array<{ season: string; ppg: number }>;
  careerHighPts: number;
  seasonsCount: number;
}) {
  const maxVal = Math.max(10, ...points.map((p) => p.ppg));
  const width = 220;
  const height = 56;
  const padX = 14;
  const padY = 10;
  const stepX = points.length > 1 ? (width - padX * 2) / (points.length - 1) : 0;

  const coords = points.map((p, idx) => ({
    x: points.length > 1 ? padX + idx * stepX : width / 2,
    y: height - padY - (p.ppg / maxVal) * (height - padY * 2),
    ...p,
  }));

  const pathD = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-0.5">
        <div className="text-xs font-semibold text-slate-200">
          {seasonsCount} {seasonsCount === 1 ? 'temporada' : 'temporadas'} NBA · Career High:{' '}
          <span className="font-mono tabular-nums text-amber-300">{careerHighPts} PTS</span>
        </div>
        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
          {points.map((p) => `${p.season}: ${p.ppg.toFixed(1)}`).join(' · ')}
        </div>
      </div>
      {coords.length >= 2 && (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-44 h-12 shrink-0" aria-hidden="true">
          <path d={pathD} fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          {coords.map((pt) => (
            <circle key={pt.season} cx={pt.x} cy={pt.y} r="3" fill="#FBBF24" stroke="#0B1120" strokeWidth="1" />
          ))}
        </svg>
      )}
    </div>
  );
}

function ComparisonCell({ cell }: { cell: MysteryGuessCellEvaluation }) {
  const toneClass =
    cell.status === 'exact'
      ? 'bg-emerald-500/18 border-emerald-500/45 text-emerald-200'
      : cell.status === 'close'
      ? 'bg-amber-500/18 border-amber-500/45 text-amber-200'
      : 'bg-[#0B1120] border-[#1E293B] text-slate-300';

  const statusSymbol =
    cell.status === 'exact' ? (
      <Check className="w-3 h-3 text-emerald-400 shrink-0" aria-label="Exacto" />
    ) : cell.status === 'close' ? (
      <span className="text-[11px] font-bold text-amber-300 leading-none" aria-label="Cerca">
        ≈
      </span>
    ) : (
      <X className="w-3 h-3 text-slate-500 shrink-0" aria-label="No coincide" />
    );

  const dirIcon =
    cell.direction === 'higher' ? (
      <ArrowUp className="w-3 h-3 text-sky-300 shrink-0" aria-label="El jugador oculto es mayor" />
    ) : cell.direction === 'lower' ? (
      <ArrowDown className="w-3 h-3 text-rose-300 shrink-0" aria-label="El jugador oculto es menor" />
    ) : null;

  return (
    <div
      className={`px-2 py-2 rounded-lg border text-center flex flex-col items-center justify-center min-h-[54px] transition-transform duration-150 ${toneClass}`}
    >
      <div className="flex items-center justify-center gap-1 font-mono tabular-nums text-xs font-bold leading-tight">
        <span>{cell.value}</span>
        {dirIcon}
      </div>
      <div className="flex items-center justify-center gap-1 mt-0.5 text-[10px] opacity-85">
        {statusSymbol}
        {cell.subvalue && <span className="truncate max-w-[78px]">{cell.subvalue}</span>}
      </div>
    </div>
  );
}

export function MysteryPlayerGame({
  players,
  teams,
  contractsData,
  draftData,
  gamesConfig,
  todayIso,
  storageState,
  onUpdateStorage,
  onInspectPlayer,
}: MysteryPlayerGameProps) {
  const [mode, setMode] = useState<'daily' | 'practice'>('daily');
  const [practiceTargetId, setPracticeTargetId] = useState<string | null>(null);
  const [practiceGuesses, setPracticeGuesses] = useState<string[]>([]);
  const [practiceClueOverride, setPracticeClueOverride] = useState<'stats' | 'shot_chart' | null>(null);
  const [practicePlayedIds, setPracticePlayedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const [shotZones, setShotZones] = useState<NbaShotZonesEntry | null>(null);
  const [careerProfile, setCareerProfile] = useState<PlayerCareerProfile | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const difficultyKey = useMemo(() => getMysteryDifficultyKey(gamesConfig), [gamesConfig]);
  const pool = useMemo(() => filterPlayersByGamesConfig(players, gamesConfig), [players, gamesConfig]);

  const dailyTarget = useMemo(
    () => pickDailyMysteryPlayer(pool, todayIso, difficultyKey),
    [pool, todayIso, difficultyKey]
  );

  // Initialize first practice target when entering practice mode
  useEffect(() => {
    if (mode === 'practice' && !practiceTargetId && pool.length > 0) {
      const picked = pickPracticeMysteryPlayer(pool, new Set(practicePlayedIds));
      if (picked) {
        setPracticeTargetId(picked.id);
      }
    }
  }, [mode, practiceTargetId, pool, practicePlayedIds]);

  const activeTargetPlayer = useMemo(() => {
    if (mode === 'daily') return dailyTarget;
    return pool.find((p) => p.id === practiceTargetId) || pool[0] || null;
  }, [mode, dailyTarget, pool, practiceTargetId]);

  const openingClueMode = useMemo(
    () =>
      resolveMysteryOpeningClueMode(
        todayIso,
        gamesConfig.mysteryOpeningClueMode,
        mode === 'practice' ? practiceClueOverride : null
      ),
    [todayIso, gamesConfig.mysteryOpeningClueMode, mode, practiceClueOverride]
  );

  const targetProfile = useMemo(() => {
    if (!activeTargetPlayer) return null;
    return buildMysteryPlayerProfile(activeTargetPlayer, contractsData, draftData);
  }, [activeTargetPlayer, contractsData, draftData]);

  // Fetch official shot zones + career history for active target (with instant offline fallback)
  useEffect(() => {
    if (!activeTargetPlayer) {
      setShotZones(null);
      setCareerProfile(null);
      return;
    }
    let cancelled = false;
    const instant = buildInstantPlayerAdvancedDossier(activeTargetPlayer, players, teams);
    setShotZones(instant?.shotZones || null);
    setCareerProfile(null);

    void (async () => {
      try {
        const res = await fetch(
          `/api/nba/advanced/player/${encodeURIComponent(activeTargetPlayer.id)}?season=2027`
        );
        if (res.ok && !cancelled) {
          const data = (await res.json()) as NbaPlayerDossierAdvancedResponse;
          if (data?.shotZones) {
            setShotZones(data.shotZones);
          }
        }
      } catch {
        // Keep instant fallback
      }
    })();

    void (async () => {
      try {
        const res = await fetch(
          `/api/nba/history/player/${encodeURIComponent(activeTargetPlayer.id)}`
        );
        if (res.ok && !cancelled) {
          const raw = (await res.json()) as
            | PlayerCareerProfile
            | { profile?: PlayerCareerProfile };
          const profile =
            raw && 'profile' in raw && raw.profile
              ? raw.profile
              : (raw as PlayerCareerProfile);
          if (profile && (profile.playerId || Array.isArray(profile.regular?.seasons))) {
            setCareerProfile(profile);
          }
        }
      } catch {
        // Keep fallback
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTargetPlayer, players, teams]);

  // Resolve guesses & game status
  const dailyRecord = storageState.mysteryDailyByDate[todayIso];
  const isDailySameTarget =
    dailyRecord && dailyTarget && dailyRecord.targetPlayerId === dailyTarget.id;

  const guessIds = mode === 'daily' ? (isDailySameTarget ? dailyRecord.guesses : []) : practiceGuesses;

  const guessRows: MysteryGuessRow[] = useMemo(() => {
    if (!targetProfile) return [];
    const byId = new Map(players.map((p) => [p.id, p]));
    return guessIds
      .map((gid) => {
        const gp = byId.get(gid);
        if (!gp) return null;
        return evaluateMysteryGuess(
          buildMysteryPlayerProfile(gp, contractsData, draftData),
          targetProfile
        );
      })
      .filter((r): r is MysteryGuessRow => Boolean(r));
  }, [guessIds, players, contractsData, draftData, targetProfile]);

  const won = guessRows.some((r) => r.isExactPlayer);
  const lost = !won && guessRows.length >= MAX_ATTEMPTS;
  const finished = won || lost;
  const wrongGuessesCount = guessRows.filter((r) => !r.isExactPlayer).length;

  const usedIdsSet = useMemo(() => new Set(guessIds), [guessIds]);

  const searchResults = useMemo(() => {
    const q = normalizeSearchText(searchQuery.trim());
    if (q.length < 1) return [];
    return players
      .filter((p) => !usedIdsSet.has(p.id) && normalizeSearchText(p.name).includes(q))
      .sort((a, b) => (b.ptsAvg || 0) - (a.ptsAvg || 0))
      .slice(0, 8);
  }, [players, searchQuery, usedIdsSet]);

  const handleSubmitGuess = (guessedPlayer: PlayerSummary) => {
    if (!targetProfile || finished || usedIdsSet.has(guessedPlayer.id)) return;
    const isHit = guessedPlayer.id === targetProfile.id;
    const nextGuesses = [...guessIds, guessedPlayer.id];
    const nextWon = isHit;
    const nextLost = !isHit && nextGuesses.length >= MAX_ATTEMPTS;

    setSearchQuery('');
    setDropdownOpen(false);
    setHighlightedIdx(0);

    if (nextWon) {
      playGameSound('victory', storageState.soundEnabled);
    } else if (nextLost) {
      playGameSound('miss', storageState.soundEnabled);
    } else {
      const ev = evaluateMysteryGuess(
        buildMysteryPlayerProfile(guessedPlayer, contractsData, draftData),
        targetProfile
      );
      const exactCols = Object.values(ev.cells).filter((c) => c.status === 'exact').length;
      playGameSound(exactCols >= 3 ? 'close' : 'tap', storageState.soundEnabled);
    }

    if (mode === 'practice') {
      setPracticeGuesses(nextGuesses);
      if (nextWon || nextLost) {
        setPracticePlayedIds((prev) =>
          prev.includes(targetProfile.id) ? prev : [...prev, targetProfile.id]
        );
      }
      return;
    }

    // Persist Daily attempt + update stats when finished
    onUpdateStorage((prev) => {
      const prevRec = prev.mysteryDailyByDate[todayIso];
      const wasAlreadyFinished =
        prevRec &&
        prevRec.targetPlayerId === targetProfile.id &&
        prevRec.status !== 'in_progress';

      const nextRecord: MysteryDailyRecord = {
        dateIso: todayIso,
        targetPlayerId: targetProfile.id,
        difficultyKey,
        openingClueMode,
        guesses: nextGuesses,
        status: nextWon ? 'won' : nextLost ? 'lost' : 'in_progress',
        updatedAt: Date.now(),
      };

      let nextStats = { ...prev.mysteryStats };
      if ((nextWon || nextLost) && !wasAlreadyFinished) {
        const dist = [...nextStats.distribution] as [
          number,
          number,
          number,
          number,
          number,
          number,
        ];
        if (nextWon) {
          const idx = Math.min(5, Math.max(0, nextGuesses.length - 1));
          dist[idx] += 1;
        }
        const consecutive = areConsecutiveIsoDates(nextStats.lastCompletedDate, todayIso);
        const nextStreak = nextWon
          ? consecutive
            ? nextStats.currentStreak + 1
            : 1
          : 0;

        nextStats = {
          played: nextStats.played + 1,
          won: nextStats.won + (nextWon ? 1 : 0),
          currentStreak: nextStreak,
          maxStreak: Math.max(nextStats.maxStreak, nextStreak),
          distribution: dist,
          lastCompletedDate: todayIso,
        };
      }

      return {
        ...prev,
        mysteryDailyByDate: {
          ...prev.mysteryDailyByDate,
          [todayIso]: nextRecord,
        },
        mysteryStats: nextStats,
      };
    });
  };

  const handleStartNewPractice = () => {
    const picked = pickPracticeMysteryPlayer(
      pool,
      new Set([...practicePlayedIds, ...(practiceTargetId ? [practiceTargetId] : [])])
    );
    if (picked) {
      setPracticeTargetId(picked.id);
      setPracticeGuesses([]);
      setSearchQuery('');
      playGameSound('tap', storageState.soundEnabled);
    }
  };

  const handleCopyShare = async () => {
    const text = buildMysteryShareText({
      dateIso: todayIso,
      isPractice: mode === 'practice',
      won,
      rows: guessRows,
      openingClueMode,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  if (!targetProfile) {
    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-6 text-sm text-slate-400">
        Cargando base de jugadores 2026-27 para el reto diario...
      </div>
    );
  }

  const careerMini = extractCareerTrajectoryPoints(careerProfile, targetProfile);
  const effectiveOpeningMode =
    openingClueMode === 'shot_chart' && shotZones ? 'shot_chart' : 'stats';

  // Progressive clues unlocked after each wrong attempt (1..5)
  const unlockedLevel = finished ? 5 : wrongGuessesCount;

  return (
    <div className="space-y-5">
      {/* Header Control Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-100 tracking-tight">
              ¿Quién es el Jugador?
            </h2>
            <span className="text-xs font-mono text-amber-300">
              · {mode === 'daily' ? `Reto Diario (${todayIso})` : 'Modo Práctica'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            6 intentos · Pool activo: <span className="text-slate-200 font-medium">{getGamesDifficultyLabel(gamesConfig)}</span>{' '}
            <span className="font-mono tabular-nums text-slate-500">({pool.length} jugadores)</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Daily / Practice Segmented Switch */}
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
                Práctica ilimitada
              </button>
            )}
          </div>

          {mode === 'practice' && (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setPracticeClueOverride((prev) =>
                    (prev ?? effectiveOpeningMode) === 'stats' ? 'shot_chart' : 'stats'
                  )
                }
                className="min-h-[36px] px-2.5 text-xs font-medium rounded-lg bg-[#080E1B] border border-[#1E293B] hover:border-sky-400/40 text-slate-300 hover:text-white transition-colors inline-flex items-center gap-1.5"
                title="Alternar pista inicial en modo práctica"
              >
                {effectiveOpeningMode === 'shot_chart' ? (
                  <>
                    <BarChart3 className="w-3.5 h-3.5 text-amber-400" />
                    <span>Ver Línea 26-27</span>
                  </>
                ) : (
                  <>
                    <Crosshair className="w-3.5 h-3.5 text-sky-400" />
                    <span>Ver Mapa Tiro</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleStartNewPractice}
                className="min-h-[36px] px-3 text-xs font-semibold rounded-lg bg-[#182338] hover:bg-[#1E293B] border border-[#283548] text-slate-100 transition-colors inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5 text-orange-400" />
                <span>Nuevo jugador</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className="min-h-[36px] px-2.5 text-xs font-medium rounded-lg bg-[#080E1B] border border-[#1E293B] text-slate-300 hover:text-white transition-colors inline-flex items-center gap-1"
            aria-expanded={showHelp}
          >
            <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
            <span>Reglas</span>
          </button>
        </div>
      </div>

      {showHelp && (
        <div className="bg-[#0E1627] border border-[#1E293B] rounded-xl p-4 text-xs text-slate-300 space-y-1.5 leading-relaxed">
          <p className="font-semibold text-slate-100">Cómo funciona el Reto de Scouting</p>
          <p>
            • Tienes <span className="font-mono font-semibold text-amber-300">6 intentos</span> para
            identificar al jugador oculto de la temporada 2026-27. Cada día el reto diario alterna
            como pista inicial entre la <strong className="text-slate-100">Línea Estadística 26-27</strong> y la{' '}
            <strong className="text-slate-100">Silueta de Mapa de Tiro NBA</strong>, reservando la
            otra automáticamente como <strong className="text-slate-100">Pista #2</strong>.
          </p>
          <p>
            • Código de la tabla: <span className="text-emerald-300 font-semibold">Verde (✓)</span>{' '}
            coincidencia exacta · <span className="text-amber-300 font-semibold">Ámbar (≈)</span>{' '}
            misma división, posición compatible o valor cercano (edad ±2, salario ±6M$, PPG ±3.5) ·
            Flechas <span className="text-sky-300 font-semibold">↑</span> /{' '}
            <span className="text-rose-300 font-semibold">↓</span> indican si el jugador oculto tiene
            un valor mayor o menor.
          </p>
          <p>
            • Con cada fallo se desbloquea una nueva pista de scouting: <strong className="text-slate-100">#1</strong> conferencia, división y posición; <strong className="text-slate-100">#2</strong> pista complementaria de estadísticas/tiro + altura; <strong className="text-slate-100">#3</strong> salario, draft y edad; <strong className="text-slate-100">#4</strong> evolución anotadora, historial y nacionalidad con bandera; y <strong className="text-slate-100">#5</strong> franquicia actual.
          </p>
        </div>
      )}

      {/* Initial Clue Stage + Progressive Clues Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Main Initial Clue Card */}
        <div className="xl:col-span-7 bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1E293B]">
            <div className="flex items-center gap-2">
              {effectiveOpeningMode === 'shot_chart' ? (
                <Crosshair className="w-4 h-4 text-orange-400 shrink-0" />
              ) : (
                <BarChart3 className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <h3 className="text-sm font-bold text-slate-100">
                Pista Inicial ·{' '}
                {effectiveOpeningMode === 'shot_chart'
                  ? 'Silueta de Mapa de Tiro 26-27'
                  : 'Línea Estadística Anónima 26-27'}
              </h3>
            </div>
            <span className="font-mono tabular-nums text-xs text-slate-400">
              Intento {Math.min(MAX_ATTEMPTS, guessRows.length + (finished ? 0 : 1))}/{MAX_ATTEMPTS}
            </span>
          </div>

          {effectiveOpeningMode === 'shot_chart' && shotZones ? (
            <AnonymousShotChartSvg zones={shotZones} />
          ) : (
            <AnonymousStatLineStrip profile={targetProfile} />
          )}
        </div>

        {/* Progressive Clues Unlocked on Miss */}
        <div className="xl:col-span-5 bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-[#1E293B]">
            <h3 className="text-sm font-bold text-slate-100">Pistas Progresivas de Scouting</h3>
            <span className="font-mono tabular-nums text-xs text-slate-400">
              {unlockedLevel}/5 abiertas
            </span>
          </div>

          <div className="space-y-2">
            {(() => {
              const countryMeta = resolveCountryMeta(targetProfile.country);
              const heightMetric = targetProfile.heightCm
                ? `${(targetProfile.heightCm / 100).toFixed(2).replace('.', ',')} m`
                : null;
              const heightDisplay =
                targetProfile.height && targetProfile.height !== '—'
                  ? heightMetric
                    ? `${targetProfile.height} (${heightMetric})`
                    : targetProfile.height
                  : heightMetric || 'N/D';

              return [
                {
                  step: 1,
                  label: 'Conferencia, División y Posición',
                  content: `Conf. ${targetProfile.conference} · Div. ${targetProfile.division} · Pos. ${targetProfile.positionBucket}`,
                },
                {
                  step: 2,
                  label:
                    effectiveOpeningMode === 'shot_chart'
                      ? 'Línea Estadística 26-27 y Altura'
                      : 'Mapa de Tiro 26-27 y Altura',
                  custom: (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#1E293B] text-[11px]">
                        <span className="text-slate-400">Altura oficial</span>
                        <span className="font-mono tabular-nums font-semibold text-amber-300">
                          {heightDisplay}
                        </span>
                      </div>
                      {effectiveOpeningMode === 'shot_chart' ? (
                        <AnonymousStatLineStrip profile={targetProfile} compact />
                      ) : shotZones ? (
                        <AnonymousShotChartSvg zones={shotZones} compact />
                      ) : (
                        <span>Mapa de tiro no disponible para este jugador.</span>
                      )}
                    </div>
                  ),
                },
                {
                  step: 3,
                  label: 'Salario Oficial 2026-27, Draft y Edad',
                  content: `${targetProfile.salaryDisplay} · ${targetProfile.draftLabelFull} · Edad: ${
                    targetProfile.age !== null ? `${targetProfile.age} años` : 'N/D'
                  }`,
                },
                {
                  step: 4,
                  label: 'Evolución Anotadora, Historial y Nacionalidad',
                  custom: (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#1E293B] text-[11px]">
                        <span className="text-slate-400">Nacionalidad</span>
                        <span className="font-semibold text-slate-100 inline-flex items-center gap-1.5">
                          <span aria-hidden="true" className="text-sm leading-none">
                            {countryMeta.flag}
                          </span>
                          <span>{countryMeta.labelEs}</span>
                        </span>
                      </div>
                      <CareerSparklineMini
                        points={careerMini.points}
                        careerHighPts={careerMini.careerHighPts}
                        seasonsCount={careerMini.seasonsCount}
                      />
                    </div>
                  ),
                },
                {
                  step: 5,
                  label: 'Última Pista · Franquicia',
                  content: `${targetProfile.teamName} (${targetProfile.teamAbbr})`,
                },
              ];
            })().map((clue) => {
              const isOpen = unlockedLevel >= clue.step;
              return (
                <div
                  key={clue.step}
                  className={`px-3 py-2 rounded-lg border transition-colors ${
                    isOpen
                      ? 'bg-[#0B1120] border-sky-500/30 text-slate-200'
                      : 'bg-[#080E1B]/70 border-[#1E293B] text-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                    <span className={isOpen ? 'text-sky-300' : 'text-slate-500'}>
                      #{clue.step} · {clue.label}
                    </span>
                    {!isOpen && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-500">
                        <Lock className="w-3 h-3" />
                        <span>Fallo {clue.step}</span>
                      </span>
                    )}
                  </div>
                  {isOpen && (
                    <div className="mt-1 text-xs text-slate-200">
                      {'custom' in clue && clue.custom ? clue.custom : clue.content}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Player Search Input (Active Game) */}
      {!finished && (
        <div className="relative bg-[#131C2E] border border-[#1E293B] rounded-xl p-3.5 sm:p-4">
          <label htmlFor="mystery-player-search" className="sr-only">
            Escribe el nombre de un jugador NBA
          </label>
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-orange-400 absolute left-3.5 pointer-events-none" />
            <input
              id="mystery-player-search"
              ref={inputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setDropdownOpen(true)}
              onBlur={() => setTimeout(() => setDropdownOpen(false), 160)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDropdownOpen(true);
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
                } else if (e.key === 'Escape') {
                  setDropdownOpen(false);
                }
              }}
              placeholder={`Intento ${guessRows.length + 1} de ${MAX_ATTEMPTS}: escribe un jugador NBA (ej. Jayson Tatum, Nikola Jokić...)`}
              autoComplete="off"
              className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[#080E1B] border border-[#283548] focus:border-orange-500 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75"
            />
          </div>

          {dropdownOpen && searchResults.length > 0 && (
            <div
              role="listbox"
              className="absolute left-3.5 right-3.5 top-full mt-1.5 z-30 bg-[#0D1526] border border-[#283548] rounded-xl shadow-2xl overflow-hidden divide-y divide-[#1E293B]"
            >
              {searchResults.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  role="option"
                  aria-selected={idx === highlightedIdx}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSubmitGuess(p);
                  }}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  className={`w-full min-h-[46px] px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                    idx === highlightedIdx ? 'bg-[#182338]' : 'hover:bg-[#131C2E]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlayerAvatar
                      playerId={p.id}
                      name={p.name}
                      headshotUrl={p.headshotUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-100 truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {p.teamAbbr} · {p.position || 'NBA'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <TeamLogo abbr={p.teamAbbr} size="xs" />
                    <span className="font-mono tabular-nums text-xs text-slate-300">
                      {(p.ptsAvg ?? 0).toFixed(1)} PTS
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Victory / Defeat Summary Card */}
      {finished && (
        <div
          className={`rounded-xl border p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
            won
              ? 'bg-emerald-950/25 border-emerald-500/40'
              : 'bg-rose-950/25 border-rose-500/40'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <PlayerAvatar
              playerId={targetProfile.id}
              name={targetProfile.name}
              headshotUrl={targetProfile.player.headshotUrl}
              size="lg"
            />
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold">
                {won ? (
                  <span className="text-emerald-300 inline-flex items-center gap-1">
                    <Trophy className="w-3.5 h-3.5" />
                    ¡Descubierto en {guessRows.length} {guessRows.length === 1 ? 'intento' : 'intentos'}!
                  </span>
                ) : (
                  <span className="text-rose-300 inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Se agotaron los 6 intentos
                  </span>
                )}
              </div>
              <div className="font-display text-lg sm:text-xl font-bold text-slate-100 truncate">
                {targetProfile.name}
              </div>
              <div className="text-xs text-slate-300 font-mono tabular-nums">
                {targetProfile.teamAbbr} · {targetProfile.ppg.toFixed(1)} PTS · {targetProfile.rpg.toFixed(1)} REB ·{' '}
                {targetProfile.apg.toFixed(1)} AST · {targetProfile.salaryDisplay}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onInspectPlayer(targetProfile.id)}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0B1120] hover:bg-[#182338] border border-[#283548] text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
              <span>Ver ficha completa</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyShare()}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              {copiedShare ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedShare ? 'Copiado' : 'Compartir resultado'}</span>
            </button>
            {gamesConfig.practiceModeEnabled && (
              <button
                type="button"
                onClick={() => {
                  setMode('practice');
                  handleStartNewPractice();
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#182338] hover:bg-[#1E293B] border border-[#283548] text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                <span>Jugar Práctica</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 7-Column Comparison Table */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[680px] p-3.5 sm:p-4 space-y-2">
            {/* Table Column Headers */}
            <div className="grid grid-cols-[minmax(150px,1.5fr)_repeat(7,minmax(72px,1fr))] gap-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <div>Jugador probado</div>
              <div className="text-center">Equipo</div>
              <div className="text-center">Conf.</div>
              <div className="text-center">Pos.</div>
              <div className="text-center">Edad</div>
              <div className="text-center">Salario</div>
              <div className="text-center">Draft</div>
              <div className="text-center">PTS/P</div>
            </div>

            {guessRows.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-[#1E293B] rounded-lg">
                Realiza tu primer intento en el buscador para empezar a cruzar pistas en verde y ámbar.
              </div>
            ) : (
              guessRows.map((row, idx) => (
                <div
                  key={row.guessProfile.id}
                  className="grid grid-cols-[minmax(150px,1.5fr)_repeat(7,minmax(72px,1fr))] gap-2 items-center"
                >
                  <button
                    type="button"
                    onClick={() => onInspectPlayer(row.guessProfile.id)}
                    className="flex items-center gap-2 min-w-0 px-2 py-1.5 rounded-lg bg-[#080E1B] border border-[#1E293B] hover:border-slate-600 text-left transition-colors"
                  >
                    <span className="font-mono text-[10px] text-slate-500 w-3 shrink-0">
                      {idx + 1}
                    </span>
                    <PlayerAvatar
                      playerId={row.guessProfile.id}
                      name={row.guessProfile.name}
                      headshotUrl={row.guessProfile.player.headshotUrl}
                      size="xs"
                    />
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {row.guessProfile.name}
                    </span>
                  </button>
                  <ComparisonCell cell={row.cells.team} />
                  <ComparisonCell cell={row.cells.conference} />
                  <ComparisonCell cell={row.cells.position} />
                  <ComparisonCell cell={row.cells.age} />
                  <ComparisonCell cell={row.cells.salary} />
                  <ComparisonCell cell={row.cells.draft} />
                  <ComparisonCell cell={row.cells.ppg} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

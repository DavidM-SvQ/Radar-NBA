import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  History,
  Loader2,
  Plus,
  Search,
  Sliders,
} from 'lucide-react';
import type {
  CareerScope,
  ComparisonMetricRow,
  ExperienceMode,
  PlayerCareerProfile,
  PlayerSummary,
  RangePreset,
  RangeSelection,
  SearchPlayerResult,
  TeamCareerHistory,
  TeamSummary,
} from '../types/nba';
import {
  comparePlayerSlices,
  compareTeamSlices,
  formatShortDate,
  formatSigned,
  normalizeSearchText,
  round1,
  sliceGamesByRange,
} from '../utils/analytics';
import {
  computePlainComparisonInsights,
  evaluateVsLeague,
  type LeagueBenchmarks,
  type MetricBenchmark,
} from '../utils/humanize';
import { MetricInfoTooltip, SortableTh } from './MetricUiHelpers';
import {
  STICKY_THEAD_CLASS,
  sortRows,
  useTableSort,
} from '../utils/tableSort';
import { EntityBadge, MiniSparkline, PlayerAvatar, TeamLogo } from './NbaVisuals';
import { ExportImageButton } from './ExportImageButton';
import { buildComparisonSnapshotBlob } from '../utils/exportImageCard';
import { useExperienceMetrics } from '../context/ExperienceMetricsContext';

interface RangeComparatorViewProps {
  players: PlayerSummary[];
  teams: TeamSummary[];
  experienceMode: ExperienceMode;
  benchmarks: LeagueBenchmarks;
  onSwitchToAdvanced: () => void;
  initialEntityType?: 'player' | 'team';
  initialEntityId?: string;
  onSelectionChange?: (entityType: 'player' | 'team', entityId: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onAddExternalPlayer: (item: SearchPlayerResult) => Promise<PlayerSummary | null>;
}

const PRESET_OPTIONS: Array<{ value: RangePreset; label: string }> = [
  { value: 'last_5', label: 'Últimos 5 partidos' },
  { value: 'last_10', label: 'Últimos 10 partidos' },
  { value: 'last_3', label: 'Últimos 3 partidos' },
  { value: 'prev_5', label: '5 partidos anteriores (del 6º al 10º)' },
  { value: 'prev_10', label: '10 partidos anteriores (del 11º al 20º)' },
  { value: 'season_all', label: 'Toda la temporada disponible' },
  { value: 'home_only', label: 'Solo partidos en Casa (Local)' },
  { value: 'away_only', label: 'Solo partidos Fuera (Visitante)' },
  { value: 'b2b_only', label: 'Sin días de descanso (Back-to-Back)' },
  { value: 'rested_only', label: 'Con descanso (1 o más días libres)' },
  { value: 'custom_dates', label: 'Rango de fechas personalizado' },
];

const SIMPLE_ROW_LABELS: Record<string, string> = {
  min: 'Minutos jugados por partido',
  pts: 'Puntos por partido',
  reb: 'Rebotes totales',
  oreb: 'Rebotes en ataque (2ª jugada)',
  dreb: 'Rebotes en defensa',
  ast: 'Asistencias (pases de canasta)',
  pra: 'Producción total (Puntos + Reb + Asist)',
  stocks: 'Robos + Tapones (defensa)',
  fg3m: 'Triples anotados por partido',
  fgPct: 'Acierto en tiros de campo (%)',
  fg3Pct: 'Acierto en triples (%)',
  ftPct: 'Acierto en tiros libres (%)',
  tov: 'Balones perdidos por partido',
  plusMinus: 'Más / Menos con él en pista',
  usgEst: 'Protagonismo con balón (Uso %)',
  tsPct: 'Acierto real de tiro (TS%)',
  efgPct: 'Tiro de campo efectivo (eFG%)',
  gmSc: 'Valoración global del partido',
  fga: 'Tiros intentados por noche',
  winPct: 'Porcentaje de victorias (%)',
  pf: 'Puntos anotados a favor',
  pa: 'Puntos recibidos en contra',
  diff: 'Margen medio de puntos',
  offRtg: 'Ataque cada 100 jugadas (OffRtg)',
  defRtg: 'Defensa cada 100 jugadas (DefRtg)',
  netRtg: 'Dominio neto cada 100 jugadas',
  pace: 'Velocidad del partido (posesiones)',
  orebPct: '% de rebotes ofensivos capturados',
  tovPct: '% de jugadas con pérdida',
};

const compPlayerCareerCache = new Map<string, PlayerCareerProfile>();
const compTeamCareerCache = new Map<string, TeamCareerHistory>();

interface ResolvedHistoricalPlayerSide {
  label: string;
  gp: number;
  pts: number;
  min: number;
  reb: number;
  oreb: number;
  ast: number;
  stocks: number;
  fga: number;
  fgPct: number;
  fg3m: number;
  fg3Pct: number;
  fta: number;
  ftPct: number;
  tov: number;
  tsPct: number;
  efgPct: number;
  gmSc: number;
  astTo: number;
  pra: number;
}

function resolveHistoricalPlayerSide(
  profile: PlayerCareerProfile,
  scope: CareerScope,
  selector: string
): ResolvedHistoricalPlayerSide | null {
  const bucket = scope === 'playoffs' ? profile.playoffs : profile.regular;
  if (!bucket || bucket.totals.gp <= 0) return null;

  if (selector === '__CAREER_AVG__') {
    const a = bucket.averages;
    const t = bucket.totals;
    const gp = Math.max(1, t.gp);
    return {
      label: `Media de Carrera (${t.seasonsCount} temp.)`,
      gp: t.gp,
      pts: a.ptsPg,
      min: a.minPg,
      reb: a.rebPg,
      oreb: t.oreb / gp,
      ast: a.astPg,
      stocks: a.stlPg + a.blkPg,
      fga: t.fga / gp,
      fgPct: a.fgPct,
      fg3m: t.fg3m / gp,
      fg3Pct: a.fg3Pct,
      fta: t.fta / gp,
      ftPct: a.ftPct,
      tov: a.tovPg,
      tsPct: a.tsPct,
      efgPct: a.efgPct,
      gmSc: a.gmScPg,
      astTo: t.tov > 0 ? t.ast / t.tov : a.astPg,
      pra: a.ptsPg + a.rebPg + a.astPg,
    };
  }

  const season =
    selector === '__PEAK__'
      ? bucket.peakSeason || bucket.seasons[bucket.seasons.length - 1]
      : bucket.seasons.find((s) => s.season === selector) ||
        bucket.seasons[bucket.seasons.length - 1];

  if (!season || season.gp <= 0) return null;
  const gp = Math.max(1, season.gp);
  return {
    label:
      selector === '__PEAK__'
        ? `Peak ${season.season} (${season.teamAbbr})`
        : `${season.season} (${season.teamAbbr})`,
    gp: season.gp,
    pts: season.ptsPg,
    min: season.minPg,
    reb: season.rebPg,
    oreb: season.oreb / gp,
    ast: season.astPg,
    stocks: season.stlPg + season.blkPg,
    fga: season.fga / gp,
    fgPct: season.fgPct,
    fg3m: season.fg3m / gp,
    fg3Pct: season.fg3Pct,
    fta: season.fta / gp,
    ftPct: season.ftPct,
    tov: season.tovPg,
    tsPct: season.tsPct,
    efgPct: season.efgPct,
    gmSc: season.gmScPg,
    astTo: season.tov > 0 ? season.ast / season.tov : season.astPg,
    pra: season.ptsPg + season.rebPg + season.astPg,
  };
}

function buildHistoricalPlayerComparison(
  profile: PlayerCareerProfile,
  scope: CareerScope,
  keyA: string,
  keyB: string
) {
  const bucket = scope === 'playoffs' ? profile.playoffs : profile.regular;
  const sideA = resolveHistoricalPlayerSide(profile, scope, keyA);
  const sideB = resolveHistoricalPlayerSide(profile, scope, keyB);
  if (!bucket || !sideA || !sideB) return null;

  const defs: Array<{
    key: keyof ResolvedHistoricalPlayerSide;
    label: string;
    unit: string;
    group: 'basic' | 'advanced';
    inverseGood?: boolean;
  }> = [
    { key: 'pts', label: 'Puntos por partido', unit: 'PTS', group: 'basic' },
    { key: 'min', label: 'Minutos en pista', unit: 'MIN', group: 'basic' },
    { key: 'reb', label: 'Rebotes totales', unit: 'REB', group: 'basic' },
    { key: 'oreb', label: 'Rebotes ofensivos', unit: 'OR', group: 'basic' },
    { key: 'ast', label: 'Asistencias', unit: 'AST', group: 'basic' },
    { key: 'stocks', label: 'Robos + Tapones (Stocks)', unit: 'STK', group: 'basic' },
    { key: 'fga', label: 'Tiros de campo intentados', unit: 'TCI', group: 'basic' },
    { key: 'fgPct', label: 'Acierto en tiros de campo', unit: '%', group: 'basic' },
    { key: 'fg3m', label: 'Triples anotados', unit: '3PM', group: 'basic' },
    { key: 'fg3Pct', label: 'Porcentaje en triples', unit: '%', group: 'basic' },
    { key: 'fta', label: 'Tiros libres intentados', unit: 'TLI', group: 'basic' },
    { key: 'ftPct', label: 'Porcentaje en tiros libres', unit: '%', group: 'basic' },
    {
      key: 'tov',
      label: 'Pérdidas de balón',
      unit: 'PER',
      group: 'basic',
      inverseGood: true,
    },
    { key: 'tsPct', label: 'Tiro Verdadero (TS%)', unit: '%', group: 'advanced' },
    { key: 'efgPct', label: 'Tiro de Campo Efectivo (eFG%)', unit: '%', group: 'advanced' },
    { key: 'gmSc', label: 'Valoración Game Score (GmSc)', unit: 'GmSc', group: 'advanced' },
    { key: 'astTo', label: 'Ratio Asistencias / Pérdida', unit: 'A/P', group: 'advanced' },
    { key: 'pra', label: 'Producción combinada (PRA)', unit: 'PRA', group: 'advanced' },
  ];

  const rows: ComparisonMetricRow[] = defs.map((d) => {
    const rawA = Number(sideA[d.key] || 0);
    const rawB = Number(sideB[d.key] || 0);
    const valA = round1(rawA);
    const valB = round1(rawB);
    const absDiff = round1(valA - valB);
    const denom = Math.abs(rawB);
    const pctDiff = round1(denom > 0 ? ((rawA - rawB) / denom) * 100 : 0);
    return {
      key: String(d.key),
      label: d.label,
      unit: d.unit,
      group: d.group,
      rangeAValue: valA,
      rangeBValue: valB,
      absDiff,
      pctDiff,
      inverseGood: d.inverseGood,
    };
  });

  const insights: string[] = [];
  const dPts = round1(sideA.pts - sideB.pts);
  const dTs = round1(sideA.tsPct - sideB.tsPct);
  const dAst = round1(sideA.ast - sideB.ast);
  const dReb = round1(sideA.reb - sideB.reb);
  insights.push(
    `En ${sideA.label} (${sideA.gp} PJ) anota ${sideA.pts.toFixed(1)} PTS (${formatSigned(
      dPts,
      1
    )} frente a ${sideB.label}) con ${sideA.tsPct.toFixed(1)}% TS (${formatSigned(dTs, 1)} pts).`
  );
  if (Math.abs(dAst) >= 0.8 || Math.abs(dReb) >= 0.8) {
    insights.push(
      `Producción periférica: ${sideA.reb.toFixed(1)} REB (${formatSigned(
        dReb,
        1
      )}) y ${sideA.ast.toFixed(1)} AST (${formatSigned(dAst, 1)}) · GmSc ${sideA.gmSc.toFixed(1)}.`
    );
  }
  const plainInsights = computePlainComparisonInsights('player', rows);
  const ptsRow = rows.find((r) => r.key === 'pts');
  const scopeTag = scope === 'playoffs' ? 'Playoffs' : 'Temporada Regular';

  return {
    name: profile.name,
    subtitle: `${profile.currentTeamAbbr} · Histórico ${scopeTag} (${bucket.totals.seasonsCount} temp. · ${bucket.totals.gp} PJ)`,
    id: profile.playerId,
    countA: sideA.gp,
    countB: sideB.gp,
    spanA: sideA.label,
    spanB: sideB.label,
    trendSeries: bucket.seasons.map((s) => s.ptsPg),
    trendRefValue: ptsRow?.rangeBValue,
    trendLabel: 'Evolución histórica PTS/PJ vs Referencia B',
    trendSignedZero: false,
    rows,
    insights,
    plainInsights,
  };
}

function buildHistoricalTeamComparison(
  history: TeamCareerHistory,
  scope: CareerScope,
  keyA: string,
  keyB: string
) {
  const pool =
    scope === 'playoffs' ? history.playoffSeasons : history.regularSeasons;
  if (pool.length === 0) return null;

  const resolveSide = (selector: string) => {
    if (selector === '__FRANCHISE_AVG__') {
      const n = pool.length;
      const totW = pool.reduce((a, s) => a + (scope === 'playoffs' ? s.poWins : s.wins), 0);
      const totL = pool.reduce((a, s) => a + (scope === 'playoffs' ? s.poLosses : s.losses), 0);
      const gp = Math.max(1, totW + totL);
      return {
        label: `Promedio Histórico (${n} temp.)`,
        gp,
        winPct: (totW / gp) * 100,
        pf: pool.reduce((a, s) => a + s.ptsPg, 0) / n,
        reb: pool.reduce((a, s) => a + s.rebPg, 0) / n,
        ast: pool.reduce((a, s) => a + s.astPg, 0) / n,
        fgPct: pool.reduce((a, s) => a + s.fgPct, 0) / n,
        fg3Pct: pool.reduce((a, s) => a + s.fg3Pct, 0) / n,
        ftPct: pool.reduce((a, s) => a + s.ftPct, 0) / n,
        poWins: pool.reduce((a, s) => a + s.poWins, 0) / n,
      };
    }

    const best =
      scope === 'playoffs'
        ? [...pool].sort((a, b) => b.poWins - a.poWins || b.winPct - a.winPct)[0]
        : history.bestSeason || [...pool].sort((a, b) => b.winPct - a.winPct)[0];

    const s =
      selector === '__BEST__'
        ? best
        : pool.find((x) => x.season === selector) || pool[pool.length - 1];

    const w = scope === 'playoffs' ? s.poWins : s.wins;
    const l = scope === 'playoffs' ? s.poLosses : s.losses;
    const gp = Math.max(1, w + l);
    return {
      label:
        selector === '__BEST__'
          ? `Mejor Curso ${s.season} (${w}-${l})`
          : `${s.season} (${w}-${l})`,
      gp,
      winPct: (w / gp) * 100,
      pf: s.ptsPg,
      reb: s.rebPg,
      ast: s.astPg,
      fgPct: s.fgPct,
      fg3Pct: s.fg3Pct,
      ftPct: s.ftPct,
      poWins: s.poWins,
    };
  };

  const sideA = resolveSide(keyA);
  const sideB = resolveSide(keyB);

  const defs: Array<{
    key: keyof typeof sideA;
    label: string;
    unit: string;
    group: 'basic' | 'advanced';
  }> = [
    { key: 'winPct', label: 'Porcentaje de victorias (%V)', unit: '%', group: 'basic' },
    { key: 'pf', label: 'Puntos anotados por partido (Temp.)', unit: 'PTS', group: 'basic' },
    { key: 'reb', label: 'Rebotes por partido', unit: 'REB', group: 'basic' },
    { key: 'ast', label: 'Asistencias por partido', unit: 'AST', group: 'basic' },
    { key: 'fgPct', label: 'Porcentaje de tiros de campo', unit: '%', group: 'advanced' },
    { key: 'fg3Pct', label: 'Porcentaje en triples', unit: '%', group: 'advanced' },
    { key: 'ftPct', label: 'Porcentaje en tiros libres', unit: '%', group: 'advanced' },
    { key: 'poWins', label: 'Victorias en Playoffs ese curso', unit: 'V', group: 'advanced' },
  ];

  const rows: ComparisonMetricRow[] = defs.map((d) => {
    const rawA = Number(sideA[d.key] || 0);
    const rawB = Number(sideB[d.key] || 0);
    const valA = round1(rawA);
    const valB = round1(rawB);
    const absDiff = round1(valA - valB);
    const denom = Math.abs(rawB);
    const pctDiff = round1(denom > 0 ? ((rawA - rawB) / denom) * 100 : 0);
    return {
      key: String(d.key),
      label: d.label,
      unit: d.unit,
      group: d.group,
      rangeAValue: valA,
      rangeBValue: valB,
      absDiff,
      pctDiff,
    };
  });

  const insights: string[] = [
    `${history.teamName} en ${sideA.label} alcanza un ${sideA.winPct.toFixed(1)}% de victorias (${formatSigned(
      sideA.winPct - sideB.winPct,
      1
    )} pts respecto a ${sideB.label}) con ${sideA.pf.toFixed(1)} PTS/PJ.`,
  ];
  const plainInsights = computePlainComparisonInsights('team', rows);
  const scopeTag = scope === 'playoffs' ? 'Playoffs' : 'Temporada Regular';

  return {
    name: history.teamName,
    subtitle: `${history.teamAbbr} · Historia ${history.startYear}–${history.endYear} (${scopeTag} · ${history.championships} anillos)`,
    id: history.teamId,
    countA: sideA.gp,
    countB: sideB.gp,
    spanA: sideA.label,
    spanB: sideB.label,
    trendSeries: pool.slice(-20).map((s) => round1(s.winPct * 100)),
    trendRefValue: round1(sideB.winPct),
    trendLabel: '% Victorias últimos cursos históricos vs Referencia B',
    trendSignedZero: false,
    rows,
    insights,
    plainInsights,
  };
}

export function RangeComparatorView({
  players,
  teams,
  experienceMode,
  benchmarks,
  onSwitchToAdvanced,
  initialEntityType = 'player',
  initialEntityId,
  onSelectionChange,
  onInspectEntity,
  onAddExternalPlayer,
}: RangeComparatorViewProps) {
  const { isMetricAllowed } = useExperienceMetrics();
  const [entityType, setEntityType] = useState<'player' | 'team'>(initialEntityType);
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialEntityId) return initialEntityId;
    return players[0]?.id || '';
  });

  // Searchable combobox state
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [remotePlayers, setRemotePlayers] = useState<SearchPlayerResult[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [compViewMode, setCompViewMode] = useState<'slices' | 'historical'>('slices');
  const [histScope, setHistScope] = useState<CareerScope>('regular');
  const [histSeasonA, setHistSeasonA] = useState<string>('');
  const [histSeasonB, setHistSeasonB] = useState<string>('__CAREER_AVG__');
  const [playerHistory, setPlayerHistory] = useState<PlayerCareerProfile | null>(null);
  const [teamHistory, setTeamHistory] = useState<TeamCareerHistory | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [metricLayer, setMetricLayer] = useState<'all' | 'basic' | 'advanced'>(
    experienceMode === 'simple' ? 'basic' : 'all'
  );
  const {
    sortKey: compSortKey,
    sortAsc: compSortAsc,
    toggleSort: toggleCompSort,
  } = useTableSort<
    'label' | 'rangeA' | 'rangeB' | 'absDiff' | 'pctDiff' | 'impact'
  >(null, false, ['label']);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMetricLayer(experienceMode === 'simple' ? 'basic' : 'all');
  }, [experienceMode]);

  useEffect(() => {
    if (initialEntityId) {
      setEntityType(initialEntityType);
      setSelectedId(initialEntityId);
    }
  }, [initialEntityType, initialEntityId]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (dropdownOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 20);
    } else {
      setSearchQuery('');
      setRemotePlayers([]);
    }
  }, [dropdownOpen]);

  // Remote search when in player mode and typing 2+ characters
  useEffect(() => {
    if (entityType !== 'player' || !dropdownOpen) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setRemotePlayers([]);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingRemote(true);
      try {
        const res = await fetch(`/api/nba/search?q=${encodeURIComponent(trimmed)}`);
        if (res.ok && !cancelled) {
          const json = await res.json();
          setRemotePlayers(json.results || []);
        }
      } catch {
        // Ignore transient search errors
      } finally {
        if (!cancelled) setSearchingRemote(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [entityType, dropdownOpen, searchQuery]);

  const handleModeChange = (mode: 'player' | 'team') => {
    setEntityType(mode);
    setDropdownOpen(false);
    if (mode === 'player' && players.length > 0) {
      setSelectedId(players[0].id);
    } else if (mode === 'team' && teams.length > 0) {
      setSelectedId(teams[0].id);
    }
  };

  const activePlayer = useMemo(
    () =>
      entityType === 'player'
        ? players.find((p) => p.id === selectedId) || players[0]
        : undefined,
    [entityType, players, selectedId]
  );

  const activeTeam = useMemo(
    () =>
      entityType === 'team'
        ? teams.find(
            (t) =>
              t.id === selectedId ||
              t.abbreviation.toUpperCase() === selectedId.toUpperCase()
          ) || teams[0]
        : undefined,
    [entityType, teams, selectedId]
  );

  useEffect(() => {
    const resolvedId =
      entityType === 'player' ? activePlayer?.id : activeTeam?.id;
    if (resolvedId && onSelectionChange) {
      onSelectionChange(entityType, resolvedId);
    }
  }, [entityType, activePlayer?.id, activeTeam?.id, onSelectionChange]);

  const filteredLocalPlayers = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    if (!q) return players;
    return players.filter((p) =>
      normalizeSearchText(`${p.name} ${p.teamAbbr} ${p.teamName} ${p.position}`).includes(
        q
      )
    );
  }, [players, searchQuery]);

  const filteredLocalTeams = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    if (!q) return teams;
    return teams.filter((t) =>
      normalizeSearchText(`${t.name} ${t.abbreviation} ${t.conference}`).includes(q)
    );
  }, [teams, searchQuery]);

  const loadedPlayerIds = useMemo(() => new Set(players.map((p) => p.id)), [players]);
  const extraRemotePlayers = useMemo(
    () => remotePlayers.filter((r) => !loadedPlayerIds.has(r.id)),
    [remotePlayers, loadedPlayerIds]
  );

  const availableDates = useMemo(() => {
    const games =
      entityType === 'player' ? activePlayer?.games || [] : activeTeam?.games || [];
    if (games.length === 0) {
      return { min: '2025-10-20', max: '2026-10-26', mid: '2026-02-01' };
    }
    const sorted = [...games].map((g) => g.date.slice(0, 10)).sort();
    const min = sorted[0];
    const max = sorted[sorted.length - 1];
    const mid = sorted[Math.floor(sorted.length / 2)];
    return { min, max, mid };
  }, [entityType, activePlayer, activeTeam]);

  const [rangeA, setRangeA] = useState<RangeSelection>({
    preset: 'last_5',
    startDate: '',
    endDate: '',
  });

  const [rangeB, setRangeB] = useState<RangeSelection>({
    preset: 'season_all',
    startDate: '',
    endDate: '',
  });

  // Lazy-load historical profile when Temporadas Históricas mode is active
  useEffect(() => {
    if (compViewMode !== 'historical') return;
    let cancelled = false;

    if (entityType === 'player' && activePlayer) {
      const hit = compPlayerCareerCache.get(activePlayer.id);
      if (hit) {
        setPlayerHistory(hit);
        setLoadingHistory(false);
        return;
      }
      setLoadingHistory(true);
      fetch(`/api/nba/history/player/${encodeURIComponent(activePlayer.id)}`)
        .then((r) => (r.ok ? (r.json() as Promise<PlayerCareerProfile>) : null))
        .then((json) => {
          if (cancelled) return;
          if (json) compPlayerCareerCache.set(activePlayer.id, json);
          setPlayerHistory(json);
        })
        .catch(() => {
          if (!cancelled) setPlayerHistory(null);
        })
        .finally(() => {
          if (!cancelled) setLoadingHistory(false);
        });
    } else if (entityType === 'team' && activeTeam) {
      const key = activeTeam.abbreviation;
      const hit = compTeamCareerCache.get(key);
      if (hit) {
        setTeamHistory(hit);
        setLoadingHistory(false);
        return;
      }
      setLoadingHistory(true);
      fetch(`/api/nba/history/team/${encodeURIComponent(key)}`)
        .then((r) => (r.ok ? (r.json() as Promise<TeamCareerHistory>) : null))
        .then((json) => {
          if (cancelled) return;
          if (json) compTeamCareerCache.set(key, json);
          setTeamHistory(json);
        })
        .catch(() => {
          if (!cancelled) setTeamHistory(null);
        })
        .finally(() => {
          if (!cancelled) setLoadingHistory(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [compViewMode, entityType, activePlayer, activeTeam]);

  // Keep selected historical seasons valid when switching entity or scope
  const historicalSeasonOptions = useMemo(() => {
    if (entityType === 'player' && playerHistory) {
      const bucket = histScope === 'playoffs' ? playerHistory.playoffs : playerHistory.regular;
      const seasons = [...(bucket?.seasons || [])].reverse();
      return {
        special: [
          { value: '__PEAK__', label: '★ Mejor Temporada (Peak)' },
          { value: '__CAREER_AVG__', label: 'Ø Media de Carrera Completa' },
        ],
        seasons: seasons.map((s) => ({
          value: s.season,
          label: `${s.season} · ${s.teamAbbr} · ${s.gp} PJ · ${s.ptsPg.toFixed(1)} PTS / ${s.rebPg.toFixed(1)} REB / ${s.astPg.toFixed(1)} AST`,
        })),
      };
    }
    if (entityType === 'team' && teamHistory) {
      const pool =
        histScope === 'playoffs'
          ? teamHistory.playoffSeasons
          : teamHistory.regularSeasons;
      const seasons = [...pool].reverse();
      return {
        special: [
          { value: '__BEST__', label: '★ Mejor Temporada Histórica' },
          { value: '__FRANCHISE_AVG__', label: 'Ø Promedio Histórico Franquicia' },
        ],
        seasons: seasons.map((s) => ({
          value: s.season,
          label:
            histScope === 'playoffs'
              ? `${s.season} · PO ${s.poWins}-${s.poLosses}${s.finalsAppearance === 'LEAGUE CHAMPION' ? ' · Campeón ★' : ''}`
              : `${s.season} · ${s.wins}-${s.losses} (${(s.winPct * 100).toFixed(1)}%)${s.finalsAppearance === 'LEAGUE CHAMPION' ? ' · Campeón ★' : ''}`,
        })),
      };
    }
    return { special: [], seasons: [] };
  }, [entityType, playerHistory, teamHistory, histScope]);

  useEffect(() => {
    if (compViewMode !== 'historical') return;
    const validValues = new Set([
      ...historicalSeasonOptions.special.map((o) => o.value),
      ...historicalSeasonOptions.seasons.map((o) => o.value),
    ]);
    if (validValues.size === 0) return;

    const latestSeason = historicalSeasonOptions.seasons[0]?.value || '';
    const defaultB =
      entityType === 'player'
        ? historicalSeasonOptions.seasons[1]?.value || '__CAREER_AVG__'
        : historicalSeasonOptions.seasons[1]?.value || '__FRANCHISE_AVG__';

    if (!histSeasonA || !validValues.has(histSeasonA)) {
      setHistSeasonA(latestSeason || historicalSeasonOptions.special[0]?.value || '');
    }
    if (!histSeasonB || !validValues.has(histSeasonB)) {
      setHistSeasonB(defaultB);
    }
  }, [compViewMode, entityType, historicalSeasonOptions, histSeasonA, histSeasonB]);

  const comparison = useMemo(() => {
    if (compViewMode === 'historical') {
      if (entityType === 'player' && playerHistory) {
        return buildHistoricalPlayerComparison(
          playerHistory,
          histScope,
          histSeasonA || '__PEAK__',
          histSeasonB || '__CAREER_AVG__'
        );
      }
      if (entityType === 'team' && teamHistory) {
        return buildHistoricalTeamComparison(
          teamHistory,
          histScope,
          histSeasonA || '__BEST__',
          histSeasonB || '__FRANCHISE_AVG__'
        );
      }
      return null;
    }

    if (entityType === 'player' && activePlayer) {
      const sliceA = sliceGamesByRange(activePlayer.games, rangeA);
      const sliceB = sliceGamesByRange(activePlayer.games, rangeB);
      const { rows, insights } = comparePlayerSlices(sliceA, sliceB);
      const plainInsights = computePlainComparisonInsights('player', rows);
      const ptsRow = rows.find((r) => r.key === 'pts');
      const trendSeries =
        activePlayer.games.length >= 2
          ? activePlayer.games.slice(0, Math.min(12, activePlayer.games.length)).reverse().map((g) => g.points)
          : [];
      return {
        name: activePlayer.name,
        subtitle: `${activePlayer.teamAbbr} · ${activePlayer.position} · Total ${activePlayer.games.length} PJ`,
        id: activePlayer.id,
        countA: sliceA.length,
        countB: sliceB.length,
        spanA:
          sliceA.length > 0
            ? `${formatShortDate(sliceA[sliceA.length - 1].date)} – ${formatShortDate(sliceA[0].date)}`
            : 'Sin partidos',
        spanB:
          sliceB.length > 0
            ? `${formatShortDate(sliceB[sliceB.length - 1].date)} – ${formatShortDate(sliceB[0].date)}`
            : 'Sin partidos',
        trendSeries,
        trendRefValue: ptsRow?.rangeBValue,
        trendLabel: 'PTS últimos 12 PJ vs Tramo B',
        trendSignedZero: false,
        rows,
        insights,
        plainInsights,
      };
    }

    if (entityType === 'team' && activeTeam) {
      const sliceA = sliceGamesByRange(activeTeam.games, rangeA);
      const sliceB = sliceGamesByRange(activeTeam.games, rangeB);
      const { rows, insights } = compareTeamSlices(sliceA, sliceB);
      const plainInsights = computePlainComparisonInsights('team', rows);
      const diffRow = rows.find((r) => r.key === 'diff');
      const trendSeries =
        activeTeam.games.length >= 2
          ? activeTeam.games.slice(0, Math.min(12, activeTeam.games.length)).reverse().map((g) => g.differential)
          : [];
      return {
        name: activeTeam.name,
        subtitle: `Conf. ${activeTeam.conference} · Balance ${activeTeam.wins}-${activeTeam.losses}`,
        id: activeTeam.id,
        countA: sliceA.length,
        countB: sliceB.length,
        spanA:
          sliceA.length > 0
            ? `${formatShortDate(sliceA[sliceA.length - 1].date)} – ${formatShortDate(sliceA[0].date)}`
            : 'Sin partidos',
        spanB:
          sliceB.length > 0
            ? `${formatShortDate(sliceB[sliceB.length - 1].date)} – ${formatShortDate(sliceB[0].date)}`
            : 'Sin partidos',
        trendSeries,
        trendRefValue: diffRow?.rangeBValue,
        trendLabel: 'Diferencial últimos 12 PJ vs 0',
        trendSignedZero: true,
        rows,
        insights,
        plainInsights,
      };
    }

    return null;
  }, [
    compViewMode,
    entityType,
    activePlayer,
    activeTeam,
    rangeA,
    rangeB,
    playerHistory,
    teamHistory,
    histScope,
    histSeasonA,
    histSeasonB,
  ]);

  const getRowBenchmark = (key: string): MetricBenchmark | undefined => {
    if (entityType === 'player') {
      switch (key) {
        case 'min':
          return benchmarks.player.min;
        case 'pts':
          return benchmarks.player.pts;
        case 'reb':
          return benchmarks.player.reb;
        case 'oreb':
          return benchmarks.player.oreb;
        case 'ast':
          return benchmarks.player.ast;
        case 'stocks':
          return benchmarks.player.stocks;
        case 'usgEst':
          return benchmarks.player.usgPct;
        case 'tsPct':
          return benchmarks.player.tsPct;
        case 'efgPct':
          return benchmarks.player.efgPct;
        case 'gmSc':
          return benchmarks.player.gmSc;
        default:
          return undefined;
      }
    }
    switch (key) {
      case 'pf':
        return benchmarks.team.avgPointsFor;
      case 'pa':
        return benchmarks.team.avgPointsAgainst;
      case 'diff':
        return benchmarks.team.differential;
      case 'offRtg':
        return benchmarks.team.offRtg;
      case 'defRtg':
        return benchmarks.team.defRtg;
      case 'netRtg':
        return benchmarks.team.netRtg;
      case 'pace':
        return benchmarks.team.pace;
      case 'efgPct':
        return benchmarks.team.efgPct;
      case 'tsPct':
        return benchmarks.team.tsPct;
      case 'orebPct':
        return benchmarks.team.orebPct;
      case 'tovPct':
        return benchmarks.team.tovPct;
      default:
        return undefined;
    }
  };

  const swapRanges = () => {
    if (compViewMode === 'historical') {
      setHistSeasonA(histSeasonB);
      setHistSeasonB(histSeasonA);
      return;
    }
    setRangeA(rangeB);
    setRangeB(rangeA);
  };

  const activeTakeaways =
    experienceMode === 'simple'
      ? comparison?.plainInsights || []
      : comparison?.insights || [];

  const allowedComparisonRows = useMemo(
    () => (comparison?.rows || []).filter((r) => isMetricAllowed(r.key)),
    [comparison, isMetricAllowed]
  );

  useEffect(() => {
    if (experienceMode === 'simple') {
      setMetricLayer('all');
    }
  }, [experienceMode]);

  const handleBuildRangeSnapshot = async () => {
    if (!comparison) {
      throw new Error('Sin comparativa activa');
    }
    const visibleLayerRows = allowedComparisonRows.filter(
      (r) => metricLayer === 'all' || r.group === metricLayer
    );
    const subjectTeamAbbr =
      entityType === 'player'
        ? activePlayer?.teamAbbr
        : activeTeam?.abbreviation;
    const slug = comparison.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const filename = `radarnba-tramos-${slug || 'comparativa'}.png`;

    let winsA = 0;
    let winsB = 0;
    for (const r of visibleLayerRows) {
      if (Math.abs(r.pctDiff) < 0.5 && Math.abs(r.absDiff) < 0.05) continue;
      const aBetter = r.inverseGood ? r.absDiff < 0 : r.absDiff > 0;
      if (aBetter) winsA += 1;
      else winsB += 1;
    }

    return buildComparisonSnapshotBlob({
      filename,
      categoryTag: 'COMPARADOR DE TRAMOS TEMPORALES',
      title: `${comparison.name} — Evolución entre Tramos`,
      subtitle: comparison.subtitle,
      editorialVerdictLabel: 'VEREDICTO EDITORIAL · EVOLUCIÓN ENTRE TRAMOS',
      editorialVerdictTone:
        winsA > winsB ? 'positive' : winsB > winsA ? 'warning' : 'accent',
      editorialVerdict:
        [activeTakeaways[0], activeTakeaways[1]].filter(Boolean).join(' · ') ||
        `${comparison.name}: Tramo A (${comparison.countA} PJ) mejora en ${winsA} de ${visibleLayerRows.length} métricas respecto a Tramo B (${comparison.countB} PJ).`,
      verdictLabel: 'LECTURA CLAVE DEL CAMBIO DE TRAMO',
      verdictPrimary:
        activeTakeaways[0] ||
        `Tramo A domina en ${winsA} métricas frente a ${winsB} de Tramo B`,
      verdictPrimaryTone:
        winsA > winsB ? 'positive' : winsB > winsA ? 'warning' : 'accent',
      verdictSecondary: activeTakeaways[1] || `${visibleLayerRows.length} métricas evaluadas`,
      sideA: {
        headerLabel: 'TRAMO A (MUESTRA RECIENTE / FOCO)',
        accentTone: 'orange',
        headlineTitle: `${comparison.countA} Partidos Jugados`,
        headlineValue: `${winsA} vent.`,
        headlineSubtext: comparison.spanA,
        items: [
          {
            name: comparison.name,
            teamAbbr: subjectTeamAbbr,
            detail: `Ventana: ${comparison.spanA}`,
            badgeText: `${comparison.countA} PJ`,
            badgeTone: 'accent',
          },
        ],
      },
      sideB: {
        headerLabel: 'TRAMO B (BASE DE REFERENCIA)',
        accentTone: 'sky',
        headlineTitle: `${comparison.countB} Partidos Jugados`,
        headlineValue: `${winsB} vent.`,
        headlineSubtext: comparison.spanB,
        items: [
          {
            name: comparison.name,
            teamAbbr: subjectTeamAbbr,
            detail: `Referencia: ${comparison.spanB}`,
            badgeText: `${comparison.countB} PJ`,
            badgeTone: 'sky',
          },
        ],
      },
      breakdownTitle: 'COMPARATIVA MÉTRICA A MÉTRICA (TRAMO A VS TRAMO B)',
      colALabel: `TRAMO A (${comparison.countA} PJ)`,
      colBLabel: `TRAMO B (${comparison.countB} PJ)`,
      colDeltaLabel: 'DIFERENCIA (A − B)',
      rows: visibleLayerRows.slice(0, 16).map((r) => {
        const tied = Math.abs(r.absDiff) < 0.05;
        const isGood = r.inverseGood ? r.absDiff < 0 : r.absDiff > 0;
        const denom = Math.abs(r.rangeAValue) + Math.abs(r.rangeBValue);
        const shareA =
          denom > 0
            ? Math.max(12, Math.min(88, (Math.abs(r.rangeAValue) / denom) * 100))
            : 50;
        return {
          label: r.label,
          valAText: `${r.rangeAValue.toFixed(1)}${r.unit}`,
          valBText: `${r.rangeBValue.toFixed(1)}${r.unit}`,
          deltaText: `${formatSigned(r.absDiff, 1)}${r.unit} (${formatSigned(
            r.pctDiff,
            1
          )}%)`,
          deltaTone: tied ? 'muted' : isGood ? 'positive' : 'negative',
          winner: tied ? 'tie' : isGood ? 'A' : 'B',
          shareA,
        };
      }),
      footerNote: `Comparativa generada con ${comparison.countA} PJ (Tramo A) frente a ${comparison.countB} PJ (Tramo B)`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Row 1: Homogeneous 4-Column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-[#1E293B] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[#1E293B] lg:[&>*]:border-b-0 lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0">
        <div className="p-3.5 sm:p-4">
          <p className="text-xs text-slate-400 truncate">
            {experienceMode === 'simple' ? 'Jugador o equipo' : 'Sujeto comparado'}
          </p>
          <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
            {comparison && (
              <EntityBadge
                entityType={entityType}
                entityId={comparison.id}
                name={comparison.name}
                teamAbbr={
                  entityType === 'player'
                    ? activePlayer?.teamAbbr
                    : activeTeam?.abbreviation
                }
                headshotUrl={activePlayer?.headshotUrl}
                logoUrl={activeTeam?.logoUrl}
                showTeamBadge={entityType === 'player'}
                size="sm"
              />
            )}
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-semibold text-slate-100 truncate leading-tight">
                {comparison?.name || '—'}
              </p>
              <p className="mt-0.5 text-[11px] sm:text-xs text-slate-400 truncate">
                {comparison?.subtitle || 'Selecciona jugador o equipo'}
              </p>
            </div>
          </div>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-400">
            <span className="truncate">
              {experienceMode === 'simple'
                ? 'Tramo A (Análisis)'
                : 'Muestra Tramo A'}
            </span>
            <MetricInfoTooltip helpKey="windowAvg" align="right" />
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-orange-400">
            {comparison?.countA ?? 0} PJ
          </p>
          <p className="mt-1 text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 truncate">
            {comparison?.spanA}
          </p>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-400">
            <span className="truncate">
              {experienceMode === 'simple'
                ? 'Tramo B (Referencia)'
                : 'Muestra Tramo B'}
            </span>
            <MetricInfoTooltip helpKey="baselineAvg" />
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-200">
            {comparison?.countB ?? 0} PJ
          </p>
          <p className="mt-1 text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 truncate">
            {comparison?.spanB}
          </p>
        </div>
        <div className="p-3.5 sm:p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <p className="text-xs text-slate-400 truncate">Tendencia y Ficha</p>
            {comparison && comparison.trendSeries.length >= 2 && (
              <MiniSparkline
                values={comparison.trendSeries}
                referenceValue={comparison.trendRefValue}
                signedZero={comparison.trendSignedZero}
                width={62}
                height={18}
                positiveIsGood
                title={comparison.trendLabel}
              />
            )}
          </div>
          <button
            type="button"
            disabled={!comparison}
            onClick={() =>
              comparison && onInspectEntity(entityType, comparison.id)
            }
            className="min-h-[36px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold bg-[#182338] hover:bg-[#1E293B] border border-[#283548] rounded-lg text-slate-100 transition-colors whitespace-nowrap text-center truncate"
          >
            Ver partido a partido
          </button>
        </div>
      </div>

      {/* Row 2: Homogeneous Searchable Selector & Range Configuration Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[#1E293B]">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg self-start shrink-0">
              <button
                type="button"
                onClick={() => handleModeChange('player')}
                className={`min-h-[28px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  entityType === 'player'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Comparar Jugador
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('team')}
                className={`min-h-[28px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  entityType === 'team'
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Comparar Equipo
              </button>
            </div>

            {/* Mode Switcher: Tramos 2026-27 vs Temporadas Históricas */}
            <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg self-start shrink-0">
              <button
                type="button"
                onClick={() => setCompViewMode('slices')}
                className={`min-h-[28px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  compViewMode === 'slices'
                    ? 'bg-sky-500/20 text-sky-300 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Tramos 2026-27
              </button>
              <button
                type="button"
                onClick={() => setCompViewMode('historical')}
                className={`min-h-[28px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  compViewMode === 'historical'
                    ? 'bg-orange-500/20 text-orange-300 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Temporadas Históricas</span>
              </button>
            </div>

            {/* Searchable Combobox Dropdown */}
            <div ref={pickerRef} className="relative w-full sm:max-w-sm">
              <button
                type="button"
                onClick={() => setDropdownOpen((prev) => !prev)}
                className="w-full h-9 flex items-center justify-between gap-2 px-3 text-xs font-medium bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] focus:border-orange-500 rounded-md text-slate-100 transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  {entityType === 'player' && activePlayer && (
                    <PlayerAvatar
                      playerId={activePlayer.id}
                      name={activePlayer.name}
                      headshotUrl={activePlayer.headshotUrl}
                      teamAbbr={activePlayer.teamAbbr}
                      size="xs"
                    />
                  )}
                  {entityType === 'team' && activeTeam && (
                    <TeamLogo
                      abbr={activeTeam.abbreviation}
                      teamId={activeTeam.id}
                      logoUrl={activeTeam.logoUrl}
                      size="xs"
                      framed
                    />
                  )}
                  <span className="truncate">
                    {entityType === 'player' && activePlayer
                      ? `${activePlayer.name} · ${activePlayer.teamAbbr} (${activePlayer.games.length} PJ)`
                      : entityType === 'team' && activeTeam
                      ? `${activeTeam.name} · ${activeTeam.abbreviation} (${activeTeam.wins}-${activeTeam.losses})`
                      : 'Seleccionar...'}
                  </span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                    dropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {dropdownOpen && (
                <div className="absolute left-0 right-0 mt-1.5 z-40 bg-[#0B1120] border border-[#283548] rounded-lg shadow-2xl overflow-hidden">
                  <div className="p-2 border-b border-[#1E293B] relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setDropdownOpen(false);
                        } else if (e.key === 'Enter') {
                          if (entityType === 'player' && filteredLocalPlayers[0]) {
                            setSelectedId(filteredLocalPlayers[0].id);
                            setDropdownOpen(false);
                          } else if (entityType === 'team' && filteredLocalTeams[0]) {
                            setSelectedId(filteredLocalTeams[0].id);
                            setDropdownOpen(false);
                          }
                        }
                      }}
                      placeholder={
                        entityType === 'player'
                          ? 'Escribe nombre o equipo (ej. Jokic, Aldama, BOS)...'
                          : 'Escribe nombre o abreviatura del equipo...'
                      }
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-[#131C2E] border border-[#1E293B] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                    />
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-[#1E293B]/60">
                    {entityType === 'player' ? (
                      <>
                        {filteredLocalPlayers.map((p) => {
                          const isSelected = p.id === activePlayer?.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setSelectedId(p.id);
                                setDropdownOpen(false);
                              }}
                              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                isSelected
                                  ? 'bg-orange-500/15 text-orange-300 font-semibold'
                                  : 'text-slate-200 hover:bg-[#131C2E]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <PlayerAvatar
                                  playerId={p.id}
                                  name={p.name}
                                  headshotUrl={p.headshotUrl}
                                  teamAbbr={p.teamAbbr}
                                  size="xs"
                                />
                                <div className="truncate">
                                  <span>{p.name}</span>
                                  <span className="text-slate-400 ml-1.5">
                                    · {p.teamAbbr} · {p.position}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="font-mono text-[11px] text-slate-400">
                                  {p.games.length} PJ
                                </span>
                                {isSelected && (
                                  <Check className="w-3.5 h-3.5 text-orange-400" />
                                )}
                              </div>
                            </button>
                          );
                        })}

                        {(searchingRemote || extraRemotePlayers.length > 0) && (
                          <div className="bg-[#0F172A]">
                            <div className="px-3 py-1.5 text-[11px] font-medium text-slate-400 bg-[#131C2E]/70">
                              {searchingRemote
                                ? 'Buscando en toda la NBA...'
                                : 'Más jugadores en la NBA (pulsar para cargar):'}
                            </div>
                            {extraRemotePlayers.map((rp) => (
                              <button
                                key={rp.id}
                                type="button"
                                disabled={importingId === rp.id}
                                onClick={async () => {
                                  setImportingId(rp.id);
                                  try {
                                    const loaded = await onAddExternalPlayer(rp);
                                    if (loaded) {
                                      setSelectedId(loaded.id);
                                      setDropdownOpen(false);
                                    }
                                  } finally {
                                    setImportingId(null);
                                  }
                                }}
                                className="w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 text-slate-200 hover:bg-[#182338] transition-colors"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <PlayerAvatar
                                    playerId={rp.id}
                                    name={rp.name}
                                    teamAbbr={rp.teamAbbr}
                                    size="xs"
                                  />
                                  <span className="truncate">
                                    {rp.name}{' '}
                                    <span className="text-slate-400">
                                      · {rp.teamAbbr} · {rp.position}
                                    </span>
                                  </span>
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] text-orange-400 shrink-0">
                                  <Plus className="w-3 h-3" />
                                  {importingId === rp.id ? 'Cargando...' : 'Cargar'}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        {filteredLocalPlayers.length === 0 &&
                          !searchingRemote &&
                          extraRemotePlayers.length === 0 && (
                            <div className="px-3 py-6 text-center text-xs text-slate-400">
                              Sin coincidencias para "{searchQuery}".
                            </div>
                          )}
                      </>
                    ) : (
                      <>
                        {filteredLocalTeams.map((t) => {
                          const isSelected = t.id === activeTeam?.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                setSelectedId(t.id);
                                setDropdownOpen(false);
                              }}
                              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                isSelected
                                  ? 'bg-orange-500/15 text-orange-300 font-semibold'
                                  : 'text-slate-200 hover:bg-[#131C2E]'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <TeamLogo
                                  abbr={t.abbreviation}
                                  teamId={t.id}
                                  logoUrl={t.logoUrl}
                                  size="xs"
                                  framed
                                />
                                <span className="truncate">
                                  {t.name}{' '}
                                  <span className="text-slate-400">
                                    · {t.abbreviation} · Conf. {t.conference}
                                  </span>
                                </span>
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="font-mono text-[11px] text-slate-400">
                                  {t.wins}-{t.losses}
                                </span>
                                {isSelected && (
                                  <Check className="w-3.5 h-3.5 text-orange-400" />
                                )}
                              </div>
                            </button>
                          );
                        })}
                        {filteredLocalTeams.length === 0 && (
                          <div className="px-3 py-6 text-center text-xs text-slate-400">
                            Ningún equipo coincide con "{searchQuery}".
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={swapRanges}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] rounded-lg text-slate-200 transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-orange-400" />
            <span>
              {compViewMode === 'historical'
                ? 'Intercambiar Temporada A y B'
                : 'Intercambiar Tramo A y Tramo B'}
            </span>
          </button>
        </div>

        {compViewMode === 'historical' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <History className="w-4 h-4 text-orange-400" />
                <span>
                  Enfrenta cualquier curso de la carrera (o su Peak / Media histórica)
                </span>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                {(
                  [
                    { id: 'regular', label: 'Temporada Regular' },
                    { id: 'playoffs', label: 'Playoffs' },
                  ] as const
                ).map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setHistScope(sc.id)}
                    className={`min-h-[26px] px-2.5 py-0.5 text-xs font-medium rounded-md transition-colors ${
                      histScope === sc.id
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>

            {loadingHistory ? (
              <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-300 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                <Loader2 className="w-4 h-4 text-orange-400 animate-spin" />
                <span>Cargando temporadas históricas NBA...</span>
              </div>
            ) : historicalSeasonOptions.seasons.length === 0 ? (
              <div className="py-5 px-4 text-center text-xs text-amber-300 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                No hay partidos registrados en{' '}
                {histScope === 'playoffs' ? 'Playoffs' : 'Temporada Regular'} para esta selección.
                Prueba cambiando el conmutador a Temporada Regular.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-orange-400">
                    Temporada A (Curso foco — ej. 2026-27 o año concreto)
                  </label>
                  <select
                    value={histSeasonA}
                    onChange={(e) => setHistSeasonA(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                  >
                    <optgroup label="Referencias agregadas">
                      {historicalSeasonOptions.special.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Temporadas NBA">
                      {historicalSeasonOptions.seasons.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Temporada B (Base histórica — ej. Media de Carrera, Peak u otro año)
                  </label>
                  <select
                    value={histSeasonB}
                    onChange={(e) => setHistSeasonB(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                  >
                    <optgroup label="Referencias agregadas">
                      {historicalSeasonOptions.special.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Temporadas NBA">
                      {historicalSeasonOptions.seasons.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
              </div>
            )}
          </div>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Tramo A */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-orange-400">
              {experienceMode === 'simple'
                ? '1. Elige el Tramo A (ej. sus últimos partidos o jugando en casa)'
                : 'Tramo A (Ventana de análisis)'}
            </label>
            <select
              value={rangeA.preset}
              onChange={(e) => {
                const preset = e.target.value as RangePreset;
                setRangeA({
                  preset,
                  startDate: rangeA.startDate || availableDates.mid,
                  endDate: rangeA.endDate || availableDates.max,
                });
              }}
              className="w-full h-9 px-3 text-xs bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
            >
              {PRESET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {rangeA.preset === 'custom_dates' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="block text-[11px] text-slate-400 mb-1">Desde</span>
                  <input
                    type="date"
                    value={rangeA.startDate}
                    min={availableDates.min}
                    max={availableDates.max}
                    onChange={(e) =>
                      setRangeA((prev) => ({ ...prev, startDate: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 text-xs font-mono bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100"
                  />
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400 mb-1">Hasta</span>
                  <input
                    type="date"
                    value={rangeA.endDate}
                    min={availableDates.min}
                    max={availableDates.max}
                    onChange={(e) =>
                      setRangeA((prev) => ({ ...prev, endDate: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 text-xs font-mono bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Tramo B */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-300">
              {experienceMode === 'simple'
                ? '2. Elige el Tramo B con el que comparar (ej. toda la temporada)'
                : 'Tramo B (Base de comparación)'}
            </label>
            <select
              value={rangeB.preset}
              onChange={(e) => {
                const preset = e.target.value as RangePreset;
                setRangeB({
                  preset,
                  startDate: rangeB.startDate || availableDates.min,
                  endDate: rangeB.endDate || availableDates.mid,
                });
              }}
              className="w-full h-9 px-3 text-xs bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
            >
              {PRESET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {rangeB.preset === 'custom_dates' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="block text-[11px] text-slate-400 mb-1">Desde</span>
                  <input
                    type="date"
                    value={rangeB.startDate}
                    min={availableDates.min}
                    max={availableDates.max}
                    onChange={(e) =>
                      setRangeB((prev) => ({ ...prev, startDate: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 text-xs font-mono bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100"
                  />
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400 mb-1">Hasta</span>
                  <input
                    type="date"
                    value={rangeB.endDate}
                    min={availableDates.min}
                    max={availableDates.max}
                    onChange={(e) =>
                      setRangeB((prev) => ({ ...prev, endDate: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 text-xs font-mono bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
        )}

        {/* Automated Takeaways */}
        {comparison && activeTakeaways.length > 0 && (
          <div className="pt-3 border-t border-[#1E293B]">
            <p className="text-xs font-semibold text-slate-200 mb-1.5">
              {experienceMode === 'simple'
                ? 'Resumen en claro de las diferencias entre ambos tramos:'
                : 'Conclusiones estadísticas del cruce:'}
            </p>
            <ul className="space-y-1 text-xs text-slate-300 leading-relaxed">
              {activeTakeaways.map((ins, idx) => (
                <li key={idx}>· {ins}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Row 3: Homogeneous Comparison Table with Basic / Advanced Layer Filter */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden">
        {comparison && allowedComparisonRows.length > 0 && (
          <div className="px-4 py-3 border-b border-[#1E293B] bg-[#0F172A]/40 flex flex-wrap items-center justify-between gap-3">
            {experienceMode === 'simple' ? (
              <span className="text-xs text-slate-300">
                Mostrando{' '}
                <strong className="text-slate-100 font-mono tabular-nums">
                  {allowedComparisonRows.length}
                </strong>{' '}
                estadísticas básicas activas en Modo Sencillo frente a la{' '}
                <strong className="text-slate-100">Media de la NBA</strong>.
              </span>
            ) : (
              <span className="text-xs text-slate-400">
                Capas estadísticas comparadas:{' '}
                <strong className="text-slate-200 font-mono tabular-nums">
                  {allowedComparisonRows.length}
                </strong>{' '}
                métricas ({allowedComparisonRows.filter((r) => r.group === 'basic').length} básicas ·{' '}
                {allowedComparisonRows.filter((r) => r.group === 'advanced').length} avanzadas y 4 factores)
              </span>
            )}

            <div className="flex flex-wrap items-center gap-2 max-w-full">
              {experienceMode === 'advanced' && (
                <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto no-scrollbar max-w-full">
                  {(
                    [
                      {
                        id: 'basic',
                        label: `1. Básicas (${allowedComparisonRows.filter((r) => r.group === 'basic').length})`,
                      },
                      {
                        id: 'advanced',
                        label: `2. Avanzadas y 4 Factores (${allowedComparisonRows.filter((r) => r.group === 'advanced').length})`,
                      },
                      { id: 'all', label: `Todas (${allowedComparisonRows.length})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMetricLayer(tab.id)}
                      className={`min-h-[28px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        metricLayer === tab.id
                          ? 'bg-orange-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {experienceMode === 'simple' && (
                <button
                  type="button"
                  onClick={onSwitchToAdvanced}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] rounded-lg text-orange-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Pasar a Modo Avanzado</span>
                </button>
              )}

              <ExportImageButton
                onBuildImage={handleBuildRangeSnapshot}
                disabled={
                  !comparison || comparison.countA === 0 || comparison.countB === 0
                }
              />
            </div>
          </div>
        )}

        {!comparison || comparison.countA === 0 || comparison.countB === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-slate-200">
              Uno de los tramos seleccionados no contiene partidos jugados ({comparison?.countA ?? 0} PJ vs {comparison?.countB ?? 0} PJ).
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Amplía las fechas seleccionadas o cambia la muestra temporal arriba a Continuo o 2025-26 Completa para contar con mayor histórico.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Head-to-Head Comparison Cards (< md) */}
            <div className="md:hidden divide-y divide-[#1E293B]">
              {allowedComparisonRows
                .filter((r) => metricLayer === 'all' || r.group === metricLayer)
                .map((r) => {
                  const isGood = r.inverseGood ? r.absDiff <= 0 : r.absDiff >= 0;
                  const barWidth = Math.min(100, Math.abs(r.pctDiff) * 2.2);
                  const significant =
                    Math.abs(r.pctDiff) >= 8 || Math.abs(r.absDiff) >= 2.5;
                  const bench = getRowBenchmark(r.key);
                  const evalLeague = bench
                    ? evaluateVsLeague(r.rangeAValue, bench)
                    : null;

                  return (
                    <div key={r.key} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="inline-flex items-center gap-1.5 font-medium text-sm text-slate-100">
                            <span className="truncate">
                              {experienceMode === 'simple'
                                ? SIMPLE_ROW_LABELS[r.key] || r.label
                                : r.label}
                            </span>
                            <MetricInfoTooltip
                              helpKey={r.key}
                              fallbackTitle={r.label}
                              align="left"
                            />
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {evalLeague ? (
                              <>
                                <span className={evalLeague.textClass}>
                                  {evalLeague.tierLabel}
                                </span>
                                <span> · Media NBA {evalLeague.avgFormatted}</span>
                              </>
                            ) : r.group === 'advanced' ? (
                              'Avanzada / Eficiencia'
                            ) : (
                              'Estadística básica'
                            )}
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div
                            className={`text-xs font-semibold ${
                              Math.abs(r.pctDiff) < 0.5
                                ? 'text-slate-400'
                                : isGood
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {r.absDiff > 0.05 ? '▲ ' : r.absDiff < -0.05 ? '▼ ' : ''}
                            {formatSigned(r.pctDiff, 1, '%')}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {formatSigned(r.absDiff, 1, r.unit === '%' ? ' pp' : '')}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 bg-[#0B1120]/70 border border-[#1E293B]/80 rounded-lg px-3 py-2 text-xs">
                        <div>
                          <span className="text-[11px] text-slate-400">
                            Tramo A ({comparison.countA} PJ)
                          </span>
                          <div className="font-mono tabular-nums font-semibold text-sm text-orange-300 mt-0.5">
                            {r.rangeAValue.toFixed(1)}
                            {r.unit === '%' ? '%' : ''}
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] text-slate-400">
                            Tramo B ({comparison.countB} PJ)
                          </span>
                          <div className="font-mono tabular-nums text-sm text-slate-200 mt-0.5">
                            {r.rangeBValue.toFixed(1)}
                            {r.unit === '%' ? '%' : ''}
                          </div>
                        </div>
                      </div>

                      <div className="relative h-2 w-full bg-[#0B1120] border border-[#1E293B]/70 rounded overflow-hidden">
                        <div className="absolute inset-y-0 left-1/2 w-px bg-slate-500/50 z-10" />
                        {Math.abs(r.pctDiff) >= 0.5 && (
                          <div
                            className={`absolute inset-y-0 rounded-sm transition-all ${
                              !significant
                                ? 'bg-slate-500/80'
                                : isGood
                                ? 'bg-emerald-500'
                                : 'bg-rose-500'
                            }`}
                            style={{
                              left: isGood ? '50%' : `${50 - Math.min(48, Math.max(4, barWidth * 0.48))}%`,
                              width: `${Math.min(48, Math.max(4, barWidth * 0.48))}%`,
                            }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* Desktop Full Comparison Table (md+) */}
            <div className="hidden md:block overflow-auto max-h-[68vh]">
              <table className="w-full table-fixed text-left border-collapse">
                <colgroup>
                  <col className="w-[32%]" />
                  <col className="w-[14%]" />
                  <col className="w-[14%]" />
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[16%]" />
                </colgroup>
                <thead className={STICKY_THEAD_CLASS}>
                  <tr className="text-xs text-slate-400">
                    <SortableTh
                      label="Apartado estadístico"
                      active={compSortKey === 'label'}
                      asc={compSortAsc}
                      onSort={() => toggleCompSort('label')}
                      align="left"
                      className="py-2.5 pl-4 pr-2"
                      customHelp={{
                        title: 'Qué estamos comparando',
                        simpleDesc:
                          'Cada fila enfrenta el promedio del jugador o equipo en el Tramo A frente al Tramo B y muestra su nivel frente a la media NBA.',
                        calculation:
                          'Pasa el ratón por el icono (i) a la derecha de cada métrica para ver su significado y fórmula exacta.',
                      }}
                    />
                    <SortableTh
                      label={`Tramo A (${comparison.countA} PJ)`}
                      active={compSortKey === 'rangeA'}
                      asc={compSortAsc}
                      onSort={() => toggleCompSort('rangeA')}
                      align="right"
                      className="py-2.5 px-2.5"
                      customHelp={{
                        title: 'Promedio en el Tramo A',
                        simpleDesc:
                          'Sus números medios durante el primer periodo seleccionado arriba (color naranja).',
                        calculation:
                          'Suma o agregación ponderada de las hojas de partido dentro del filtro del Tramo A dividida por sus PJ.',
                      }}
                    />
                    <SortableTh
                      label={`Tramo B (${comparison.countB} PJ)`}
                      active={compSortKey === 'rangeB'}
                      asc={compSortAsc}
                      onSort={() => toggleCompSort('rangeB')}
                      align="right"
                      className="py-2.5 px-2.5"
                      customHelp={{
                        title: 'Promedio en el Tramo B',
                        simpleDesc:
                          'Sus números medios durante el periodo de referencia con el que comparas.',
                        calculation:
                          'Suma o agregación ponderada de las hojas de partido dentro del filtro del Tramo B dividida por sus PJ.',
                      }}
                    />
                    <SortableTh
                      label="Diferencia"
                      helpKey="absDiff"
                      active={compSortKey === 'absDiff'}
                      asc={compSortAsc}
                      onSort={() => toggleCompSort('absDiff')}
                      align="right"
                      className="py-2.5 px-2.5"
                    />
                    <SortableTh
                      label={experienceMode === 'simple' ? 'Cambio %' : 'Variación %'}
                      helpKey="pctDelta"
                      active={compSortKey === 'pctDiff'}
                      asc={compSortAsc}
                      onSort={() => toggleCompSort('pctDiff')}
                      align="right"
                      className="py-2.5 px-2.5"
                    />
                    <SortableTh
                      label="Impacto"
                      active={compSortKey === 'impact'}
                      asc={compSortAsc}
                      onSort={() => toggleCompSort('impact')}
                      align="left"
                      className="py-2.5 pl-2.5 pr-4"
                      customHelp={{
                        title: 'Tamaño visual del cambio',
                        simpleDesc:
                          'Cuanto más larga es la barra verde o roja, mayor es el salto entre el Tramo A y el Tramo B.',
                        calculation:
                          'Longitud proporcional a |Variación %| × 2.2 (acotada al 100%); verde si mejora y rojo si empeora.',
                      }}
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-xs lg:text-sm">
                  {(() => {
                    const baseRows = allowedComparisonRows.filter(
                      (r) => metricLayer === 'all' || r.group === metricLayer
                    );
                    const displayRows = !compSortKey
                      ? baseRows
                      : sortRows(
                          baseRows,
                          (r) => {
                            const lbl =
                              experienceMode === 'simple'
                                ? SIMPLE_ROW_LABELS[r.key] || r.label
                                : r.label;
                            switch (compSortKey) {
                              case 'label':
                                return lbl;
                              case 'rangeA':
                                return r.rangeAValue;
                              case 'rangeB':
                                return r.rangeBValue;
                              case 'absDiff':
                                return r.absDiff;
                              case 'pctDiff':
                                return r.pctDiff;
                              case 'impact':
                                return Math.abs(r.pctDiff);
                            }
                          },
                          compSortAsc
                        );
                    return displayRows;
                  })().map((r) => {
                      const isGood = r.inverseGood ? r.absDiff <= 0 : r.absDiff >= 0;
                      const barWidth = Math.min(100, Math.abs(r.pctDiff) * 2.2);
                      const significant =
                        Math.abs(r.pctDiff) >= 8 || Math.abs(r.absDiff) >= 2.5;
                      const bench = getRowBenchmark(r.key);
                      const evalLeague = bench
                        ? evaluateVsLeague(r.rangeAValue, bench)
                        : null;
                      const labelText =
                        experienceMode === 'simple'
                          ? SIMPLE_ROW_LABELS[r.key] || r.label
                          : r.label;

                      return (
                        <tr key={r.key} className="hover:bg-[#182338] transition-colors">
                          <td className="py-1.5 pl-4 pr-2">
                            <div className="flex items-center gap-1.5 font-medium text-slate-100 min-w-0">
                              <span className="truncate" title={labelText}>
                                {labelText}
                              </span>
                              <MetricInfoTooltip
                                helpKey={r.key}
                                fallbackTitle={r.label}
                                align="left"
                                iconClassName="w-3.5 h-3.5 shrink-0"
                              />
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {evalLeague ? (
                                <>
                                  <span className={evalLeague.textClass}>
                                    {evalLeague.tierLabel}
                                  </span>
                                  <span> · Media NBA {evalLeague.avgFormatted}</span>
                                </>
                              ) : r.group === 'advanced' ? (
                                'Avanzada / Eficiencia'
                              ) : (
                                'Estadística básica'
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold text-orange-300 whitespace-nowrap">
                            {r.rangeAValue.toFixed(1)}
                            {r.unit === '%' ? '%' : ''}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                            {r.rangeBValue.toFixed(1)}
                            {r.unit === '%' ? '%' : ''}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={
                                Math.abs(r.absDiff) < 0.1
                                  ? 'text-slate-400'
                                  : isGood
                                  ? 'text-emerald-400 font-medium'
                                  : 'text-rose-400 font-medium'
                              }
                            >
                              {formatSigned(r.absDiff, 1, r.unit === '%' ? ' pp' : '')}
                            </span>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={
                                Math.abs(r.pctDiff) < 0.5
                                  ? 'text-slate-400'
                                  : isGood
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }
                            >
                              {r.absDiff > 0.05 ? '▲ ' : r.absDiff < -0.05 ? '▼ ' : ''}
                              {formatSigned(r.pctDiff, 1, '%')}
                            </span>
                          </td>
                          <td className="py-1.5 pl-2.5 pr-4">
                            <div className="relative h-2 w-full bg-[#0B1120] border border-[#1E293B]/70 rounded overflow-hidden">
                              <div className="absolute inset-y-0 left-1/2 w-px bg-slate-500/55 z-10" />
                              {Math.abs(r.pctDiff) >= 0.5 && (
                                <div
                                  className={`absolute inset-y-0 rounded-sm transition-all ${
                                    !significant
                                      ? 'bg-slate-500/80'
                                      : isGood
                                      ? 'bg-emerald-500'
                                      : 'bg-rose-500'
                                  }`}
                                  style={{
                                    left: isGood
                                      ? '50%'
                                      : `${50 - Math.min(48, Math.max(4, barWidth * 0.48))}%`,
                                    width: `${Math.min(48, Math.max(4, barWidth * 0.48))}%`,
                                  }}
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BarChart2,
  ExternalLink,
  Filter,
  Layers,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import type { PlayerSummary, TeamSummary } from '../../types/nba';
import { mean, normalizeSearchText, round1, stdDev } from '../../utils/analytics';
import { calculatePearsonCorrelation } from '../../utils/correlationMatrixEngine';
import { extractUnifiedFilterOptions } from '../../utils/entityFilters';
import { buildSvgChartSnapshotBlob } from '../../utils/exportImageCard';
import {
  findScatterMetric,
  formatScatterMetricValue,
  resolvePlayerScatterMetricValue,
  type ScatterMetricDefinition,
} from '../../utils/scatterMetricsCatalog';
import {
  interpretPearsonCorrelation,
  PLAYER_PRESETS,
  PRESET_THEMES,
  type PresetThemeId,
} from '../../utils/scatterPresets';
import { NBA_TEAMS_MAP } from '../../utils/teamLogos';
import { ExportImageButton } from '../ExportImageButton';
import {
  formatSignedZ,
  GaussianDistributionChart,
  getSigmaZoneTextClass,
  type GaussianEntityPoint,
} from '../GaussianDistributionChart';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';
import {
  attachPlayerSnapshotData,
  DIVISIONS,
  isPlayerRookie,
  MetricInfoButton,
  renderMeanReferenceLabel,
  roundToMetricDecimals,
  TEAM_TO_DIV,
  type AdvSnapshotCacheMap,
  type HeroicSnapshotCacheMap,
} from './scatterHelpers';

import type { IndexedZeroCostAnalytics } from '../../utils/zeroCostClient';

export interface ScatterPlayersTabProps {
  players: PlayerSummary[];
  teams: TeamSummary[];
  leagueTeams2027: TeamSummary[];
  leaguePlayers2027: PlayerSummary[];
  playerAdvCache: AdvSnapshotCacheMap;
  heroicCache: HeroicSnapshotCacheMap;
  zeroCostData?: IndexedZeroCostAnalytics | null;
  seasonToken: string;
  groupedPlayerMetrics: Array<{ id: string; label: string; metrics: ScatterMetricDefinition[] }>;
  isMetricAllowed: (metricId: string) => boolean;
  recommendedMinGames: number;
  avgTeamGp: number;
  maxObservedGames: number;
  minGames: number;
  setMinGames: (n: number) => void;
  hasCustomMinGames: boolean;
  setHasCustomMinGames: (v: boolean) => void;
  minMpg: number;
  setMinMpg: (n: number) => void;
  playerChartMode: 'scatter' | 'gaussian';
  setPlayerChartMode: (m: 'scatter' | 'gaussian') => void;
  playerPresetId: string;
  setPlayerPresetId: (id: string) => void;
  playerMetricXId: string;
  setPlayerMetricXId: (id: string) => void;
  playerMetricYId: string;
  setPlayerMetricYId: (id: string) => void;
  playerMetricSizeId: string;
  setPlayerMetricSizeId: (id: string) => void;
  onInspectEntity: (type: 'player' | 'team', id: string) => void;
}

export default function ScatterPlayersTab({
  players,
  teams,
  leagueTeams2027,
  leaguePlayers2027,
  playerAdvCache,
  heroicCache,
  zeroCostData,
  seasonToken,
  groupedPlayerMetrics,
  isMetricAllowed,
  recommendedMinGames,
  avgTeamGp,
  maxObservedGames,
  minGames,
  setMinGames,
  hasCustomMinGames,
  setHasCustomMinGames,
  minMpg,
  setMinMpg,
  playerChartMode,
  setPlayerChartMode,
  playerPresetId,
  setPlayerPresetId,
  playerMetricXId,
  setPlayerMetricXId,
  playerMetricYId,
  setPlayerMetricYId,
  playerMetricSizeId,
  setPlayerMetricSizeId,
  onInspectEntity,
}: ScatterPlayersTabProps) {
  const [playerPresetTheme, setPlayerPresetTheme] = useState<PresetThemeId>('all');
  const [playerPosFilter, setPlayerPosFilter] = useState<'all' | 'G' | 'F' | 'C'>('all');
  const [playerConfFilter, setPlayerConfFilter] = useState<'all' | 'East' | 'West'>('all');
  const [playerDivFilter, setPlayerDivFilter] = useState<string>('all');
  const [playerTeamFilter, setPlayerTeamFilter] = useState<string>('all');
  const [playerCountryFilter, setPlayerCountryFilter] = useState<string>('all');
  const [playerBirthYearFilter, setPlayerBirthYearFilter] = useState<string>('all');
  const [onlyRookies, setOnlyRookies] = useState<boolean>(false);
  const [playerQuery, setPlayerQuery] = useState('');
  const [playerMeanScope, setPlayerMeanScope] = useState<'league' | 'filtered'>('league');
  const [hoveredEntity, setHoveredEntity] = useState<any>(null);
  const [hoveredGaussianId, setHoveredGaussianId] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [tooltipDismissed, setTooltipDismissed] = useState(false);

  const attachPlayerSnapshot = (p: PlayerSummary, tok: string) =>
    attachPlayerSnapshotData(p, tok, playerAdvCache, heroicCache, zeroCostData);

  const playerFilterOptions = useMemo(
    () => extractUnifiedFilterOptions(players, teams),
    [players, teams]
  );

  const availablePlayerDivisions = useMemo(() => {
    if (playerConfFilter === 'East') return ['Atlantic', 'Central', 'Southeast'];
    if (playerConfFilter === 'West') return ['Northwest', 'Pacific', 'Southwest'];
    return DIVISIONS;
  }, [playerConfFilter]);

  const availablePlayerTeams = useMemo(() => {
    return playerFilterOptions.teams.filter((t) => {
      const div = TEAM_TO_DIV[t.abbr];
      if (playerDivFilter !== 'all' && div !== playerDivFilter) return false;
      if (playerConfFilter === 'East' && !['Atlantic', 'Central', 'Southeast'].includes(div)) {
        return false;
      }
      if (playerConfFilter === 'West' && !['Northwest', 'Pacific', 'Southwest'].includes(div)) {
        return false;
      }
      return true;
    });
  }, [playerFilterOptions.teams, playerConfFilter, playerDivFilter]);

  // Active Player Metric Objects
  const playerMetricX = useMemo(
    () => findScatterMetric(playerMetricXId, 'player'),
    [playerMetricXId]
  );
  const playerMetricY = useMemo(
    () => findScatterMetric(playerMetricYId, 'player'),
    [playerMetricYId]
  );
  const playerMetricSize = useMemo(
    () =>
      playerMetricSizeId === 'none'
        ? null
        : findScatterMetric(playerMetricSizeId, 'player'),
    [playerMetricSizeId]
  );

  // Filtered Players for Scatter Plot with team colors & normalized bubble radius
  const filteredPlayers = useMemo(() => {
    const q = normalizeSearchText(playerQuery);
    const rows = players
      .filter((p) => {
        if (p.games.length < minGames) return false;
        const avgMin = mean(p.games.map((g) => g.minutes));
        if (avgMin < minMpg) return false;

        if (playerPosFilter !== 'all' && !p.position.toUpperCase().includes(playerPosFilter)) return false;

        const teamInfo = teams.find((t) => t.abbreviation === p.teamAbbr);
        if (playerConfFilter !== 'all') {
          const pConf = teamInfo?.conference === 'Este' || teamInfo?.conference === 'East' ? 'East' : 'West';
          if (pConf !== playerConfFilter) return false;
        }
        if (playerDivFilter !== 'all' && TEAM_TO_DIV[p.teamAbbr] !== playerDivFilter) return false;
        if (playerTeamFilter !== 'all' && p.teamAbbr !== playerTeamFilter) return false;
        if (playerCountryFilter !== 'all' && (p.country || '').trim() !== playerCountryFilter) return false;
        if (playerBirthYearFilter !== 'all' && String(p.birthYear ?? '') !== playerBirthYearFilter) return false;
        if (onlyRookies && !isPlayerRookie(p)) return false;

        if (q) {
          const hay = normalizeSearchText(`${p.name} ${p.teamAbbr}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((p) => {
        const pSnap = attachPlayerSnapshot(p, seasonToken);
        const xVal = resolvePlayerScatterMetricValue(
          pSnap,
          playerMetricX.id,
          playerMetricX.decimals
        );
        const yVal = resolvePlayerScatterMetricValue(
          pSnap,
          playerMetricY.id,
          playerMetricY.decimals
        );
        if (xVal === null || yVal === null || Number.isNaN(xVal) || Number.isNaN(yVal)) {
          return null;
        }
        const sVal = playerMetricSize
          ? resolvePlayerScatterMetricValue(
              pSnap,
              playerMetricSize.id,
              playerMetricSize.decimals
            )
          : null;
        const avgMin = round1(mean(p.games.map((g) => g.minutes)));
        const meta = NBA_TEAMS_MAP[p.teamAbbr?.toUpperCase()];
        const teamPrimaryColor = meta?.primaryColor || '#38BDF8';
        const teamSecondaryColor = meta?.secondaryColor || '#FFFFFF';

        return {
          id: p.id,
          name: p.name,
          teamAbbr: p.teamAbbr,
          position: p.position,
          teamPrimaryColor,
          teamSecondaryColor,
          x: xVal,
          y: yVal,
          size: sVal,
          minAvg: avgMin,
          item: p,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    if (!playerMetricSize || rows.length === 0) {
      return rows.map((p) => ({ ...p, bubbleRadius: 6 }));
    }

    const vals = rows
      .map((p) => p.size)
      .filter((v): v is number => v !== null && v !== undefined && !Number.isNaN(v));
    if (vals.length === 0) {
      return rows.map((p) => ({ ...p, bubbleRadius: 6 }));
    }
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const span = maxVal - minVal;

    return rows.map((p) => {
      if (p.size === null || p.size === undefined || Number.isNaN(p.size)) {
        return { ...p, bubbleRadius: 6 };
      }
      const rawNorm = span > 0 ? (p.size - minVal) / span : 0.5;
      const norm = playerMetricSize.lowerIsBetter ? 1 - rawNorm : rawNorm;
      const bubbleRadius = round1(3.5 + norm * 10);
      return { ...p, bubbleRadius };
    });
  }, [
    players,
    teams,
    minGames,
    minMpg,
    playerPosFilter,
    playerConfFilter,
    playerDivFilter,
    playerTeamFilter,
    playerCountryFilter,
    playerBirthYearFilter,
    onlyRookies,
    playerQuery,
    playerMetricX,
    playerMetricY,
    playerMetricSize,
    playerAdvCache,
    heroicCache,
    zeroCostData,
    seasonToken,
  ]);

  const selectedPlayer = useMemo(
    () => filteredPlayers.find((p) => p.id === selectedPlayerId) || null,
    [filteredPlayers, selectedPlayerId]
  );

  const hasPlayerFilterSelection =
    playerPosFilter !== 'all' ||
    playerConfFilter !== 'all' ||
    playerDivFilter !== 'all' ||
    playerTeamFilter !== 'all' ||
    playerCountryFilter !== 'all' ||
    playerBirthYearFilter !== 'all' ||
    onlyRookies ||
    playerQuery.trim() !== '' ||
    minGames !== recommendedMinGames ||
    minMpg !== 20;

  const effectivePlayerMeanScope: 'league' | 'filtered' =
    hasPlayerFilterSelection && filteredPlayers.length > 0 ? playerMeanScope : 'league';

  const leaguePlayerMeanToken = playerAdvCache[`2027:four_factors`] ? '2027' : seasonToken;

  const league2027MinGames = useMemo(() => {
    const teamGps = leagueTeams2027
      .map((t) => {
        const wl = (Number(t.wins) || 0) + (Number(t.losses) || 0);
        return wl > 0 ? wl : Array.isArray(t.games) ? t.games.length : 0;
      })
      .filter((n) => n > 0);
    const avgGp =
      teamGps.length > 0
        ? teamGps.reduce((a, b) => a + b, 0) / teamGps.length
        : leaguePlayers2027.reduce((mx, p) => Math.max(mx, p.games.length), 0);
    return avgGp > 0 ? Math.max(1, Math.round(avgGp * 0.6)) : 1;
  }, [leagueTeams2027, leaguePlayers2027]);

  const leagueQualifiedPlayers2027 = useMemo(() => {
    const computeQualified = (gamesThreshold: number, mpgThreshold: number) =>
      leaguePlayers2027
        .filter((p) => {
          if (p.games.length < gamesThreshold) return false;
          const avgMin = mean(p.games.map((g) => g.minutes));
          return avgMin >= mpgThreshold;
        })
        .map((p) => {
          const pSnap = attachPlayerSnapshot(p, leaguePlayerMeanToken);
          const x = resolvePlayerScatterMetricValue(
            pSnap,
            playerMetricX.id,
            playerMetricX.decimals
          );
          const y = resolvePlayerScatterMetricValue(
            pSnap,
            playerMetricY.id,
            playerMetricY.decimals
          );
          return x !== null && y !== null && !Number.isNaN(x) && !Number.isNaN(y)
            ? { x, y }
            : null;
        })
        .filter((p): p is { x: number; y: number } => p !== null);

    const primary = computeQualified(league2027MinGames, 20);
    if (primary.length >= 15) return primary;
    const secondary = computeQualified(Math.max(1, Math.floor(league2027MinGames * 0.7)), 15);
    if (secondary.length > 0) return secondary;
    return computeQualified(1, 0);
  }, [leaguePlayers2027, league2027MinGames, playerMetricX, playerMetricY, playerAdvCache, heroicCache, zeroCostData, leaguePlayerMeanToken]);

  const leaguePlayerMeanX = useMemo(() => {
    if (leagueQualifiedPlayers2027.length === 0) return 0;
    return roundToMetricDecimals(
      mean(leagueQualifiedPlayers2027.map((p) => p.x)),
      playerMetricX.decimals
    );
  }, [leagueQualifiedPlayers2027, playerMetricX.decimals]);

  const leaguePlayerMeanY = useMemo(() => {
    if (leagueQualifiedPlayers2027.length === 0) return 0;
    return roundToMetricDecimals(
      mean(leagueQualifiedPlayers2027.map((p) => p.y)),
      playerMetricY.decimals
    );
  }, [leagueQualifiedPlayers2027, playerMetricY.decimals]);

  const filteredPlayerMeanX = useMemo(() => {
    if (filteredPlayers.length === 0) return 0;
    return roundToMetricDecimals(
      mean(filteredPlayers.map((p) => p.x)),
      playerMetricX.decimals
    );
  }, [filteredPlayers, playerMetricX.decimals]);

  const filteredPlayerMeanY = useMemo(() => {
    if (filteredPlayers.length === 0) return 0;
    return roundToMetricDecimals(
      mean(filteredPlayers.map((p) => p.y)),
      playerMetricY.decimals
    );
  }, [filteredPlayers, playerMetricY.decimals]);

  const playerMeanX =
    effectivePlayerMeanScope === 'filtered' ? filteredPlayerMeanX : leaguePlayerMeanX;
  const playerMeanY =
    effectivePlayerMeanScope === 'filtered' ? filteredPlayerMeanY : leaguePlayerMeanY;

  // Gaussian Distribution dataset for Players (single-metric, unaffected by Y metric nulls)
  const gaussianPlayers = useMemo(() => {
    const q = normalizeSearchText(playerQuery);
    return players
      .filter((p) => {
        if (p.games.length < minGames) return false;
        const avgMin = mean(p.games.map((g) => g.minutes));
        if (avgMin < minMpg) return false;
        if (playerPosFilter !== 'all' && !p.position.toUpperCase().includes(playerPosFilter)) return false;

        const teamInfo = teams.find((t) => t.abbreviation === p.teamAbbr);
        if (playerConfFilter !== 'all') {
          const pConf = teamInfo?.conference === 'Este' || teamInfo?.conference === 'East' ? 'East' : 'West';
          if (pConf !== playerConfFilter) return false;
        }
        if (playerDivFilter !== 'all' && TEAM_TO_DIV[p.teamAbbr] !== playerDivFilter) return false;
        if (playerTeamFilter !== 'all' && p.teamAbbr !== playerTeamFilter) return false;
        if (playerCountryFilter !== 'all' && (p.country || '').trim() !== playerCountryFilter) return false;
        if (playerBirthYearFilter !== 'all' && String(p.birthYear ?? '') !== playerBirthYearFilter) return false;
        if (onlyRookies && !isPlayerRookie(p)) return false;
        return true;
      })
      .map((p) => {
        const pSnap = attachPlayerSnapshot(p, seasonToken);
        const val = resolvePlayerScatterMetricValue(
          pSnap,
          playerMetricX.id,
          playerMetricX.decimals
        );
        if (val === null || Number.isNaN(val)) return null;
        const avgMin = round1(mean(p.games.map((g) => g.minutes)));
        const meta = NBA_TEAMS_MAP[p.teamAbbr?.toUpperCase()];
        const isQueryMatch =
          Boolean(q) && normalizeSearchText(`${p.name} ${p.teamAbbr}`).includes(q);
        return {
          id: p.id,
          name: p.name,
          headshotUrl: p.headshotUrl,
          teamAbbr: p.teamAbbr,
          position: p.position,
          minAvg: avgMin,
          primaryColor: meta?.primaryColor || '#38BDF8',
          value: val,
          isQueryMatch,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
  }, [
    players,
    teams,
    minGames,
    minMpg,
    playerPosFilter,
    playerConfFilter,
    playerDivFilter,
    playerTeamFilter,
    playerCountryFilter,
    playerBirthYearFilter,
    onlyRookies,
    playerQuery,
    playerMetricX,
    playerAdvCache,
    heroicCache,
    zeroCostData,
    seasonToken,
  ]);

  const leaguePlayerGaussianValues = useMemo(() => {
    const computeVals = (gamesThreshold: number, mpgThreshold: number) =>
      leaguePlayers2027
        .filter((p) => {
          if (p.games.length < gamesThreshold) return false;
          const avgMin = mean(p.games.map((g) => g.minutes));
          return avgMin >= mpgThreshold;
        })
        .map((p) =>
          resolvePlayerScatterMetricValue(
            attachPlayerSnapshot(p, leaguePlayerMeanToken),
            playerMetricX.id,
            playerMetricX.decimals
          )
        )
        .filter((v): v is number => v !== null && !Number.isNaN(v));

    const primary = computeVals(league2027MinGames, 20);
    if (primary.length >= 15) return primary;
    const secondary = computeVals(Math.max(1, Math.floor(league2027MinGames * 0.7)), 15);
    return secondary.length >= 3 ? secondary : computeVals(1, 0);
  }, [leaguePlayers2027, league2027MinGames, playerMetricX, playerAdvCache, heroicCache, zeroCostData, leaguePlayerMeanToken]);

  const playerGaussianReferenceValues = useMemo(() => {
    if (effectivePlayerMeanScope === 'filtered' && gaussianPlayers.length >= 3) {
      return gaussianPlayers.map((p) => p.value);
    }
    return leaguePlayerGaussianValues;
  }, [effectivePlayerMeanScope, gaussianPlayers, leaguePlayerGaussianValues]);

  const playerGaussianSummary = useMemo(() => {
    const ref =
      playerGaussianReferenceValues.length >= 3
        ? playerGaussianReferenceValues
        : gaussianPlayers.map((p) => p.value);
    const mu = mean(ref);
    const sigma = Math.max(stdDev(ref), Math.abs(mu) * 0.01, 0.05);
    const sortedRef = [...ref].sort((a, b) => a - b);

    const points: GaussianEntityPoint[] = gaussianPlayers.map((p) => ({
      id: p.id,
      name: p.name,
      subtitle: `${p.teamAbbr} · ${p.position} · ${p.minAvg} min`,
      teamAbbr: p.teamAbbr,
      primaryColor: p.primaryColor,
      value: p.value,
      isHighlighted: p.isQueryMatch,
    }));

    const ranked = gaussianPlayers
      .map((p) => {
        const rawZ = (p.value - mu) / sigma;
        const perfZ = playerMetricX.lowerIsBetter ? -rawZ : rawZ;
        let worse = 0;
        let eq = 0;
        for (const rv of sortedRef) {
          if (rv === p.value) eq++;
          else if (playerMetricX.lowerIsBetter ? rv > p.value : rv < p.value) worse++;
        }
        const percentile =
          sortedRef.length > 0
            ? Math.max(
                1,
                Math.min(
                  99,
                  Math.round(((worse + 0.5 * eq) / sortedRef.length) * 100)
                )
              )
            : 50;
        return { player: p, value: p.value, perfZ, percentile };
      })
      .sort((a, b) =>
        playerMetricX.lowerIsBetter ? a.value - b.value : b.value - a.value
      );

    const zoneCounts = {
      elite_2s: 0,
      above_1s: 0,
      core_1s: 0,
      below_1s: 0,
      tail_2s: 0,
    };
    for (const r of ranked) {
      if (r.perfZ >= 2) zoneCounts.elite_2s++;
      else if (r.perfZ >= 1) zoneCounts.above_1s++;
      else if (r.perfZ > -1) zoneCounts.core_1s++;
      else if (r.perfZ > -2) zoneCounts.below_1s++;
      else zoneCounts.tail_2s++;
    }

    return { mu, sigma, points, ranked, zoneCounts };
  }, [gaussianPlayers, playerGaussianReferenceValues, playerMetricX.lowerIsBetter]);

  // Handle Player Preset Select
  const handleSelectPlayerPreset = (presetId: string) => {
    setPlayerPresetId(presetId);
    const p = PLAYER_PRESETS.find((pr) => pr.id === presetId);
    if (p) {
      setPlayerMetricXId(p.xMetric);
      setPlayerMetricYId(p.yMetric);
      setPlayerMetricSizeId(p.sizeMetric);
    }
  };

  const activePlayerPreset = useMemo(
    () => PLAYER_PRESETS.find((p) => p.id === playerPresetId) || null,
    [playerPresetId]
  );

  const allowedPlayerPresets = useMemo(
    () =>
      PLAYER_PRESETS.filter(
        (p) =>
          isMetricAllowed(p.xMetric) &&
          isMetricAllowed(p.yMetric) &&
          (p.sizeMetric === 'none' || isMetricAllowed(p.sizeMetric))
      ),
    [isMetricAllowed]
  );

  const visiblePlayerPresets = useMemo(
    () =>
      playerPresetTheme === 'all'
        ? allowedPlayerPresets
        : allowedPlayerPresets.filter((p) => p.theme === playerPresetTheme),
    [playerPresetTheme, allowedPlayerPresets]
  );

  // Live Pearson r for Players scatter
  const playerLivePearson = useMemo(() => {
    const xs = filteredPlayers.map((p) => p.x);
    const ys = filteredPlayers.map((p) => p.y);
    const r = calculatePearsonCorrelation(xs, ys);
    return { r, n: xs.length, info: interpretPearsonCorrelation(r, xs.length) };
  }, [filteredPlayers]);

  const handleResetFilters = () => {
    setHoveredEntity(null);
    setHoveredGaussianId(null);
    setTooltipDismissed(true);
    setPlayerPosFilter('all');
    setPlayerConfFilter('all');
    setPlayerDivFilter('all');
    setPlayerTeamFilter('all');
    setPlayerCountryFilter('all');
    setPlayerBirthYearFilter('all');
    setOnlyRookies(false);
    setPlayerQuery('');
    setHasCustomMinGames(false);
    setMinGames(recommendedMinGames);
    setMinMpg(20);
    setPlayerMeanScope('league');
    setSelectedPlayerId(null);
    setPlayerPresetTheme('all');
    handleSelectPlayerPreset('usage_efficiency');
  };

  // Custom Point Shape for Players: Colored with Official Franchise Primary Colors
  const renderPlayerScatterShape = (props: any) => {
    const { cx, cy, payload } = props;
    if (!cx || !cy || isNaN(cx) || isNaN(cy)) return null;

    const isHighlighted =
      playerQuery &&
      normalizeSearchText(payload.name).includes(normalizeSearchText(playerQuery));
    const isSelected = selectedPlayerId === payload.id;
    const isHovered = hoveredEntity?.id === payload.id;
    const baseR = Number(payload.bubbleRadius) || 6;
    const r = isSelected
      ? baseR + 3
      : isHovered
        ? baseR + 2.5
        : isHighlighted
          ? baseR + 2
          : baseR;
    const dotColor = isHighlighted || isSelected ? '#F97316' : payload.teamPrimaryColor || '#38BDF8';

    return (
      <g
        className="cursor-pointer select-none"
        onMouseEnter={() => {
          setTooltipDismissed(false);
          setHoveredEntity(payload);
        }}
        onMouseLeave={() => {
          setHoveredEntity((prev: any) => (prev?.id === payload.id ? null : prev));
        }}
        onClick={(e) => {
          e.stopPropagation();
          setHoveredEntity(null);
          setTooltipDismissed(true);
          setSelectedPlayerId((prev) => (prev === payload.id ? null : payload.id));
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setHoveredEntity(null);
          setTooltipDismissed(true);
          onInspectEntity('player', payload.id);
        }}
      >
        {(isHovered || isSelected) && (
          <circle
            cx={cx}
            cy={cy}
            r={r + 4}
            fill="none"
            stroke={isSelected ? '#F97316' : '#FFFFFF'}
            strokeWidth={isSelected ? 2 : 1.5}
            className={isSelected ? '' : 'animate-pulse'}
          />
        )}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill={dotColor}
          fillOpacity={isHovered || isSelected ? 1 : 0.85}
          stroke={isHovered || isSelected ? '#FFFFFF' : '#0B1120'}
          strokeWidth={isHovered || isSelected ? 2 : 1}
          className="transition-all duration-150"
        />
      </g>
    );
  };

  return (
    <div className="space-y-4">
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-4">
          <div className="space-y-2.5 ">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-sky-400" /> Presets Analíticos (18 · 10 Capas)
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {PRESET_THEMES.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => setPlayerPresetTheme(th.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                        playerPresetTheme === th.id
                          ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                          : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {th.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[11px] text-slate-400 hover:text-orange-400 flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3 h-3" /> Restaurar filtros
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
              {visiblePlayerPresets.map((p) => {
                const isActive = playerPresetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPlayerPreset(p.id)}
                    title={p.desc}
                    className={`p-2 text-left rounded-lg border transition-all text-xs flex flex-col justify-between gap-1 ${
                      isActive
                        ? 'bg-sky-500/15 border-sky-500/60 text-sky-200 shadow-sm'
                        : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:bg-[#182338] hover:border-slate-700'
                    }`}
                  >
                    <span className="font-semibold text-[11px] block truncate text-slate-100">
                      {p.label}
                    </span>
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="font-mono text-slate-400 truncate">{p.axesHint}</span>
                      <span className="text-[10.5px] px-1 py-0.2 rounded bg-slate-800/80 text-slate-400 shrink-0">
                        {p.layerBadge}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#0B1120]/80 border border-[#1E293B] text-[11px]">
              <p className="text-slate-300 leading-snug">
                <span className="font-semibold text-sky-300 mr-1.5">
                  {activePlayerPreset ? activePlayerPreset.label : 'Ejes personalizados'}:
                </span>
                {activePlayerPreset
                  ? activePlayerPreset.desc
                  : `${playerMetricX.label} frente a ${playerMetricY.label}.`}
              </p>
              <span
                className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${playerLivePearson.info.badgeColorClass}`}
              >
                r = {playerLivePearson.r >= 0 ? `+${playerLivePearson.r.toFixed(2)}` : playerLivePearson.r.toFixed(2)} · {playerLivePearson.info.strengthLabel} (n={playerLivePearson.n})
              </span>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[#1E293B]">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Player X Metric Selector with (i) */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                  <span className="flex items-center gap-1 text-orange-400">
                    <Filter className="w-3 h-3" />{' '}
                    {playerChartMode === 'gaussian' ? 'Métrica en Campana' : 'Eje Horizontal (X)'}
                  </span>
                  <MetricInfoButton
                    title={playerMetricX.label}
                    desc={playerMetricX.description}
                    interpretation={playerMetricX.interpretation}
                    unit={playerMetricX.unit}
                    lowerIsBetter={playerMetricX.lowerIsBetter}
                    align="left"
                    placement="bottom"
                  />
                </label>
                <select
                  value={playerMetricXId}
                  onChange={(e) => {
                    setPlayerMetricXId(e.target.value);
                    setPlayerPresetId('custom');
                  }}
                  className="w-full h-9 px-2.5 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                >
                  {groupedPlayerMetrics.map((group) => (
                    <optgroup key={group.id} label={group.label}>
                      {group.metrics.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} {m.lowerIsBetter ? '⬇ (Menor mejor)' : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              {/* Player Y Metric Selector with (i) */}
              <div className={`space-y-1 transition-opacity ${playerChartMode === 'gaussian' ? 'opacity-45' : ''}`}>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                  <span className="flex items-center gap-1 text-sky-400">
                    <Filter className="w-3 h-3" />{' '}
                    {playerChartMode === 'gaussian' ? 'Eje Y (Solo 2D)' : 'Eje Vertical (Y)'}
                  </span>
                  <MetricInfoButton
                    title={playerMetricY.label}
                    desc={playerMetricY.description}
                    interpretation={playerMetricY.interpretation}
                    unit={playerMetricY.unit}
                    lowerIsBetter={playerMetricY.lowerIsBetter}
                    align="left"
                    placement="bottom"
                  />
                </label>
                <select
                  value={playerMetricYId}
                  disabled={playerChartMode === 'gaussian'}
                  onChange={(e) => {
                    setPlayerMetricYId(e.target.value);
                    setPlayerPresetId('custom');
                  }}
                  className="w-full h-9 px-2.5 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 disabled:cursor-not-allowed"
                >
                  {groupedPlayerMetrics.map((group) => (
                    <optgroup key={group.id} label={group.label}>
                      {group.metrics.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} {m.lowerIsBetter ? '⬇ (Menor mejor)' : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              {/* Player Size Metric Selector with (i) */}
              <div className={`space-y-1 transition-opacity ${playerChartMode === 'gaussian' ? 'opacity-45' : ''}`}>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                  <span className="flex items-center gap-1 text-purple-400">
                    <Activity className="w-3 h-3" />{' '}
                    {playerChartMode === 'gaussian' ? 'Burbuja (Solo 2D)' : 'Tamaño Burbuja'}
                  </span>
                  <MetricInfoButton
                    title={playerMetricSize ? playerMetricSize.label : 'Tamaño Burbuja uniforme (---)'}
                    desc={
                      playerMetricSize
                        ? playerMetricSize.description
                        : 'Todas las burbujas mantienen el mismo tamaño estándar sin ponderación.'
                    }
                    interpretation={playerMetricSize?.interpretation}
                    unit={playerMetricSize?.unit}
                    lowerIsBetter={playerMetricSize?.lowerIsBetter}
                    align="right"
                    placement="bottom"
                  />
                </label>
                <select
                  value={playerMetricSizeId}
                  disabled={playerChartMode === 'gaussian'}
                  onChange={(e) => setPlayerMetricSizeId(e.target.value)}
                  className="w-full h-9 px-2.5 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 disabled:cursor-not-allowed"
                >
                  <option value="none">---</option>
                  {groupedPlayerMetrics.map((group) => (
                    <optgroup key={group.id} label={group.label}>
                      {group.metrics.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              {/* Live Search */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Search className="w-3 h-3 text-slate-400" /> Resaltar Jugador
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={playerQuery}
                    onChange={(e) => setPlayerQuery(e.target.value)}
                    placeholder="Buscar jugador..."
                    className="w-full h-9 pl-8 pr-3 text-xs bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2.5">
              {/* Conference */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <Shield className="w-3 h-3 text-emerald-400" /> Conferencia
                </label>
                <select
                  value={playerConfFilter}
                  onChange={(e) => {
                    const conf = e.target.value as 'all' | 'East' | 'West';
                    setPlayerConfFilter(conf);
                    if (
                      conf === 'East' &&
                      playerDivFilter !== 'all' &&
                      !['Atlantic', 'Central', 'Southeast'].includes(playerDivFilter)
                    ) {
                      setPlayerDivFilter('all');
                    }
                    if (
                      conf === 'West' &&
                      playerDivFilter !== 'all' &&
                      !['Northwest', 'Pacific', 'Southwest'].includes(playerDivFilter)
                    ) {
                      setPlayerDivFilter('all');
                    }
                    if (playerTeamFilter !== 'all') {
                      const div = TEAM_TO_DIV[playerTeamFilter];
                      if (
                        (conf === 'East' && !['Atlantic', 'Central', 'Southeast'].includes(div)) ||
                        (conf === 'West' && !['Northwest', 'Pacific', 'Southwest'].includes(div))
                      ) {
                        setPlayerTeamFilter('all');
                      }
                    }
                  }}
                  className="w-full h-9 px-2 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                >
                  <option value="all">Todas (NBA)</option>
                  <option value="East">Este</option>
                  <option value="West">Oeste</option>
                </select>
              </div>

              {/* Division */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <Layers className="w-3 h-3 text-emerald-400" /> División
                </label>
                <select
                  value={playerDivFilter}
                  onChange={(e) => {
                    const nextDiv = e.target.value;
                    setPlayerDivFilter(nextDiv);
                    if (
                      nextDiv !== 'all' &&
                      playerTeamFilter !== 'all' &&
                      TEAM_TO_DIV[playerTeamFilter] !== nextDiv
                    ) {
                      setPlayerTeamFilter('all');
                    }
                  }}
                  className="w-full h-9 px-2 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                >
                  <option value="all">Todas</option>
                  {availablePlayerDivisions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              {/* Team */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <Shield className="w-3 h-3 text-orange-400" /> Equipo
                </label>
                <select
                  value={playerTeamFilter}
                  onChange={(e) => setPlayerTeamFilter(e.target.value)}
                  className="w-full h-9 px-2 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                >
                  <option value="all">Todos</option>
                  {availablePlayerTeams.map((t) => (
                    <option key={t.abbr} value={t.abbr}>
                      {t.abbr} — {t.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Position */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <Users className="w-3 h-3 text-emerald-400" /> Posición
                </label>
                <select
                  value={playerPosFilter}
                  onChange={(e) => setPlayerPosFilter(e.target.value as any)}
                  className="w-full h-9 px-2 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                >
                  <option value="all">Todas</option>
                  <option value="G">G - Bases</option>
                  <option value="F">F - Aleros</option>
                  <option value="C">C - Pívots</option>
                </select>
              </div>

              {/* Nationality */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <Layers className="w-3 h-3 text-sky-400" /> País
                </label>
                <select
                  value={playerCountryFilter}
                  onChange={(e) => setPlayerCountryFilter(e.target.value)}
                  className="w-full h-9 px-2 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                >
                  <option value="all">Todos</option>
                  {playerFilterOptions.countries.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* Birth Year */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <BarChart2 className="w-3 h-3 text-amber-400" /> Año nac.
                </label>
                <select
                  value={playerBirthYearFilter}
                  onChange={(e) => setPlayerBirthYearFilter(e.target.value)}
                  className="w-full h-9 px-2 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                >
                  <option value="all">Todos</option>
                  {playerFilterOptions.birthYears.map((yr) => (
                    <option key={yr} value={String(yr)}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              {/* Free numeric Min GP (recalculates dynamically with games played) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <label
                    className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate"
                    title={`Umbral dinámico (~60% de ${Math.round(avgTeamGp)} PJ jugados por equipo = ${recommendedMinGames} PJ)`}
                  >
                    PJ mín.
                  </label>
                  {hasCustomMinGames && minGames !== recommendedMinGames && (
                    <button
                      type="button"
                      onClick={() => {
                        setHasCustomMinGames(false);
                        setMinGames(recommendedMinGames);
                      }}
                      title={`Restaurar umbral dinámico (${recommendedMinGames} PJ)`}
                      className="text-[10.5px] font-mono text-orange-400 hover:text-orange-300 underline shrink-0"
                    >
                      Auto ({recommendedMinGames})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min={1}
                  max={maxObservedGames}
                  step={1}
                  value={minGames}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    setHasCustomMinGames(true);
                    setMinGames(Number.isFinite(n) && n >= 1 ? n : 1);
                  }}
                  title={`Umbral base dinámico: ${recommendedMinGames} PJ (60% de ~${Math.round(avgTeamGp)} PJ jugados)`}
                  aria-label="Partidos jugados mínimos"
                  className="w-full h-9 px-2 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs font-mono text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                />
              </div>

              {/* Free numeric Min MPG */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block truncate">
                  MIN/p mín.
                </label>
                <input
                  type="number"
                  min={0}
                  max={48}
                  step={0.5}
                  value={minMpg}
                  onChange={(e) => {
                    const n = parseFloat(e.target.value);
                    setMinMpg(Number.isFinite(n) && n >= 0 ? n : 0);
                  }}
                  aria-label="Minutos por partido mínimos"
                  className="w-full h-9 px-2 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs font-mono text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                />
              </div>

              {/* Solo rookies toggle button */}
              <div className="space-y-1 col-span-2 sm:col-span-1 flex flex-col justify-end">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-orange-400" /> Experiencia
                </span>
                <button
                  type="button"
                  onClick={() => setOnlyRookies((prev) => !prev)}
                  aria-pressed={onlyRookies}
                  className={`w-full h-9 px-2.5 rounded-md border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                    onlyRookies
                      ? 'bg-orange-500 text-slate-950 border-orange-400 shadow-sm'
                      : 'bg-[#0B1120] text-slate-300 border-[#1E293B] hover:border-orange-500/50 hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Rookies</span>
                </button>
              </div>
            </div>
          </div>
      </section>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-3 space-y-3">
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 min-h-[560px] flex flex-col justify-between relative">
              {/* Dual Axes / Gaussian Header Indicators Bar with Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2 pb-2.5 border-b border-[#1E293B]">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Chart Mode Switcher: Dispersión 2D vs Campana de Gauss */}
                  <div
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0B1120] border border-[#1E293B] p-1 text-[11px]"
                    role="group"
                    aria-label="Tipo de gráfico para Jugadores"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPlayerChartMode('scatter');
                        setHoveredGaussianId(null);
                      }}
                      className={`min-h-[28px] px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 font-medium ${
                        playerChartMode === 'scatter'
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Dispersión 2D
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlayerChartMode('gaussian');
                        setHoveredEntity(null);
                        setTooltipDismissed(true);
                      }}
                      className={`min-h-[28px] px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 font-medium ${
                        playerChartMode === 'gaussian'
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Campana de Gauss
                    </button>
                  </div>

                  {playerChartMode === 'scatter' ? (
                    <>
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0B1120] border border-sky-500/30 text-xs">
                        <span className="text-sky-400 font-bold uppercase text-[10px]">Eje Y:</span>
                        <span className="font-semibold text-slate-200">{playerMetricY.label}</span>
                        {playerMetricY.lowerIsBetter && (
                          <span className="text-[10px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 rounded font-semibold border border-emerald-500/30">
                            ⬆ Escala invertida (Menor es mejor)
                          </span>
                        )}
                        <MetricInfoButton
                          title={playerMetricY.label}
                          desc={playerMetricY.description}
                          interpretation={playerMetricY.interpretation}
                          unit={playerMetricY.unit}
                          lowerIsBetter={playerMetricY.lowerIsBetter}
                          align="left"
                          placement="bottom"
                        />
                      </div>

                      <span className="text-slate-500 text-xs font-bold">vs</span>

                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0B1120] border border-orange-500/30 text-xs">
                        <span className="text-orange-400 font-bold uppercase text-[10px]">Eje X:</span>
                        <span className="font-semibold text-slate-200">{playerMetricX.label}</span>
                        {playerMetricX.lowerIsBetter && (
                          <span className="text-[10px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 rounded font-semibold border border-emerald-500/30">
                            ➡ Invertido (Menor mejor)
                          </span>
                        )}
                        <MetricInfoButton
                          title={playerMetricX.label}
                          desc={playerMetricX.description}
                          interpretation={playerMetricX.interpretation}
                          unit={playerMetricX.unit}
                          lowerIsBetter={playerMetricX.lowerIsBetter}
                          align="left"
                          placement="bottom"
                        />
                      </div>

                      {/* Live Pearson r pill */}
                      <div
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-mono font-semibold ${playerLivePearson.info.badgeColorClass}`}
                      >
                        <TrendingUp className="w-3 h-3" />
                        <span>
                          r = {playerLivePearson.r >= 0 ? `+${playerLivePearson.r.toFixed(2)}` : playerLivePearson.r.toFixed(2)}
                        </span>
                        <span className="font-sans text-[10px] opacity-90">
                          ({playerLivePearson.info.strengthLabel} · n={playerLivePearson.n})
                        </span>
                        <MetricInfoButton
                          title={`Correlación de Pearson (r = ${playerLivePearson.r.toFixed(2)})`}
                          desc="Mide la fuerza y dirección de la relación lineal entre los dos ejes (-1.00 a +1.00) sobre los jugadores visibles en pantalla."
                          interpretation={playerLivePearson.info.summaryText}
                          align="left"
                          placement="bottom"
                        />
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0B1120] border border-sky-500/30 text-xs">
                        <span className="text-sky-400 font-bold uppercase text-[10px]">Distribución:</span>
                        <span className="font-semibold text-slate-200">{playerMetricX.label}</span>
                        {playerMetricX.lowerIsBetter && (
                          <span className="text-[10px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 rounded font-semibold border border-emerald-500/30">
                            Menor es mejor
                          </span>
                        )}
                        <MetricInfoButton
                          title={`Campana de Gauss · ${playerMetricX.label}`}
                          desc={playerMetricX.description}
                          interpretation="Muestra la distribución normal de los jugadores cualificados (media μ, ±1σ, ±2σ), el histograma empírico y el Z-Score individual."
                          unit={playerMetricX.unit}
                          lowerIsBetter={playerMetricX.lowerIsBetter}
                          align="left"
                          placement="bottom"
                        />
                      </div>
                      {playerMetricX.id !== playerMetricY.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setPlayerMetricXId(playerMetricY.id);
                            setPlayerMetricYId(playerMetricX.id);
                            setHoveredGaussianId(null);
                          }}
                          title={`Ver ${playerMetricY.shortLabel} en la Campana de Gauss`}
                          className="min-h-[28px] inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] hover:border-sky-500/40 text-[11px] text-slate-300 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                        >
                          <ArrowLeftRight className="w-3 h-3 text-sky-400" />
                          <span>Ver {playerMetricY.shortLabel}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {hasPlayerFilterSelection && (
                    <div
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0B1120] border border-[#1E293B] p-1 text-[11px]"
                      role="group"
                      aria-label="Ámbito de la media de los ejes (Jugadores)"
                    >
                      <button
                        type="button"
                        onClick={() => setPlayerMeanScope('league')}
                        className={`min-h-[28px] px-2.5 py-1 rounded-md transition-colors whitespace-nowrap font-medium ${
                          effectivePlayerMeanScope === 'league'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Toda la liga (26-27)
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlayerMeanScope('filtered')}
                        disabled={(playerChartMode === 'gaussian' ? gaussianPlayers.length : filteredPlayers.length) === 0}
                        className={`min-h-[28px] px-2.5 py-1 rounded-md transition-colors whitespace-nowrap font-medium disabled:opacity-40 disabled:cursor-not-allowed ${
                          effectivePlayerMeanScope === 'filtered'
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Seleccionados ({playerChartMode === 'gaussian' ? gaussianPlayers.length : filteredPlayers.length})
                      </button>
                    </div>
                  )}
                  {playerChartMode === 'scatter' && (
                    <span className="text-[11px] font-mono text-slate-400">
                      Muestra: {filteredPlayers.length} jugadores ·{' '}
                      {effectivePlayerMeanScope === 'filtered'
                        ? 'Media Sel.'
                        : 'Media NBA (26-27)'}
                      : X={formatScatterMetricValue(playerMeanX, playerMetricX)}
                      {playerMetricX.unit} · Y={formatScatterMetricValue(playerMeanY, playerMetricY)}
                      {playerMetricY.unit}
                    </span>
                  )}
                  <ExportImageButton
                    onBuildImage={() =>
                      playerChartMode === 'gaussian'
                        ? buildSvgChartSnapshotBlob({
                            containerId: 'players-gaussian-container',
                            filename: `RadarNBA-Jugadores-Gauss-${playerMetricX.shortLabel}`,
                            categoryTag: 'CAMPANA DE GAUSS · JUGADORES NBA',
                            title: `Distribución Normal: ${playerMetricX.shortLabel}`,
                            subtitle: `${playerGaussianSummary.ranked.length} jugadores · Media μ=${formatScatterMetricValue(playerGaussianSummary.mu, playerMetricX)}${playerMetricX.unit} · σ=±${formatScatterMetricValue(playerGaussianSummary.sigma, playerMetricX)}`,
                            editorialVerdictLabel: 'VEREDICTO DISTRIBUCIÓN · CAMPANA DE GAUSS',
                            editorialVerdictTone: 'sky',
                            editorialVerdict: (() => {
                              const top = playerGaussianSummary.ranked[0];
                              const selIdx = selectedPlayerId
                                ? playerGaussianSummary.ranked.findIndex(
                                    (r) => r.player.id === selectedPlayerId
                                  )
                                : -1;
                              const sel =
                                selIdx >= 0
                                  ? playerGaussianSummary.ranked[selIdx]
                                  : null;
                              const eliteTotal =
                                playerGaussianSummary.zoneCounts.elite_2s +
                                playerGaussianSummary.zoneCounts.above_1s;
                              const topPart = top
                                ? `Líder #1: ${top.player.name} (${top.player.teamAbbr} · ${formatScatterMetricValue(top.value, playerMetricX)}${playerMetricX.unit}, ${formatSignedZ(top.perfZ)}, P${top.percentile})`
                                : `Media μ=${formatScatterMetricValue(playerGaussianSummary.mu, playerMetricX)}${playerMetricX.unit}`;
                              const selPart =
                                sel && (!top || sel.player.id !== top.player.id)
                                  ? ` · Foco: ${sel.player.name} (#${selIdx + 1}, ${formatSignedZ(sel.perfZ)}, P${sel.percentile})`
                                  : '';
                              return `${topPart}${selPart} · ${eliteTotal} jugadores en zona élite (≥ +1σ) sobre n=${playerGaussianSummary.ranked.length}.`;
                            })(),
                            kpis: [
                              { label: 'Media (μ)', value: `${formatScatterMetricValue(playerGaussianSummary.mu, playerMetricX)}${playerMetricX.unit}` },
                              { label: 'Desv. típica (σ)', value: `±${formatScatterMetricValue(playerGaussianSummary.sigma, playerMetricX)}${playerMetricX.unit}` },
                              { label: 'Jugadores', value: String(playerGaussianSummary.ranked.length) },
                              { label: 'Líder / Top 1', value: playerGaussianSummary.ranked[0]?.player.name || '—', sublabel: formatScatterMetricValue(playerGaussianSummary.ranked[0]?.value, playerMetricX) + playerMetricX.unit },
                            ],
                            footerBadges: [
                              { title: 'Élite (≥ +2σ)', text: `${playerGaussianSummary.zoneCounts.elite_2s} jugadores`, tone: 'positive' },
                              { title: 'Por encima (+1σ)', text: `${playerGaussianSummary.zoneCounts.above_1s} jugadores`, tone: 'sky' },
                              { title: 'Núcleo central', text: `${playerGaussianSummary.zoneCounts.core_1s} jugadores`, tone: 'neutral' },
                              { title: 'Por debajo (<-1σ)', text: `${playerGaussianSummary.zoneCounts.below_1s + playerGaussianSummary.zoneCounts.tail_2s} jugadores`, tone: 'negative' },
                            ],
                            fallbackTable: {
                              filename: `RadarNBA-Jugadores-Gauss-${playerMetricX.shortLabel}`,
                              categoryTag: 'CAMPANA DE GAUSS · JUGADORES NBA',
                              title: `Distribución Normal: ${playerMetricX.shortLabel}`,
                              subtitle: `${playerGaussianSummary.ranked.length} jugadores`,
                              entityColumnLabel: 'JUGADOR',
                              columns: [
                                { key: 'team', label: 'EQUIPO', align: 'left', widthWeight: 1 },
                                { key: 'val', label: playerMetricX.shortLabel, align: 'right', widthWeight: 1.2 },
                                { key: 'z', label: 'Z-SCORE', align: 'right', widthWeight: 1.1 },
                                { key: 'pct', label: 'PERCENTIL', align: 'right', widthWeight: 1.1 },
                                { key: 'min', label: 'MIN/PJ', align: 'right', widthWeight: 0.9 },
                              ],
                              rows: playerGaussianSummary.ranked.slice(0, 15).map((row, idx) => ({
                                rank: idx + 1,
                                teamAbbr: row.player.teamAbbr,
                                entityName: row.player.name,
                                entitySubtext: `${row.player.teamAbbr} · ${row.player.position}`,
                                cells: {
                                  team: row.player.teamAbbr,
                                  val: `${formatScatterMetricValue(row.value, playerMetricX)}${playerMetricX.unit}`,
                                  z: formatSignedZ(row.perfZ),
                                  pct: `P${row.percentile}`,
                                  min: String(row.player.minAvg),
                                },
                              })),
                            },
                          })
                        : buildSvgChartSnapshotBlob({
                            containerId: 'players-scatter-container',
                            filename: `RadarNBA-Jugadores-${playerMetricY.shortLabel}-vs-${playerMetricX.shortLabel}`,
                            categoryTag: 'EXPLORADOR ANALÍTICO · JUGADORES NBA',
                            title: `${playerMetricY.shortLabel} vs ${playerMetricX.shortLabel}`,
                            subtitle: `${filteredPlayers.length} jugadores · Ejes: ${playerMetricY.label} vs ${playerMetricX.label}`,
                            editorialVerdictLabel: 'VEREDICTO CORRELACIÓN 2D · JUGADORES NBA',
                            editorialVerdictTone: 'sky',
                            editorialVerdict: (() => {
                              const rStr =
                                playerLivePearson.r >= 0
                                  ? `+${playerLivePearson.r.toFixed(2)}`
                                  : playerLivePearson.r.toFixed(2);
                              const presetTitle = activePlayerPreset
                                ? activePlayerPreset.label
                                : `${playerMetricY.shortLabel} vs ${playerMetricX.shortLabel}`;
                              const sel = selectedPlayerId
                                ? filteredPlayers.find((p) => p.id === selectedPlayerId)
                                : null;
                              const selPart = sel
                                ? ` · Foco: ${sel.name} (${sel.teamAbbr} · ${playerMetricX.shortLabel} ${formatScatterMetricValue(sel.x, playerMetricX)}${playerMetricX.unit}, ${playerMetricY.shortLabel} ${formatScatterMetricValue(sel.y, playerMetricY)}${playerMetricY.unit})`
                                : '';
                              return `${presetTitle} (r = ${rStr} · ${playerLivePearson.info.strengthLabel}, n=${playerLivePearson.n}): ${playerLivePearson.info.summaryText}${selPart}`;
                            })(),
                            kpis: [
                              { label: 'Eje X (Horizontal)', value: `${formatScatterMetricValue(playerMeanX, playerMetricX)}${playerMetricX.unit}`, sublabel: playerMetricX.shortLabel },
                              { label: 'Eje Y (Vertical)', value: `${formatScatterMetricValue(playerMeanY, playerMetricY)}${playerMetricY.unit}`, sublabel: playerMetricY.shortLabel },
                              { label: 'Correlación (r)', value: playerLivePearson.r >= 0 ? `+${playerLivePearson.r.toFixed(2)}` : playerLivePearson.r.toFixed(2), sublabel: `${playerLivePearson.info.strengthLabel} (n=${playerLivePearson.n})`, tone: 'sky' },
                              { label: 'Mínimo PJ', value: String(minGames) },
                            ],
                            fallbackTable: {
                              filename: `RadarNBA-Jugadores-${playerMetricY.shortLabel}-vs-${playerMetricX.shortLabel}`,
                              categoryTag: 'EXPLORADOR ANALÍTICO · JUGADORES NBA',
                              title: `${playerMetricY.shortLabel} vs ${playerMetricX.shortLabel}`,
                              subtitle: `${filteredPlayers.length} jugadores analizados`,
                              entityColumnLabel: 'JUGADOR',
                              columns: [
                                { key: 'team', label: 'EQUIPO', align: 'left', widthWeight: 1 },
                                { key: 'pos', label: 'POS', align: 'left', widthWeight: 0.8 },
                                { key: 'valX', label: playerMetricX.shortLabel, align: 'right', widthWeight: 1.2 },
                                { key: 'valY', label: playerMetricY.shortLabel, align: 'right', widthWeight: 1.2 },
                                { key: 'min', label: 'MIN/PJ', align: 'right', widthWeight: 1 },
                              ],
                              rows: filteredPlayers.slice(0, 15).map((p, idx) => ({
                                rank: idx + 1,
                                teamAbbr: p.teamAbbr,
                                entityName: p.name,
                                entitySubtext: `${p.teamAbbr} · ${p.position}`,
                                cells: {
                                  team: p.teamAbbr,
                                  pos: p.position,
                                  valX: formatScatterMetricValue(p.x, playerMetricX),
                                  valY: formatScatterMetricValue(p.y, playerMetricY),
                                  min: String(p.minAvg),
                                },
                              })),
                            },
                          })
                    }
                    label="Exportar PNG"
                  />
                </div>
              </div>

              {playerChartMode === 'gaussian' ? (
                <GaussianDistributionChart
                  scope="players"
                  metric={playerMetricX}
                  entities={playerGaussianSummary.points}
                  referenceValues={playerGaussianReferenceValues}
                  meanScope={effectivePlayerMeanScope}
                  selectedId={selectedPlayerId}
                  hoveredId={hoveredGaussianId}
                  onSelectId={setSelectedPlayerId}
                  onHoverId={setHoveredGaussianId}
                  onInspectEntity={(id) => onInspectEntity('player', id)}
                />
              ) : (
                <>
                  {/* Selected Player Bar (Mark / Unmark / Open) */}
                  {selectedPlayer && (
                    <div className="mb-2.5 px-3 py-2 bg-[#0B1120] border border-orange-500/40 rounded-lg flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlayerAvatar
                          playerId={selectedPlayer.id}
                          name={selectedPlayer.name}
                          teamAbbr={selectedPlayer.teamAbbr}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-slate-100 truncate block">
                            {selectedPlayer.name} · {selectedPlayer.teamAbbr} ({selectedPlayer.position})
                          </span>
                          <span className="text-[11px] font-mono text-slate-300">
                            {playerMetricX.shortLabel}:{' '}
                            <strong className="text-orange-400">
                              {formatScatterMetricValue(selectedPlayer.x, playerMetricX)}
                              {playerMetricX.unit}
                            </strong>
                            {' · '}
                            {playerMetricY.shortLabel}:{' '}
                            <strong className="text-sky-400">
                              {formatScatterMetricValue(selectedPlayer.y, playerMetricY)}
                              {playerMetricY.unit}
                            </strong>
                            {playerMetricSize && selectedPlayer.size !== null && (
                              <>
                                {' · '}
                                {playerMetricSize.shortLabel}:{' '}
                                <strong className="text-purple-400">
                                  {formatScatterMetricValue(selectedPlayer.size, playerMetricSize)}
                                  {playerMetricSize.unit}
                                </strong>
                              </>
                            )}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onInspectEntity('player', selectedPlayer.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-md hover:bg-orange-400 transition-colors whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Abrir ficha</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPlayerId(null);
                            setHoveredEntity(null);
                            setTooltipDismissed(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 rounded-md hover:bg-slate-700 transition-colors whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Desmarcar</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Recharts Scatter Chart with Official Franchise Colors */}
                  <div
                    id="players-scatter-container"
                    className="w-full h-[460px] bg-[#0E1626]/40 rounded-lg p-2"
                    onClick={() => {
                      setSelectedPlayerId(null);
                      setHoveredEntity(null);
                      setTooltipDismissed(true);
                    }}
                    onMouseMove={() => {
                      if (tooltipDismissed) setTooltipDismissed(false);
                    }}
                    onMouseLeave={() => setHoveredEntity(null)}
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 28, right: 24, bottom: 45, left: 45 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" opacity={0.7} />

                        <XAxis
                          type="number"
                          dataKey="x"
                          name={playerMetricX.shortLabel}
                          unit={playerMetricX.unit}
                          stroke="#94A3B8"
                          fontSize={11}
                          tickLine={false}
                          domain={['auto', 'auto']}
                          reversed={Boolean(playerMetricX.lowerIsBetter)}
                          label={{
                            value: `${playerMetricX.label} ${playerMetricX.lowerIsBetter ? '(Menor = Mejor)' : ''}`,
                            position: 'insideBottom',
                            offset: -12,
                            fill: '#CBD5E1',
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        />

                        <YAxis
                          type="number"
                          dataKey="y"
                          name={playerMetricY.shortLabel}
                          unit={playerMetricY.unit}
                          stroke="#94A3B8"
                          fontSize={11}
                          tickLine={false}
                          domain={['auto', 'auto']}
                          reversed={Boolean(playerMetricY.lowerIsBetter)}
                          label={{
                            value: `${playerMetricY.shortLabel}${playerMetricY.unit ? ` (${playerMetricY.unit.trim()})` : ''} ${playerMetricY.lowerIsBetter ? '⬇' : ''}`,
                            angle: -90,
                            position: 'insideLeft',
                            offset: 15,
                            fill: '#CBD5E1',
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        />

                        <ZAxis type="number" dataKey="bubbleRadius" range={[40, 560]} />

                        <ReferenceLine
                          x={playerMeanX}
                          ifOverflow="extendDomain"
                          stroke="#F97316"
                          strokeDasharray="4 4"
                          strokeOpacity={0.7}
                          strokeWidth={1.5}
                          label={renderMeanReferenceLabel(
                            'x',
                            effectivePlayerMeanScope === 'filtered'
                              ? `Media Sel. X: ${formatScatterMetricValue(playerMeanX, playerMetricX)}${playerMetricX.unit}`
                              : `Media NBA X: ${formatScatterMetricValue(playerMeanX, playerMetricX)}${playerMetricX.unit}`,
                            '#F97316',
                            '#FDBA74'
                          )}
                        />
                        <ReferenceLine
                          y={playerMeanY}
                          ifOverflow="extendDomain"
                          stroke="#38BDF8"
                          strokeDasharray="4 4"
                          strokeOpacity={0.7}
                          strokeWidth={1.5}
                          label={renderMeanReferenceLabel(
                            'y',
                            effectivePlayerMeanScope === 'filtered'
                              ? `Media Sel. Y: ${formatScatterMetricValue(playerMeanY, playerMetricY)}${playerMetricY.unit}`
                              : `Media NBA Y: ${formatScatterMetricValue(playerMeanY, playerMetricY)}${playerMetricY.unit}`,
                            '#38BDF8',
                            '#7DD3FC'
                          )}
                        />

                        <Tooltip
                          active={tooltipDismissed ? false : undefined}
                          content={({ payload }) => {
                            if (!payload || payload.length === 0) return null;
                            const data = payload[0].payload;
                            return (
                              <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3 shadow-2xl z-30 min-w-56 space-y-2">
                                <div className="flex items-center gap-2.5">
                                  <PlayerAvatar
                                    playerId={data.id}
                                    name={data.name}
                                    teamAbbr={data.teamAbbr}
                                    size="sm"
                                  />
                                  <div>
                                    <h4 className="text-xs font-bold text-slate-100 leading-tight">
                                      {data.name}
                                    </h4>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                      <TeamLogo abbr={data.teamAbbr} size="xs" />
                                      <span className="text-[10px] text-slate-400">
                                        {data.teamAbbr} · {data.position} · {data.minAvg} min
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="space-y-1.5 pt-1.5 border-t border-[#1E293B] text-[11px]">
                                  <div className="flex items-center justify-between text-slate-300">
                                    <span className="text-slate-400">{playerMetricX.shortLabel}:</span>
                                    <span className="font-mono font-bold text-orange-400">
                                      {formatScatterMetricValue(data.x, playerMetricX)}
                                      {playerMetricX.unit}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-slate-300">
                                    <span className="text-slate-400">{playerMetricY.shortLabel}:</span>
                                    <span className="font-mono font-bold text-sky-400">
                                      {formatScatterMetricValue(data.y, playerMetricY)}
                                      {playerMetricY.unit}
                                    </span>
                                  </div>
                                  {playerMetricSize && data.size !== null && (
                                    <div className="flex items-center justify-between text-slate-300">
                                      <span className="text-slate-400">Tamaño ({playerMetricSize.shortLabel}):</span>
                                      <span className="font-mono font-bold text-purple-400">
                                        {formatScatterMetricValue(data.size, playerMetricSize)}
                                        {playerMetricSize.unit}
                                      </span>
                                    </div>
                                  )}
                                </div>
                                <p className="text-[10px] text-orange-400 font-sans italic pt-1 border-t border-[#1E293B]/60 text-center">
                                  Click para marcar/desmarcar · Doble click para abrir ficha
                                </p>
                              </div>
                            );
                          }}
                        />

                        <Scatter
                          data={filteredPlayers}
                          shape={renderPlayerScatterShape}
                        />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Player Quadrants Guide */}
                  {PLAYER_PRESETS.find((p) => p.id === playerPresetId)?.quadrants && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-[#1E293B] text-[11px]">
                      <div className="bg-[#0B1120]/70 border border-emerald-500/20 rounded-md p-2">
                        <span className="text-[10px] uppercase font-bold text-emerald-400 block truncate">
                          ↗ Cuadrante Superior
                        </span>
                        <span className="text-slate-300 font-medium line-clamp-1">
                          {PLAYER_PRESETS.find((p) => p.id === playerPresetId)?.quadrants.tr}
                        </span>
                      </div>
                      <div className="bg-[#0B1120]/70 border border-sky-500/20 rounded-md p-2">
                        <span className="text-[10px] uppercase font-bold text-sky-400 block truncate">
                          ↖ Cuadrante Superior Izq.
                        </span>
                        <span className="text-slate-300 font-medium line-clamp-1">
                          {PLAYER_PRESETS.find((p) => p.id === playerPresetId)?.quadrants.tl}
                        </span>
                      </div>
                      <div className="bg-[#0B1120]/70 border border-amber-500/20 rounded-md p-2">
                        <span className="text-[10px] uppercase font-bold text-amber-400 block truncate">
                          ↘ Cuadrante Inferior Der.
                        </span>
                        <span className="text-slate-300 font-medium line-clamp-1">
                          {PLAYER_PRESETS.find((p) => p.id === playerPresetId)?.quadrants.br}
                        </span>
                      </div>
                      <div className="bg-[#0B1120]/70 border border-rose-500/20 rounded-md p-2">
                        <span className="text-[10px] uppercase font-bold text-rose-400 block truncate">
                          ↙ Cuadrante Inferior Izq.
                        </span>
                        <span className="text-slate-300 font-medium line-clamp-1">
                          {PLAYER_PRESETS.find((p) => p.id === playerPresetId)?.quadrants.bl}
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Players Table Sidebar */}
          <div className="space-y-3">
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3 flex flex-col h-full max-h-[640px]">
              <div className="flex items-center justify-between pb-2 border-b border-[#1E293B]">
                <span className="text-xs font-bold text-slate-200">
                  Líderes ({playerChartMode === 'gaussian' ? playerGaussianSummary.ranked.length : filteredPlayers.length})
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  {playerChartMode === 'gaussian' ? 'Z-Score · Percentil' : `Orden: ${playerMetricX.shortLabel}`}
                </span>
              </div>

              <div className="overflow-y-auto divide-y divide-[#1E293B]/60 flex-1 pr-1 mt-2">
                {playerChartMode === 'gaussian'
                  ? playerGaussianSummary.ranked.slice(0, 60).map((row, idx) => {
                      const p = row.player;
                      const isSelected = selectedPlayerId === p.id;
                      const isHovered = hoveredGaussianId === p.id || isSelected;
                      return (
                        <div
                          key={p.id}
                          onMouseEnter={() => setHoveredGaussianId(p.id)}
                          onMouseLeave={() => setHoveredGaussianId(null)}
                          onClick={() => setSelectedPlayerId((prev) => (prev === p.id ? null : p.id))}
                          onDoubleClick={() => onInspectEntity('player', p.id)}
                          title="Click para situar en la campana · Doble click para abrir ficha"
                          className={`flex items-center justify-between py-2 px-1.5 rounded-md cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-orange-500/15 ring-1 ring-orange-500/40'
                              : isHovered
                                ? 'bg-[#1E293B]'
                                : 'hover:bg-[#182338]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[10px] font-mono tabular-nums text-slate-500 w-4 text-center">
                              {idx + 1}
                            </span>
                            <PlayerAvatar
                              playerId={p.id}
                              name={p.name}
                              headshotUrl={p.headshotUrl}
                              teamAbbr={p.teamAbbr}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-slate-200 block truncate">
                                {p.name}
                              </span>
                              <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                P{row.percentile} · {p.teamAbbr} · {p.position}
                              </span>
                            </div>
                          </div>

                          <div className="text-right font-mono tabular-nums text-xs shrink-0 pl-2">
                            <div className="text-orange-400 font-bold">
                              {formatScatterMetricValue(row.value, playerMetricX)}
                              <span className="text-[10.5px] text-slate-400 font-sans ml-0.5">
                                {playerMetricX.unit}
                              </span>
                            </div>
                            <div className={`text-[11px] font-semibold ${getSigmaZoneTextClass(row.perfZ)}`}>
                              {formatSignedZ(row.perfZ)}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  : filteredPlayers
                      .slice()
                      .sort((a, b) => (playerMetricX.lowerIsBetter ? a.x - b.x : b.x - a.x))
                      .slice(0, 50)
                      .map((p, idx) => {
                        const isSelected = selectedPlayerId === p.id;
                        const isHovered = hoveredEntity?.id === p.id || isSelected;
                        return (
                          <div
                            key={p.id}
                            onMouseEnter={() => {
                              setTooltipDismissed(false);
                              setHoveredEntity(p);
                            }}
                            onMouseLeave={() => setHoveredEntity(null)}
                            onClick={() => onInspectEntity('player', p.id)}
                            className={`flex items-center justify-between py-2 px-1.5 rounded-md cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-orange-500/15 ring-1 ring-orange-500/40'
                                : isHovered
                                  ? 'bg-[#1E293B]'
                                  : 'hover:bg-[#182338]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] font-mono text-slate-500 w-4 text-center">
                                {idx + 1}
                              </span>
                              <PlayerAvatar
                                playerId={p.id}
                                name={p.name}
                                headshotUrl={p.item.headshotUrl}
                                teamAbbr={p.teamAbbr}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <span className="text-xs font-semibold text-slate-200 block truncate">
                                  {p.name}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {p.teamAbbr} · {p.position}
                                </span>
                              </div>
                            </div>

                            <div className="text-right font-mono text-xs shrink-0 pl-2">
                              <div className="text-orange-400 font-bold">
                                {formatScatterMetricValue(p.x, playerMetricX)}
                                <span className="text-[10.5px] text-slate-400 font-sans ml-0.5">
                                  {playerMetricX.shortLabel}
                                </span>
                              </div>
                              <div className="text-sky-400 text-[11px]">
                                {formatScatterMetricValue(p.y, playerMetricY)}
                                <span className="text-[10.5px] text-slate-400 font-sans ml-0.5">
                                  {playerMetricY.shortLabel}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
              </div>
            </div>
          </div>
        </div>
    </div>
  );
}

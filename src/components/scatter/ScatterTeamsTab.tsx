import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  ExternalLink,
  Filter,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  TrendingUp,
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
import type { TeamSummary } from '../../types/nba';
import { mean, normalizeSearchText, round1, stdDev } from '../../utils/analytics';
import { calculatePearsonCorrelation } from '../../utils/correlationMatrixEngine';
import { buildSvgChartSnapshotBlob } from '../../utils/exportImageCard';
import {
  findScatterMetric,
  formatScatterMetricValue,
  resolveTeamScatterMetricValue,
  type ScatterMetricDefinition,
} from '../../utils/scatterMetricsCatalog';
import {
  interpretPearsonCorrelation,
  PRESET_THEMES,
  TEAM_PRESETS,
  type PresetThemeId,
} from '../../utils/scatterPresets';
import { ExportImageButton } from '../ExportImageButton';
import {
  formatSignedZ,
  GaussianDistributionChart,
  getSigmaZoneTextClass,
  type GaussianEntityPoint,
} from '../GaussianDistributionChart';
import { TeamLogo } from '../NbaVisuals';
import {
  attachTeamSnapshotData,
  DIVISIONS,
  MetricInfoButton,
  renderMeanReferenceLabel,
  roundToMetricDecimals,
  type AdvSnapshotCacheMap,
  type EnrichedTeamMetricData,
  type HeroicSnapshotCacheMap,
} from './scatterHelpers';

import type { IndexedZeroCostAnalytics } from '../../utils/zeroCostClient';

export interface ScatterTeamsTabProps {
  enrichedTeams: EnrichedTeamMetricData[];
  leagueTeams2027: TeamSummary[];
  teamAdvCache: AdvSnapshotCacheMap;
  heroicCache: HeroicSnapshotCacheMap;
  zeroCostData?: IndexedZeroCostAnalytics | null;
  seasonToken: string;
  groupedTeamMetrics: Array<{ id: string; label: string; metrics: ScatterMetricDefinition[] }>;
  isMetricAllowed: (metricId: string) => boolean;
  teamChartMode: 'scatter' | 'gaussian';
  setTeamChartMode: (m: 'scatter' | 'gaussian') => void;
  teamPresetId: string;
  setTeamPresetId: (id: string) => void;
  teamMetricXId: string;
  setTeamMetricXId: (id: string) => void;
  teamMetricYId: string;
  setTeamMetricYId: (id: string) => void;
  teamMetricSizeId: string;
  setTeamMetricSizeId: (id: string) => void;
  onInspectEntity: (type: 'player' | 'team', id: string) => void;
}

export function ScatterTeamsTab({
  enrichedTeams,
  leagueTeams2027,
  teamAdvCache,
  heroicCache,
  zeroCostData,
  seasonToken,
  groupedTeamMetrics,
  isMetricAllowed,
  teamChartMode,
  setTeamChartMode,
  teamPresetId,
  setTeamPresetId,
  teamMetricXId,
  setTeamMetricXId,
  teamMetricYId,
  setTeamMetricYId,
  teamMetricSizeId,
  setTeamMetricSizeId,
  onInspectEntity,
}: ScatterTeamsTabProps) {
  const [teamPresetTheme, setTeamPresetTheme] = useState<PresetThemeId>('all');
  const [teamConfFilter, setTeamConfFilter] = useState<'all' | 'Este' | 'Oeste'>('all');
  const [teamDivFilter, setTeamDivFilter] = useState<string>('all');
  const [teamQuery, setTeamQuery] = useState('');
  const [teamMeanScope, setTeamMeanScope] = useState<'league' | 'filtered'>('league');
  const [hoveredEntity, setHoveredEntity] = useState<any>(null);
  const [hoveredGaussianId, setHoveredGaussianId] = useState<string | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [tooltipDismissed, setTooltipDismissed] = useState(false);

  const attachTeamSnapshot = (t: TeamSummary, tok: string) =>
    attachTeamSnapshotData(t, tok, teamAdvCache, heroicCache, zeroCostData);

  // Active Team Metric Objects
  const teamMetricX = useMemo(
    () => findScatterMetric(teamMetricXId, 'team'),
    [teamMetricXId]
  );
  const teamMetricY = useMemo(
    () => findScatterMetric(teamMetricYId, 'team'),
    [teamMetricYId]
  );
  const teamMetricSize = useMemo(
    () => (teamMetricSizeId === 'none' ? null : findScatterMetric(teamMetricSizeId, 'team')),
    [teamMetricSizeId]
  );

  // Filtered Teams for Scatter Plot (with normalized bubble radius)
  const filteredTeams = useMemo(() => {
    const q = normalizeSearchText(teamQuery);
    const matching = enrichedTeams.filter((t) => {
      if (teamConfFilter !== 'all' && t.conference !== teamConfFilter) return false;
      if (teamDivFilter !== 'all' && t.division !== teamDivFilter) return false;
      if (q) {
        const hay = normalizeSearchText(`${t.name} ${t.shortName} ${t.abbreviation}`);
        if (!hay.includes(q)) return false;
      }
      const xVal = t.stats[teamMetricX.id];
      const yVal = t.stats[teamMetricY.id];
      if (xVal === null || xVal === undefined || Number.isNaN(xVal)) return false;
      if (yVal === null || yVal === undefined || Number.isNaN(yVal)) return false;
      return true;
    });

    if (!teamMetricSize || matching.length === 0) {
      return matching.map((t) => ({ ...t, bubbleRadius: 15 }));
    }

    const vals = matching
      .map((t) => t.stats[teamMetricSize.id])
      .filter((v): v is number => v !== null && v !== undefined && !Number.isNaN(v));
    if (vals.length === 0) {
      return matching.map((t) => ({ ...t, bubbleRadius: 15 }));
    }
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const span = maxVal - minVal;

    return matching.map((t) => {
      const val = t.stats[teamMetricSize.id];
      if (val === null || val === undefined || Number.isNaN(val)) {
        return { ...t, bubbleRadius: 15 };
      }
      const rawNorm = span > 0 ? (val - minVal) / span : 0.5;
      const norm = teamMetricSize.lowerIsBetter ? 1 - rawNorm : rawNorm;
      const bubbleRadius = round1(9 + norm * 16);
      return { ...t, bubbleRadius };
    });
  }, [enrichedTeams, teamConfFilter, teamDivFilter, teamQuery, teamMetricX.id, teamMetricY.id, teamMetricSize]);

  const selectedTeam = useMemo(
    () => filteredTeams.find((t) => t.id === selectedTeamId) || null,
    [filteredTeams, selectedTeamId]
  );

  const hasTeamFilterSelection =
    teamConfFilter !== 'all' || teamDivFilter !== 'all' || teamQuery.trim() !== '';

  const effectiveTeamMeanScope: 'league' | 'filtered' =
    hasTeamFilterSelection && filteredTeams.length > 0 ? teamMeanScope : 'league';

  const leagueMeanToken = teamAdvCache[`2027:four_factors`] ? '2027' : seasonToken;

  const leagueTeamMeanX = useMemo(() => {
    if (leagueTeams2027.length === 0) return 0;
    const vals = leagueTeams2027
      .map((t) =>
        resolveTeamScatterMetricValue(
          attachTeamSnapshot(t, leagueMeanToken),
          teamMetricX.id,
          teamMetricX.decimals
        )
      )
      .filter((v): v is number => v !== null && !Number.isNaN(v));
    return vals.length > 0 ? roundToMetricDecimals(mean(vals), teamMetricX.decimals) : 0;
  }, [leagueTeams2027, teamMetricX, teamAdvCache, heroicCache, zeroCostData, leagueMeanToken]);

  const leagueTeamMeanY = useMemo(() => {
    if (leagueTeams2027.length === 0) return 0;
    const vals = leagueTeams2027
      .map((t) =>
        resolveTeamScatterMetricValue(
          attachTeamSnapshot(t, leagueMeanToken),
          teamMetricY.id,
          teamMetricY.decimals
        )
      )
      .filter((v): v is number => v !== null && !Number.isNaN(v));
    return vals.length > 0 ? roundToMetricDecimals(mean(vals), teamMetricY.decimals) : 0;
  }, [leagueTeams2027, teamMetricY, teamAdvCache, heroicCache, zeroCostData, leagueMeanToken]);

  const filteredTeamMeanX = useMemo(() => {
    const vals = filteredTeams
      .map((t) => t.stats[teamMetricX.id])
      .filter((v): v is number => v !== null && v !== undefined && !Number.isNaN(v));
    return vals.length > 0 ? roundToMetricDecimals(mean(vals), teamMetricX.decimals) : 0;
  }, [filteredTeams, teamMetricX.id, teamMetricX.decimals]);

  const filteredTeamMeanY = useMemo(() => {
    const vals = filteredTeams
      .map((t) => t.stats[teamMetricY.id])
      .filter((v): v is number => v !== null && v !== undefined && !Number.isNaN(v));
    return vals.length > 0 ? roundToMetricDecimals(mean(vals), teamMetricY.decimals) : 0;
  }, [filteredTeams, teamMetricY.id, teamMetricY.decimals]);

  // Active benchmark means for current team axes
  const teamMeanX =
    effectiveTeamMeanScope === 'filtered' ? filteredTeamMeanX : leagueTeamMeanX;
  const teamMeanY =
    effectiveTeamMeanScope === 'filtered' ? filteredTeamMeanY : leagueTeamMeanY;

  // Gaussian Distribution dataset for Teams (single-metric, unaffected by Y metric nulls)
  const gaussianTeams = useMemo(() => {
    const q = normalizeSearchText(teamQuery);
    return enrichedTeams.filter((t) => {
      if (teamConfFilter !== 'all' && t.conference !== teamConfFilter) return false;
      if (teamDivFilter !== 'all' && t.division !== teamDivFilter) return false;
      const val = t.stats[teamMetricX.id];
      return val !== null && val !== undefined && !Number.isNaN(val);
    }).map((t) => {
      const isMatch =
        Boolean(q) &&
        normalizeSearchText(`${t.name} ${t.shortName} ${t.abbreviation}`).includes(q);
      return {
        ...t,
        gaussianValue: t.stats[teamMetricX.id] as number,
        isQueryMatch: isMatch,
      };
    });
  }, [enrichedTeams, teamConfFilter, teamDivFilter, teamQuery, teamMetricX.id]);

  const leagueTeamGaussianValues = useMemo(() => {
    return leagueTeams2027
      .map((t) =>
        resolveTeamScatterMetricValue(
          attachTeamSnapshot(t, leagueMeanToken),
          teamMetricX.id,
          teamMetricX.decimals
        )
      )
      .filter((v): v is number => v !== null && !Number.isNaN(v));
  }, [leagueTeams2027, teamMetricX, teamAdvCache, heroicCache, zeroCostData, leagueMeanToken]);

  const teamGaussianReferenceValues = useMemo(() => {
    if (effectiveTeamMeanScope === 'filtered' && gaussianTeams.length >= 3) {
      return gaussianTeams.map((t) => t.gaussianValue);
    }
    return leagueTeamGaussianValues;
  }, [effectiveTeamMeanScope, gaussianTeams, leagueTeamGaussianValues]);

  const teamGaussianSummary = useMemo(() => {
    const ref = teamGaussianReferenceValues.length >= 3
      ? teamGaussianReferenceValues
      : gaussianTeams.map((t) => t.gaussianValue);
    const mu = mean(ref);
    const sigma = Math.max(stdDev(ref), Math.abs(mu) * 0.01, 0.05);
    const sortedRef = [...ref].sort((a, b) => a - b);

    const points: GaussianEntityPoint[] = gaussianTeams.map((t) => ({
      id: t.id,
      name: t.name,
      shortName: t.shortName,
      subtitle: `${t.conference} · ${t.wins}-${t.losses} (${t.winPct}%)`,
      abbreviation: t.abbreviation,
      logoUrl: t.logoUrl,
      primaryColor: t.primaryColor,
      value: t.gaussianValue,
      isHighlighted: t.isQueryMatch,
    }));

    const ranked = gaussianTeams
      .map((t) => {
        const rawZ = (t.gaussianValue - mu) / sigma;
        const perfZ = teamMetricX.lowerIsBetter ? -rawZ : rawZ;
        let worse = 0;
        let eq = 0;
        for (const rv of sortedRef) {
          if (rv === t.gaussianValue) eq++;
          else if (teamMetricX.lowerIsBetter ? rv > t.gaussianValue : rv < t.gaussianValue) worse++;
        }
        const percentile = sortedRef.length > 0
          ? Math.max(1, Math.min(99, Math.round(((worse + 0.5 * eq) / sortedRef.length) * 100)))
          : 50;
        return { team: t, value: t.gaussianValue, perfZ, percentile };
      })
      .sort((a, b) => (teamMetricX.lowerIsBetter ? a.value - b.value : b.value - a.value));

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
  }, [gaussianTeams, teamGaussianReferenceValues, teamMetricX.lowerIsBetter]);

  // Handle Team Preset Select
  const handleSelectTeamPreset = (presetId: string) => {
    setTeamPresetId(presetId);
    const p = TEAM_PRESETS.find((pr) => pr.id === presetId);
    if (p) {
      setTeamMetricXId(p.xMetric);
      setTeamMetricYId(p.yMetric);
      setTeamMetricSizeId(p.sizeMetric);
    }
  };

  const activeTeamPreset = useMemo(
    () => TEAM_PRESETS.find((p) => p.id === teamPresetId) || null,
    [teamPresetId]
  );

  const allowedTeamPresets = useMemo(
    () =>
      TEAM_PRESETS.filter(
        (p) =>
          isMetricAllowed(p.xMetric) &&
          isMetricAllowed(p.yMetric) &&
          (p.sizeMetric === 'none' || isMetricAllowed(p.sizeMetric))
      ),
    [isMetricAllowed]
  );

  const visibleTeamPresets = useMemo(
    () =>
      teamPresetTheme === 'all'
        ? allowedTeamPresets
        : allowedTeamPresets.filter((p) => p.theme === teamPresetTheme),
    [teamPresetTheme, allowedTeamPresets]
  );

  // Live Pearson r for Teams scatter
  const teamLivePearson = useMemo(() => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const t of filteredTeams) {
      const vx = t.stats[teamMetricX.id];
      const vy = t.stats[teamMetricY.id];
      if (
        vx !== null &&
        vx !== undefined &&
        vy !== null &&
        vy !== undefined &&
        !Number.isNaN(vx) &&
        !Number.isNaN(vy)
      ) {
        xs.push(vx);
        ys.push(vy);
      }
    }
    const r = calculatePearsonCorrelation(xs, ys);
    return { r, n: xs.length, info: interpretPearsonCorrelation(r, xs.length) };
  }, [filteredTeams, teamMetricX.id, teamMetricY.id]);

  const handleResetFilters = () => {
    setHoveredEntity(null);
    setHoveredGaussianId(null);
    setTooltipDismissed(true);
    setTeamConfFilter('all');
    setTeamDivFilter('all');
    setTeamQuery('');
    setTeamMeanScope('league');
    setSelectedTeamId(null);
    setTeamPresetTheme('all');
    handleSelectTeamPreset('contenders');
  };

  // Custom Point Shape for Teams: Renders Official Franchise Logos via SVG <image>
  const renderTeamScatterShape = (props: any) => {
    const { cx, cy, payload } = props;
    if (!cx || !cy || isNaN(cx) || isNaN(cy)) return null;

    const isHighlighted =
      teamQuery &&
      normalizeSearchText(payload.name + ' ' + payload.abbreviation).includes(
        normalizeSearchText(teamQuery)
      );
    const isSelected = selectedTeamId === payload.id;
    const isHovered = hoveredEntity?.id === payload.id;
    const baseRadius = Number(payload.bubbleRadius) || 15;
    const radius = isSelected
      ? Math.max(baseRadius + 4, 18)
      : isHovered
        ? Math.max(baseRadius + 3, 17)
        : isHighlighted
          ? Math.max(baseRadius + 2, 17)
          : baseRadius;
    const imgSize = Math.max(12, (radius - 2) * 2);

    return (
      <g
        className="cursor-pointer transition-transform duration-150 select-none"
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
          setSelectedTeamId((prev) => (prev === payload.id ? null : payload.id));
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setHoveredEntity(null);
          setTooltipDismissed(true);
          onInspectEntity('team', payload.id);
        }}
      >
        {/* Glow / Highlight ring */}
        {(isHighlighted || isHovered || isSelected) && (
          <circle
            cx={cx}
            cy={cy}
            r={radius + 4}
            fill="none"
            stroke="#F97316"
            strokeWidth={isSelected ? 3 : 2.5}
            strokeDasharray={isHovered || isSelected ? 'none' : '3 3'}
            className={isSelected ? '' : 'animate-pulse'}
          />
        )}

        {/* Circular backing with team primary color stroke */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="#0B1120"
          stroke={isSelected || isHovered ? '#F97316' : payload.primaryColor || '#1E293B'}
          strokeWidth={isSelected || isHovered ? 2.2 : 1.5}
          className="shadow-md"
        />

        {/* Embedded Official NBA Team Logo */}
        {payload.logoUrl ? (
          <image
            href={payload.logoUrl}
            xlinkHref={payload.logoUrl}
            data-team-abbr={payload.abbreviation}
            x={cx - imgSize / 2}
            y={cy - imgSize / 2}
            width={imgSize}
            height={imgSize}
            preserveAspectRatio="xMidYMid meet"
          />
        ) : (
          <text
            x={cx}
            y={cy + 4}
            textAnchor="middle"
            fontSize="10"
            fontWeight="bold"
            fill="#CBD5E1"
            className="font-mono"
          >
            {payload.abbreviation}
          </text>
        )}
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
                  <Sparkles className="w-3 h-3 text-orange-400" /> Presets Tácticos (18 · 10 Capas)
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {PRESET_THEMES.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => setTeamPresetTheme(th.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                        teamPresetTheme === th.id
                          ? 'bg-orange-500/20 border-orange-500/60 text-orange-300'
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
              {visibleTeamPresets.map((p) => {
                const isActive = teamPresetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectTeamPreset(p.id)}
                    title={p.desc}
                    className={`p-2 text-left rounded-lg border transition-all text-xs flex flex-col justify-between gap-1 ${
                      isActive
                        ? 'bg-orange-500/15 border-orange-500/60 text-orange-200 shadow-sm'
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
                <span className="font-semibold text-orange-300 mr-1.5">
                  {activeTeamPreset ? activeTeamPreset.label : 'Ejes personalizados'}:
                </span>
                {activeTeamPreset
                  ? activeTeamPreset.desc
                  : `${teamMetricX.label} frente a ${teamMetricY.label}.`}
              </p>
              <span
                className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${teamLivePearson.info.badgeColorClass}`}
              >
                r = {teamLivePearson.r >= 0 ? `+${teamLivePearson.r.toFixed(2)}` : teamLivePearson.r.toFixed(2)} · {teamLivePearson.info.strengthLabel}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-[#1E293B]">
            {/* Eje X Selector with (i) */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center gap-1 text-orange-400">
                  <Filter className="w-3 h-3" />{' '}
                  {teamChartMode === 'gaussian' ? 'Métrica en Campana' : 'Eje X (Horizontal)'}
                </span>
                <MetricInfoButton
                  title={teamMetricX.label}
                  desc={teamMetricX.description}
                  interpretation={teamMetricX.interpretation}
                  unit={teamMetricX.unit}
                  lowerIsBetter={teamMetricX.lowerIsBetter}
                  align="left"
                  placement="bottom"
                />
              </label>
              <select
                value={teamMetricXId}
                onChange={(e) => {
                  setTeamMetricXId(e.target.value);
                  setTeamPresetId('custom');
                }}
                className="w-full h-9 px-2.5 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              >
                {groupedTeamMetrics.map((group) => (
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

            {/* Eje Y Selector with (i) */}
            <div className={`space-y-1 transition-opacity ${teamChartMode === 'gaussian' ? 'opacity-45' : ''}`}>
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center gap-1 text-sky-400">
                  <Filter className="w-3 h-3" />{' '}
                  {teamChartMode === 'gaussian' ? 'Eje Y (Solo 2D)' : 'Eje Y (Vertical)'}
                </span>
                <MetricInfoButton
                  title={teamMetricY.label}
                  desc={teamMetricY.description}
                  interpretation={teamMetricY.interpretation}
                  unit={teamMetricY.unit}
                  lowerIsBetter={teamMetricY.lowerIsBetter}
                  align="left"
                  placement="bottom"
                />
              </label>
              <select
                value={teamMetricYId}
                disabled={teamChartMode === 'gaussian'}
                onChange={(e) => {
                  setTeamMetricYId(e.target.value);
                  setTeamPresetId('custom');
                }}
                className="w-full h-9 px-2.5 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 disabled:cursor-not-allowed"
              >
                {groupedTeamMetrics.map((group) => (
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

            {/* Conference & Division Filter */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Shield className="w-3 h-3 text-emerald-400" /> Conf. y División
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={teamConfFilter}
                  onChange={(e) => setTeamConfFilter(e.target.value as any)}
                  className="w-full h-9 px-2 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200"
                >
                  <option value="all">Todas Conf.</option>
                  <option value="Este">Este (15)</option>
                  <option value="Oeste">Oeste (15)</option>
                </select>
                <select
                  value={teamDivFilter}
                  onChange={(e) => setTeamDivFilter(e.target.value)}
                  className="w-full h-9 px-2 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200"
                >
                  <option value="all">Div: Todas</option>
                  {DIVISIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Size Metric Selector with (i) */}
            <div className={`space-y-1 transition-opacity ${teamChartMode === 'gaussian' ? 'opacity-45' : ''}`}>
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center gap-1 text-purple-400">
                  <Activity className="w-3 h-3" />{' '}
                  {teamChartMode === 'gaussian' ? 'Burbuja (Solo 2D)' : 'Tamaño Burbuja'}
                </span>
                <MetricInfoButton
                  title={teamMetricSize ? teamMetricSize.label : 'Tamaño Burbuja uniforme (---)'}
                  desc={
                    teamMetricSize
                      ? teamMetricSize.description
                      : 'Todas las burbujas mantienen el mismo tamaño estándar sin ponderación.'
                  }
                  interpretation={teamMetricSize?.interpretation}
                  unit={teamMetricSize?.unit}
                  lowerIsBetter={teamMetricSize?.lowerIsBetter}
                  align="right"
                  placement="bottom"
                />
              </label>
              <select
                value={teamMetricSizeId}
                disabled={teamChartMode === 'gaussian'}
                onChange={(e) => setTeamMetricSizeId(e.target.value)}
                className="w-full h-9 px-2.5 bg-[#0B1120] border border-[#1E293B] rounded-md text-xs text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500 disabled:cursor-not-allowed"
              >
                <option value="none">---</option>
                {groupedTeamMetrics.map((group) => (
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
                <Search className="w-3 h-3 text-slate-400" /> Resaltar Franquicia
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={teamQuery}
                  onChange={(e) => setTeamQuery(e.target.value)}
                  placeholder="Buscar franquicia o abreviatura..."
                  className="w-full h-9 pl-8 pr-3 text-xs bg-[#0B1120] border border-[#1E293B] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                />
              </div>
            </div>
          </div>
      </section>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          {/* Main Chart Area */}
          <div className="lg:col-span-3 space-y-3">
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 min-h-[560px] flex flex-col justify-between relative">
              {/* Dual Axes / Gaussian Header Indicators Bar with Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2 pb-2.5 border-b border-[#1E293B]">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Chart Mode Switcher: Dispersión 2D vs Campana de Gauss */}
                  <div
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0B1120] border border-[#1E293B] p-1 text-[11px]"
                    role="group"
                    aria-label="Tipo de gráfico para Equipos"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setTeamChartMode('scatter');
                        setHoveredGaussianId(null);
                      }}
                      className={`min-h-[28px] px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 font-medium ${
                        teamChartMode === 'scatter'
                          ? 'bg-orange-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Dispersión 2D
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTeamChartMode('gaussian');
                        setHoveredEntity(null);
                        setTooltipDismissed(true);
                      }}
                      className={`min-h-[28px] px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 font-medium ${
                        teamChartMode === 'gaussian'
                          ? 'bg-orange-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Campana de Gauss
                    </button>
                  </div>

                  {teamChartMode === 'scatter' ? (
                    <>
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0B1120] border border-sky-500/30 text-xs">
                        <span className="text-sky-400 font-bold uppercase text-[10px]">Eje Y:</span>
                        <span className="font-semibold text-slate-200">{teamMetricY.label}</span>
                        {teamMetricY.lowerIsBetter && (
                          <span className="text-[10px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 rounded font-semibold border border-emerald-500/30">
                            ⬆ Escala invertida (Menor es mejor)
                          </span>
                        )}
                        <MetricInfoButton
                          title={teamMetricY.label}
                          desc={teamMetricY.description}
                          interpretation={teamMetricY.interpretation}
                          unit={teamMetricY.unit}
                          lowerIsBetter={teamMetricY.lowerIsBetter}
                          align="left"
                          placement="bottom"
                        />
                      </div>

                      <span className="text-slate-500 text-xs font-bold">vs</span>

                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0B1120] border border-orange-500/30 text-xs">
                        <span className="text-orange-400 font-bold uppercase text-[10px]">Eje X:</span>
                        <span className="font-semibold text-slate-200">{teamMetricX.label}</span>
                        {teamMetricX.lowerIsBetter && (
                          <span className="text-[10px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 rounded font-semibold border border-emerald-500/30">
                            ➡ Invertido (Menor mejor)
                          </span>
                        )}
                        <MetricInfoButton
                          title={teamMetricX.label}
                          desc={teamMetricX.description}
                          interpretation={teamMetricX.interpretation}
                          unit={teamMetricX.unit}
                          lowerIsBetter={teamMetricX.lowerIsBetter}
                          align="left"
                          placement="bottom"
                        />
                      </div>

                      {/* Live Pearson r pill */}
                      <div
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-mono font-semibold ${teamLivePearson.info.badgeColorClass}`}
                      >
                        <TrendingUp className="w-3 h-3" />
                        <span>
                          r = {teamLivePearson.r >= 0 ? `+${teamLivePearson.r.toFixed(2)}` : teamLivePearson.r.toFixed(2)}
                        </span>
                        <span className="font-sans text-[10px] opacity-90">
                          ({teamLivePearson.info.strengthLabel} · n={teamLivePearson.n})
                        </span>
                        <MetricInfoButton
                          title={`Correlación de Pearson (r = ${teamLivePearson.r.toFixed(2)})`}
                          desc="Mide la fuerza y dirección de la relación lineal entre los dos ejes (-1.00 a +1.00). Valores cercanos a +1 o -1 indican relación estrecha; cerca de 0 indica independencia."
                          interpretation={teamLivePearson.info.summaryText}
                          align="left"
                          placement="bottom"
                        />
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0B1120] border border-orange-500/30 text-xs">
                        <span className="text-orange-400 font-bold uppercase text-[10px]">Distribución:</span>
                        <span className="font-semibold text-slate-200">{teamMetricX.label}</span>
                        {teamMetricX.lowerIsBetter && (
                          <span className="text-[10px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 rounded font-semibold border border-emerald-500/30">
                            Menor es mejor
                          </span>
                        )}
                        <MetricInfoButton
                          title={`Campana de Gauss · ${teamMetricX.label}`}
                          desc={teamMetricX.description}
                          interpretation="La curva muestra la distribución normal teórica (μ y desviaciones ±1σ, ±2σ), el histograma real y la posición exacta de cada franquicia."
                          unit={teamMetricX.unit}
                          lowerIsBetter={teamMetricX.lowerIsBetter}
                          align="left"
                          placement="bottom"
                        />
                      </div>
                      {teamMetricX.id !== teamMetricY.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setTeamMetricXId(teamMetricY.id);
                            setTeamMetricYId(teamMetricX.id);
                            setHoveredGaussianId(null);
                          }}
                          title={`Ver ${teamMetricY.shortLabel} en la Campana de Gauss`}
                          className="min-h-[28px] inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] hover:border-orange-500/40 text-[11px] text-slate-300 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
                        >
                          <ArrowLeftRight className="w-3 h-3 text-orange-400" />
                          <span>Ver {teamMetricY.shortLabel}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {hasTeamFilterSelection && (
                    <div
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0B1120] border border-[#1E293B] p-1 text-[11px]"
                      role="group"
                      aria-label="Ámbito de la media de los ejes (Equipos)"
                    >
                      <button
                        type="button"
                        onClick={() => setTeamMeanScope('league')}
                        className={`min-h-[28px] px-2.5 py-1 rounded-md transition-colors whitespace-nowrap font-medium ${
                          effectiveTeamMeanScope === 'league'
                            ? 'bg-orange-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Toda la liga (26-27)
                      </button>
                      <button
                        type="button"
                        onClick={() => setTeamMeanScope('filtered')}
                        disabled={filteredTeams.length === 0}
                        className={`min-h-[28px] px-2.5 py-1 rounded-md transition-colors whitespace-nowrap font-medium disabled:opacity-40 disabled:cursor-not-allowed ${
                          effectiveTeamMeanScope === 'filtered'
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Seleccionados ({teamChartMode === 'gaussian' ? gaussianTeams.length : filteredTeams.length})
                      </button>
                    </div>
                  )}
                  {teamChartMode === 'scatter' && (
                    <span className="text-[11px] font-mono text-slate-400">
                      {effectiveTeamMeanScope === 'filtered'
                        ? `Media Sel. (${filteredTeams.length})`
                        : 'Media NBA (26-27)'}
                      : X={formatScatterMetricValue(teamMeanX, teamMetricX)}
                      {teamMetricX.unit} · Y={formatScatterMetricValue(teamMeanY, teamMetricY)}
                      {teamMetricY.unit}
                    </span>
                  )}
                  <ExportImageButton
                    onBuildImage={() =>
                      teamChartMode === 'gaussian'
                        ? buildSvgChartSnapshotBlob({
                            containerId: 'teams-gaussian-container',
                            filename: `RadarNBA-Equipos-Gauss-${teamMetricX.shortLabel}`,
                            categoryTag: 'CAMPANA DE GAUSS · EQUIPOS NBA',
                            title: `Distribución Normal: ${teamMetricX.shortLabel}`,
                            subtitle: `${teamGaussianSummary.ranked.length} franquicias · Media μ=${formatScatterMetricValue(teamGaussianSummary.mu, teamMetricX)}${teamMetricX.unit} · σ=±${formatScatterMetricValue(teamGaussianSummary.sigma, teamMetricX)}`,
                            editorialVerdictLabel: 'VEREDICTO DISTRIBUCIÓN · CAMPANA DE GAUSS',
                            editorialVerdictTone: 'positive',
                            editorialVerdict: (() => {
                              const top = teamGaussianSummary.ranked[0];
                              const selIdx = selectedTeamId
                                ? teamGaussianSummary.ranked.findIndex(
                                    (r) => r.team.id === selectedTeamId
                                  )
                                : -1;
                              const sel =
                                selIdx >= 0
                                  ? teamGaussianSummary.ranked[selIdx]
                                  : null;
                              const eliteTotal =
                                teamGaussianSummary.zoneCounts.elite_2s +
                                teamGaussianSummary.zoneCounts.above_1s;
                              const topPart = top
                                ? `Líder #1: ${top.team.name} (${formatScatterMetricValue(top.value, teamMetricX)}${teamMetricX.unit}, ${formatSignedZ(top.perfZ)} · P${top.percentile})`
                                : `Media NBA μ=${formatScatterMetricValue(teamGaussianSummary.mu, teamMetricX)}${teamMetricX.unit}`;
                              const selPart =
                                sel && (!top || sel.team.id !== top.team.id)
                                  ? ` · Foco: ${sel.team.shortName} (#${selIdx + 1}, ${formatSignedZ(sel.perfZ)}, P${sel.percentile})`
                                  : '';
                              return `${topPart}${selPart} · ${eliteTotal} franquicias superan el umbral +1σ en ${teamMetricX.shortLabel}.`;
                            })(),
                            kpis: [
                              { label: 'Media (μ)', value: `${formatScatterMetricValue(teamGaussianSummary.mu, teamMetricX)}${teamMetricX.unit}` },
                              { label: 'Desv. típica (σ)', value: `±${formatScatterMetricValue(teamGaussianSummary.sigma, teamMetricX)}${teamMetricX.unit}` },
                              { label: 'Franquicias', value: String(teamGaussianSummary.ranked.length) },
                              { label: 'Líder / Top 1', value: teamGaussianSummary.ranked[0]?.team.shortName || '—', sublabel: formatScatterMetricValue(teamGaussianSummary.ranked[0]?.value, teamMetricX) + teamMetricX.unit },
                            ],
                            footerBadges: [
                              { title: 'Élite (≥ +2σ)', text: `${teamGaussianSummary.zoneCounts.elite_2s} franquicias`, tone: 'positive' },
                              { title: 'Por encima (+1σ)', text: `${teamGaussianSummary.zoneCounts.above_1s} franquicias`, tone: 'sky' },
                              { title: 'Núcleo central', text: `${teamGaussianSummary.zoneCounts.core_1s} franquicias`, tone: 'neutral' },
                              { title: 'Por debajo (<-1σ)', text: `${teamGaussianSummary.zoneCounts.below_1s + teamGaussianSummary.zoneCounts.tail_2s} franquicias`, tone: 'negative' },
                            ],
                            fallbackTable: {
                              filename: `RadarNBA-Equipos-Gauss-${teamMetricX.shortLabel}`,
                              categoryTag: 'CAMPANA DE GAUSS · EQUIPOS NBA',
                              title: `Distribución Normal: ${teamMetricX.shortLabel}`,
                              subtitle: `${teamGaussianSummary.ranked.length} franquicias`,
                              entityColumnLabel: 'FRANQUICIA',
                              columns: [
                                { key: 'val', label: teamMetricX.shortLabel, align: 'right', widthWeight: 1.2 },
                                { key: 'z', label: 'Z-SCORE', align: 'right', widthWeight: 1.1 },
                                { key: 'pct', label: 'PERCENTIL', align: 'right', widthWeight: 1.1 },
                                { key: 'record', label: 'BALANCE', align: 'right', widthWeight: 1.1 },
                              ],
                              rows: teamGaussianSummary.ranked.slice(0, 15).map((row, idx) => ({
                                rank: idx + 1,
                                teamAbbr: row.team.abbreviation,
                                entityName: row.team.name,
                                entitySubtext: `${row.team.division} · ${row.team.conference}`,
                                cells: {
                                  val: `${formatScatterMetricValue(row.value, teamMetricX)}${teamMetricX.unit}`,
                                  z: formatSignedZ(row.perfZ),
                                  pct: `P${row.percentile}`,
                                  record: `${row.team.wins}-${row.team.losses}`,
                                },
                              })),
                            },
                          })
                        : buildSvgChartSnapshotBlob({
                            containerId: 'teams-scatter-container',
                            filename: `RadarNBA-Equipos-${teamMetricY.shortLabel}-vs-${teamMetricX.shortLabel}`,
                            categoryTag: 'EXPLORADOR ANALÍTICO · EQUIPOS NBA',
                            title: `${teamMetricY.shortLabel} vs ${teamMetricX.shortLabel}`,
                            subtitle: `${filteredTeams.length} franquicias analizadas · Ejes: ${teamMetricY.label} vs ${teamMetricX.label}`,
                            editorialVerdictLabel: 'VEREDICTO CORRELACIÓN 2D · EQUIPOS NBA',
                            editorialVerdictTone: 'accent',
                            editorialVerdict: (() => {
                              const rStr =
                                teamLivePearson.r >= 0
                                  ? `+${teamLivePearson.r.toFixed(2)}`
                                  : teamLivePearson.r.toFixed(2);
                              const presetTitle = activeTeamPreset
                                ? activeTeamPreset.label
                                : `${teamMetricY.shortLabel} vs ${teamMetricX.shortLabel}`;
                              const sel = selectedTeamId
                                ? filteredTeams.find((t) => t.id === selectedTeamId)
                                : null;
                              const selPart = sel
                                ? ` · Foco: ${sel.name} (${teamMetricX.shortLabel} ${formatScatterMetricValue(sel.stats[teamMetricX.id], teamMetricX)}${teamMetricX.unit}, ${teamMetricY.shortLabel} ${formatScatterMetricValue(sel.stats[teamMetricY.id], teamMetricY)}${teamMetricY.unit})`
                                : '';
                              return `${presetTitle} (r = ${rStr} · ${teamLivePearson.info.strengthLabel}): ${teamLivePearson.info.summaryText}${selPart}`;
                            })(),
                            kpis: [
                              { label: 'Eje X (Horizontal)', value: `${formatScatterMetricValue(teamMeanX, teamMetricX)}${teamMetricX.unit}`, sublabel: teamMetricX.shortLabel },
                              { label: 'Eje Y (Vertical)', value: `${formatScatterMetricValue(teamMeanY, teamMetricY)}${teamMetricY.unit}`, sublabel: teamMetricY.shortLabel },
                              { label: 'Correlación (r)', value: teamLivePearson.r >= 0 ? `+${teamLivePearson.r.toFixed(2)}` : teamLivePearson.r.toFixed(2), sublabel: teamLivePearson.info.strengthLabel, tone: 'accent' },
                              { label: 'Ámbito media', value: effectiveTeamMeanScope === 'filtered' ? `Selección (${filteredTeams.length})` : 'Liga (26-27)' },
                            ],
                            fallbackTable: {
                              filename: `RadarNBA-Equipos-${teamMetricY.shortLabel}-vs-${teamMetricX.shortLabel}`,
                              categoryTag: 'EXPLORADOR ANALÍTICO · EQUIPOS NBA',
                              title: `${teamMetricY.shortLabel} vs ${teamMetricX.shortLabel}`,
                              subtitle: `${filteredTeams.length} franquicias analizadas`,
                              entityColumnLabel: 'FRANQUICIA',
                              columns: [
                                { key: 'conf', label: 'CONF', align: 'left', widthWeight: 1 },
                                { key: 'valX', label: teamMetricX.shortLabel, align: 'right', widthWeight: 1.2 },
                                { key: 'valY', label: teamMetricY.shortLabel, align: 'right', widthWeight: 1.2 },
                                { key: 'net', label: 'NET RTG', align: 'right', widthWeight: 1 },
                                { key: 'record', label: 'BALANCE', align: 'right', widthWeight: 1.1 },
                              ],
                              rows: filteredTeams.slice(0, 15).map((t, idx) => {
                                const netVal = t.stats.netRtg ?? 0;
                                return {
                                  rank: idx + 1,
                                  teamAbbr: t.abbreviation,
                                  entityName: t.name,
                                  entitySubtext: `${t.division} · ${t.conference}`,
                                  cells: {
                                    conf: t.conference,
                                    valX: formatScatterMetricValue(t.stats[teamMetricX.id], teamMetricX),
                                    valY: formatScatterMetricValue(t.stats[teamMetricY.id], teamMetricY),
                                    net: `${netVal >= 0 ? '+' : ''}${netVal.toFixed(1)}`,
                                    record: `${t.wins}-${t.losses}`,
                                  },
                                };
                              }),
                            },
                          })
                    }
                    label="Exportar PNG"
                  />
                </div>
              </div>

              {teamChartMode === 'gaussian' ? (
                <GaussianDistributionChart
                  scope="teams"
                  metric={teamMetricX}
                  entities={teamGaussianSummary.points}
                  referenceValues={teamGaussianReferenceValues}
                  meanScope={effectiveTeamMeanScope}
                  selectedId={selectedTeamId}
                  hoveredId={hoveredGaussianId}
                  onSelectId={setSelectedTeamId}
                  onHoverId={setHoveredGaussianId}
                  onInspectEntity={(id) => onInspectEntity('team', id)}
                />
              ) : (
                <>
                  {/* Selected Team Bar (Mark / Unmark / Open) */}
                  {selectedTeam && (
                    <div className="mb-2.5 px-3 py-2 bg-[#0B1120] border border-orange-500/40 rounded-lg flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamLogo
                          abbr={selectedTeam.abbreviation}
                          teamId={selectedTeam.id}
                          logoUrl={selectedTeam.logoUrl}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-slate-100 truncate block">
                            {selectedTeam.name} ({selectedTeam.wins}-{selectedTeam.losses})
                          </span>
                          <span className="text-[11px] font-mono text-slate-300">
                            {teamMetricX.shortLabel}:{' '}
                            <strong className="text-orange-400">
                              {formatScatterMetricValue(selectedTeam.stats[teamMetricX.id], teamMetricX)}
                              {teamMetricX.unit}
                            </strong>
                            {' · '}
                            {teamMetricY.shortLabel}:{' '}
                            <strong className="text-sky-400">
                              {formatScatterMetricValue(selectedTeam.stats[teamMetricY.id], teamMetricY)}
                              {teamMetricY.unit}
                            </strong>
                            {teamMetricSize && selectedTeam.stats[teamMetricSize.id] !== null && (
                              <>
                                {' · '}
                                {teamMetricSize.shortLabel}:{' '}
                                <strong className="text-purple-400">
                                  {formatScatterMetricValue(selectedTeam.stats[teamMetricSize.id], teamMetricSize)}
                                  {teamMetricSize.unit}
                                </strong>
                              </>
                            )}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onInspectEntity('team', selectedTeam.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-orange-500 text-slate-950 rounded-md hover:bg-orange-400 transition-colors whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Abrir ficha</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTeamId(null);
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

                  {/* Recharts Scatter Chart with Official Team Badges */}
                  <div
                    id="teams-scatter-container"
                    className="w-full h-[460px] bg-[#0E1626]/40 rounded-lg p-2"
                    onClick={() => {
                      setSelectedTeamId(null);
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
                          dataKey={(d: EnrichedTeamMetricData) => d.stats[teamMetricX.id]}
                          name={teamMetricX.shortLabel}
                          unit={teamMetricX.unit}
                          stroke="#94A3B8"
                          fontSize={11}
                          tickLine={false}
                          domain={['auto', 'auto']}
                          reversed={Boolean(teamMetricX.lowerIsBetter)}
                          label={{
                            value: `${teamMetricX.label} ${teamMetricX.lowerIsBetter ? '(Menor = Mejor)' : ''}`,
                            position: 'insideBottom',
                            offset: -12,
                            fill: '#CBD5E1',
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        />

                        <YAxis
                          type="number"
                          dataKey={(d: EnrichedTeamMetricData) => d.stats[teamMetricY.id]}
                          name={teamMetricY.shortLabel}
                          unit={teamMetricY.unit}
                          stroke="#94A3B8"
                          fontSize={11}
                          tickLine={false}
                          domain={['auto', 'auto']}
                          reversed={Boolean(teamMetricY.lowerIsBetter)}
                          label={{
                            value: `${teamMetricY.shortLabel}${teamMetricY.unit ? ` (${teamMetricY.unit.trim()})` : ''} ${teamMetricY.lowerIsBetter ? '⬇' : ''}`,
                            angle: -90,
                            position: 'insideLeft',
                            offset: 15,
                            fill: '#CBD5E1',
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        />

                        <ZAxis type="number" dataKey="bubbleRadius" range={[120, 900]} />

                        {/* League / Selection Mean Reference Lines */}
                        <ReferenceLine
                          x={teamMeanX}
                          ifOverflow="extendDomain"
                          stroke="#F97316"
                          strokeDasharray="4 4"
                          strokeOpacity={0.7}
                          strokeWidth={1.5}
                          label={renderMeanReferenceLabel(
                            'x',
                            effectiveTeamMeanScope === 'filtered'
                              ? `Media Sel. X: ${formatScatterMetricValue(teamMeanX, teamMetricX)}${teamMetricX.unit}`
                              : `Media NBA X: ${formatScatterMetricValue(teamMeanX, teamMetricX)}${teamMetricX.unit}`,
                            '#F97316',
                            '#FDBA74'
                          )}
                        />
                        <ReferenceLine
                          y={teamMeanY}
                          ifOverflow="extendDomain"
                          stroke="#38BDF8"
                          strokeDasharray="4 4"
                          strokeOpacity={0.7}
                          strokeWidth={1.5}
                          label={renderMeanReferenceLabel(
                            'y',
                            effectiveTeamMeanScope === 'filtered'
                              ? `Media Sel. Y: ${formatScatterMetricValue(teamMeanY, teamMetricY)}${teamMetricY.unit}`
                              : `Media NBA Y: ${formatScatterMetricValue(teamMeanY, teamMetricY)}${teamMetricY.unit}`,
                            '#38BDF8',
                            '#7DD3FC'
                          )}
                        />

                        <Tooltip
                          active={tooltipDismissed ? false : undefined}
                          content={({ payload }) => {
                            if (!payload || payload.length === 0) return null;
                            const data: EnrichedTeamMetricData = payload[0].payload;
                            return (
                              <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3 shadow-2xl z-30 min-w-56 space-y-2.5">
                                <div className="flex items-center gap-2.5">
                                  <TeamLogo
                                    abbr={data.abbreviation}
                                    teamId={data.id}
                                    logoUrl={data.logoUrl}
                                    size="sm"
                                  />
                                  <div>
                                    <h4 className="text-xs font-bold text-slate-100 leading-tight">
                                      {data.name}
                                    </h4>
                                    <span className="text-[10px] text-slate-400">
                                      {data.conference} · {data.division} · {data.wins}-{data.losses} ({data.winPct}%)
                                    </span>
                                  </div>
                                </div>

                                <div className="space-y-1.5 pt-1.5 border-t border-[#1E293B] text-[11px]">
                                  <div className="flex items-center justify-between text-slate-300">
                                    <span className="text-slate-400">{teamMetricX.shortLabel}:</span>
                                    <span className="font-mono font-bold text-orange-400">
                                      {formatScatterMetricValue(data.stats[teamMetricX.id], teamMetricX)}
                                      {teamMetricX.unit}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-slate-300">
                                    <span className="text-slate-400">{teamMetricY.shortLabel}:</span>
                                    <span className="font-mono font-bold text-sky-400">
                                      {formatScatterMetricValue(data.stats[teamMetricY.id], teamMetricY)}
                                      {teamMetricY.unit}
                                    </span>
                                  </div>
                                  {teamMetricSize && data.stats[teamMetricSize.id] !== null && (
                                    <div className="flex items-center justify-between text-slate-300">
                                      <span className="text-slate-400">Tamaño ({teamMetricSize.shortLabel}):</span>
                                      <span className="font-mono font-bold text-purple-400">
                                        {formatScatterMetricValue(data.stats[teamMetricSize.id], teamMetricSize)}
                                        {teamMetricSize.unit}
                                      </span>
                                    </div>
                                  )}
                                  {data.stats.netRtg !== null && data.stats.netRtg !== undefined && (
                                    <div className="flex items-center justify-between text-slate-300">
                                      <span className="text-slate-400">Net Rating:</span>
                                      <span className={`font-mono font-bold ${data.stats.netRtg >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                        {data.stats.netRtg >= 0 ? `+${data.stats.netRtg.toFixed(1)}` : data.stats.netRtg.toFixed(1)}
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
                          data={filteredTeams}
                          shape={renderTeamScatterShape}
                        />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Quadrant Legend / Interpretive Guide */}
                  {TEAM_PRESETS.find((p) => p.id === teamPresetId)?.quadrants && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-[#1E293B] text-[11px]">
                      <div className="bg-[#0B1120]/70 border border-emerald-500/20 rounded-md p-2">
                        <span className="text-[10px] uppercase font-bold text-emerald-400 block truncate">
                          ↗ Cuadrante Superior Derecho
                        </span>
                        <span className="text-slate-300 font-medium line-clamp-2">
                          {TEAM_PRESETS.find((p) => p.id === teamPresetId)?.quadrants.tr}
                        </span>
                      </div>
                      <div className="bg-[#0B1120]/70 border border-sky-500/20 rounded-md p-2">
                        <span className="text-[10px] uppercase font-bold text-sky-400 block truncate">
                          ↖ Cuadrante Superior Izquierdo
                        </span>
                        <span className="text-slate-300 font-medium line-clamp-2">
                          {TEAM_PRESETS.find((p) => p.id === teamPresetId)?.quadrants.tl}
                        </span>
                      </div>
                      <div className="bg-[#0B1120]/70 border border-amber-500/20 rounded-md p-2">
                        <span className="text-[10px] uppercase font-bold text-amber-400 block truncate">
                          ↘ Cuadrante Inferior Derecho
                        </span>
                        <span className="text-slate-300 font-medium line-clamp-2">
                          {TEAM_PRESETS.find((p) => p.id === teamPresetId)?.quadrants.br}
                        </span>
                      </div>
                      <div className="bg-[#0B1120]/70 border border-rose-500/20 rounded-md p-2">
                        <span className="text-[10px] uppercase font-bold text-rose-400 block truncate">
                          ↙ Cuadrante Inferior Izquierdo
                        </span>
                        <span className="text-slate-300 font-medium line-clamp-2">
                          {TEAM_PRESETS.find((p) => p.id === teamPresetId)?.quadrants.bl}
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Teams Table Sidebar */}
          <div className="space-y-3">
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3 flex flex-col h-full max-h-[640px]">
              <div className="flex items-center justify-between pb-2 border-b border-[#1E293B]">
                <span className="text-xs font-bold text-slate-200">
                  Franquicias ({teamChartMode === 'gaussian' ? teamGaussianSummary.ranked.length : filteredTeams.length})
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  {teamChartMode === 'gaussian' ? 'Z-Score · Percentil' : `Orden: ${teamMetricX.shortLabel}`}
                </span>
              </div>

              <div className="overflow-y-auto divide-y divide-[#1E293B]/60 flex-1 pr-1 mt-2">
                {teamChartMode === 'gaussian'
                  ? teamGaussianSummary.ranked.map((row, idx) => {
                      const t = row.team;
                      const isSelected = selectedTeamId === t.id;
                      const isHovered = hoveredGaussianId === t.id || isSelected;
                      return (
                        <div
                          key={t.id}
                          onMouseEnter={() => setHoveredGaussianId(t.id)}
                          onMouseLeave={() => setHoveredGaussianId(null)}
                          onClick={() => setSelectedTeamId((prev) => (prev === t.id ? null : t.id))}
                          onDoubleClick={() => onInspectEntity('team', t.id)}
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
                            <TeamLogo
                              abbr={t.abbreviation}
                              teamId={t.id}
                              logoUrl={t.logoUrl}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-slate-200 block truncate">
                                {t.shortName}
                              </span>
                              <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                P{row.percentile} · {t.wins}-{t.losses}
                              </span>
                            </div>
                          </div>

                          <div className="text-right font-mono tabular-nums text-xs shrink-0 pl-2">
                            <div className="text-orange-400 font-bold">
                              {formatScatterMetricValue(row.value, teamMetricX)}
                              <span className="text-[10.5px] text-slate-400 font-sans ml-0.5">
                                {teamMetricX.unit}
                              </span>
                            </div>
                            <div className={`text-[11px] font-semibold ${getSigmaZoneTextClass(row.perfZ)}`}>
                              {formatSignedZ(row.perfZ)}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  : filteredTeams
                      .slice()
                      .sort((a, b) => {
                        const valA = a.stats[teamMetricX.id] ?? 0;
                        const valB = b.stats[teamMetricX.id] ?? 0;
                        return teamMetricX.lowerIsBetter ? valA - valB : valB - valA;
                      })
                      .map((t, idx) => {
                        const isSelected = selectedTeamId === t.id;
                        const isHovered = hoveredEntity?.id === t.id || isSelected;
                        const valX = t.stats[teamMetricX.id];
                        const valY = t.stats[teamMetricY.id];

                        return (
                          <div
                            key={t.id}
                            onMouseEnter={() => {
                              setTooltipDismissed(false);
                              setHoveredEntity(t);
                            }}
                            onMouseLeave={() => setHoveredEntity(null)}
                            onClick={() => onInspectEntity('team', t.id)}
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
                              <TeamLogo
                                abbr={t.abbreviation}
                                teamId={t.id}
                                logoUrl={t.logoUrl}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <span className="text-xs font-semibold text-slate-200 block truncate">
                                  {t.shortName}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {t.wins}-{t.losses} ({t.winPct}%)
                                </span>
                              </div>
                            </div>

                            <div className="text-right font-mono text-xs shrink-0 pl-2">
                              <div className="text-orange-400 font-bold">
                                {formatScatterMetricValue(valX, teamMetricX)}
                                <span className="text-[10.5px] text-slate-400 font-sans ml-0.5">
                                  {teamMetricX.shortLabel}
                                </span>
                              </div>
                              <div className="text-sky-400 text-[11px]">
                                {formatScatterMetricValue(valY, teamMetricY)}
                                <span className="text-[10.5px] text-slate-400 font-sans ml-0.5">
                                  {teamMetricY.shortLabel}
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

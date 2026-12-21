import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Search,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  CareerScope,
  PlayerCareerProfile,
  PlayerSummary,
} from '../types/nba';
import { normalizeSearchText } from '../utils/analytics';
import {
  TRAJECTORY_AVERAGE_METRICS,
  TRAJECTORY_COLOR_PALETTE,
  TRAJECTORY_CUMULATIVE_METRICS,
  buildCareerTrajectoryComparison,
  buildTrajectoryPresets,
  formatTrajectoryMetricValue,
  formatTrajectoryXLabel,
  formatTrajectoryXShort,
  getDefaultMetricForValueMode,
  type TrajectoryAxisMode,
  type TrajectoryMetricKey,
  type TrajectoryPlayerInput,
  type TrajectoryPreset,
  type TrajectoryValueMode,
} from '../utils/careerTrajectoryEngine';
import {
  buildSvgChartSnapshotBlob,
  sanitizeExportFilename,
} from '../utils/exportImageCard';
import type {
  SocialCardExportConfig,
  SocialExportFormat,
} from '../utils/exportSocialCard';
import { fetchPlayerCareerProfileCached } from './CareerHistoryPanel';
import { ExportImageButton } from './ExportImageButton';
import { PlayerAvatar, TeamLogo } from './NbaVisuals';
import { SocialExportToolbar } from './standings/SocialExportToolbar';

interface CareerTrajectoryOverlayPanelProps {
  players: PlayerSummary[];
  initialPlayerIds?: string[];
  onInspectEntity: (type: 'player' | 'team', id: string) => void;
  allPlayersLoaded?: boolean;
  loadingAllPlayers?: boolean;
  onLoadAllPlayers?: () => void;
}

const CHART_CONTAINER_ID = 'career-trajectory-overlay-chart';

function computeYAxisTicks(yMin: number, yMax: number, count = 5): number[] {
  const safeMax = yMax > yMin ? yMax : yMin + 10;
  const step = (safeMax - yMin) / Math.max(1, count - 1);
  return Array.from({ length: count }, (_, idx) => yMin + step * idx);
}

function formatAxisTick(metricKey: TrajectoryMetricKey, value: number): string {
  if (metricKey === 'tsPct') return `${Math.round(value)}%`;
  if (
    metricKey === 'pts' ||
    metricKey === 'reb' ||
    metricKey === 'ast' ||
    metricKey === 'pra' ||
    metricKey === 'fg3m' ||
    metricKey === 'gp'
  ) {
    if (value >= 1000) {
      const k = value / 1000;
      return `${k >= 10 ? k.toFixed(0) : k.toFixed(1)}k`;
    }
    return String(Math.round(value));
  }
  return value.toFixed(0);
}

export function CareerTrajectoryOverlayPanel({
  players,
  initialPlayerIds,
  onInspectEntity,
  allPlayersLoaded = true,
  loadingAllPlayers = false,
  onLoadAllPlayers,
}: CareerTrajectoryOverlayPanelProps) {
  const presets = useMemo(() => buildTrajectoryPresets(players), [players]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const validInitial = (initialPlayerIds || []).filter((id) =>
      players.some((p) => p.id === id)
    );
    if (validInitial.length >= 2) return validInitial.slice(0, 4);
    if (presets[0]?.playerIds.length) return presets[0].playerIds.slice(0, 4);
    return players.slice(0, 2).map((p) => p.id);
  });

  const [activePresetId, setActivePresetId] = useState<string | null>(() => {
    const validInitial = (initialPlayerIds || []).filter((id) =>
      players.some((p) => p.id === id)
    );
    return validInitial.length >= 2 ? null : presets[0]?.id ?? null;
  });

  const [axisMode, setAxisMode] = useState<TrajectoryAxisMode>('age');
  const [valueMode, setValueMode] = useState<TrajectoryValueMode>('averages');
  const [metricKey, setMetricKey] = useState<TrajectoryMetricKey>('ptsPg');
  const [careerScope, setCareerScope] = useState<CareerScope>('regular');

  const [profilesById, setProfilesById] = useState<
    Record<string, PlayerCareerProfile | null>
  >({});
  const [loadingIds, setLoadingIds] = useState<Record<string, boolean>>({});

  const [pickerTarget, setPickerTarget] = useState<'add' | number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const hasSeededInitialRef = useRef(selectedIds.length > 0);

  const [hoveredX, setHoveredX] = useState<number | null>(null);
  const [pinnedX, setPinnedX] = useState<number | null>(null);

  const playersById = useMemo(
    () => new Map(players.map((p) => [p.id, p])),
    [players]
  );

  // Seed initial players only once when catalog first arrives (never override user removals)
  useEffect(() => {
    if (hasSeededInitialRef.current || selectedIds.length > 0) return;
    if (presets[0]?.playerIds.length) {
      hasSeededInitialRef.current = true;
      setSelectedIds(presets[0].playerIds.slice(0, 4));
      setActivePresetId(presets[0].id);
    } else if (players.length >= 2) {
      hasSeededInitialRef.current = true;
      setSelectedIds(players.slice(0, 2).map((p) => p.id));
    }
  }, [players, presets, selectedIds.length]);

  // Close player picker dropdown on outside click
  useEffect(() => {
    if (pickerTarget === null) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(ev.target as Node)
      ) {
        setPickerTarget(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [pickerTarget]);

  const isMountedRef = useRef(true);
  const fetchedIdsRef = useRef<Set<string>>(new Set());
  const inflightIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      inflightIdsRef.current.clear();
    };
  }, []);

  // Fetch selected players' career profiles in parallel using shared in-memory cache
  useEffect(() => {
    const missingIds = selectedIds.filter(
      (id) =>
        Boolean(id) &&
        !fetchedIdsRef.current.has(id) &&
        !inflightIdsRef.current.has(id)
    );
    if (missingIds.length === 0) return;

    missingIds.forEach((id) => inflightIdsRef.current.add(id));
    setLoadingIds((prev) => {
      const next = { ...prev };
      missingIds.forEach((id) => {
        next[id] = true;
      });
      return next;
    });

    missingIds.forEach((id) => {
      void fetchPlayerCareerProfileCached(id)
        .then((profile) => {
          if (!isMountedRef.current) return;
          fetchedIdsRef.current.add(id);
          setProfilesById((prev) => ({ ...prev, [id]: profile }));
        })
        .catch(() => {
          if (!isMountedRef.current) return;
          fetchedIdsRef.current.add(id);
          setProfilesById((prev) => ({ ...prev, [id]: null }));
        })
        .finally(() => {
          inflightIdsRef.current.delete(id);
          if (!isMountedRef.current) return;
          setLoadingIds((prev) => {
            if (!prev[id]) return prev;
            const next = { ...prev };
            delete next[id];
            return next;
          });
        });
    });
  }, [selectedIds]);

  const trajectoryInputs: TrajectoryPlayerInput[] = useMemo(() => {
    const out: TrajectoryPlayerInput[] = [];
    for (const id of selectedIds) {
      const profile = profilesById[id];
      const summary = playersById.get(id);
      if (!profile || !summary) continue;
      out.push({
        playerId: summary.id,
        name: summary.name,
        teamAbbr: summary.teamAbbr,
        position: summary.position,
        headshotUrl: summary.headshotUrl,
        birthYear: summary.birthYear,
        profile,
      });
    }
    return out;
  }, [selectedIds, profilesById, playersById]);

  const comparison = useMemo(
    () =>
      buildCareerTrajectoryComparison(trajectoryInputs, {
        axisMode,
        valueMode,
        metricKey,
        careerScope,
      }),
    [trajectoryInputs, axisMode, valueMode, metricKey, careerScope]
  );

  // Reset pinned X when axis/scope/players change so defaultFocusX takes effect
  useEffect(() => {
    setPinnedX(null);
    setHoveredX(null);
  }, [axisMode, careerScope, selectedIds]);

  const activeFocusX = hoveredX ?? pinnedX ?? comparison.defaultFocusX;
  const activeMetricsList =
    valueMode === 'cumulative'
      ? TRAJECTORY_CUMULATIVE_METRICS
      : TRAJECTORY_AVERAGE_METRICS;

  const isAnyLoading = selectedIds.some((id) => Boolean(loadingIds[id]));

  const filteredCandidates = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    const chosen = new Set(selectedIds);
    return players
      .filter((p) => !chosen.has(p.id))
      .filter((p) => {
        if (!q) return true;
        return (
          normalizeSearchText(p.name).includes(q) ||
          normalizeSearchText(p.teamAbbr).includes(q)
        );
      })
      .sort((a, b) => (b.ptsAvg ?? 0) - (a.ptsAvg ?? 0))
      .slice(0, 32);
  }, [players, searchQuery, selectedIds]);

  const handleApplyPreset = (preset: TrajectoryPreset) => {
    hasSeededInitialRef.current = true;
    setSelectedIds(preset.playerIds.slice(0, 4));
    setActivePresetId(preset.id);
    setPickerTarget(null);
    if (preset.recommendedAxis) setAxisMode(preset.recommendedAxis);
    if (preset.recommendedValueMode) setValueMode(preset.recommendedValueMode);
    if (preset.recommendedMetric) setMetricKey(preset.recommendedMetric);
  };

  const handlePickPlayer = (id: string) => {
    if (selectedIds.includes(id)) return;
    hasSeededInitialRef.current = true;
    if (typeof pickerTarget === 'number') {
      setSelectedIds((prev) =>
        prev.map((item, idx) => (idx === pickerTarget ? id : item))
      );
    } else {
      if (selectedIds.length >= 4) return;
      setSelectedIds((prev) => [...prev, id]);
    }
    setActivePresetId(null);
    setSearchQuery('');
    setPickerTarget(null);
  };

  const handleRemovePlayer = (id: string) => {
    hasSeededInitialRef.current = true;
    setSelectedIds((prev) => prev.filter((item) => item !== id));
    setActivePresetId(null);
    setPickerTarget(null);
  };

  const handleClearPlayers = () => {
    hasSeededInitialRef.current = true;
    setSelectedIds([]);
    setActivePresetId(null);
    setSearchQuery('');
    setPickerTarget('add');
  };

  const handleChangeValueMode = (nextMode: TrajectoryValueMode) => {
    setValueMode(nextMode);
    setMetricKey(getDefaultMetricForValueMode(nextMode));
  };

  const handleStepFocusX = (delta: -1 | 1) => {
    if (comparison.xValues.length === 0) return;
    const current = pinnedX ?? comparison.defaultFocusX ?? comparison.xValues[0];
    const idx = comparison.xValues.indexOf(current);
    const nextIdx = Math.max(
      0,
      Math.min(comparison.xValues.length - 1, (idx >= 0 ? idx : 0) + delta)
    );
    setPinnedX(comparison.xValues[nextIdx]);
  };

  // Detect current document theme to pick crisp stroke contrast
  const isLightDom =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('light');

  // SVG Layout geometry
  const svgW = 860;
  const svgH = 340;
  const padL = 54;
  const padR = 112;
  const padT = 24;
  const padB = 42;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const xMin = comparison.xValues[0] ?? 19;
  const xMax =
    comparison.xValues[comparison.xValues.length - 1] ?? xMin + 1;
  const xSpan = Math.max(1, xMax - xMin);
  const yTicks = computeYAxisTicks(comparison.yMin, comparison.yMax, 5);
  const ySpan = Math.max(0.001, comparison.yMax - comparison.yMin);

  const mapX = (x: number) =>
    comparison.xValues.length <= 1
      ? padL + plotW / 2
      : padL + ((x - xMin) / xSpan) * plotW;

  const mapY = (val: number) =>
    padT + plotH - ((val - comparison.yMin) / ySpan) * plotH;

  // De-collide end-of-line labels vertically
  const endLabels = useMemo(() => {
    const raw = comparison.series
      .filter((s) => s.latestPoint)
      .map((s) => ({
        playerId: s.playerId,
        shortName: s.shortName,
        valueText: formatTrajectoryMetricValue(
          comparison.metricKey,
          s.latestPoint!.value
        ),
        color: isLightDom ? s.palette.strokeLight : s.palette.strokeDark,
        x: mapX(s.latestPoint!.x) + 8,
        y: mapY(s.latestPoint!.value),
      }))
      .sort((a, b) => a.y - b.y);

    const minGap = 18;
    for (let i = 1; i < raw.length; i++) {
      if (raw[i].y - raw[i - 1].y < minGap) {
        raw[i].y = raw[i - 1].y + minGap;
      }
    }
    for (let i = raw.length - 1; i >= 0; i--) {
      if (raw[i].y > padT + plotH - 4) {
        raw[i].y = padT + plotH - 4;
      }
      if (i > 0 && raw[i].y - raw[i - 1].y < minGap) {
        raw[i - 1].y = raw[i].y - minGap;
      }
    }
    return raw;
  }, [comparison, isLightDom]);

  const handleExportChartPng = async () => {
    const names = comparison.series.map((s) => s.shortName).join(' vs ');
    const axisLabel =
      axisMode === 'age' ? 'A la misma edad' : 'Por año de carrera';
    const scopeLabel =
      careerScope === 'playoffs' ? 'Playoffs' : 'Temporada Regular';

    return buildSvgChartSnapshotBlob({
      containerId: CHART_CONTAINER_ID,
      filename: sanitizeExportFilename(
        `radarnba-trayectorias-${comparison.metricKey}-${axisMode}-${careerScope}`
      ),
      categoryTag: `TRAYECTORIAS HISTÓRICAS · ${scopeLabel.toUpperCase()}`,
      title: `${comparison.metricMeta.label} — ${axisLabel}`,
      subtitle: `${names} · Curvas históricas alineadas por ${
        axisMode === 'age' ? 'edad NBA' : 'temporada disputada'
      }`,
      kpis: [
        ...(comparison.leaderAtFocus
          ? [
              {
                label: `Líder en ${formatTrajectoryXLabel(
                  axisMode,
                  comparison.leaderAtFocus.x
                )}`,
                value: `${comparison.leaderAtFocus.shortName} · ${formatTrajectoryMetricValue(
                  comparison.metricKey,
                  comparison.leaderAtFocus.value
                )}`,
                sublabel: comparison.leaderAtFocus.season,
                tone: 'accent' as const,
              },
            ]
          : []),
        ...(comparison.overallPeak
          ? [
              {
                label: 'Techo máximo del grupo',
                value: `${comparison.overallPeak.shortName} · ${formatTrajectoryMetricValue(
                  comparison.metricKey,
                  comparison.overallPeak.value
                )}`,
                sublabel: `${formatTrajectoryXLabel(
                  axisMode,
                  comparison.overallPeak.x
                )} (${comparison.overallPeak.season})`,
                tone: 'positive' as const,
              },
            ]
          : []),
        {
          label: 'Edades / cursos en común',
          value: `${comparison.commonXValues.length}`,
          sublabel: `${comparison.series.length} trayectorias superpuestas`,
          tone: 'sky' as const,
        },
      ],
      editorialVerdict: comparison.editorialVerdict,
      footerNote:
        'Fuente: Archivo histórico NBA · Edad calculada según corte oficial de temporada.',
    });
  };

  const buildSocialConfig = (
    format: SocialExportFormat
  ): SocialCardExportConfig => {
    const scopeLabel =
      careerScope === 'playoffs' ? 'Playoffs' : 'Temporada Regular';
    const focusLabel =
      activeFocusX !== null
        ? formatTrajectoryXLabel(axisMode, activeFocusX)
        : 'Carrera';
    const ranked = [...comparison.series].sort((a, b) => {
      const va =
        activeFocusX !== null && a.pointsByX[activeFocusX]
          ? a.pointsByX[activeFocusX].value
          : a.peakPoint?.value ?? -1;
      const vb =
        activeFocusX !== null && b.pointsByX[activeFocusX]
          ? b.pointsByX[activeFocusX].value
          : b.peakPoint?.value ?? -1;
      return vb - va;
    });

    return {
      format,
      filename: sanitizeExportFilename(
        `radarnba-trayectorias-${comparison.metricKey}-${format.replace(':', 'x')}`
      ),
      kicker: `TRAYECTORIAS NBA · ${scopeLabel.toUpperCase()}`,
      title: `${comparison.metricMeta.shortLabel} · ${
        axisMode === 'age' ? 'A la misma edad' : 'Por año de carrera'
      }`,
      subtitle: `Corte en ${focusLabel} · ${ranked
        .map((s) => s.shortName)
        .join(' vs ')}`,
      highlightLeft: comparison.leaderAtFocus
        ? {
            label: `Líder (${formatTrajectoryXLabel(
              axisMode,
              comparison.leaderAtFocus.x
            )})`,
            value: `${comparison.leaderAtFocus.shortName} · ${formatTrajectoryMetricValue(
              comparison.metricKey,
              comparison.leaderAtFocus.value
            )}`,
            sub: comparison.leaderAtFocus.season,
            color: '#FB923C',
          }
        : undefined,
      highlightRight: comparison.overallPeak
        ? {
            label: 'Techo histórico',
            value: `${comparison.overallPeak.shortName} · ${formatTrajectoryMetricValue(
              comparison.metricKey,
              comparison.overallPeak.value
            )}`,
            sub: `${formatTrajectoryXLabel(
              axisMode,
              comparison.overallPeak.x
            )} · ${comparison.overallPeak.season}`,
            color: '#38BDF8',
          }
        : undefined,
      rows: ranked.map((s, i) => {
        const pt =
          activeFocusX !== null ? s.pointsByX[activeFocusX] : s.latestPoint;
        return {
          rank: `#${i + 1}`,
          teamAbbr: s.teamAbbr,
          label: s.name,
          sublabel: pt
            ? `${pt.season} (${pt.teamAbbr}) · ${pt.gp} PJ · Peak: ${formatTrajectoryMetricValue(
                comparison.metricKey,
                s.peakPoint?.value ?? pt.value
              )}`
            : `Sin datos en ${focusLabel} · Peak: ${formatTrajectoryMetricValue(
                comparison.metricKey,
                s.peakPoint?.value ?? 0
              )}`,
          primaryValue: pt
            ? formatTrajectoryMetricValue(comparison.metricKey, pt.value)
            : '—',
          secondaryValue: pt
            ? `${pt.averages.ptsPg.toFixed(1)} PTS · ${pt.averages.rebPg.toFixed(
                1
              )} REB · ${pt.averages.astPg.toFixed(1)} AST`
            : `${s.seasonsCount} temp.`,
          accent: i === 0 ? 'emerald' : 'neutral',
        };
      }),
      editorialVerdict: comparison.editorialVerdict,
    };
  };

  // Focus point rows for the comparison table
  const focusRows = useMemo(() => {
    return comparison.series.map((s) => ({
      series: s,
      point: activeFocusX !== null ? s.pointsByX[activeFocusX] ?? null : null,
    }));
  }, [comparison.series, activeFocusX]);

  const bestAtFocus = useMemo(() => {
    const maxOf = (getter: (pt: NonNullable<(typeof focusRows)[number]['point']>) => number) => {
      let best = Number.NEGATIVE_INFINITY;
      for (const r of focusRows) {
        if (!r.point) continue;
        const v = getter(r.point);
        if (v > best) best = v;
      }
      return Number.isFinite(best) ? best : null;
    };
    return {
      ptsPg: maxOf((p) => p.averages.ptsPg),
      rebPg: maxOf((p) => p.averages.rebPg),
      astPg: maxOf((p) => p.averages.astPg),
      tsPct: maxOf((p) => p.averages.tsPct),
      praPg: maxOf((p) => p.averages.praPg),
      gmScPg: maxOf((p) => p.averages.gmScPg),
      cumPts: maxOf((p) => p.cumulative.pts),
      cumPra: maxOf((p) => p.cumulative.pra),
    };
  }, [focusRows]);

  const xTickStep =
    comparison.xValues.length > 16 ? 2 : 1;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Presets Strip */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <TrendingUp className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-100 truncate">
              Comparador Histórico «A la Misma Edad / Temporada N»
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ExportImageButton
              onBuildImage={handleExportChartPng}
              label="Exportar curva PNG"
              disabled={comparison.series.length < 2 || comparison.xValues.length === 0}
            />
            <SocialExportToolbar
              onBuildConfig={buildSocialConfig}
              disabled={comparison.series.length < 2 || comparison.xValues.length === 0}
            />
          </div>
        </div>

        {/* Curated Quick Presets */}
        {presets.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#1E293B]">
            <span className="text-[11px] font-medium text-slate-400 mr-1 inline-flex items-center gap-1 whitespace-nowrap">
              <Sparkles className="w-3 h-3 text-amber-400" />
              Comparativas rápidas:
            </span>
            {presets.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  title={preset.subtitle}
                  className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-orange-500 text-slate-950 border-orange-500 font-semibold'
                      : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:bg-[#182338]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={handleClearPlayers}
                className="min-h-[30px] px-2.5 py-1 rounded-md text-xs font-medium text-slate-400 hover:text-rose-300 hover:bg-[#182338] transition-colors whitespace-nowrap ml-auto"
                title="Quitar todos los jugadores seleccionados para empezar desde cero"
              >
                Vaciar selección
              </button>
            )}
          </div>
        )}

        {/* Selected 0-4 Players Strip + Inline Swap & Add Player Picker */}
        <div ref={searchBoxRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {selectedIds.map((id, idx) => {
            const summary = playersById.get(id);
            const seriesItem = comparison.series.find((s) => s.playerId === id);
            const palette =
              TRAJECTORY_COLOR_PALETTE[idx % TRAJECTORY_COLOR_PALETTE.length];
            const isLoading = Boolean(loadingIds[id]);
            const strokeColor = isLightDom
              ? palette.strokeLight
              : palette.strokeDark;
            const isSwappingThis = pickerTarget === idx;

            return (
              <div
                key={`${id}-${idx}`}
                className={`relative flex items-center gap-2 p-2.5 rounded-lg bg-[#0B1120] border transition-colors ${
                  isSwappingThis ? 'border-orange-500/70' : 'border-[#1E293B]'
                }`}
                style={{ borderLeftWidth: '3px', borderLeftColor: strokeColor }}
              >
                {summary ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onInspectEntity('player', summary.id)}
                      className="shrink-0 rounded-full focus:outline-none"
                      title={`Ver ficha de ${summary.name}`}
                    >
                      <PlayerAvatar
                        playerId={summary.id}
                        name={summary.name}
                        teamAbbr={summary.teamAbbr}
                        size="sm"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onInspectEntity('player', summary.id)}
                        className="block truncate text-xs font-bold text-slate-100 hover:text-orange-300 transition-colors text-left"
                      >
                        {summary.name}
                      </button>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                        {summary.teamAbbr} · {summary.position || 'NBA'}
                        {isLoading ? (
                          <span className="ml-1.5 inline-flex items-center gap-1 text-amber-300">
                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            cargando
                          </span>
                        ) : seriesItem ? (
                          <span>
                            {' '}
                            · {seriesItem.seasonsCount} temp. ({seriesItem.totalGp}{' '}
                            PJ)
                          </span>
                        ) : (
                          <span> · sin historial</span>
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-400 flex-1">Jugador #{id}</div>
                )}

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setPickerTarget(isSwappingThis ? null : idx);
                    }}
                    aria-label={`Cambiar a ${summary?.name || id}`}
                    title="Cambiar por otro jugador"
                    className={`p-1 rounded transition-colors ${
                      isSwappingThis
                        ? 'text-orange-300 bg-orange-500/15'
                        : 'text-slate-400 hover:text-orange-300 hover:bg-[#182338]'
                    }`}
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemovePlayer(id)}
                    aria-label={`Quitar a ${summary?.name || id}`}
                    title="Quitar jugador"
                    className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-[#182338] transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isSwappingThis && (
                  <div className="absolute left-0 right-0 sm:w-80 top-full mt-1.5 z-40 bg-[#0F172A] border border-[#24324A] rounded-xl shadow-xl overflow-hidden">
                    <div className="p-2 border-b border-[#1E293B] flex items-center gap-2">
                      <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        autoFocus
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={`Sustituir a ${summary?.name || 'jugador'}...`}
                        className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                      />
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-[#1E293B]/60">
                      {filteredCandidates.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handlePickPlayer(p.id)}
                          className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-[#182338] text-left transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamLogo abbr={p.teamAbbr} size="xs" />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100 truncate">
                                {p.name}
                              </div>
                              <div className="text-[10.5px] text-slate-400 font-mono tabular-nums">
                                {p.teamAbbr} · {p.position || 'NBA'}
                                {p.birthYear ? ` · Nac. ${p.birthYear}` : ''}
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                            {typeof p.ptsAvg === 'number'
                              ? `${p.ptsAvg.toFixed(1)} PTS`
                              : 'Elegir'}
                          </span>
                        </button>
                      ))}
                      {filteredCandidates.length === 0 && (
                        <div className="px-3 py-4 text-xs text-slate-400 text-center">
                          Sin coincidencias para «{searchQuery}».
                        </div>
                      )}
                    </div>
                    {!allPlayersLoaded && onLoadAllPlayers && (
                      <div className="p-2 border-t border-[#1E293B] bg-[#0B1120]">
                        <button
                          type="button"
                          disabled={loadingAllPlayers}
                          onClick={onLoadAllPlayers}
                          className="w-full py-1.5 text-[11px] font-semibold text-orange-300 hover:text-orange-200 transition-colors"
                        >
                          {loadingAllPlayers
                            ? 'Cargando catálogo completo NBA...'
                            : 'Cargar todos los jugadores de la liga'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {selectedIds.length < 4 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPickerTarget((prev) => (prev === 'add' ? null : 'add'));
                }}
                className={`w-full h-full min-h-[56px] flex items-center justify-center gap-2 rounded-lg border border-dashed text-xs font-semibold transition-colors px-3 ${
                  pickerTarget === 'add'
                    ? 'border-orange-500/80 bg-[#182338] text-orange-300'
                    : 'border-[#2A3B57] bg-[#0B1120]/60 hover:bg-[#182338] hover:border-orange-500/60 text-slate-300 hover:text-orange-300'
                }`}
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Añadir jugador ({selectedIds.length}/4)</span>
              </button>

              {pickerTarget === 'add' && (
                <div className="absolute right-0 left-0 sm:left-auto sm:w-80 top-full mt-1.5 z-40 bg-[#0F172A] border border-[#24324A] rounded-xl shadow-xl overflow-hidden">
                  <div className="p-2 border-b border-[#1E293B] flex items-center gap-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      autoFocus
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar jugador o equipo (ej. Tatum, LAL)..."
                      className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                    />
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-[#1E293B]/60">
                    {filteredCandidates.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handlePickPlayer(p.id)}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-[#182338] text-left transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <TeamLogo abbr={p.teamAbbr} size="xs" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {p.name}
                            </div>
                            <div className="text-[10.5px] text-slate-400 font-mono tabular-nums">
                              {p.teamAbbr} · {p.position || 'NBA'}
                              {p.birthYear ? ` · Nac. ${p.birthYear}` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                          {typeof p.ptsAvg === 'number'
                            ? `${p.ptsAvg.toFixed(1)} PTS`
                            : 'Añadir'}
                        </span>
                      </button>
                    ))}
                    {filteredCandidates.length === 0 && (
                      <div className="px-3 py-4 text-xs text-slate-400 text-center">
                        Sin coincidencias para «{searchQuery}».
                      </div>
                    )}
                  </div>
                  {!allPlayersLoaded && onLoadAllPlayers && (
                    <div className="p-2 border-t border-[#1E293B] bg-[#0B1120]">
                      <button
                        type="button"
                        disabled={loadingAllPlayers}
                        onClick={onLoadAllPlayers}
                        className="w-full py-1.5 text-[11px] font-semibold text-orange-300 hover:text-orange-200 transition-colors"
                      >
                        {loadingAllPlayers
                          ? 'Cargando catálogo completo NBA...'
                          : 'Cargar todos los jugadores de la liga'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Analytical Controls Bar */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl px-3.5 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Axis + Value Mode + Scope */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Axis Mode */}
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
              <button
                type="button"
                onClick={() => setAxisMode('age')}
                className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  axisMode === 'age'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                }`}
              >
                A la misma edad
              </button>
              <button
                type="button"
                onClick={() => setAxisMode('seasonIndex')}
                className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  axisMode === 'seasonIndex'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                }`}
              >
                Año de carrera (Temp. N)
              </button>
            </div>

            {/* Value Mode */}
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
              <button
                type="button"
                onClick={() => handleChangeValueMode('averages')}
                className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  valueMode === 'averages'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                }`}
              >
                Promedios por partido
              </button>
              <button
                type="button"
                onClick={() => handleChangeValueMode('cumulative')}
                className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  valueMode === 'cumulative'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                }`}
              >
                Totales acumulados
              </button>
            </div>

            {/* Competition Scope */}
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-[#1E293B]">
              <button
                type="button"
                onClick={() => setCareerScope('regular')}
                className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  careerScope === 'regular'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                }`}
              >
                Temporada Regular
              </button>
              <button
                type="button"
                onClick={() => setCareerScope('playoffs')}
                className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  careerScope === 'playoffs'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-[#182338]'
                }`}
              >
                Playoffs
              </button>
            </div>
          </div>
        </div>

        {/* Metric Tabs Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]">
          <div className="flex flex-wrap items-center gap-1">
            {activeMetricsList.map((m) => {
              const active = comparison.metricKey === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setMetricKey(m.key)}
                  title={m.description}
                  className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-mono font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-400/50'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-[#182338] border border-transparent'
                  }`}
                >
                  {m.shortLabel}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-slate-400">
            {comparison.metricMeta.description}
          </span>
        </div>
      </section>

      {/* Main Interactive Multi-Curve SVG Chart */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-100">
              {comparison.metricMeta.label} ·{' '}
              {axisMode === 'age' ? 'Por edad NBA' : 'Por temporada disputada'}
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Pasa el ratón o haz clic sobre cualquier punto del eje para fijar el corte comparativo.
            </p>
          </div>

          {activeFocusX !== null && comparison.xValues.length > 0 && (
            <div className="inline-flex items-center gap-1 bg-[#0B1120] border border-[#1E293B] rounded-lg px-1.5 py-1">
              <button
                type="button"
                onClick={() => handleStepFocusX(-1)}
                disabled={comparison.xValues.indexOf(activeFocusX) <= 0}
                aria-label="Corte anterior"
                className="p-1 rounded hover:bg-[#182338] text-slate-300 disabled:opacity-35"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 font-mono tabular-nums text-xs font-bold text-orange-300 whitespace-nowrap">
                Corte: {formatTrajectoryXLabel(axisMode, activeFocusX)}
              </span>
              <button
                type="button"
                onClick={() => handleStepFocusX(1)}
                disabled={
                  comparison.xValues.indexOf(activeFocusX) >=
                  comparison.xValues.length - 1
                }
                aria-label="Corte siguiente"
                className="p-1 rounded hover:bg-[#182338] text-slate-300 disabled:opacity-35"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {isAnyLoading && comparison.xValues.length === 0 ? (
          <div className="p-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-5 h-5 text-orange-400 animate-spin" />
            <span>Cargando historiales completos de carrera…</span>
          </div>
        ) : selectedIds.length === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <p className="font-display text-sm font-bold text-slate-100">
              Selecciona entre 2 y 4 jugadores para superponer sus trayectorias
            </p>
            <p className="text-xs text-slate-400">
              Usa el botón «Añadir jugador» de arriba o elige una de las comparativas rápidas.
            </p>
          </div>
        ) : comparison.xValues.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="font-display text-sm font-bold text-slate-100">
              Sin partidos de {careerScope === 'playoffs' ? 'Playoffs' : 'Temporada Regular'} para los jugadores elegidos
            </p>
            <p className="text-xs text-slate-400">
              Prueba a cambiar a Temporada Regular o selecciona jugadores con experiencia en postemporada.
            </p>
          </div>
        ) : (
          <div className="p-3 sm:p-4 space-y-3">
            {/* SVG Chart Canvas */}
            <div id={CHART_CONTAINER_ID} className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                role="img"
                aria-label={`Gráfica comparativa de ${comparison.metricMeta.label}`}
                className="w-full min-w-[560px] h-auto select-none"
                onMouseLeave={() => setHoveredX(null)}
              >
                {/* Horizontal gridlines + Y labels */}
                {yTicks.map((tick, i) => {
                  const y = mapY(tick);
                  return (
                    <g key={i}>
                      <line
                        x1={padL}
                        x2={padL + plotW}
                        y1={y}
                        y2={y}
                        stroke={isLightDom ? '#E2E8F0' : '#1E293B'}
                        strokeWidth={1}
                        strokeDasharray={i === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill={isLightDom ? '#475569' : '#94A3B8'}
                        fontSize={11}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {formatAxisTick(comparison.metricKey, tick)}
                      </text>
                    </g>
                  );
                })}

                {/* X-axis tick labels */}
                {comparison.xValues.map((xVal, idx) => {
                  if (idx % xTickStep !== 0 && idx !== comparison.xValues.length - 1) {
                    return null;
                  }
                  const cx = mapX(xVal);
                  const isFocused = activeFocusX === xVal;
                  return (
                    <text
                      key={xVal}
                      x={cx}
                      y={svgH - 14}
                      textAnchor="middle"
                      fill={
                        isFocused
                          ? isLightDom
                            ? '#EA580C'
                            : '#FB923C'
                          : isLightDom
                          ? '#475569'
                          : '#94A3B8'
                      }
                      fontWeight={isFocused ? 700 : 500}
                      fontSize={11}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {formatTrajectoryXShort(axisMode, xVal)}
                    </text>
                  );
                })}

                {/* Active vertical probe guide line */}
                {activeFocusX !== null && (
                  <line
                    x1={mapX(activeFocusX)}
                    x2={mapX(activeFocusX)}
                    y1={padT}
                    y2={padT + plotH}
                    stroke={isLightDom ? '#94A3B8' : '#475569'}
                    strokeWidth={1.25}
                    strokeDasharray="4 4"
                  />
                )}

                {/* Player trajectory curves & nodes */}
                {comparison.series.map((s) => {
                  if (s.points.length === 0) return null;
                  const stroke = isLightDom
                    ? s.palette.strokeLight
                    : s.palette.strokeDark;
                  const pathD = s.points
                    .map(
                      (pt, idx) =>
                        `${idx === 0 ? 'M' : 'L'} ${mapX(pt.x).toFixed(1)} ${mapY(
                          pt.value
                        ).toFixed(1)}`
                    )
                    .join(' ');

                  return (
                    <g key={s.playerId}>
                      <path
                        d={pathD}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={2.75}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {s.points.map((pt) => {
                        const isFocused = activeFocusX === pt.x;
                        const cx = mapX(pt.x);
                        const cy = mapY(pt.value);
                        return (
                          <g key={`${s.playerId}-${pt.x}`}>
                            {isFocused && (
                              <circle
                                cx={cx}
                                cy={cy}
                                r={8}
                                fill={stroke}
                                fillOpacity={0.22}
                              />
                            )}
                            <circle
                              cx={cx}
                              cy={cy}
                              r={isFocused ? 4.8 : 3.2}
                              fill={isFocused ? stroke : isLightDom ? '#FFFFFF' : '#0B1120'}
                              stroke={stroke}
                              strokeWidth={2.2}
                            />
                          </g>
                        );
                      })}
                    </g>
                  );
                })}

                {/* End-of-line player callout labels */}
                {endLabels.map((lbl) => (
                  <text
                    key={lbl.playerId}
                    x={lbl.x}
                    y={lbl.y + 4}
                    fill={lbl.color}
                    fontSize={11}
                    fontWeight={700}
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {lbl.shortName} ({lbl.valueText})
                  </text>
                ))}

                {/* Interactive invisible hit columns for smooth hover/click scrubbing */}
                {comparison.xValues.map((xVal, idx) => {
                  const cx = mapX(xVal);
                  const prevX =
                    idx > 0 ? mapX(comparison.xValues[idx - 1]) : padL;
                  const nextX =
                    idx < comparison.xValues.length - 1
                      ? mapX(comparison.xValues[idx + 1])
                      : padL + plotW;
                  const leftEdge = idx === 0 ? padL : (prevX + cx) / 2;
                  const rightEdge =
                    idx === comparison.xValues.length - 1
                      ? padL + plotW
                      : (cx + nextX) / 2;
                  return (
                    <rect
                      key={`hit-${xVal}`}
                      x={leftEdge}
                      y={padT}
                      width={Math.max(12, rightEdge - leftEdge)}
                      height={plotH}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredX(xVal)}
                      onClick={() =>
                        setPinnedX((prev) => (prev === xVal ? null : xVal))
                      }
                    />
                  );
                })}
              </svg>
            </div>

            {/* Synchronized Probe Readout Strip */}
            {activeFocusX !== null && (
              <div className="pt-3 border-t border-[#1E293B] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {focusRows.map(({ series: s, point }) => {
                  const stroke = isLightDom
                    ? s.palette.strokeLight
                    : s.palette.strokeDark;
                  return (
                    <div
                      key={s.playerId}
                      className="px-3 py-2 rounded-lg bg-[#0B1120] border border-[#1E293B] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: stroke }}
                          />
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {s.shortName}
                          </span>
                        </div>
                        <div className="text-[10.5px] font-mono tabular-nums text-slate-400 mt-0.5 truncate">
                          {point
                            ? `${point.season} (${point.teamAbbr}) · ${point.gp} PJ`
                            : `Sin datos en ${formatTrajectoryXLabel(
                                axisMode,
                                activeFocusX
                              )}`}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div
                          className="text-sm font-bold"
                          style={{ color: point ? stroke : undefined }}
                        >
                          {point
                            ? formatTrajectoryMetricValue(
                                comparison.metricKey,
                                point.value
                              )
                            : '—'}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {comparison.metricMeta.shortLabel}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Editorial Verdict & Milestone Comparison Table at Target X */}
      {comparison.xValues.length > 0 && activeFocusX !== null && (
        <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-100">
                Radiografía comparativa en {formatTrajectoryXLabel(axisMode, activeFocusX)}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {comparison.editorialVerdict}
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {careerScope === 'playoffs' ? 'Playoffs' : 'Temporada Regular'} ·{' '}
              {comparison.commonXValues.length} cortes en común
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-[#0B1120] border-b border-[#1E293B] text-[11px] text-slate-400">
                  <th className="py-2.5 pl-4 pr-3 text-left font-semibold">
                    Jugador
                  </th>
                  <th className="py-2.5 px-2 text-left font-semibold">Temp.</th>
                  <th className="py-2.5 px-2 text-right font-semibold">PJ</th>
                  <th className="py-2.5 px-2 text-right font-semibold">PTS</th>
                  <th className="py-2.5 px-2 text-right font-semibold">REB</th>
                  <th className="py-2.5 px-2 text-right font-semibold">AST</th>
                  <th className="py-2.5 px-2 text-right font-semibold">TS%</th>
                  <th className="py-2.5 px-2 text-right font-semibold">PRA</th>
                  <th className="py-2.5 px-2 text-right font-semibold">GmSc</th>
                  <th className="py-2.5 px-2 text-right font-semibold">
                    PTS acum.
                  </th>
                  <th className="py-2.5 pl-2 pr-4 text-right font-semibold">
                    PRA acum.
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/65">
                {focusRows.map(({ series: s, point }) => {
                  const stroke = isLightDom
                    ? s.palette.strokeLight
                    : s.palette.strokeDark;
                  return (
                    <tr
                      key={s.playerId}
                      className="hover:bg-[#182338]/70 transition-colors"
                    >
                      <td className="py-2.5 pl-4 pr-3">
                        <button
                          type="button"
                          onClick={() => onInspectEntity('player', s.playerId)}
                          className="inline-flex items-center gap-2 text-left group"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: stroke }}
                          />
                          <span className="font-semibold text-slate-100 group-hover:text-orange-300 transition-colors">
                            {s.name}
                          </span>
                        </button>
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-slate-300">
                        {point ? `${point.season} · ${point.teamAbbr}` : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                        {point ? point.gp : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                          point && bestAtFocus.ptsPg === point.averages.ptsPg
                            ? 'font-bold text-orange-300'
                            : 'text-slate-200'
                        }`}
                      >
                        {point ? point.averages.ptsPg.toFixed(1) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                          point && bestAtFocus.rebPg === point.averages.rebPg
                            ? 'font-bold text-orange-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {point ? point.averages.rebPg.toFixed(1) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                          point && bestAtFocus.astPg === point.averages.astPg
                            ? 'font-bold text-orange-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {point ? point.averages.astPg.toFixed(1) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                          point && bestAtFocus.tsPct === point.averages.tsPct
                            ? 'font-bold text-emerald-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {point ? `${point.averages.tsPct.toFixed(1)}%` : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                          point && bestAtFocus.praPg === point.averages.praPg
                            ? 'font-bold text-orange-300'
                            : 'text-slate-200'
                        }`}
                      >
                        {point ? point.averages.praPg.toFixed(1) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                          point && bestAtFocus.gmScPg === point.averages.gmScPg
                            ? 'font-bold text-sky-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {point ? point.averages.gmScPg.toFixed(1) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                          point && bestAtFocus.cumPts === point.cumulative.pts
                            ? 'font-bold text-emerald-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {point
                          ? point.cumulative.pts.toLocaleString('es-ES')
                          : '—'}
                      </td>
                      <td
                        className={`py-2.5 pl-2 pr-4 text-right font-mono tabular-nums ${
                          point && bestAtFocus.cumPra === point.cumulative.pra
                            ? 'font-bold text-emerald-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {point
                          ? point.cumulative.pra.toLocaleString('es-ES')
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Grid3X3,
  HeartPulse,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  InjuriesRotationPayload,
  NbaLineupEntry,
  NbaTeamDossierAdvancedResponse,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import { formatSigned, round1 } from '../utils/analytics';
import {
  buildPairKey,
  buildTeamLabRoster,
  compareTwoEvaluations,
  computePairSynergyMatrix,
  computeTeamBaseline,
  computeTeamLabPresets,
  evaluateLineupSelection,
  parseLineupGroup,
  type LabRosterPlayer,
  type LineupEvaluationResult,
  type PairSynergyCell,
} from '../utils/lineupSynergyLab';
import {
  buildComparisonSnapshotBlob,
  buildTableSnapshotBlob,
  type SnapshotCellTone,
  type TableSnapshotCell,
} from '../utils/exportImageCard';
import { ExportImageButton } from './ExportImageButton';
import { InjuryStatusBadge } from './InjuryStatusBadge';
import { MetricInfoTooltip } from './MetricUiHelpers';
import { TeamLogo } from './NbaVisuals';

type LabInternalMode = 'builder' | 'compare' | 'matrix';
type MatrixMetricMode = 'synergy' | 'netRtg' | 'vsTeam';

interface LineupSynergyLabViewProps {
  teams: TeamSummary[];
  players: PlayerSummary[];
  seasonToken: string;
  injuriesData?: InjuriesRotationPayload | null;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  initialTeamId?: string | null;
  onConsumeInitialTeamId?: () => void;
}

const DOSSIER_CLIENT_CACHE = new Map<string, NbaTeamDossierAdvancedResponse>();

function toneClassSigned(val: number | null, lowerIsBetter = false): string {
  if (val === null) return 'text-slate-400';
  const effective = lowerIsBetter ? -val : val;
  if (effective >= 2.0) return 'text-emerald-400';
  if (effective <= -2.0) return 'text-rose-400';
  return 'text-slate-200';
}

function verdictBannerStyle(tone: 'positive' | 'negative' | 'warning' | 'neutral'): string {
  if (tone === 'positive') {
    return 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200';
  }
  if (tone === 'negative') {
    return 'bg-rose-500/10 border-rose-500/30 text-rose-200';
  }
  if (tone === 'warning') {
    return 'bg-amber-500/10 border-amber-500/30 text-amber-200';
  }
  return 'bg-[#131C2E] border-[#1E293B] text-slate-200';
}

function matrixCellTone(val: number | null, minShared: number, minFilter: number): string {
  if (val === null || minShared < minFilter) {
    return 'bg-[#0B1120] text-slate-600 border-[#1E293B]/60';
  }
  if (val >= 7) return 'bg-emerald-500/25 text-emerald-200 border-emerald-500/40';
  if (val >= 3) return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  if (val >= 0.5) return 'bg-emerald-500/8 text-emerald-300/90 border-[#1E293B]';
  if (val <= -7) return 'bg-rose-500/25 text-rose-200 border-rose-500/40';
  if (val <= -3) return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
  if (val <= -0.5) return 'bg-rose-500/8 text-rose-300/90 border-[#1E293B]';
  return 'bg-[#131C2E] text-slate-200 border-[#1E293B]';
}

function formatLineupNamesList(players: LabRosterPlayer[]): string {
  if (players.length === 0) return 'Sin selección';
  return players.map((p) => p.shortName).join(' · ');
}

export function LineupSynergyLabView({
  teams,
  players,
  seasonToken,
  injuriesData = null,
  onInspectEntity,
  initialTeamId = null,
  onConsumeInitialTeamId,
}: LineupSynergyLabViewProps) {
  const sortedTeams = useMemo(() => {
    return [...teams].sort((a, b) => a.name.localeCompare(b.name));
  }, [teams]);

  const [selectedTeamId, setSelectedTeamId] = useState<string>(() => {
    if (initialTeamId && teams.some((t) => String(t.id) === String(initialTeamId))) {
      return String(initialTeamId);
    }
    const bos = teams.find((t) => t.abbreviation === 'BOS');
    return bos ? String(bos.id) : String(teams[0]?.id || '1610612738');
  });

  useEffect(() => {
    if (!initialTeamId) return;
    if (teams.some((t) => String(t.id) === String(initialTeamId))) {
      setSelectedTeamId(String(initialTeamId));
      onConsumeInitialTeamId?.();
    }
  }, [initialTeamId, teams, onConsumeInitialTeamId]);

  const [labMode, setLabMode] = useState<LabInternalMode>('builder');
  const [showGuide, setShowGuide] = useState<boolean>(false);

  const [dossier, setDossier] = useState<NbaTeamDossierAdvancedResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  // Unit A (primary builder selection) & Unit B (A vs B comparison target)
  const [unitAIds, setUnitAIds] = useState<string[]>([]);
  const [unitBIds, setUnitBIds] = useState<string[]>([]);
  const [activeEditSlot, setActiveEditSlot] = useState<'A' | 'B'>('A');

  // Pair Synergy Matrix state
  const [matrixMetric, setMatrixMetric] = useState<MatrixMetricMode>('synergy');
  const [matrixMinFilter, setMatrixMinFilter] = useState<number>(15);
  const [focusedPairKey, setFocusedPairKey] = useState<string | null>(null);

  const selectedTeam = useMemo(
    () => teams.find((t) => String(t.id) === String(selectedTeamId)),
    [teams, selectedTeamId]
  );

  // Fetch team advanced dossier (cached in memory for instantaneous franchise switching)
  useEffect(() => {
    if (!selectedTeamId) return;
    const cacheKey = `${selectedTeamId}:${seasonToken}`;
    const cached = DOSSIER_CLIENT_CACHE.get(cacheKey);
    if (cached && reloadNonce === 0) {
      setDossier(cached);
      setLoading(false);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);

    void (async () => {
      try {
        const res = await fetch(
          `/api/nba/advanced/team/${encodeURIComponent(selectedTeamId)}?season=${encodeURIComponent(seasonToken)}`
        );
        if (!res.ok) {
          throw new Error('No se pudo cargar el dossier de quintetos y On/Off de esta franquicia.');
        }
        const json: NbaTeamDossierAdvancedResponse = await res.json();
        if (!cancelled) {
          DOSSIER_CLIENT_CACHE.set(cacheKey, json);
          setDossier(json);
        }
      } catch (err: any) {
        if (!cancelled) {
          setErrorMsg(err?.message || 'Error al cargar los datos tácticos del equipo.');
          setDossier(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedTeamId, seasonToken, reloadNonce]);

  const teamBaseline = useMemo(
    () => computeTeamBaseline(selectedTeam, dossier),
    [selectedTeam, dossier]
  );

  const roster = useMemo(
    () => buildTeamLabRoster(dossier, selectedTeam, players, injuriesData),
    [dossier, selectedTeam, players, injuriesData]
  );

  const presets = useMemo(
    () => computeTeamLabPresets(dossier, roster),
    [dossier, roster]
  );

  // Initialize Unit A (Starters) and Unit B (Best NetRtg or 2nd most-used lineup) whenever team/season dossier loads
  useEffect(() => {
    if (!dossier || roster.length === 0) {
      setUnitAIds([]);
      setUnitBIds([]);
      setFocusedPairKey(null);
      return;
    }

    const startersPreset = presets.find((p) => p.id === 'starters');
    const bestNetPreset = presets.find((p) => p.id === 'best_net');

    const defaultA =
      startersPreset && startersPreset.playerIds.length >= 2
        ? startersPreset.playerIds
        : roster.slice(0, 5).map((p) => p.playerId);

    let defaultB: string[] = [];
    if (
      bestNetPreset &&
      bestNetPreset.playerIds.length >= 2 &&
      bestNetPreset.playerIds.slice().sort().join('-') !==
        defaultA.slice().sort().join('-')
    ) {
      defaultB = bestNetPreset.playerIds;
    } else {
      // Pick the second most-played 5-man lineup distinct from defaultA
      const sorted5 = [...(dossier.lineups5 || [])].sort((a, b) => b.min - a.min);
      const alt = sorted5.find((l) => {
        const ids = parseLineupGroup(l.groupId, l.groupName).map((m) => m.id);
        return (
          ids.length >= 2 &&
          ids.slice().sort().join('-') !== defaultA.slice().sort().join('-')
        );
      });
      if (alt) {
        defaultB = parseLineupGroup(alt.groupId, alt.groupName).map((m) => m.id);
      } else {
        defaultB = roster.slice(1, 6).map((p) => p.playerId);
      }
    }

    setUnitAIds(defaultA);
    setUnitBIds(defaultB);
    setFocusedPairKey(null);
  }, [dossier, selectedTeamId, seasonToken]);

  const evalA = useMemo(
    () => evaluateLineupSelection(unitAIds, dossier, roster, teamBaseline),
    [unitAIds, dossier, roster, teamBaseline]
  );

  const evalB = useMemo(
    () => evaluateLineupSelection(unitBIds, dossier, roster, teamBaseline),
    [unitBIds, dossier, roster, teamBaseline]
  );

  const abComparison = useMemo(
    () => compareTwoEvaluations(evalA, evalB),
    [evalA, evalB]
  );

  const synergyMatrix = useMemo(
    () => computePairSynergyMatrix(dossier, roster, teamBaseline, 10, matrixMinFilter),
    [dossier, roster, teamBaseline, matrixMinFilter]
  );

  const focusedPairCell: PairSynergyCell | null = useMemo(() => {
    if (focusedPairKey && synergyMatrix.cellsByKey[focusedPairKey]) {
      return synergyMatrix.cellsByKey[focusedPairKey];
    }
    return synergyMatrix.topSynergyPairs[0] || synergyMatrix.topNetPairs[0] || null;
  }, [focusedPairKey, synergyMatrix]);

  const togglePlayerInActiveSlot = (playerId: string) => {
    const isB = labMode === 'compare' && activeEditSlot === 'B';
    const setter = isB ? setUnitBIds : setUnitAIds;
    setter((prev) => {
      if (prev.includes(playerId)) {
        return prev.filter((id) => id !== playerId);
      }
      if (prev.length >= 5) return prev;
      return [...prev, playerId];
    });
  };

  const applyPresetToSlot = (ids: string[], slot: 'A' | 'B' = 'A') => {
    if (slot === 'B') setUnitBIds(ids);
    else setUnitAIds(ids);
  };

  const loadLineupIntoBuilder = (lineup: NbaLineupEntry, slot: 'A' | 'B' = 'A') => {
    const ids = parseLineupGroup(lineup.groupId, lineup.groupName).map((m) => m.id);
    if (ids.length === 0) return;
    if (slot === 'B') {
      setUnitBIds(ids);
      setLabMode('compare');
    } else {
      setUnitAIds(ids);
      if (labMode === 'matrix') setLabMode('builder');
    }
  };

  // Export PNG handler adapted to active mode (Builder / Comparator A vs B / Pair Matrix)
  const handleExportPng = async () => {
    const abbr = teamBaseline.teamAbbr;

    if (labMode === 'compare') {
      const mA = evalA.exactMatch;
      const mB = evalB.exactMatch;
      return buildComparisonSnapshotBlob({
        filename: `radarnba-lab-avsb-${abbr.toLowerCase()}-${seasonToken}.png`,
        categoryTag: `LABORATORIO ON/OFF · COMPARADOR A VS B · ${seasonToken}`,
        title: `${teamBaseline.teamName} — Comparador de Combinaciones A vs B`,
        subtitle: `Base equipo: ${teamBaseline.wins}-${teamBaseline.losses} · NetRtg ${formatSigned(teamBaseline.netRtg)} (${teamBaseline.offRtg.toFixed(1)} Off / ${teamBaseline.defRtg.toFixed(1)} Def)`,
        verdictLabel: 'VEREDICTO TÁCTICO A VS B',
        verdictPrimary: abComparison.verdict.headline,
        verdictPrimaryTone:
          abComparison.verdict.tone === 'positive'
            ? 'positive'
            : abComparison.verdict.tone === 'warning'
            ? 'warning'
            : 'neutral',
        verdictSecondary: abComparison.verdict.summary,
        sideA: {
          headerLabel: `UNIDAD A (${evalA.selectedPlayers.length} JUG.)`,
          accentTone: 'orange',
          headlineTitle: formatLineupNamesList(evalA.selectedPlayers),
          headlineValue: mA ? `${formatSigned(mA.netRtg)} Net` : 'Sin muestra exacta',
          headlineSubtext: mA
            ? `${round1(mA.min)} min · ${Math.round(mA.poss)} poss · ${mA.w}-${mA.l}`
            : evalA.sampleLabel,
          calloutText: evalA.verdict.headline,
          calloutTone: evalA.verdict.tone === 'positive' ? 'positive' : evalA.verdict.tone === 'negative' ? 'negative' : 'warning',
        },
        sideB: {
          headerLabel: `UNIDAD B (${evalB.selectedPlayers.length} JUG.)`,
          accentTone: 'sky',
          headlineTitle: formatLineupNamesList(evalB.selectedPlayers),
          headlineValue: mB ? `${formatSigned(mB.netRtg)} Net` : 'Sin muestra exacta',
          headlineSubtext: mB
            ? `${round1(mB.min)} min · ${Math.round(mB.poss)} poss · ${mB.w}-${mB.l}`
            : evalB.sampleLabel,
          calloutText: evalB.verdict.headline,
          calloutTone: evalB.verdict.tone === 'positive' ? 'positive' : evalB.verdict.tone === 'negative' ? 'negative' : 'warning',
        },
        breakdownTitle: 'DESGLOSE MÉTRICA A MÉTRICA',
        colALabel: 'Unidad A',
        colBLabel: 'Unidad B',
        colDeltaLabel: 'Δ (A − B)',
        rows: abComparison.rows.map((r) => ({
          label: r.label,
          valAText: r.fmtA,
          valBText: r.fmtB,
          deltaText: r.fmtDelta,
          deltaTone:
            r.winner === 'A'
              ? 'accent'
              : r.winner === 'B'
              ? 'sky'
              : 'muted',
          winner: r.winner,
          shareA: r.shareA,
        })),
        editorialVerdict: `${abComparison.verdict.headline}. ${abComparison.verdict.summary}`,
        editorialVerdictLabel: 'VEREDICTO TÁCTICO · LABORATORIO ON/OFF',
        editorialVerdictTone:
          abComparison.verdict.tone === 'positive'
            ? 'positive'
            : abComparison.verdict.tone === 'warning'
            ? 'warning'
            : 'accent',
        footerNote: `RadarNBA · Laboratorio de Quintetos y Sinergias On/Off · ${abbr} ${seasonToken}`,
      });
    }

    if (labMode === 'matrix') {
      const pairs = Object.values(synergyMatrix.cellsByKey)
        .filter((c) => c.duo && c.min >= matrixMinFilter)
        .sort((a, b) => (b.synergyLift ?? -999) - (a.synergyLift ?? -999))
        .slice(0, 14);
      const topPair = synergyMatrix.topSynergyPairs[0];
      const worstPair = synergyMatrix.frictionPairs[0];
      const verdictText = topPair
        ? `Mayor sinergia: ${topPair.playerAName} + ${topPair.playerBName} (${formatSigned(topPair.synergyLift ?? 0)} Δ · ${formatSigned(topPair.netRtg ?? 0)} Net en ${topPair.min} min)${
            worstPair && worstPair.synergyLift !== null && worstPair.synergyLift < 0
              ? ` · Mayor fricción: ${worstPair.playerAName} + ${worstPair.playerBName} (${formatSigned(worstPair.synergyLift)} Δ)`
              : ''
          }`
        : 'Sin suficientes parejas por encima del umbral de minutos seleccionado.';

      return buildTableSnapshotBlob({
        filename: `radarnba-matriz-sinergia-${abbr.toLowerCase()}-${seasonToken}.png`,
        categoryTag: `LABORATORIO ON/OFF · MATRIZ DE SINERGIA DE PAREJAS · ${seasonToken}`,
        title: `${teamBaseline.teamName} — Sinergia de Parejas (2-Man)`,
        subtitle: `Filtro ≥ ${matrixMinFilter} min juntos · Sinergia Δ = NetRtg(A+B) − Media NetRtg On individuales`,
        entityColumnLabel: 'Pareja (2-Man)',
        entityColumnWeight: 2.1,
        showRank: true,
        kpis: [
          {
            label: 'NetRtg Equipo',
            value: formatSigned(teamBaseline.netRtg),
            sublabel: `${teamBaseline.wins}-${teamBaseline.losses}`,
            tone: teamBaseline.netRtg >= 0 ? 'positive' : 'negative',
          },
          {
            label: 'Mejor Sinergia Δ',
            value: topPair?.synergyLift != null ? formatSigned(topPair.synergyLift) : '—',
            sublabel: topPair ? `${topPair.playerAName} + ${topPair.playerBName}` : '—',
            tone: 'positive',
          },
          {
            label: 'Mayor Fricción Δ',
            value: worstPair?.synergyLift != null ? formatSigned(worstPair.synergyLift) : '—',
            sublabel: worstPair ? `${worstPair.playerAName} + ${worstPair.playerBName}` : '—',
            tone: 'negative',
          },
        ],
        columns: [
          { key: 'min', label: 'MIN', align: 'right', widthWeight: 0.7 },
          { key: 'netRtg', label: 'NetRtg', align: 'right', widthWeight: 0.85 },
          { key: 'expected', label: 'Esp. On', align: 'right', widthWeight: 0.85 },
          { key: 'synergy', label: 'Sinergia Δ', align: 'right', widthWeight: 0.95 },
          { key: 'offDef', label: 'Off / Def', align: 'right', widthWeight: 1.15 },
          { key: 'efg', label: 'eFG%', align: 'right', widthWeight: 0.8 },
        ],
        rows: pairs.map((p, idx) => {
          const cells: Record<string, TableSnapshotCell> = {
            min: { text: `${p.min.toFixed(0)}m`, tone: 'muted' },
            netRtg: {
              text: p.netRtg !== null ? formatSigned(p.netRtg) : '—',
              tone: (p.netRtg ?? 0) >= 0 ? 'positive' : 'negative',
            },
            expected: {
              text: p.expectedNetRtg !== null ? formatSigned(p.expectedNetRtg) : '—',
              tone: 'neutral',
            },
            synergy: {
              text: p.synergyLift !== null ? formatSigned(p.synergyLift) : '—',
              tone: (p.synergyLift ?? 0) >= 2 ? 'positive' : (p.synergyLift ?? 0) <= -2 ? 'negative' : 'neutral',
            },
            offDef: {
              text:
                p.offRtg !== null && p.defRtg !== null
                  ? `${p.offRtg.toFixed(1)} / ${p.defRtg.toFixed(1)}`
                  : '—',
              tone: 'neutral',
            },
            efg: {
              text: p.efgPct !== null ? `${p.efgPct.toFixed(1)}%` : '—',
              tone: 'neutral',
            },
          };
          return {
            rank: idx + 1,
            teamAbbr: abbr,
            entityName: `${p.playerAName} + ${p.playerBName}`,
            entitySubtext: `${p.gp} PJ · ${p.poss} posesiones`,
            cells,
          };
        }),
        editorialVerdict: verdictText,
        editorialVerdictLabel: 'LECTURA DE SINERGIA · RADARNBA',
        editorialVerdictTone: 'positive',
        footerNote: `RadarNBA · Matriz de Sinergia de Parejas · ${abbr} ${seasonToken}`,
      });
    }

    // Builder mode PNG export
    const m = evalA.exactMatch;
    const verdictTone: SnapshotCellTone =
      evalA.verdict.tone === 'positive'
        ? 'positive'
        : evalA.verdict.tone === 'negative'
        ? 'negative'
        : evalA.verdict.tone === 'warning'
        ? 'warning'
        : 'accent';

    return buildTableSnapshotBlob({
      filename: `radarnba-lab-quinteto-${abbr.toLowerCase()}-${seasonToken}.png`,
      categoryTag: `LABORATORIO DE QUINTETOS Y SINERGIAS ON/OFF · ${seasonToken}`,
      title: `${teamBaseline.teamName} — ${formatLineupNamesList(evalA.selectedPlayers)}`,
      subtitle: `${evalA.sampleLabel} · Base equipo: NetRtg ${formatSigned(teamBaseline.netRtg)} (${teamBaseline.wins}-${teamBaseline.losses})`,
      entityColumnLabel: 'Jugador seleccionado (Splits On / Off)',
      entityColumnWeight: 2.0,
      showRank: false,
      kpis: [
        {
          label: 'NetRtg Juntos',
          value: m ? formatSigned(m.netRtg) : '0 min',
          sublabel:
            evalA.deltaVsTeamNet !== null
              ? `${formatSigned(evalA.deltaVsTeamNet)} vs equipo`
              : 'Sin coincidencia exacta',
          tone: m ? (m.netRtg >= 0 ? 'positive' : 'negative') : 'warning',
        },
        {
          label: 'OffRtg / DefRtg',
          value: m ? `${m.offRtg.toFixed(1)} / ${m.defRtg.toFixed(1)}` : '—',
          sublabel: m ? `Pace ${m.pace.toFixed(1)} · eFG% ${m.efgPct.toFixed(1)}%` : `${evalA.containedTrios.length} tríos · ${evalA.containedDuos.length} dúos`,
          tone: 'neutral',
        },
        {
          label: 'Sinergia vs On Ind.',
          value:
            evalA.synergyVsIndividualOn !== null
              ? formatSigned(evalA.synergyVsIndividualOn)
              : '—',
          sublabel:
            evalA.avgSelectedNetOn !== null
              ? `Media On indiv.: ${formatSigned(evalA.avgSelectedNetOn)}`
              : 'Splits On/Off individuales',
          tone:
            evalA.synergyVsIndividualOn !== null
              ? evalA.synergyVsIndividualOn >= 1.5
                ? 'positive'
                : evalA.synergyVsIndividualOn <= -1.5
                ? 'negative'
                : 'neutral'
              : 'muted',
        },
        {
          label: 'Volumen Real',
          value: m ? `${round1(m.min)} min` : '0 min',
          sublabel: m ? `${Math.round(m.poss)} poss · ${m.w}-${m.l}` : 'Ver desglose sub-unidades',
          tone: evalA.sampleTier === 'solid' ? 'accent' : 'warning',
        },
      ],
      columns: [
        { key: 'minOn', label: 'MIN On', align: 'right', widthWeight: 0.75 },
        { key: 'offOn', label: 'Off On', align: 'right', widthWeight: 0.8 },
        { key: 'defOn', label: 'Def On', align: 'right', widthWeight: 0.8 },
        { key: 'netOn', label: 'Net On', align: 'right', widthWeight: 0.85 },
        { key: 'netOff', label: 'Net Off', align: 'right', widthWeight: 0.85 },
        { key: 'diff', label: 'Δ On-Off', align: 'right', widthWeight: 0.9 },
      ],
      rows: evalA.selectedPlayers.map((p) => ({
        teamAbbr: abbr,
        entityName: p.name,
        entitySubtext: p.position ? `${p.position} · ${p.gp} PJ` : `${p.gp} PJ`,
        cells: {
          minOn: { text: p.minOnPg !== null ? `${p.minOnPg.toFixed(1)}` : '—', tone: 'muted' },
          offOn: { text: p.offRtgOn !== null ? p.offRtgOn.toFixed(1) : '—', tone: 'neutral' },
          defOn: { text: p.defRtgOn !== null ? p.defRtgOn.toFixed(1) : '—', tone: 'neutral' },
          netOn: {
            text: p.netRtgOn !== null ? formatSigned(p.netRtgOn) : '—',
            tone: (p.netRtgOn ?? 0) >= 0 ? 'positive' : 'negative',
          },
          netOff: {
            text: p.netRtgOff !== null ? formatSigned(p.netRtgOff) : '—',
            tone: (p.netRtgOff ?? 0) >= 0 ? 'positive' : 'negative',
          },
          diff: {
            text: p.netDiff !== null ? formatSigned(p.netDiff) : '—',
            tone: (p.netDiff ?? 0) >= 2 ? 'positive' : (p.netDiff ?? 0) <= -2 ? 'negative' : 'neutral',
          },
        },
      })),
      editorialVerdict: `${evalA.verdict.headline}. ${evalA.verdict.summary}`,
      editorialVerdictLabel: 'VEREDICTO TÁCTICO · LABORATORIO ON/OFF',
      editorialVerdictTone: verdictTone,
      footerNote: `RadarNBA · Laboratorio de Quintetos y Sinergias On/Off · ${abbr} ${seasonToken}`,
    });
  };

  const renderEvaluationSampleAlert = (ev: LineupEvaluationResult) => {
    if (!ev.sampleWarningMessage) return null;
    const isCritical = ev.sampleTier === 'none' || ev.sampleTier === 'low';
    return (
      <div
        className={`rounded-lg border px-4 py-3 flex items-start gap-3 ${
          isCritical
            ? 'bg-amber-500/10 border-amber-500/35 text-amber-100'
            : 'bg-[#131C2E] border-[#283548] text-slate-200'
        }`}
      >
        <AlertTriangle
          className={`w-4 h-4 shrink-0 mt-0.5 ${
            isCritical ? 'text-amber-400' : 'text-sky-400'
          }`}
        />
        <div className="text-xs leading-relaxed space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <span>{ev.sampleLabel}</span>
            <MetricInfoTooltip helpKey="labSampleReliability" align="left" />
          </div>
          <p className="text-slate-300">{ev.sampleWarningMessage}</p>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Header & Controls Bar */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <TeamLogo abbr={teamBaseline.teamAbbr} size="md" framed />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-100 tracking-tight truncate">
                  Laboratorio de Quintetos y Sinergias On/Off
                </h2>
                <MetricInfoTooltip helpKey="synergyLift" align="left" />
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Combina 2 a 5 jugadores de{' '}
                <span className="text-slate-200 font-medium">{teamBaseline.teamName}</span>{' '}
                para contrastar su impacto real juntos frente a su descanso (On/Off), comparar unidades A vs B o auditar la matriz de parejas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              aria-expanded={showGuide}
              className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                showGuide
                  ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                  : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white hover:border-[#283548]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <span>Cómo funciona</span>
              {showGuide ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            <ExportImageButton
              onBuildImage={handleExportPng}
              disabled={loading || !dossier}
              label="Exportar PNG"
              title="Exportar imagen PNG de alta resolución con veredicto táctico"
            />
          </div>
        </div>

        {/* Inline Didactic Guide (collapsible — required dual explanation) */}
        {showGuide && (
          <div className="rounded-lg bg-[#0B1120] border border-[#283548] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
              <div className="flex items-center gap-2 text-xs font-semibold text-orange-300">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Guía rápida de lectura — Laboratorio de Quintetos y Sinergias On/Off</span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                También documentado en Glosario y Guía
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-slate-100">1. Impacto On vs Off (Δ On-Off)</p>
                <p className="text-slate-400 leading-relaxed">
                  Compara el <strong className="text-slate-200">NetRtg</strong> del equipo cuando el jugador está en pista (<span className="font-mono text-slate-200">ON</span>) frente a cuando descansa en el banquillo (<span className="font-mono text-slate-200">OFF</span>). Un <span className="font-mono text-emerald-400">+6.0</span> indica que la franquicia mejora 6 puntos por cada 100 posesiones con él dentro.
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-slate-100">2. Sinergia de Parejas (Δ)</p>
                <p className="text-slate-400 leading-relaxed">
                  Responde a <em>&ldquo;¿quién potencia a quién?&rdquo;</em>: resta al <span className="font-mono text-slate-200">NetRtg(A+B)</span> juntos la media de sus <span className="font-mono text-slate-200">NetRtg On</span> individuales. Si es positivo, juntos rinden por encima de la suma de sus partes.
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-slate-100">3. Aviso de Muestra (sin inventar datos)</p>
                <p className="text-slate-400 leading-relaxed">
                  Si 5 jugadores llevan <span className="font-mono text-amber-300">&lt;10 min</span> o <span className="font-mono text-amber-300">0 min</span> juntos, nunca generamos estimaciones ficticias: mostramos el aviso y desglosamos los <strong className="text-slate-200">tríos reales</strong>, <strong className="text-slate-200">dúos reales</strong>, <strong className="text-slate-200">quintetos vecinos (4/5)</strong> y <strong className="text-slate-200">splits On/Off</strong>.
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-slate-100">4. Presets, Comparador A vs B y PNG</p>
                <p className="text-slate-400 leading-relaxed">
                  Usa <strong className="text-slate-200">Sin lesionados</strong> para excluir bajas oficiales <span className="font-mono text-slate-300">OUT/IR/Doubtful</span>, enfrenta dos unidades en <strong className="text-slate-200">Comparador A vs B</strong> y exporta cualquier vista en PNG con veredicto táctico activable.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Team Selector + Baseline Strip + Internal Sub-Mode Switcher */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1 border-t border-[#1E293B]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="lineup-lab-team-select"
                className="text-xs font-medium text-slate-400 whitespace-nowrap"
              >
                Franquicia:
              </label>
              <select
                id="lineup-lab-team-select"
                value={selectedTeamId}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                className="min-h-[36px] bg-[#0B1120] border border-[#283548] rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
              >
                {sortedTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.abbreviation} · {t.name} ({t.wins}-{t.losses})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-400">
              <span>
                Base:{' '}
                <strong
                  className={
                    teamBaseline.netRtg >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }
                >
                  {formatSigned(teamBaseline.netRtg)} Net
                </strong>
              </span>
              <span>
                Off <strong className="text-slate-200">{teamBaseline.offRtg.toFixed(1)}</strong>
              </span>
              <span>
                Def <strong className="text-slate-200">{teamBaseline.defRtg.toFixed(1)}</strong>
              </span>
              <span>
                Pace <strong className="text-slate-200">{teamBaseline.pace.toFixed(1)}</strong>
              </span>
              <button
                type="button"
                onClick={() => onInspectEntity('team', teamBaseline.teamId)}
                className="font-sans text-xs text-orange-400 hover:text-orange-300 underline-offset-2 hover:underline"
              >
                Ver Ficha {teamBaseline.teamAbbr}
              </button>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg bg-[#0B1120] border border-[#1E293B] p-1 overflow-x-auto max-w-full no-scrollbar">
            <button
              type="button"
              onClick={() => setLabMode('builder')}
              className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                labMode === 'builder'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span>Constructor y On/Off</span>
            </button>
            <button
              type="button"
              onClick={() => setLabMode('compare')}
              className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                labMode === 'compare'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span>Comparador A vs B</span>
            </button>
            <button
              type="button"
              onClick={() => setLabMode('matrix')}
              className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                labMode === 'matrix'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5 shrink-0" />
              <span>Matriz de Sinergia</span>
            </button>
          </div>
        </div>
      </section>

      {/* Loading State */}
      {loading && (
        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-6 h-6 text-orange-400 animate-spin" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-100">
              Cargando quintetos reales, dúos, tríos y splits On/Off de {teamBaseline.teamAbbr}...
            </p>
            <p className="text-xs text-slate-400">
              Temporada {seasonToken} · Snapshot oficial NBA.com
            </p>
          </div>
        </div>
      )}

      {/* Error State */}
      {!loading && errorMsg && (
        <div className="bg-[#131C2E] border border-rose-500/35 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-100">
                Error al cargar el Laboratorio On/Off
              </p>
              <p className="text-xs text-slate-400 mt-1">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-orange-500 text-slate-950 text-xs font-semibold hover:bg-orange-400 transition-colors shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      {/* Main Content When Loaded */}
      {!loading && !errorMsg && dossier && (
        <>
          {/* ROSTER SELECTOR + QUICK PRESETS (shared across Builder & Compare A vs B) */}
          {(labMode === 'builder' || labMode === 'compare') && (
            <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
              {/* Top Row: Presets & Slot Selector */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">
                      {labMode === 'compare'
                        ? 'Selector de Rotación · Asigna jugadores a Unidad A o Unidad B'
                        : 'Plantilla y Presets Rápidos (elige 2, 3, 4 o 5 jugadores)'}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {roster.length} jugadores · {(dossier.lineups5 || []).length} quintetos · {(dossier.lineups2 || []).length} dúos
                    </span>
                  </div>

                  {labMode === 'compare' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setActiveEditSlot('A')}
                        className={`min-h-[32px] px-3 py-1 rounded-md text-xs font-semibold border transition-colors ${
                          activeEditSlot === 'A'
                            ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                            : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Editando Unidad A ({unitAIds.length}/5)
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveEditSlot('B')}
                        className={`min-h-[32px] px-3 py-1 rounded-md text-xs font-semibold border transition-colors ${
                          activeEditSlot === 'B'
                            ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                            : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Editando Unidad B ({unitBIds.length}/5)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUnitAIds(unitBIds);
                          setUnitBIds(unitAIds);
                        }}
                        className="min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white inline-flex items-center gap-1"
                      >
                        <ArrowLeftRight className="w-3 h-3 text-orange-400" />
                        <span>Intercambiar A ⇄ B</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnitBIds([...unitAIds])}
                        className="min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium bg-[#0B1120] border border-[#1E293B] text-slate-300 hover:text-white"
                      >
                        Copiar A → B
                      </button>
                    </div>
                  )}
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {presets.map((preset) => {
                    const targetSlot = labMode === 'compare' ? activeEditSlot : 'A';
                    const targetIds = targetSlot === 'B' ? unitBIds : unitAIds;
                    const isExactPresetActive =
                      preset.playerIds.length > 0 &&
                      preset.playerIds.length === targetIds.length &&
                      preset.playerIds.every((id) => targetIds.includes(id));

                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={preset.disabled}
                        onClick={() => applyPresetToSlot(preset.playerIds, targetSlot)}
                        title={
                          preset.id === 'healthy' &&
                          preset.excludedInjuredNames &&
                          preset.excludedInjuredNames.length > 0
                            ? `Excluye bajas: ${preset.excludedInjuredNames.join(', ')}`
                            : preset.subtitle
                        }
                        className={`min-h-[34px] px-2.5 py-1.5 rounded-lg border text-left transition-colors disabled:opacity-40 ${
                          isExactPresetActive
                            ? targetSlot === 'B'
                              ? 'bg-sky-500/15 border-sky-400/60 text-sky-200'
                              : 'bg-orange-500/15 border-orange-500/60 text-orange-200'
                            : 'bg-[#0B1120] border-[#1E293B] text-slate-200 hover:border-[#283548] hover:bg-[#182338]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold leading-none">
                          {preset.id === 'healthy' && (
                            <HeartPulse className="w-3 h-3 text-emerald-400 shrink-0" />
                          )}
                          <span>{preset.label}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 mt-1 leading-none">
                          {preset.subtitle}
                        </div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() =>
                      applyPresetToSlot(
                        [],
                        labMode === 'compare' ? activeEditSlot : 'A'
                      )
                    }
                    className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#1E293B] bg-[#0B1120] text-xs font-medium text-slate-400 hover:text-white hover:border-[#283548] inline-flex items-center gap-1"
                    title="Vaciar selección activa"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Limpiar</span>
                  </button>
                </div>
              </div>

              {/* Excluded injured info line if any */}
              {presets.find((p) => p.id === 'healthy')?.excludedInjuredNames &&
                (presets.find((p) => p.id === 'healthy')?.excludedInjuredNames?.length ?? 0) > 0 && (
                  <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
                    <HeartPulse className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>Bajas detectadas en parte médico actual ({teamBaseline.teamAbbr}):</span>
                    <span className="font-mono text-rose-300">
                      {presets
                        .find((p) => p.id === 'healthy')
                        ?.excludedInjuredNames?.join(', ')}
                    </span>
                  </div>
                )}

              {/* Roster Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {roster.slice(0, 15).map((p) => {
                  const inA = unitAIds.includes(p.playerId);
                  const inB = labMode === 'compare' && unitBIds.includes(p.playerId);
                  const activeList =
                    labMode === 'compare' && activeEditSlot === 'B' ? unitBIds : unitAIds;
                  const isInActiveSlot = activeList.includes(p.playerId);
                  const slotFull = !isInActiveSlot && activeList.length >= 5;

                  const cardBorder =
                    inA && inB
                      ? 'border-emerald-400/60 bg-emerald-500/8'
                      : inA
                      ? 'border-orange-500/70 bg-orange-500/10'
                      : inB
                      ? 'border-sky-400/70 bg-sky-500/10'
                      : 'border-[#1E293B] bg-[#0B1120] hover:border-[#283548] hover:bg-[#101827]';

                  return (
                    <button
                      key={p.playerId}
                      type="button"
                      disabled={slotFull}
                      onClick={() => togglePlayerInActiveSlot(p.playerId)}
                      className={`p-2.5 rounded-lg border text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${cardBorder}`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {p.name}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                            {p.position ? `${p.position} · ` : ''}
                            {p.minOnPg !== null
                              ? `${p.minOnPg.toFixed(1)} min/p`
                              : `${p.lineupAppearancesMin.toFixed(0)}m lin.`}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {inA && (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-orange-500 text-slate-950 text-[10px] font-bold">
                              {labMode === 'compare' ? 'A' : <Check className="w-3 h-3" />}
                            </span>
                          )}
                          {inB && (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-sky-400 text-slate-950 text-[10px] font-bold">
                              B
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 pt-1.5 border-t border-[#1E293B]/80 flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums">
                        <span className="text-slate-400">
                          On:{' '}
                          <strong className={toneClassSigned(p.netRtgOn)}>
                            {p.netRtgOn !== null ? formatSigned(p.netRtgOn) : '—'}
                          </strong>
                        </span>
                        <span className="text-slate-400">
                          Δ:{' '}
                          <strong className={toneClassSigned(p.netDiff)}>
                            {p.netDiff !== null ? formatSigned(p.netDiff) : '—'}
                          </strong>
                        </span>
                      </div>

                      {p.injury && (
                        <div className="mt-1.5">
                          <InjuryStatusBadge injury={p.injury} compact />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Active Selection Strip (Builder Mode) */}
              {labMode === 'builder' && (
                <div className="pt-2 border-t border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-slate-400 mr-1">
                      Selección ({evalA.selectedPlayers.length}/5):
                    </span>
                    {evalA.selectedPlayers.length === 0 ? (
                      <span className="text-xs text-slate-500">
                        Pulsa al menos 2 jugadores o elige un Preset rápido
                      </span>
                    ) : (
                      evalA.selectedPlayers.map((p) => (
                        <span
                          key={p.playerId}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0B1120] border border-orange-500/40 text-xs font-medium text-slate-100"
                        >
                          <button
                            type="button"
                            onClick={() => onInspectEntity('player', p.playerId)}
                            className="hover:text-orange-300 transition-colors"
                            title={`Abrir Ficha de ${p.name}`}
                          >
                            {p.shortName}
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePlayerInActiveSlot(p.playerId)}
                            aria-label={`Quitar a ${p.name}`}
                            className="text-slate-400 hover:text-rose-400"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>

                  {evalA.selectedPlayers.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setLabMode('compare');
                        setActiveEditSlot('B');
                      }}
                      className="text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>Comparar esta unidad vs otra →</span>
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* ================================================================ */}
          {/* MODE 1: CONSTRUCTOR Y RADIOGRAFÍA ON/OFF                         */}
          {/* ================================================================ */}
          {labMode === 'builder' && (
            <div className="space-y-4 sm:space-y-5">
              {evalA.selectedPlayers.length < 2 ? (
                <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-8 text-center space-y-2">
                  <Users className="w-7 h-7 text-orange-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-100">
                    Elige entre 2 y 5 jugadores para analizar su rendimiento en pista
                  </p>
                  <p className="text-xs text-slate-400 max-w-lg mx-auto">
                    Puedes evaluar un <strong className="text-slate-200">dúo (2)</strong>, un{' '}
                    <strong className="text-slate-200">trío (3)</strong>, un{' '}
                    <strong className="text-slate-200">cuarteto (4)</strong> o un{' '}
                    <strong className="text-slate-200">quinteto completo (5)</strong>, o cargar al instante uno de los Presets rápidos de arriba.
                  </p>
                </div>
              ) : (
                <>
                  {/* Tactical Verdict Banner */}
                  <section
                    className={`rounded-xl border p-4 sm:p-5 space-y-2 ${verdictBannerStyle(
                      evalA.verdict.tone
                    )}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {evalA.verdict.tone === 'positive' ? (
                          <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : evalA.verdict.tone === 'negative' ? (
                          <TrendingDown className="w-4 h-4 text-rose-400 shrink-0" />
                        ) : evalA.verdict.tone === 'warning' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                        ) : (
                          <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
                        )}
                        <h3 className="text-sm sm:text-base font-bold text-slate-100">
                          {evalA.verdict.headline}
                        </h3>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-300">
                        {evalA.sampleLabel}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
                      {evalA.verdict.summary}
                    </p>
                  </section>

                  {/* Explicit Sample Warning when needed */}
                  {renderEvaluationSampleAlert(evalA)}

                  {/* Exact Match KPIs & Four Factors (when exactMatch exists) */}
                  {evalA.exactMatch && (
                    <section className="space-y-4">
                      {/* 6-KPI Strip */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-[#1E293B]">
                        <div className="p-3.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>NetRtg Juntos</span>
                            <MetricInfoTooltip helpKey="lineupNetRtg" />
                          </div>
                          <p
                            className={`mt-1 text-xl font-bold font-mono tabular-nums ${toneClassSigned(
                              evalA.exactMatch.netRtg
                            )}`}
                          >
                            {formatSigned(evalA.exactMatch.netRtg)}
                          </p>
                          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                            {evalA.deltaVsTeamNet !== null
                              ? `${formatSigned(evalA.deltaVsTeamNet)} vs ${teamBaseline.teamAbbr}`
                              : '—'}
                          </p>
                        </div>

                        <div className="p-3.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>Off Rating</span>
                            <MetricInfoTooltip helpKey="offRtg" />
                          </div>
                          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-100">
                            {evalA.exactMatch.offRtg.toFixed(1)}
                          </p>
                          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                            {formatSigned(evalA.exactMatch.offRtg - teamBaseline.offRtg)} vs base
                          </p>
                        </div>

                        <div className="p-3.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>Def Rating</span>
                            <MetricInfoTooltip helpKey="defRtg" />
                          </div>
                          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-100">
                            {evalA.exactMatch.defRtg.toFixed(1)}
                          </p>
                          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                            {formatSigned(evalA.exactMatch.defRtg - teamBaseline.defRtg)} vs base
                          </p>
                        </div>

                        <div className="p-3.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>Sinergia vs On</span>
                            <MetricInfoTooltip helpKey="synergyLift" />
                          </div>
                          <p
                            className={`mt-1 text-xl font-bold font-mono tabular-nums ${toneClassSigned(
                              evalA.synergyVsIndividualOn
                            )}`}
                          >
                            {evalA.synergyVsIndividualOn !== null
                              ? formatSigned(evalA.synergyVsIndividualOn)
                              : '—'}
                          </p>
                          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                            On indiv.:{' '}
                            {evalA.avgSelectedNetOn !== null
                              ? formatSigned(evalA.avgSelectedNetOn)
                              : '—'}
                          </p>
                        </div>

                        <div className="p-3.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>Ritmo (Pace)</span>
                            <MetricInfoTooltip helpKey="paceSimple" />
                          </div>
                          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-100">
                            {evalA.exactMatch.pace.toFixed(1)}
                          </p>
                          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                            {formatSigned(evalA.exactMatch.pace - teamBaseline.pace)} vs base
                          </p>
                        </div>

                        <div className="p-3.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>Muestra Real</span>
                            <MetricInfoTooltip helpKey="labSampleReliability" />
                          </div>
                          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-orange-300">
                            {round1(evalA.exactMatch.min)}m
                          </p>
                          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                            {Math.round(evalA.exactMatch.poss)} poss · {evalA.exactMatch.gp} PJ ({evalA.exactMatch.w}-{evalA.exactMatch.l})
                          </p>
                        </div>
                      </div>

                      {/* Four Factors & Shooting Profile vs Team Baseline */}
                      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                            Radiografía Táctica: Tiro, Rebote y Control de Balón
                          </h4>
                          <span className="text-[11px] font-mono text-slate-400">
                            Comparado frente a la media de temporada de {teamBaseline.teamAbbr}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                          {[
                            {
                              label: 'eFG%',
                              val: evalA.exactMatch.efgPct,
                              base: teamBaseline.efgPct,
                              lowerBetter: false,
                              helpKey: 'efgPct',
                            },
                            {
                              label: 'TS%',
                              val: evalA.exactMatch.tsPct,
                              base: teamBaseline.tsPct,
                              lowerBetter: false,
                              helpKey: 'tsPct',
                            },
                            {
                              label: '3P%',
                              val:
                                typeof evalA.exactMatch.fg3Pct === 'number'
                                  ? evalA.exactMatch.fg3Pct
                                  : null,
                              base: teamBaseline.fg3Pct,
                              lowerBetter: false,
                              helpKey: 'fg3Pct',
                            },
                            {
                              label: 'OREB%',
                              val: evalA.exactMatch.orebPct,
                              base: teamBaseline.orebPct,
                              lowerBetter: false,
                              helpKey: 'orebPct',
                            },
                            {
                              label: 'REB%',
                              val: evalA.exactMatch.rebPct,
                              base: 50.0,
                              lowerBetter: false,
                              helpKey: 'rebPct',
                            },
                            {
                              label: 'AST%',
                              val: evalA.exactMatch.astPct,
                              base: null,
                              lowerBetter: false,
                              helpKey: 'astPct',
                            },
                            {
                              label: 'TOV%',
                              val: evalA.exactMatch.tovPct,
                              base: teamBaseline.tovPct,
                              lowerBetter: true,
                              helpKey: 'tovPct',
                            },
                          ].map((item) => {
                            const delta =
                              item.val !== null && item.base !== null
                                ? round1(item.val - item.base)
                                : null;
                            return (
                              <div
                                key={item.label}
                                className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] space-y-1"
                              >
                                <div className="flex items-center justify-between text-[11px] text-slate-400">
                                  <span>{item.label}</span>
                                  <MetricInfoTooltip helpKey={item.helpKey} />
                                </div>
                                <div className="text-base font-bold font-mono tabular-nums text-slate-100">
                                  {item.val !== null ? `${item.val.toFixed(1)}%` : '—'}
                                </div>
                                <div
                                  className={`text-[11px] font-mono tabular-nums ${
                                    delta === null
                                      ? 'text-slate-500'
                                      : toneClassSigned(delta, item.lowerBetter)
                                  }`}
                                >
                                  {delta !== null
                                    ? `${formatSigned(delta)} vs base`
                                    : 'Sin base directa'}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </section>
                  )}

                  {/* Nearest Real 5-Man Suggestions (when 5 selected & no solid exact match) */}
                  {evalA.nearestLineups5.length > 0 &&
                    (evalA.sampleTier === 'none' || evalA.sampleTier === 'low') && (
                      <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-orange-300">
                            Quintetos reales más cercanos (comparten 3–4 de tus 5 jugadores)
                          </h4>
                          <span className="text-[11px] text-slate-400">
                            Pulsa en cualquiera para cargarlo al instante
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {evalA.nearestLineups5.map((sug) => (
                            <button
                              key={sug.lineup.groupId}
                              type="button"
                              onClick={() => setUnitAIds(sug.playerIds)}
                              className="p-3 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/50 text-left transition-colors space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-100 truncate">
                                  {sug.lineup.groupName}
                                </span>
                                <span
                                  className={`text-xs font-bold font-mono tabular-nums shrink-0 ${toneClassSigned(
                                    sug.lineup.netRtg
                                  )}`}
                                >
                                  {formatSigned(sug.lineup.netRtg)} Net
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                                <span>
                                  {sug.sharedCount}/5 en común · Sale{' '}
                                  <strong className="text-rose-300">
                                    {sug.missingSelectedNames.join(', ')}
                                  </strong>{' '}
                                  → Entra{' '}
                                  <strong className="text-emerald-300">
                                    {sug.addedPlayerNames.join(', ')}
                                  </strong>
                                </span>
                                <span>
                                  {round1(sug.lineup.min)}m · {Math.round(sug.lineup.poss)} poss
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                  {/* Full 5-Man Lineups Containing the Selected 2/3/4 Core */}
                  {evalA.containingLineups5.length > 0 && (
                    <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                          Quintetos de 5 reales que incluyen esta combinación ({evalA.containingLineups5.length})
                        </h4>
                        <span className="text-[11px] text-slate-400">
                          Clic para cargar el quinteto completo
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                              <th className="py-2 pr-3 text-left font-semibold">Quinteto (5-Man)</th>
                              <th className="py-2 px-2 text-right font-semibold">PJ</th>
                              <th className="py-2 px-2 text-right font-semibold">MIN</th>
                              <th className="py-2 px-2 text-right font-semibold">OffRtg</th>
                              <th className="py-2 px-2 text-right font-semibold">DefRtg</th>
                              <th className="py-2 px-2 text-right font-semibold">NetRtg</th>
                              <th className="py-2 pl-2 text-right font-semibold">Acción</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#1E293B]/60">
                            {evalA.containingLineups5.map((l) => (
                              <tr key={l.groupId} className="hover:bg-[#182338]/70">
                                <td className="py-2.5 pr-3 font-medium text-slate-100">
                                  {l.groupName}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                                  {l.gp}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                                  {round1(l.min)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                                  {l.offRtg.toFixed(1)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                                  {l.defRtg.toFixed(1)}
                                </td>
                                <td
                                  className={`py-2.5 px-2 text-right font-mono tabular-nums font-bold ${toneClassSigned(
                                    l.netRtg
                                  )}`}
                                >
                                  {formatSigned(l.netRtg)}
                                </td>
                                <td className="py-2.5 pl-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => loadLineupIntoBuilder(l, 'A')}
                                    className="text-[11px] font-semibold text-orange-400 hover:text-orange-300 whitespace-nowrap"
                                  >
                                    Cargar 5 →
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {/* Real Sub-Units Breakdown: Trios & Duos contained in the selection */}
                  {(evalA.containedTrios.length > 0 || evalA.containedDuos.length > 0) &&
                    evalA.selectedPlayers.length >= 3 && (
                      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* Real Trios */}
                        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                              Tríos reales dentro de tu selección ({evalA.containedTrios.length})
                            </h4>
                            <span className="text-[11px] font-mono text-slate-400">3-Man</span>
                          </div>
                          {evalA.containedTrios.length === 0 ? (
                            <p className="text-xs text-slate-400 py-3">
                              Ningún trío de esta selección supera el corte del snapshot.
                            </p>
                          ) : (
                            <div className="overflow-x-auto max-h-64">
                              <table className="w-full text-xs border-collapse">
                                <thead>
                                  <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                                    <th className="py-1.5 pr-2 text-left font-semibold">Trío</th>
                                    <th className="py-1.5 px-2 text-right font-semibold">MIN</th>
                                    <th className="py-1.5 px-2 text-right font-semibold">Off/Def</th>
                                    <th className="py-1.5 pl-2 text-right font-semibold">NetRtg</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#1E293B]/60">
                                  {evalA.containedTrios.slice(0, 8).map((t) => (
                                    <tr key={t.groupId} className="hover:bg-[#182338]/70">
                                      <td className="py-2 pr-2 text-slate-200">
                                        <button
                                          type="button"
                                          onClick={() => loadLineupIntoBuilder(t, 'A')}
                                          className="text-left hover:text-orange-300 transition-colors"
                                          title="Cargar este trío en el Constructor"
                                        >
                                          {t.groupName}
                                        </button>
                                      </td>
                                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-400">
                                        {round1(t.min)}
                                      </td>
                                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                                        {t.offRtg.toFixed(1)}/{t.defRtg.toFixed(1)}
                                      </td>
                                      <td
                                        className={`py-2 pl-2 text-right font-mono tabular-nums font-bold ${toneClassSigned(
                                          t.netRtg
                                        )}`}
                                      >
                                        {formatSigned(t.netRtg)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>

                        {/* Real Duos */}
                        <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                              Parejas reales dentro de tu selección ({evalA.containedDuos.length})
                            </h4>
                            <span className="text-[11px] font-mono text-slate-400">2-Man</span>
                          </div>
                          {evalA.containedDuos.length === 0 ? (
                            <p className="text-xs text-slate-400 py-3">
                              Ninguna pareja de esta selección aparece en los dúos registrados.
                            </p>
                          ) : (
                            <div className="overflow-x-auto max-h-64">
                              <table className="w-full text-xs border-collapse">
                                <thead>
                                  <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                                    <th className="py-1.5 pr-2 text-left font-semibold">Pareja</th>
                                    <th className="py-1.5 px-2 text-right font-semibold">MIN</th>
                                    <th className="py-1.5 px-2 text-right font-semibold">Off/Def</th>
                                    <th className="py-1.5 pl-2 text-right font-semibold">NetRtg</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#1E293B]/60">
                                  {evalA.containedDuos.slice(0, 10).map((d) => (
                                    <tr key={d.groupId} className="hover:bg-[#182338]/70">
                                      <td className="py-2 pr-2 text-slate-200">
                                        <button
                                          type="button"
                                          onClick={() => loadLineupIntoBuilder(d, 'A')}
                                          className="text-left hover:text-orange-300 transition-colors"
                                          title="Cargar esta pareja en el Constructor"
                                        >
                                          {d.groupName}
                                        </button>
                                      </td>
                                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-400">
                                        {round1(d.min)}
                                      </td>
                                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                                        {d.offRtg.toFixed(1)}/{d.defRtg.toFixed(1)}
                                      </td>
                                      <td
                                        className={`py-2 pl-2 text-right font-mono tabular-nums font-bold ${toneClassSigned(
                                          d.netRtg
                                        )}`}
                                      >
                                        {formatSigned(d.netRtg)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </section>
                    )}

                  {/* Individual On vs Off Impact Table (always shown for selected players) */}
                  <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-orange-400 shrink-0" />
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                          Impacto Individual On vs Off de los Jugadores Seleccionados
                        </h4>
                        <MetricInfoTooltip helpKey="onOffSwing" align="left" />
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        Media selección → On:{' '}
                        <strong className={toneClassSigned(evalA.avgSelectedNetOn)}>
                          {evalA.avgSelectedNetOn !== null
                            ? formatSigned(evalA.avgSelectedNetOn)
                            : '—'}
                        </strong>{' '}
                        · Off:{' '}
                        <strong className={toneClassSigned(evalA.avgSelectedNetOff)}>
                          {evalA.avgSelectedNetOff !== null
                            ? formatSigned(evalA.avgSelectedNetOff)
                            : '—'}
                        </strong>
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-[#1E293B] text-[11px] text-slate-400">
                            <th className="py-2 pr-3 text-left font-semibold">Jugador</th>
                            <th className="py-2 px-2 text-right font-semibold">PJ</th>
                            <th className="py-2 px-2 text-right font-semibold">MIN On</th>
                            <th className="py-2 px-2 text-right font-semibold">Off On</th>
                            <th className="py-2 px-2 text-right font-semibold">Def On</th>
                            <th className="py-2 px-2 text-right font-semibold">Net On</th>
                            <th className="py-2 px-2 text-right font-semibold">MIN Off</th>
                            <th className="py-2 px-2 text-right font-semibold">Net Off</th>
                            <th className="py-2 pl-2 text-right font-semibold">
                              <span className="inline-flex items-center gap-1 justify-end">
                                <span>Δ On-Off</span>
                                <MetricInfoTooltip helpKey="onOffSwing" />
                              </span>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E293B]/60">
                          {evalA.selectedPlayers.map((p) => (
                            <tr key={p.playerId} className="hover:bg-[#182338]/70">
                              <td className="py-2.5 pr-3">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onInspectEntity('player', p.playerId)}
                                    className="font-semibold text-slate-100 hover:text-orange-300 text-left transition-colors"
                                  >
                                    {p.name}
                                  </button>
                                  {p.injury && <InjuryStatusBadge injury={p.injury} compact />}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                                {p.gp || '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                                {p.minOnPg !== null ? p.minOnPg.toFixed(1) : '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                                {p.offRtgOn !== null ? p.offRtgOn.toFixed(1) : '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                                {p.defRtgOn !== null ? p.defRtgOn.toFixed(1) : '—'}
                              </td>
                              <td
                                className={`py-2.5 px-2 text-right font-mono tabular-nums font-semibold ${toneClassSigned(
                                  p.netRtgOn
                                )}`}
                              >
                                {p.netRtgOn !== null ? formatSigned(p.netRtgOn) : '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                                {p.minOffPg !== null ? p.minOffPg.toFixed(1) : '—'}
                              </td>
                              <td
                                className={`py-2.5 px-2 text-right font-mono tabular-nums ${toneClassSigned(
                                  p.netRtgOff
                                )}`}
                              >
                                {p.netRtgOff !== null ? formatSigned(p.netRtgOff) : '—'}
                              </td>
                              <td
                                className={`py-2.5 pl-2 text-right font-mono tabular-nums font-bold ${toneClassSigned(
                                  p.netDiff
                                )}`}
                              >
                                {p.netDiff !== null ? formatSigned(p.netDiff) : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* MODE 2: COMPARADOR A VS B                                        */}
          {/* ================================================================ */}
          {labMode === 'compare' && (
            <div className="space-y-4 sm:space-y-5">
              {/* Side-by-Side Unit Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {[
                  {
                    slot: 'A' as const,
                    label: 'Unidad A',
                    ev: evalA,
                    border: 'border-orange-500/40',
                    accentText: 'text-orange-400',
                    bgBadge: 'bg-orange-500 text-slate-950',
                  },
                  {
                    slot: 'B' as const,
                    label: 'Unidad B',
                    ev: evalB,
                    border: 'border-sky-400/40',
                    accentText: 'text-sky-400',
                    bgBadge: 'bg-sky-400 text-slate-950',
                  },
                ].map((side) => (
                  <div
                    key={side.slot}
                    onClick={() => setActiveEditSlot(side.slot)}
                    className={`cursor-pointer bg-[#131C2E] border rounded-xl p-4 space-y-3 transition-colors ${
                      activeEditSlot === side.slot ? side.border : 'border-[#1E293B]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded text-xs font-bold ${side.bgBadge}`}
                        >
                          {side.slot}
                        </span>
                        <span className="text-sm font-bold text-slate-100">
                          {side.label} ({side.ev.selectedPlayers.length}/5)
                        </span>
                        {activeEditSlot === side.slot && (
                          <span className={`text-[11px] font-medium ${side.accentText}`}>
                            · Editando
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-lg font-bold font-mono tabular-nums ${
                          side.ev.exactMatch
                            ? toneClassSigned(side.ev.exactMatch.netRtg)
                            : 'text-amber-300'
                        }`}
                      >
                        {side.ev.exactMatch
                          ? `${formatSigned(side.ev.exactMatch.netRtg)} Net`
                          : '0 min'}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {side.ev.selectedPlayers.length === 0 ? (
                        <span className="text-xs text-slate-500">
                          Selecciona jugadores arriba para construir la {side.label}
                        </span>
                      ) : (
                        side.ev.selectedPlayers.map((p) => (
                          <span
                            key={p.playerId}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0B1120] border border-[#1E293B] text-xs text-slate-200"
                          >
                            <span>{p.shortName}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (side.slot === 'A') {
                                  setUnitAIds((prev) =>
                                    prev.filter((id) => id !== p.playerId)
                                  );
                                } else {
                                  setUnitBIds((prev) =>
                                    prev.filter((id) => id !== p.playerId)
                                  );
                                }
                              }}
                              aria-label={`Quitar ${p.shortName}`}
                              className="text-slate-500 hover:text-rose-400"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400 pt-2 border-t border-[#1E293B]">
                      <span>{side.ev.sampleLabel}</span>
                      {side.ev.exactMatch ? (
                        <span>
                          {side.ev.exactMatch.offRtg.toFixed(1)} Off /{' '}
                          {side.ev.exactMatch.defRtg.toFixed(1)} Def ·{' '}
                          {Math.round(side.ev.exactMatch.poss)} poss
                        </span>
                      ) : (
                        <span className="text-amber-300">
                          {side.ev.containedTrios.length} tríos · {side.ev.containedDuos.length} dúos reales
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* A vs B Verdict */}
              <section
                className={`rounded-xl border p-4 sm:p-5 space-y-1.5 ${verdictBannerStyle(
                  abComparison.verdict.tone
                )}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-100">
                    {abComparison.verdict.headline}
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-slate-300">
                    Categorías: <strong className="text-orange-300">A {abComparison.winsA}</strong> —{' '}
                    <strong className="text-sky-300">{abComparison.winsB} B</strong>
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
                  {abComparison.verdict.summary}
                </p>
              </section>

              {/* Metric-by-Metric Comparison Table */}
              <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[#1E293B]">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Comparativa Directa A vs B
                  </h4>
                  <span className="text-[11px] font-mono text-slate-400">
                    Naranja = ventaja A · Azul = ventaja B
                  </span>
                </div>

                <div className="divide-y divide-[#1E293B]/70">
                  {abComparison.rows.map((row) => (
                    <div
                      key={row.key}
                      className="py-2.5 grid grid-cols-12 items-center gap-2 text-xs"
                    >
                      <div className="col-span-5 sm:col-span-4 flex items-center gap-1.5 min-w-0">
                        <span className="text-slate-300 truncate">{row.label}</span>
                        {row.helpKey && <MetricInfoTooltip helpKey={row.helpKey} align="left" />}
                      </div>

                      <div
                        className={`col-span-2 text-right font-mono tabular-nums ${
                          row.winner === 'A'
                            ? 'text-orange-300 font-bold'
                            : 'text-slate-300'
                        }`}
                      >
                        {row.fmtA}
                      </div>

                      <div className="hidden sm:block sm:col-span-3 px-2">
                        <div className="h-2 rounded bg-[#0B1120] border border-[#1E293B] overflow-hidden flex">
                          <div
                            className="h-full bg-orange-500/75"
                            style={{ width: `${row.shareA}%` }}
                          />
                          <div
                            className="h-full bg-sky-400/75"
                            style={{ width: `${100 - row.shareA}%` }}
                          />
                        </div>
                      </div>

                      <div
                        className={`col-span-2 text-right font-mono tabular-nums ${
                          row.winner === 'B'
                            ? 'text-sky-300 font-bold'
                            : 'text-slate-300'
                        }`}
                      >
                        {row.fmtB}
                      </div>

                      <div
                        className={`col-span-3 sm:col-span-1 text-right font-mono tabular-nums font-semibold ${
                          row.winner === 'A'
                            ? 'text-orange-300'
                            : row.winner === 'B'
                            ? 'text-sky-300'
                            : 'text-slate-500'
                        }`}
                      >
                        {row.fmtDelta}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* ================================================================ */}
          {/* MODE 3: MATRIZ DE SINERGIA DE PAREJAS (N×N)                      */}
          {/* ================================================================ */}
          {labMode === 'matrix' && (
            <div className="space-y-4 sm:space-y-5">
              {/* Top 3 Highlights Strip */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* Best Synergy */}
                <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-400">
                      Top Sinergia (se potencian)
                    </span>
                    <MetricInfoTooltip helpKey="synergyLift" />
                  </div>
                  <div className="space-y-1.5">
                    {synergyMatrix.topSynergyPairs.length === 0 ? (
                      <p className="text-xs text-slate-500">Sin parejas suficientes</p>
                    ) : (
                      synergyMatrix.topSynergyPairs.map((pair) => {
                        const k = buildPairKey(pair.playerAId, pair.playerBId);
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setFocusedPairKey(k)}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-emerald-500/40 text-xs transition-colors"
                          >
                            <span className="text-slate-200 truncate">
                              {pair.playerAName} + {pair.playerBName}
                            </span>
                            <span className="font-mono tabular-nums font-bold text-emerald-400 shrink-0">
                              {formatSigned(pair.synergyLift ?? 0)} Δ
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Friction Pairs */}
                <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-rose-400">
                      Mayor Fricción (rinden menos juntos)
                    </span>
                    <MetricInfoTooltip helpKey="synergyLift" />
                  </div>
                  <div className="space-y-1.5">
                    {synergyMatrix.frictionPairs.length === 0 ? (
                      <p className="text-xs text-slate-500">Sin parejas suficientes</p>
                    ) : (
                      synergyMatrix.frictionPairs.map((pair) => {
                        const k = buildPairKey(pair.playerAId, pair.playerBId);
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setFocusedPairKey(k)}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-rose-500/40 text-xs transition-colors"
                          >
                            <span className="text-slate-200 truncate">
                              {pair.playerAName} + {pair.playerBName}
                            </span>
                            <span className="font-mono tabular-nums font-bold text-rose-400 shrink-0">
                              {formatSigned(pair.synergyLift ?? 0)} Δ
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Best Absolute NetRtg */}
                <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-orange-300">
                      Top Parejas por NetRtg Absoluto
                    </span>
                    <MetricInfoTooltip helpKey="lineupNetRtg" />
                  </div>
                  <div className="space-y-1.5">
                    {synergyMatrix.topNetPairs.length === 0 ? (
                      <p className="text-xs text-slate-500">Sin parejas suficientes</p>
                    ) : (
                      synergyMatrix.topNetPairs.map((pair) => {
                        const k = buildPairKey(pair.playerAId, pair.playerBId);
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setFocusedPairKey(k)}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/40 text-xs transition-colors"
                          >
                            <span className="text-slate-200 truncate">
                              {pair.playerAName} + {pair.playerBName}
                            </span>
                            <span className="font-mono tabular-nums font-bold text-orange-300 shrink-0">
                              {formatSigned(pair.netRtg ?? 0)} ({pair.min.toFixed(0)}m)
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Matrix Controls & Interactive N×N Grid */}
              <section className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#1E293B]">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">
                      Matriz Interactiva de Sinergia de Parejas ({synergyMatrix.players.length}×
                      {synergyMatrix.players.length})
                    </h3>
                    <MetricInfoTooltip helpKey="labPairMatrix" align="left" />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center rounded-lg bg-[#0B1120] border border-[#1E293B] p-0.5 text-xs">
                      {(
                        [
                          { id: 'synergy', label: 'Sinergia Δ' },
                          { id: 'netRtg', label: 'NetRtg juntos' },
                          { id: 'vsTeam', label: 'Δ vs Equipo' },
                        ] as Array<{ id: MatrixMetricMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setMatrixMetric(opt.id)}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                            matrixMetric === opt.id
                              ? 'bg-orange-500 text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                      <span>Mín. min:</span>
                      <select
                        value={matrixMinFilter}
                        onChange={(e) => setMatrixMinFilter(Number(e.target.value))}
                        className="bg-[#0B1120] border border-[#1E293B] rounded-md px-2 py-1 text-xs font-mono text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 focus:border-orange-500"
                      >
                        <option value={0}>0+ min</option>
                        <option value={15}>15+ min</option>
                        <option value={30}>30+ min</option>
                        <option value={60}>60+ min</option>
                      </select>
                    </div>
                  </div>
                </div>

                {synergyMatrix.players.length < 2 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    No hay suficientes parejas registradas para esta franquicia en la temporada {seasonToken}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-separate border-spacing-1 text-xs">
                      <thead>
                        <tr>
                          <th className="sticky left-0 z-20 bg-[#131C2E] p-2 text-left text-[11px] font-semibold text-slate-400 min-w-[130px]">
                            Jugador (On NetRtg)
                          </th>
                          {synergyMatrix.players.map((colP) => (
                            <th
                              key={colP.playerId}
                              className="p-1.5 text-center text-[11px] font-semibold text-slate-300 min-w-[74px]"
                            >
                              <div className="truncate max-w-[74px]" title={colP.name}>
                                {colP.shortName}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {synergyMatrix.players.map((rowP) => (
                          <tr key={rowP.playerId}>
                            <td className="sticky left-0 z-10 bg-[#131C2E] pr-2 py-1.5 font-semibold text-slate-200 whitespace-nowrap">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate max-w-[105px]" title={rowP.name}>
                                  {rowP.shortName}
                                </span>
                                <span
                                  className={`text-[10px] font-mono tabular-nums ${toneClassSigned(
                                    rowP.netRtgOn
                                  )}`}
                                >
                                  {rowP.netRtgOn !== null
                                    ? formatSigned(rowP.netRtgOn)
                                    : '—'}
                                </span>
                              </div>
                            </td>

                            {synergyMatrix.players.map((colP) => {
                              if (rowP.playerId === colP.playerId) {
                                return (
                                  <td
                                    key={colP.playerId}
                                    className="p-1.5 text-center rounded bg-[#070B14] border border-[#1E293B]/50 font-mono text-[10px] text-slate-600"
                                  >
                                    —
                                  </td>
                                );
                              }

                              const key = buildPairKey(rowP.playerId, colP.playerId);
                              const cell = synergyMatrix.cellsByKey[key];
                              const val =
                                !cell || !cell.duo
                                  ? null
                                  : matrixMetric === 'synergy'
                                  ? cell.synergyLift
                                  : matrixMetric === 'netRtg'
                                  ? cell.netRtg
                                  : cell.vsTeamDelta;
                              const visible = cell && cell.duo && cell.min >= matrixMinFilter;
                              const isFocused = focusedPairKey === key;

                              return (
                                <td key={colP.playerId} className="p-0">
                                  <button
                                    type="button"
                                    disabled={!cell?.duo}
                                    onClick={() => setFocusedPairKey(key)}
                                    title={
                                      cell?.duo
                                        ? `${rowP.shortName} + ${colP.shortName} · NetRtg ${formatSigned(cell.netRtg ?? 0)} · Sinergia ${formatSigned(cell.synergyLift ?? 0)} · ${cell.min} min`
                                        : 'Sin minutos registrados juntos'
                                    }
                                    className={`w-full py-1.5 px-1 rounded border text-center transition-colors disabled:cursor-default ${matrixCellTone(
                                      val,
                                      cell?.min || 0,
                                      matrixMinFilter
                                    )} ${
                                      isFocused ? 'ring-1 ring-orange-400' : ''
                                    }`}
                                  >
                                    <div className="font-mono tabular-nums font-bold text-[11px] leading-tight">
                                      {visible && val !== null ? formatSigned(val) : '—'}
                                    </div>
                                    <div className="font-mono tabular-nums text-[10.5px] text-slate-400/90 leading-tight mt-0.5">
                                      {visible ? `${cell.min.toFixed(0)}m` : ''}
                                    </div>
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Focused Pair Detail Bar */}
                {focusedPairCell && focusedPairCell.duo && (
                  <div className="pt-3 border-t border-[#1E293B] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-100">
                        <span>
                          Pareja seleccionada: {focusedPairCell.playerAName} +{' '}
                          {focusedPairCell.playerBName}
                        </span>
                        <span
                          className={`font-mono tabular-nums ${toneClassSigned(
                            focusedPairCell.synergyLift
                          )}`}
                        >
                          Sinergia {formatSigned(focusedPairCell.synergyLift ?? 0)} Δ
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-400">
                        <span>
                          NetRtg:{' '}
                          <strong className={toneClassSigned(focusedPairCell.netRtg)}>
                            {formatSigned(focusedPairCell.netRtg ?? 0)}
                          </strong>
                        </span>
                        <span>
                          Esperado On:{' '}
                          <strong className="text-slate-200">
                            {focusedPairCell.expectedNetRtg !== null
                              ? formatSigned(focusedPairCell.expectedNetRtg)
                              : '—'}
                          </strong>
                        </span>
                        <span>
                          Off/Def:{' '}
                          <strong className="text-slate-200">
                            {focusedPairCell.offRtg?.toFixed(1)} /{' '}
                            {focusedPairCell.defRtg?.toFixed(1)}
                          </strong>
                        </span>
                        <span>
                          eFG%:{' '}
                          <strong className="text-slate-200">
                            {focusedPairCell.efgPct?.toFixed(1)}%
                          </strong>
                        </span>
                        <span>
                          Muestra:{' '}
                          <strong className="text-slate-200">
                            {focusedPairCell.min} min · {focusedPairCell.poss} poss ({focusedPairCell.gp} PJ)
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setUnitAIds([
                            focusedPairCell.playerAId,
                            focusedPairCell.playerBId,
                          ]);
                          setLabMode('builder');
                        }}
                        className="min-h-[34px] px-3 py-1.5 rounded-lg bg-orange-500 text-slate-950 text-xs font-semibold hover:bg-orange-400 transition-colors"
                      >
                        Auditar dúo en Constructor
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUnitBIds([
                            focusedPairCell.playerAId,
                            focusedPairCell.playerBId,
                          ]);
                          setLabMode('compare');
                        }}
                        className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#0B1120] border border-[#283548] text-sky-300 text-xs font-semibold hover:bg-[#182338] transition-colors"
                      >
                        Enviar a Unidad B
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

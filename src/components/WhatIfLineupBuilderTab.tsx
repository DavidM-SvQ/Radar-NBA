import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Info,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  LeagueContractsPayload,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import {
  LINEUP_SLOTS,
  WHAT_IF_PRESETS,
  buildRealTeamStartingLineup,
  buildWhatIfContractsIndex,
  buildWhatIfPresetLineup,
  compareWhatIfLineups,
  evaluateWhatIfLineup,
  formatHeightMetric,
  type LineupSlotKey,
  type WhatIfLineupEvaluation,
  type WhatIfPlayerProfile,
  type WhatIfPresetId,
} from '../utils/whatIfLineupEngine';
import {
  fetchLeagueContractsClient,
  formatSalaryShort,
  formatSignedSalaryShort,
  peekCachedContractsClient,
} from '../utils/contractsClient';
import { formatSigned, normalizeSearchText } from '../utils/analytics';
import { PlayerAvatar, TeamLogo } from './NbaVisuals';
import { ExportImageButton } from './ExportImageButton';
import {
  buildComparisonSnapshotBlob,
  buildTableSnapshotBlob,
  type SnapshotCellTone,
} from '../utils/exportImageCard';

interface WhatIfLineupBuilderTabProps {
  teams: TeamSummary[];
  players: PlayerSummary[];
  allPlayersLoaded?: boolean;
  loadingAllPlayers?: boolean;
  totalLeaguePlayersAvailable?: number;
  onLoadAllPlayers?: () => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

type BuilderMode = 'single' | 'compare';
type ActiveSide = 'A' | 'B';

interface SlotAssignment {
  slotKey: LineupSlotKey;
  player: PlayerSummary;
}

const SLOT_ORDER_MAP: Record<LineupSlotKey, number> = {
  PG: 0,
  SG: 1,
  SF: 2,
  PF: 3,
  C: 4,
};

function sortBySlot(items: SlotAssignment[]): SlotAssignment[] {
  return [...items].sort((a, b) => SLOT_ORDER_MAP[a.slotKey] - SLOT_ORDER_MAP[b.slotKey]);
}

function toneToTextClass(tone: 'positive' | 'warning' | 'negative' | 'neutral'): string {
  switch (tone) {
    case 'positive':
      return 'text-emerald-400';
    case 'warning':
      return 'text-amber-300';
    case 'negative':
      return 'text-rose-400';
    default:
      return 'text-slate-200';
  }
}

function toneToBarClass(tone: 'positive' | 'warning' | 'negative' | 'neutral'): string {
  switch (tone) {
    case 'positive':
      return 'bg-emerald-500';
    case 'warning':
      return 'bg-amber-400';
    case 'negative':
      return 'bg-rose-500';
    default:
      return 'bg-sky-400';
  }
}

function toneToSnapshotTone(
  tone: 'positive' | 'warning' | 'negative' | 'neutral'
): SnapshotCellTone {
  switch (tone) {
    case 'positive':
      return 'positive';
    case 'warning':
      return 'warning';
    case 'negative':
      return 'negative';
    default:
      return 'neutral';
  }
}

export function WhatIfLineupBuilderTab({
  teams,
  players,
  allPlayersLoaded = true,
  loadingAllPlayers = false,
  totalLeaguePlayersAvailable = 0,
  onLoadAllPlayers,
  onInspectEntity,
}: WhatIfLineupBuilderTabProps) {
  const [contractsPayload, setContractsPayload] = useState<LeagueContractsPayload | null>(
    () => peekCachedContractsClient()
  );
  const [loadingContracts, setLoadingContracts] = useState<boolean>(false);

  const [mode, setMode] = useState<BuilderMode>('single');
  const [editingSide, setEditingSide] = useState<ActiveSide>('A');

  const [lineupA, setLineupA] = useState<SlotAssignment[]>([]);
  const [labelA, setLabelA] = useState<string>('All-NBA 2026–27');
  const [baseTeamA, setBaseTeamA] = useState<string>('');
  const [activePresetA, setActivePresetA] = useState<WhatIfPresetId | null>('all_nba');

  const [lineupB, setLineupB] = useState<SlotAssignment[]>([]);
  const [labelB, setLabelB] = useState<string>('5-Out Tiradores');
  const [baseTeamB, setBaseTeamB] = useState<string>('');
  const [activePresetB, setActivePresetB] = useState<WhatIfPresetId | null>('five_out');

  const [showMethodology, setShowMethodology] = useState<boolean>(false);

  // Swap Modal state
  const [pickerTarget, setPickerTarget] = useState<{
    side: ActiveSide;
    slotKey: LineupSlotKey;
  } | null>(null);
  const [pickerQuery, setPickerQuery] = useState<string>('');
  const [pickerTeamFilter, setPickerTeamFilter] = useState<string>('ALL');
  const [pickerPosFilter, setPickerPosFilter] = useState<string>('ALL');
  const pickerInputRef = useRef<HTMLInputElement | null>(null);

  const hasAutoLoadedAllRef = useRef(false);
  const hasInitializedLineupsRef = useRef(false);

  // Ensure the full NBA roster is loaded for cross-team search
  useEffect(() => {
    if (!allPlayersLoaded && !loadingAllPlayers && !hasAutoLoadedAllRef.current && onLoadAllPlayers) {
      hasAutoLoadedAllRef.current = true;
      onLoadAllPlayers();
    }
  }, [allPlayersLoaded, loadingAllPlayers, onLoadAllPlayers]);

  // Load CBA 2026-27 contracts snapshot (SWR cached)
  useEffect(() => {
    let cancelled = false;
    if (contractsPayload) return;
    setLoadingContracts(true);
    void fetchLeagueContractsClient(false)
      .then((payload) => {
        if (!cancelled) setContractsPayload(payload);
      })
      .catch(() => {
        // Fallback to default 2026-27 thresholds gracefully
      })
      .finally(() => {
        if (!cancelled) setLoadingContracts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [contractsPayload]);

  const contractsIndex = useMemo(
    () => buildWhatIfContractsIndex(contractsPayload),
    [contractsPayload]
  );

  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => a.abbreviation.localeCompare(b.abbreviation)),
    [teams]
  );

  // Initialize default lineups once players arrive
  useEffect(() => {
    if (hasInitializedLineupsRef.current || players.length < 5) return;
    hasInitializedLineupsRef.current = true;
    const initialA = buildWhatIfPresetLineup('all_nba', players, contractsIndex);
    const initialB = buildWhatIfPresetLineup('five_out', players, contractsIndex);
    setLineupA(initialA);
    setLabelA('All-NBA 2026–27');
    setActivePresetA('all_nba');
    setLineupB(initialB);
    setLabelB('5-Out Tiradores');
    setActivePresetB('five_out');
  }, [players, contractsIndex]);

  // Focus search input when swap picker opens
  useEffect(() => {
    if (pickerTarget) {
      window.setTimeout(() => pickerInputRef.current?.focus(), 40);
    }
  }, [pickerTarget]);

  // Close picker with Escape
  useEffect(() => {
    if (!pickerTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pickerTarget]);

  const evalA = useMemo(
    () => evaluateWhatIfLineup(lineupA, contractsIndex, labelA || 'Quinteto A'),
    [lineupA, contractsIndex, labelA]
  );

  const evalB = useMemo(
    () => evaluateWhatIfLineup(lineupB, contractsIndex, labelB || 'Quinteto B'),
    [lineupB, contractsIndex, labelB]
  );

  const comparison = useMemo(
    () => (mode === 'compare' && evalA.isComplete && evalB.isComplete ? compareWhatIfLineups(evalA, evalB) : null),
    [mode, evalA, evalB]
  );

  const activeSide: ActiveSide = mode === 'single' ? 'A' : editingSide;
  const activeEval = activeSide === 'A' ? evalA : evalB;
  const activeBaseTeam = activeSide === 'A' ? baseTeamA : baseTeamB;
  const activePreset = activeSide === 'A' ? activePresetA : activePresetB;

  const applyPresetToSide = (presetId: WhatIfPresetId, side: ActiveSide) => {
    const presetMeta = WHAT_IF_PRESETS.find((p) => p.id === presetId);
    const built = buildWhatIfPresetLineup(presetId, players, contractsIndex);
    if (side === 'A') {
      setLineupA(built);
      setLabelA(presetMeta?.label || 'Quinteto A');
      setBaseTeamA('');
      setActivePresetA(presetId);
    } else {
      setLineupB(built);
      setLabelB(presetMeta?.label || 'Quinteto B');
      setBaseTeamB('');
      setActivePresetB(presetId);
    }
  };

  const applyRealTeamToSide = (teamAbbr: string, side: ActiveSide) => {
    if (!teamAbbr) return;
    const built = buildRealTeamStartingLineup(players, teamAbbr);
    if (built.length === 0) return;
    const teamMeta = teams.find((t) => t.abbreviation.toUpperCase() === teamAbbr.toUpperCase());
    const nextLabel = `Titular ${teamMeta?.abbreviation || teamAbbr}`;
    if (side === 'A') {
      setLineupA(built);
      setLabelA(nextLabel);
      setBaseTeamA(teamAbbr);
      setActivePresetA(null);
    } else {
      setLineupB(built);
      setLabelB(nextLabel);
      setBaseTeamB(teamAbbr);
      setActivePresetB(null);
    }
  };

  const handleOpenCompareMode = () => {
    setMode('compare');
    if (lineupB.length < 5 && lineupA.length === 5) {
      setLineupB([...lineupA]);
      setLabelB(`${labelA} (Variante B)`);
      setBaseTeamB(baseTeamA);
      setActivePresetB(null);
    }
  };

  const handleCloneAToB = () => {
    setLineupB([...lineupA]);
    setLabelB(`${labelA} · Variante B`);
    setBaseTeamB(baseTeamA);
    setActivePresetB(null);
    setEditingSide('B');
  };

  const handleSwapSides = () => {
    const tmpLineup = lineupA;
    const tmpLabel = labelA;
    const tmpTeam = baseTeamA;
    const tmpPreset = activePresetA;
    setLineupA(lineupB);
    setLabelA(labelB);
    setBaseTeamA(baseTeamB);
    setActivePresetA(activePresetB);
    setLineupB(tmpLineup);
    setLabelB(tmpLabel);
    setBaseTeamB(tmpTeam);
    setActivePresetB(tmpPreset);
  };

  const handleSelectPlayerForSlot = (newPlayer: PlayerSummary) => {
    if (!pickerTarget) return;
    const { side, slotKey } = pickerTarget;

    const updateList = (current: SlotAssignment[]): SlotAssignment[] => {
      const exists = current.some((s) => s.slotKey === slotKey);
      const next = exists
        ? current.map((s) => (s.slotKey === slotKey ? { slotKey, player: newPlayer } : s))
        : [...current, { slotKey, player: newPlayer }];
      return sortBySlot(next);
    };

    if (side === 'A') {
      setLineupA((prev) => updateList(prev));
      setActivePresetA(null);
      setLabelA((prev) =>
        prev.includes('What-If') ? prev : baseTeamA ? `${baseTeamA} What-If` : 'Quinteto A · What-If'
      );
    } else {
      setLineupB((prev) => updateList(prev));
      setActivePresetB(null);
      setLabelB((prev) =>
        prev.includes('What-If') ? prev : baseTeamB ? `${baseTeamB} What-If` : 'Quinteto B · What-If'
      );
    }
    setPickerTarget(null);
    setPickerQuery('');
  };

  // Filtered candidate players for the Swap Picker modal
  const pickerCandidates = useMemo(() => {
    if (!pickerTarget) return [];
    const targetList = pickerTarget.side === 'A' ? lineupA : lineupB;
    const usedIdsInSide = new Set(
      targetList
        .filter((s) => s.slotKey !== pickerTarget.slotKey)
        .map((s) => s.player.id)
    );
    const normQ = normalizeSearchText(pickerQuery.trim());

    return players
      .filter((p) => {
        if (pickerTeamFilter !== 'ALL' && p.teamAbbr.toUpperCase() !== pickerTeamFilter) {
          return false;
        }
        if (pickerPosFilter !== 'ALL') {
          const pos = (p.position || '').toUpperCase();
          if (pickerPosFilter === 'G' && !pos.includes('G')) return false;
          if (pickerPosFilter === 'F' && !pos.includes('F')) return false;
          if (pickerPosFilter === 'C' && !pos.includes('C')) return false;
        }
        if (normQ) {
          const hay = normalizeSearchText(`${p.name} ${p.teamAbbr} ${p.teamName} ${p.position}`);
          if (!hay.includes(normQ)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aUsed = usedIdsInSide.has(a.id) ? 1 : 0;
        const bUsed = usedIdsInSide.has(b.id) ? 1 : 0;
        if (aUsed !== bUsed) return aUsed - bUsed;
        return (b.gameScoreAvg ?? b.ptsAvg ?? 0) - (a.gameScoreAvg ?? a.ptsAvg ?? 0);
      })
      .slice(0, 60)
      .map((p) => ({
        player: p,
        alreadyInLineup: usedIdsInSide.has(p.id),
        salary: contractsIndex.byPlayerId.get(String(p.id))?.salary ?? null,
      }));
  }, [
    pickerTarget,
    lineupA,
    lineupB,
    players,
    pickerQuery,
    pickerTeamFilter,
    pickerPosFilter,
    contractsIndex,
  ]);

  // Dual PNG Export builder (Single Lineup OR Comparison A vs B)
  const handleBuildExportPng = async (): Promise<{ blob: Blob; filename: string }> => {
    if (mode === 'compare' && comparison) {
      const mapItems = (ev: WhatIfLineupEvaluation) =>
        ev.slots.map((s) => ({
          name: `${s.slotKey} · ${s.player.name}`,
          teamAbbr: s.player.teamAbbr,
          detail: `${s.ptsPg.toFixed(1)} PTS · ${s.rebPg.toFixed(1)} REB · ${s.astPg.toFixed(1)} AST · ${s.fg3Pct.toFixed(1)}% 3P · USG ${s.usgPct.toFixed(1)}%`,
          badgeText: formatSalaryShort(s.salary2627),
          badgeTone: 'neutral' as SnapshotCellTone,
        }));

      return buildComparisonSnapshotBlob({
        filename: `radarnba-whatif-comparativa-${comparison.evalA.label}-vs-${comparison.evalB.label}`,
        categoryTag: 'CONSTRUCTOR WHAT-IF · DUELO A VS B',
        title: `${comparison.evalA.label} vs ${comparison.evalB.label}`,
        subtitle: `Proyección táctica determinista 2026–27 · Sinergia, Σ USG% y masa salarial CBA`,
        verdictLabel: 'VEREDICTO DEL DUELO TÁCTICO',
        verdictPrimary: comparison.headlineEs,
        verdictPrimaryTone:
          comparison.overallWinner === 'A'
            ? 'positive'
            : comparison.overallWinner === 'B'
            ? 'sky'
            : 'neutral',
        verdictSecondary: comparison.keyEdgeEs,
        verdictSecondaryTone: 'neutral',
        sideA: {
          headerLabel: 'QUINTETO A',
          accentTone: 'emerald',
          headlineTitle: comparison.evalA.label,
          headlineValue: `${formatSigned(comparison.evalA.projectedNetRtg, 1)} NetRtg`,
          headlineSubtext: `Sinergia ${comparison.evalA.synergyScore}/100 · Σ USG% ${comparison.evalA.totalUsgPct.toFixed(1)}% · ${formatSalaryShort(comparison.evalA.cba.combinedSalary)} (${comparison.evalA.cba.pctOfCap.toFixed(0)}% Cap)`,
          items: mapItems(comparison.evalA),
          calloutText: comparison.evalA.verdictTitle,
          calloutTone: toneToSnapshotTone(comparison.evalA.verdictTone),
        },
        sideB: {
          headerLabel: 'QUINTETO B',
          accentTone: 'sky',
          headlineTitle: comparison.evalB.label,
          headlineValue: `${formatSigned(comparison.evalB.projectedNetRtg, 1)} NetRtg`,
          headlineSubtext: `Sinergia ${comparison.evalB.synergyScore}/100 · Σ USG% ${comparison.evalB.totalUsgPct.toFixed(1)}% · ${formatSalaryShort(comparison.evalB.cba.combinedSalary)} (${comparison.evalB.cba.pctOfCap.toFixed(0)}% Cap)`,
          items: mapItems(comparison.evalB),
          calloutText: comparison.evalB.verdictTitle,
          calloutTone: toneToSnapshotTone(comparison.evalB.verdictTone),
        },
        breakdownTitle: 'COMPARATIVA TÁCTICA, PROYECCIÓN Y CBA 2026–27',
        colALabel: comparison.evalA.label.slice(0, 18),
        colBLabel: comparison.evalB.label.slice(0, 18),
        colDeltaLabel: 'Δ (A − B)',
        rows: [
          {
            label: 'NetRtg Proyectado',
            valAText: formatSigned(comparison.evalA.projectedNetRtg, 1),
            valBText: formatSigned(comparison.evalB.projectedNetRtg, 1),
            deltaText: formatSigned(comparison.deltaNetRtg, 1),
            deltaTone:
              comparison.deltaNetRtg > 0.5
                ? 'positive'
                : comparison.deltaNetRtg < -0.5
                ? 'negative'
                : 'neutral',
            winner: comparison.overallWinner,
            shareA: comparison.winProbA,
          },
          {
            label: 'OffRtg / DefRtg Proy.',
            valAText: `${comparison.evalA.projectedOffRtg.toFixed(1)} / ${comparison.evalA.projectedDefRtg.toFixed(1)}`,
            valBText: `${comparison.evalB.projectedOffRtg.toFixed(1)} / ${comparison.evalB.projectedDefRtg.toFixed(1)}`,
            deltaText: `Off ${formatSigned(comparison.deltaOffRtg, 1)}`,
            deltaTone: comparison.deltaOffRtg >= 0 ? 'positive' : 'negative',
            winner: comparison.deltaOffRtg > 0.4 ? 'A' : comparison.deltaOffRtg < -0.4 ? 'B' : 'tie',
          },
          {
            label: 'Índice de Sinergia (0–100)',
            valAText: `${comparison.evalA.synergyScore}`,
            valBText: `${comparison.evalB.synergyScore}`,
            deltaText: formatSigned(comparison.deltaSynergyScore, 0),
            deltaTone:
              comparison.deltaSynergyScore > 0
                ? 'positive'
                : comparison.deltaSynergyScore < 0
                ? 'negative'
                : 'neutral',
            winner:
              comparison.deltaSynergyScore >= 2
                ? 'A'
                : comparison.deltaSynergyScore <= -2
                ? 'B'
                : 'tie',
          },
          ...comparison.axisComparisons.map((ax) => ({
            label: ax.label,
            valAText: `${ax.scoreA}/100`,
            valBText: `${ax.scoreB}/100`,
            deltaText: formatSigned(ax.delta, 0),
            deltaTone:
              ax.delta >= 2
                ? ('positive' as SnapshotCellTone)
                : ax.delta <= -2
                ? ('negative' as SnapshotCellTone)
                : ('neutral' as SnapshotCellTone),
            winner: ax.winner,
            shareA:
              ax.scoreA + ax.scoreB > 0
                ? Math.round((ax.scoreA / (ax.scoreA + ax.scoreB)) * 100)
                : 50,
          })),
          {
            label: 'Equilibrio de Uso (Σ USG%)',
            valAText: `${comparison.evalA.totalUsgPct.toFixed(1)}%`,
            valBText: `${comparison.evalB.totalUsgPct.toFixed(1)}%`,
            deltaText: `${formatSigned(comparison.deltaUsgPct, 1)}%`,
            deltaTone:
              comparison.evalA.usageStatus === 'critical'
                ? 'negative'
                : comparison.evalA.usageStatus === 'warning'
                ? 'warning'
                : 'neutral',
          },
          {
            label: 'Masa Salarial 2026–27 (% Cap)',
            valAText: `${formatSalaryShort(comparison.evalA.cba.combinedSalary)} (${comparison.evalA.cba.pctOfCap.toFixed(0)}%)`,
            valBText: `${formatSalaryShort(comparison.evalB.cba.combinedSalary)} (${comparison.evalB.cba.pctOfCap.toFixed(0)}%)`,
            deltaText: formatSignedSalaryShort(comparison.deltaSalary),
            deltaTone:
              comparison.deltaSalary < 0
                ? 'positive'
                : comparison.deltaSalary > 0
                ? 'warning'
                : 'neutral',
          },
        ],
        editorialVerdict: `${comparison.headlineEs} — ${comparison.keyEdgeEs}`,
        editorialVerdictLabel: 'VEREDICTO TÁCTICO · RADARNBA',
        editorialVerdictTone: comparison.overallWinner === 'A' ? 'positive' : 'sky',
        footerNote:
          'Estimación táctica determinista basada en producción real 2026–27 y contratos oficiales CBA (no minutos compartidos reales).',
      });
    }

    const ev = evalA;
    return buildTableSnapshotBlob({
      filename: `radarnba-whatif-${ev.label}`,
      categoryTag: 'CONSTRUCTOR TÁCTICO · QUINTETO WHAT-IF 2026–27',
      title: `${ev.label} · Sinergia ${ev.synergyScore}/100`,
      subtitle: `Proyección determinista sobre datos reales 2026–27 · ${ev.distinctTeamsCount} franquicia${ev.distinctTeamsCount === 1 ? '' : 's'} · ${ev.cba.statusLabel}`,
      entityColumnLabel: 'Puesto y Jugador',
      entityColumnWeight: 2.3,
      showRank: false,
      kpis: [
        {
          label: 'NetRtg Proy.',
          value: formatSigned(ev.projectedNetRtg, 1),
          sublabel: `Off ${ev.projectedOffRtg.toFixed(1)} · Def ${ev.projectedDefRtg.toFixed(1)}`,
          tone:
            ev.projectedNetRtg >= 4
              ? 'positive'
              : ev.projectedNetRtg <= -1
              ? 'negative'
              : 'neutral',
        },
        {
          label: 'Sinergia',
          value: `${ev.synergyScore}/100`,
          sublabel: `Spacing ${ev.axes[0].score} · Def ${ev.axes[2].score}/${ev.axes[3].score}`,
          tone: ev.synergyScore >= 74 ? 'positive' : ev.synergyScore >= 54 ? 'sky' : 'warning',
        },
        {
          label: 'Σ USG% (5 jug.)',
          value: `${ev.totalUsgPct.toFixed(1)}%`,
          sublabel:
            ev.usageStatus === 'balanced'
              ? 'Reparto sano'
              : `Penalización −${ev.usagePenaltyOffRtg.toFixed(1)} Off`,
          tone:
            ev.usageStatus === 'critical'
              ? 'negative'
              : ev.usageStatus === 'warning'
              ? 'warning'
              : 'positive',
        },
        {
          label: 'Masa 2026–27',
          value: formatSalaryShort(ev.cba.combinedSalary),
          sublabel: `${ev.cba.pctOfCap.toFixed(1)}% Cap · ${ev.cba.pctOfSecondApron.toFixed(0)}% 2º Apron`,
          tone:
            ev.cba.statusTier === 'apron_critico'
              ? 'negative'
              : ev.cba.statusTier === 'tenso'
              ? 'warning'
              : 'positive',
        },
      ],
      columns: [
        { key: 'pts', label: 'PTS', align: 'right', widthWeight: 0.7 },
        { key: 'reb', label: 'REB', align: 'right', widthWeight: 0.7 },
        { key: 'ast', label: 'AST', align: 'right', widthWeight: 0.7 },
        { key: 'fg3', label: '3P%', align: 'right', widthWeight: 0.8 },
        { key: 'usg', label: 'USG%', align: 'right', widthWeight: 0.8 },
        { key: 'sal', label: 'Salario 26–27', align: 'right', widthWeight: 1.1 },
      ],
      rows: ev.slots.map((s) => ({
        teamAbbr: s.player.teamAbbr,
        entityName: `${s.slotKey} · ${s.player.name}`,
        entitySubtext: `${s.player.teamAbbr} · ${s.heightMetricLabel} · ${s.tsPct.toFixed(1)}% TS`,
        cells: {
          pts: { text: s.ptsPg.toFixed(1), tone: 'neutral' },
          reb: { text: s.rebPg.toFixed(1), tone: 'neutral' },
          ast: { text: s.astPg.toFixed(1), tone: 'neutral' },
          fg3: {
            text: `${s.fg3Pct.toFixed(1)}%`,
            tone: s.isReliableShooter ? 'positive' : 'muted',
          },
          usg: {
            text: `${s.usgPct.toFixed(1)}%`,
            tone: s.usgPct >= 29 ? 'warning' : 'neutral',
          },
          sal: {
            text: formatSalaryShort(s.salary2627),
            subtext: s.salaryIsOfficial ? 'Oficial' : 'Est.',
            tone: 'neutral',
          },
        },
      })),
      editorialVerdict: `${ev.verdictTitle}: ${ev.verdictSummary}`,
      editorialVerdictLabel: 'VEREDICTO TÁCTICO · RADARNBA',
      editorialVerdictTone: toneToSnapshotTone(ev.verdictTone),
      footerNote: `CBA 2026–27: ${ev.cba.summaryEs} · Estimación táctica determinista (no minutos reales compartidos).`,
    });
  };

  // Render helper for the 5-slot interactive board
  const renderSlotsGrid = (ev: WhatIfLineupEvaluation, side: ActiveSide) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
      {LINEUP_SLOTS.map((slotDef) => {
        const prof: WhatIfPlayerProfile | undefined = ev.slots.find(
          (s) => s.slotKey === slotDef.key
        );
        return (
          <div
            key={`${side}-${slotDef.key}`}
            className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-3.5 flex flex-col justify-between gap-3 transition-colors hover:border-slate-600/80"
          >
            {/* Slot Header */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
              <div className="min-w-0">
                <span className="font-mono text-[11px] font-bold tracking-wide text-orange-400">
                  {slotDef.shortLabel}
                </span>
                <span className="ml-1.5 text-[11px] text-slate-400">{slotDef.labelEs}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPickerTarget({ side, slotKey: slotDef.key });
                  setPickerQuery('');
                  setPickerTeamFilter('ALL');
                  setPickerPosFilter('ALL');
                }}
                className="min-h-[28px] px-2 py-1 rounded-md border border-[#1E293B] bg-[#0B1120] hover:border-orange-500/60 hover:text-orange-300 text-[11px] font-medium text-slate-300 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3 h-3 shrink-0" />
                <span>Cambiar</span>
              </button>
            </div>

            {prof ? (
              <>
                {/* Player Identity */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <PlayerAvatar
                    playerId={prof.player.id}
                    name={prof.player.name}
                    headshotUrl={prof.player.headshotUrl}
                    teamAbbr={prof.player.teamAbbr}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onInspectEntity('player', prof.player.id)}
                      className="text-sm font-semibold text-slate-100 hover:text-orange-400 transition-colors text-left truncate block w-full"
                      title={`Abrir ficha completa de ${prof.player.name}`}
                    >
                      {prof.player.name}
                    </button>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5 font-mono tabular-nums">
                      {prof.player.teamAbbr} · {prof.player.position || slotDef.key} · {prof.heightMetricLabel}
                      {prof.age ? ` · ${prof.age}a` : ''}
                    </p>
                  </div>
                </div>

                {/* Clean Tabular Box Line (zero pills) */}
                <div className="grid grid-cols-3 gap-1.5 bg-[#0B1120] border border-[#1E293B] rounded-lg px-2.5 py-2 font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] text-slate-500">PTS</div>
                    <div className="text-xs font-semibold text-slate-100">{prof.ptsPg.toFixed(1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">REB</div>
                    <div className="text-xs font-semibold text-slate-200">{prof.rebPg.toFixed(1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">AST</div>
                    <div className="text-xs font-semibold text-slate-200">{prof.astPg.toFixed(1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">3P%</div>
                    <div
                      className={`text-xs font-semibold ${
                        prof.isReliableShooter ? 'text-emerald-400' : 'text-slate-300'
                      }`}
                    >
                      {prof.fg3Pct.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">USG%</div>
                    <div
                      className={`text-xs font-semibold ${
                        prof.usgPct >= 30
                          ? 'text-amber-300'
                          : prof.usgPct >= 24
                          ? 'text-slate-100'
                          : 'text-slate-300'
                      }`}
                    >
                      {prof.usgPct.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">BLK/STL</div>
                    <div className="text-xs font-semibold text-slate-200">
                      {prof.blkPg.toFixed(1)}/{prof.stlPg.toFixed(1)}
                    </div>
                  </div>
                </div>

                {/* Salary 26-27 Footer */}
                <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-[#1E293B]">
                  <span className="text-slate-400">
                    {prof.salaryIsOfficial ? 'Contrato 26–27' : 'Est. mínimo'}
                    {prof.contractOption ? ` (${prof.contractOption})` : ''}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-100">
                    {formatSalaryShort(prof.salary2627)}
                  </span>
                </div>
              </>
            ) : (
              <div className="py-6 text-center text-xs text-slate-500">
                Sin jugador asignado
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  // Render helper for the CBA 2026-27 Salary Strip
  const renderCbaBar = (ev: WhatIfLineupEvaluation, compactTitle?: string) => {
    const { cba } = ev;
    const maxScale = cba.thresholds.secondApron * 1.18;
    const fillPct = Math.min(100, (cba.combinedSalary / maxScale) * 100);
    const capMarkPct = (cba.thresholds.salaryCap / maxScale) * 100;
    const taxMarkPct = (cba.thresholds.luxuryTax / maxScale) * 100;
    const firstApronMarkPct = (cba.thresholds.firstApron / maxScale) * 100;
    const secondApronMarkPct = (cba.thresholds.secondApron / maxScale) * 100;

    const barColorClass =
      cba.statusTier === 'apron_critico'
        ? 'bg-rose-500'
        : cba.statusTier === 'tenso'
        ? 'bg-amber-400'
        : cba.statusTier === 'equilibrado'
        ? 'bg-sky-400'
        : 'bg-emerald-500';

    const statusTextClass =
      cba.statusTier === 'apron_critico'
        ? 'text-rose-400'
        : cba.statusTier === 'tenso'
        ? 'text-amber-300'
        : cba.statusTier === 'equilibrado'
        ? 'text-sky-300'
        : 'text-emerald-400';

    return (
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-orange-400 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100">
                {compactTitle || 'Encaje Salarial CBA 2026–27 (Solo los 5 titulares)'}
              </h3>
            </div>
            <p className="text-xs text-slate-400">{cba.summaryEs}</p>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-lg sm:text-xl font-bold text-slate-100">
              {formatSalaryShort(cba.combinedSalary)}
            </div>
            <div className={`text-xs font-semibold ${statusTextClass}`}>
              {cba.statusLabel} · {cba.pctOfCap.toFixed(1)}% del Cap
            </div>
          </div>
        </div>

        {/* Visual CBA Gauge with 4 Official Threshold Hairlines */}
        <div className="space-y-2">
          <div className="relative h-4 rounded-md bg-[#0B1120] border border-[#1E293B] overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${barColorClass}`}
              style={{ width: `${fillPct}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-px bg-emerald-300/80"
              style={{ left: `${capMarkPct}%` }}
              title={`Salary Cap: ${formatSalaryShort(cba.thresholds.salaryCap)}`}
            />
            <div
              className="absolute top-0 bottom-0 w-px bg-amber-300/80"
              style={{ left: `${taxMarkPct}%` }}
              title={`Luxury Tax: ${formatSalaryShort(cba.thresholds.luxuryTax)}`}
            />
            <div
              className="absolute top-0 bottom-0 w-px bg-orange-400/90"
              style={{ left: `${firstApronMarkPct}%` }}
              title={`1er Apron: ${formatSalaryShort(cba.thresholds.firstApron)}`}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-rose-400"
              style={{ left: `${secondApronMarkPct}%` }}
              title={`2º Apron: ${formatSalaryShort(cba.thresholds.secondApron)}`}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs font-mono tabular-nums">
            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg px-3 py-2">
              <div className="text-[10px] text-slate-400 font-sans">
                Salary Cap ({formatSalaryShort(cba.thresholds.salaryCap)})
              </div>
              <div className="mt-0.5 font-semibold text-slate-100">
                {cba.pctOfCap.toFixed(1)}%{' '}
                <span className="text-[11px] font-normal text-slate-400">
                  ({cba.remainingToCap >= 0 ? `quedan ${formatSalaryShort(cba.remainingToCap)}` : `+${formatSalaryShort(Math.abs(cba.remainingToCap))}`})
                </span>
              </div>
            </div>

            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg px-3 py-2">
              <div className="text-[10px] text-slate-400 font-sans">
                Luxury Tax ({formatSalaryShort(cba.thresholds.luxuryTax)})
              </div>
              <div className="mt-0.5 font-semibold text-slate-100">
                {cba.pctOfTax.toFixed(1)}%{' '}
                <span className="text-[11px] font-normal text-slate-400">
                  ({cba.remainingToTax >= 0 ? `margen ${formatSalaryShort(cba.remainingToTax)}` : `exceso ${formatSalaryShort(Math.abs(cba.remainingToTax))}`})
                </span>
              </div>
            </div>

            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg px-3 py-2">
              <div className="text-[10px] text-slate-400 font-sans">
                1er Apron ({formatSalaryShort(cba.thresholds.firstApron)})
              </div>
              <div className="mt-0.5 font-semibold text-slate-100">
                {cba.pctOfFirstApron.toFixed(1)}%{' '}
                <span className="text-[11px] font-normal text-slate-400">
                  ({cba.remainingToFirstApron >= 0 ? `margen ${formatSalaryShort(cba.remainingToFirstApron)}` : `superado`})
                </span>
              </div>
            </div>

            <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg px-3 py-2">
              <div className="text-[10px] text-slate-400 font-sans">
                2º Apron ({formatSalaryShort(cba.thresholds.secondApron)})
              </div>
              <div className="mt-0.5 font-semibold text-slate-100">
                {cba.pctOfSecondApron.toFixed(1)}%{' '}
                <span className="text-[11px] font-normal text-slate-400">
                  ({cba.avgBenchSlotToSecondApron > 0 ? `${formatSalaryShort(cba.avgBenchSlotToSecondApron)}/supl.` : 'sin margen'})
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-1 border-t border-[#1E293B]">
          <span>
            Contratos cruzados: <strong className="text-slate-200">{cba.officialContractsCount}/5 oficiales</strong>
            {cba.estimatedContractsCount > 0
              ? ` · ${cba.estimatedContractsCount} estimado(s) a mínimo veterano`
              : ' · Fuente oficial CBA 2026–27'}
          </span>
          {loadingContracts && (
            <span className="text-orange-400">Sincronizando nóminas CBA…</span>
          )}
        </div>
      </div>
    );
  };

  // Render helper for Single Lineup Analytics Dashboard
  const renderSingleAnalytics = (ev: WhatIfLineupEvaluation) => {
    const usgBarPct = Math.min(100, (ev.totalUsgPct / 150) * 100);
    const mark100Pct = (100 / 150) * 100;
    const mark115Pct = (115 / 150) * 100;
    const mark125Pct = (125 / 150) * 100;

    const usgBarColor =
      ev.usageStatus === 'critical'
        ? 'bg-rose-500'
        : ev.usageStatus === 'warning' || ev.usageStatus === 'underused'
        ? 'bg-amber-400'
        : 'bg-emerald-500';

    const usgTextColor =
      ev.usageStatus === 'critical'
        ? 'text-rose-400'
        : ev.usageStatus === 'warning' || ev.usageStatus === 'underused'
        ? 'text-amber-300'
        : 'text-emerald-400';

    return (
      <div className="space-y-4">
        {/* KPI Strip (Homogeneous 4-column editorial strip) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-[#1E293B] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[#1E293B] lg:[&>*]:border-b-0 lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0">
          <div className="p-4">
            <div className="text-xs text-slate-400">NetRtg Proyectado</div>
            <div
              className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
                ev.projectedNetRtg >= 4
                  ? 'text-emerald-400'
                  : ev.projectedNetRtg <= -1
                  ? 'text-rose-400'
                  : 'text-slate-100'
              }`}
            >
              {formatSigned(ev.projectedNetRtg, 1)}
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-400">
              Off {ev.projectedOffRtg.toFixed(1)} · Def {ev.projectedDefRtg.toFixed(1)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-400">Índice de Sinergia</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100">
              {ev.synergyScore}
              <span className="text-sm font-normal text-slate-400">/100</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {ev.totals.reliableShootersCount}/5 tiradores · {formatHeightMetric(ev.totals.avgHeightCm)} media
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-400">Equilibrio de Uso (Σ USG%)</div>
            <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${usgTextColor}`}>
              {ev.totalUsgPct.toFixed(1)}%
            </div>
            <div className="mt-1 text-[11px] text-slate-400 truncate">
              {ev.usagePenaltyOffRtg > 0
                ? `Penalización −${ev.usagePenaltyOffRtg.toFixed(1)} OffRtg`
                : 'Reparto sano (meta ≤115%)'}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-400">Producción Combinada</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100">
              {ev.totals.pts.toFixed(0)} <span className="text-xs font-sans font-normal text-slate-400">PTS</span>
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-400">
              {ev.totals.reb.toFixed(1)} REB · {ev.totals.ast.toFixed(1)} AST · {ev.totals.weightedTsPct.toFixed(1)}% TS
            </div>
          </div>
        </div>

        {/* Main 2-column Tactical Analysis Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left: Σ USG% Thermometer + Alerts + Editorial Verdict */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              {/* Verdict Box */}
              <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Veredicto Táctico
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {ev.distinctTeamsCount} franquicia{ev.distinctTeamsCount === 1 ? '' : 's'}
                  </span>
                </div>
                <p className={`text-sm font-semibold ${toneToTextClass(ev.verdictTone)}`}>
                  {ev.verdictTitle}
                </p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {ev.verdictSummary}
                </p>
              </div>

              {/* Usage Balance Gauge */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-200">
                    Termómetro de Balón (Σ USG%)
                  </span>
                  <span className={`font-mono tabular-nums font-semibold ${usgTextColor}`}>
                    {ev.totalUsgPct.toFixed(1)}% · {ev.usageLabelEs}
                  </span>
                </div>
                <div className="relative h-3 rounded-md bg-[#0B1120] border border-[#1E293B] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${usgBarColor}`}
                    style={{ width: `${usgBarPct}%` }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-px bg-slate-400/70"
                    style={{ left: `${mark100Pct}%` }}
                    title="100%: equilibrio teórico de 5 jugadores"
                  />
                  <div
                    className="absolute top-0 bottom-0 w-px bg-amber-300"
                    style={{ left: `${mark115Pct}%` }}
                    title="115%: umbral de aviso por solapamiento de balón"
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-rose-400"
                    style={{ left: `${mark125Pct}%` }}
                    title="125%: conflicto crítico de balón"
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                  <span>0%</span>
                  <span>100% ideal</span>
                  <span className="text-amber-300/90">115% aviso</span>
                  <span className="text-rose-400">125% crítico</span>
                  <span>150%</span>
                </div>
              </div>

              {/* Tactical Alerts */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">
                  Diagnóstico de Alertas Tácticas ({ev.alerts.length})
                </div>
                <div className="space-y-2">
                  {ev.alerts.map((alert) => {
                    const isCritical = alert.severity === 'critical';
                    const isPositive = alert.severity === 'positive';
                    return (
                      <div
                        key={alert.id}
                        className={`rounded-lg border px-3 py-2.5 text-xs flex items-start gap-2.5 ${
                          isCritical
                            ? 'bg-rose-500/8 border-rose-500/35'
                            : isPositive
                            ? 'bg-emerald-500/8 border-emerald-500/35'
                            : 'bg-amber-500/8 border-amber-400/30'
                        }`}
                      >
                        {isPositive ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              isCritical ? 'text-rose-400' : 'text-amber-300'
                            }`}
                          />
                        )}
                        <div className="space-y-0.5 min-w-0">
                          <div
                            className={`font-semibold ${
                              isCritical
                                ? 'text-rose-300'
                                : isPositive
                                ? 'text-emerald-300'
                                : 'text-amber-200'
                            }`}
                          >
                            {alert.title}
                          </div>
                          <p className="text-slate-300/90 leading-relaxed">{alert.detail}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Right: 5 Tactical Synergy Axes + Methodology Toggle */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  Desglose de los 5 Ejes Tácticos
                </h3>
                <span className="text-[11px] font-mono text-slate-400">Escala 0–100</span>
              </div>

              <div className="space-y-3">
                {ev.axes.map((axis) => (
                  <div key={axis.id} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-200">{axis.label}</span>
                      <div className="flex items-baseline gap-2 font-mono tabular-nums">
                        <span className="text-[11px] text-slate-400">{axis.detailMetric}</span>
                        <span className={`font-bold ${toneToTextClass(axis.tone)}`}>
                          {axis.score}
                        </span>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-[#0B1120] border border-[#1E293B] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${toneToBarClass(axis.tone)}`}
                        style={{ width: `${axis.score}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Honest Projection Disclaimer + Methodology Collapsible */}
            <div className="border-t border-[#1E293B] pt-3 space-y-2">
              <button
                type="button"
                onClick={() => setShowMethodology((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <span>Cómo se calcula esta proyección determinista (sin minutos reales compartidos)</span>
                </span>
                {showMethodology ? (
                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
              {showMethodology && (
                <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3 text-[11px] text-slate-300 space-y-1.5 leading-relaxed">
                  <p>
                    <strong className="text-slate-100">Estimación táctica determinista:</strong> al
                    cruzar jugadores de distintas franquicias no existen minutos reales compartidos.
                    La proyección parte de la media NBA 2026–27 (<span className="font-mono">114.5</span>)
                    y combina el impacto individual real de cada jugador (<span className="font-mono">OffRtg/DefRtg</span>,{' '}
                    <span className="font-mono">TS%</span>, <span className="font-mono">GmSc</span>,{' '}
                    <span className="font-mono">3P%</span>, <span className="font-mono">AST/TOV</span>,{' '}
                    <span className="font-mono">BLK</span>, <span className="font-mono">STL</span> y estatura).
                  </p>
                  <p>
                    <strong className="text-slate-100">Penalización por uso de balón (Σ USG%):</strong>{' '}
                    en un quinteto NBA real el uso suma ~100%. Superar <span className="font-mono">115%</span>{' '}
                    activa aviso de solapamiento y superar <span className="font-mono">125%</span>{' '}
                    aplica rendimientos decrecientes progresivos en <span className="font-mono">OffRtg</span>.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* CBA 2026-27 Salary Cap & Aprons Bar */}
        {renderCbaBar(ev)}
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Top Toolbar: Mode Switcher, Real Team Starter Loader, 4 Presets & Dual PNG Export */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Single vs Compare Mode */}
            <div className="inline-flex items-center rounded-lg bg-[#0B1120] border border-[#1E293B] p-1">
              <button
                type="button"
                onClick={() => setMode('single')}
                className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  mode === 'single'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Quinteto Único</span>
              </button>
              <button
                type="button"
                onClick={handleOpenCompareMode}
                className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  mode === 'compare'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Scale className="w-3.5 h-3.5 shrink-0" />
                <span>Comparar A vs B</span>
              </button>
            </div>

            {mode === 'compare' && (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCloneAToB}
                  className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#1E293B] bg-[#0B1120] hover:border-slate-500 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  title="Copiar Quinteto A en B para cambiar 1 o 2 piezas y medir el diferencial exacto"
                >
                  <Copy className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <span>Clonar A → B</span>
                </button>
                <button
                  type="button"
                  onClick={handleSwapSides}
                  className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#1E293B] bg-[#0B1120] hover:border-slate-500 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  title="Intercambiar Quinteto A y Quinteto B"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>A ↔ B</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!allPlayersLoaded && (
              <span className="text-[11px] text-amber-300 font-mono">
                {loadingAllPlayers
                  ? 'Cargando liga completa…'
                  : `${players.length}/${totalLeaguePlayersAvailable || '~500'} jug.`}
              </span>
            )}
            <ExportImageButton
              onBuildImage={handleBuildExportPng}
              label={mode === 'compare' ? 'PNG Duelo A vs B' : 'PNG Quinteto'}
              disabled={!evalA.isComplete}
            />
          </div>
        </div>

        {/* Active Editing Side Selector (Compare Mode Only) */}
        {mode === 'compare' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]">
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditingSide('A')}
                className={`min-h-[32px] px-3 py-1 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  editingSide === 'A'
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200'
                }`}
              >
                Editando Quinteto A: {labelA}
              </button>
              <button
                type="button"
                onClick={() => setEditingSide('B')}
                className={`min-h-[32px] px-3 py-1 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  editingSide === 'B'
                    ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                    : 'bg-[#0B1120] border-[#1E293B] text-slate-400 hover:text-slate-200'
                }`}
              >
                Editando Quinteto B: {labelB}
              </button>
            </div>
            <span className="text-[11px] text-slate-400">
              Consejo: carga un titular real en A, pulsa «Clonar A → B» y cambia 1–2 piezas en B.
            </span>
          </div>
        )}

        {/* Load Real Team Starter + 4 Presets Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1E293B]">
          {/* Load Real Team Starting 5 */}
          <div className="flex items-center gap-2 min-w-0">
            <label
              htmlFor="whatif-team-select"
              className="text-xs font-medium text-slate-400 whitespace-nowrap shrink-0"
            >
              Titular real{mode === 'compare' ? ` (${activeSide})` : ''}:
            </label>
            <select
              id="whatif-team-select"
              value={activeBaseTeam}
              onChange={(e) => applyRealTeamToSide(e.target.value, activeSide)}
              className="min-h-[34px] rounded-lg bg-[#0B1120] border border-[#1E293B] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-orange-500"
            >
              <option value="">Elegir franquicia (30 equipos)…</option>
              {sortedTeams.map((t) => (
                <option key={t.id} value={t.abbreviation}>
                  {t.abbreviation} — {t.name} ({t.wins}-{t.losses})
                </option>
              ))}
            </select>
          </div>

          {/* 4 Instant Tactical Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 mr-1 whitespace-nowrap shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              Presets:
            </span>
            {WHAT_IF_PRESETS.map((preset) => {
              const isSelected = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPresetToSide(preset.id, activeSide)}
                  title={preset.descriptionEs}
                  className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-orange-500/15 border-orange-500/50 text-orange-300'
                      : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active 5-Player Slots Board */}
      {renderSlotsGrid(activeEval, activeSide)}

      {/* Single Mode Analytics OR Head-to-Head Comparison Dashboard */}
      {mode === 'single' ? (
        renderSingleAnalytics(evalA)
      ) : comparison ? (
        <div className="space-y-4">
          {/* Compact Dual Lineup Roster Overview (so all 10 players stay visible side-by-side) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { side: 'A' as const, ev: comparison.evalA, accent: 'text-emerald-400', border: editingSide === 'A' ? 'border-emerald-500/50' : 'border-[#1E293B]' },
              { side: 'B' as const, ev: comparison.evalB, accent: 'text-sky-400', border: editingSide === 'B' ? 'border-sky-500/50' : 'border-[#1E293B]' },
            ].map(({ side, ev, accent, border }) => (
              <div
                key={side}
                className={`bg-[#131C2E] border ${border} rounded-xl p-4 space-y-2.5`}
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E293B]">
                  <div className="min-w-0">
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${accent}`}>
                      Quinteto {side}
                    </span>
                    <h4 className="text-sm font-semibold text-slate-100 truncate">{ev.label}</h4>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums text-sm font-bold text-slate-100">
                      {formatSigned(ev.projectedNetRtg, 1)} NetRtg
                    </span>
                    {editingSide !== side && (
                      <button
                        type="button"
                        onClick={() => setEditingSide(side)}
                        className="px-2 py-1 rounded-md border border-[#1E293B] bg-[#0B1120] text-[11px] text-slate-300 hover:text-white whitespace-nowrap shrink-0"
                      >
                        Editar {side}
                      </button>
                    )}
                  </div>
                </div>
                <div className="divide-y divide-[#1E293B]">
                  {ev.slots.map((s) => (
                    <div
                      key={`${side}-row-${s.slotKey}`}
                      className="py-1.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[10px] text-slate-500 w-5 shrink-0">
                          {s.slotKey}
                        </span>
                        <TeamLogo abbr={s.player.teamAbbr} size="xs" />
                        <button
                          type="button"
                          onClick={() => onInspectEntity('player', s.player.id)}
                          className="font-medium text-slate-200 hover:text-orange-400 truncate"
                        >
                          {s.player.name}
                        </button>
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                        <span>{s.ptsPg.toFixed(1)}p</span>
                        <span>{s.fg3Pct.toFixed(0)}% 3P</span>
                        <span>{formatSalaryShort(s.salary2627)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSide(side);
                            setPickerTarget({ side, slotKey: s.slotKey });
                            setPickerQuery('');
                            setPickerTeamFilter('ALL');
                            setPickerPosFilter('ALL');
                          }}
                          className="text-orange-400 hover:text-orange-300 font-sans font-medium ml-1"
                        >
                          Cambiar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Head-to-Head Matchup Verdict & Win Probability Bar */}
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Veredicto del Duelo Directo A vs B
                </div>
                <h3 className="text-base font-bold text-slate-100">{comparison.headlineEs}</h3>
                <p className="text-xs text-slate-300">{comparison.keyEdgeEs}</p>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-xs text-slate-400">Ejes ganados</div>
                <div className="text-base font-bold text-slate-100">
                  <span className="text-emerald-400">{comparison.axesWonA}</span>
                  <span className="text-slate-500 mx-1">–</span>
                  <span className="text-sky-400">{comparison.axesWonB}</span>
                </div>
              </div>
            </div>

            {/* Win Probability Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="font-semibold text-emerald-400">
                  A · {comparison.evalA.label}: {comparison.winProbA.toFixed(0)}%
                </span>
                <span className="text-[11px] font-sans text-slate-400">
                  Probabilidad estimada en duelo directo
                </span>
                <span className="font-semibold text-sky-400">
                  {comparison.winProbB.toFixed(0)}% · {comparison.evalB.label} · B
                </span>
              </div>
              <div className="h-3 rounded-md bg-[#0B1120] border border-[#1E293B] overflow-hidden flex">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${comparison.winProbA}%` }}
                />
                <div
                  className="h-full bg-sky-500 transition-all duration-300"
                  style={{ width: `${comparison.winProbB}%` }}
                />
              </div>
            </div>

            {/* 4 Key Delta Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1 font-mono tabular-nums">
              <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3">
                <div className="text-[11px] font-sans text-slate-400">Δ NetRtg (A − B)</div>
                <div
                  className={`mt-1 text-lg font-bold ${
                    comparison.deltaNetRtg > 0.5
                      ? 'text-emerald-400'
                      : comparison.deltaNetRtg < -0.5
                      ? 'text-sky-400'
                      : 'text-slate-200'
                  }`}
                >
                  {formatSigned(comparison.deltaNetRtg, 1)}
                </div>
                <div className="text-[11px] text-slate-400">
                  {formatSigned(comparison.evalA.projectedNetRtg, 1)} vs{' '}
                  {formatSigned(comparison.evalB.projectedNetRtg, 1)}
                </div>
              </div>

              <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3">
                <div className="text-[11px] font-sans text-slate-400">Δ Sinergia (A − B)</div>
                <div
                  className={`mt-1 text-lg font-bold ${
                    comparison.deltaSynergyScore > 0
                      ? 'text-emerald-400'
                      : comparison.deltaSynergyScore < 0
                      ? 'text-sky-400'
                      : 'text-slate-200'
                  }`}
                >
                  {formatSigned(comparison.deltaSynergyScore, 0)} pts
                </div>
                <div className="text-[11px] text-slate-400">
                  {comparison.evalA.synergyScore} vs {comparison.evalB.synergyScore}
                </div>
              </div>

              <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3">
                <div className="text-[11px] font-sans text-slate-400">Equilibrio Σ USG%</div>
                <div className="mt-1 text-lg font-bold text-slate-100">
                  {comparison.evalA.totalUsgPct.toFixed(1)}%{' '}
                  <span className="text-xs font-normal text-slate-500">vs</span>{' '}
                  {comparison.evalB.totalUsgPct.toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-400">
                  Δ {formatSigned(comparison.deltaUsgPct, 1)}% uso
                </div>
              </div>

              <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3">
                <div className="text-[11px] font-sans text-slate-400">Δ Masa Salarial 26–27</div>
                <div className="mt-1 text-lg font-bold text-slate-100">
                  {formatSignedSalaryShort(comparison.deltaSalary)}
                </div>
                <div className="text-[11px] text-slate-400">
                  {comparison.evalA.cba.pctOfCap.toFixed(0)}% vs{' '}
                  {comparison.evalB.cba.pctOfCap.toFixed(0)}% del Cap
                </div>
              </div>
            </div>

            {/* 5-Axis Head-to-Head Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1E293B] text-slate-400 text-[11px]">
                    <th className="py-2 pr-3 text-left font-medium">Eje Táctico</th>
                    <th className="py-2 px-3 text-right font-medium text-emerald-400">
                      A · {comparison.evalA.label}
                    </th>
                    <th className="py-2 px-3 text-center font-medium">Δ</th>
                    <th className="py-2 pl-3 text-left font-medium text-sky-400">
                      B · {comparison.evalB.label}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]">
                  {comparison.axisComparisons.map((ax) => (
                    <tr key={ax.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-200 whitespace-nowrap">
                        {ax.label}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            ax.winner === 'A'
                              ? 'font-bold text-emerald-400'
                              : 'text-slate-300'
                          }
                        >
                          {ax.scoreA}
                        </span>
                        <span className="block text-[10px] text-slate-500">{ax.detailA}</span>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                        <span
                          className={`font-semibold ${
                            ax.winner === 'A'
                              ? 'text-emerald-400'
                              : ax.winner === 'B'
                              ? 'text-sky-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {ax.delta === 0 ? '=' : formatSigned(ax.delta, 0)}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3 text-left font-mono tabular-nums">
                        <span
                          className={
                            ax.winner === 'B' ? 'font-bold text-sky-400' : 'text-slate-300'
                          }
                        >
                          {ax.scoreB}
                        </span>
                        <span className="block text-[10px] text-slate-500">{ax.detailB}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* CBA Bars for both A & B */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {renderCbaBar(comparison.evalA, `CBA 2026–27 · Quinteto A (${comparison.evalA.label})`)}
            {renderCbaBar(comparison.evalB, `CBA 2026–27 · Quinteto B (${comparison.evalB.label})`)}
          </div>
        </div>
      ) : null}

      {/* Player Swap Picker Modal */}
      {pickerTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setPickerTarget(null)}
        >
          <div
            className="w-full max-w-2xl bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#1E293B]">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Elegir pieza para puesto {pickerTarget.slotKey}
                  {mode === 'compare' ? ` (Quinteto ${pickerTarget.side})` : ''}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Busca entre los {players.length} jugadores NBA activos de la temporada 2026–27.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#182338] transition-colors"
                aria-label="Cerrar selector de jugador"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search & Filters */}
            <div className="p-3 border-b border-[#1E293B] bg-[#0B1120] flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={pickerInputRef}
                  type="text"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Buscar por nombre o equipo (ej. Wembanyama, BOS)…"
                  className="w-full min-h-[36px] pl-8 pr-3 py-1.5 rounded-lg bg-[#131C2E] border border-[#1E293B] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                />
              </div>

              <select
                value={pickerTeamFilter}
                onChange={(e) => setPickerTeamFilter(e.target.value)}
                className="min-h-[36px] rounded-lg bg-[#131C2E] border border-[#1E293B] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-orange-500"
              >
                <option value="ALL">30 equipos</option>
                {sortedTeams.map((t) => (
                  <option key={t.id} value={t.abbreviation}>
                    {t.abbreviation}
                  </option>
                ))}
              </select>

              <div className="inline-flex items-center rounded-lg bg-[#131C2E] border border-[#1E293B] p-0.5">
                {[
                  { id: 'ALL', label: 'Todos' },
                  { id: 'G', label: 'Bases/Esc.' },
                  { id: 'F', label: 'Aleros' },
                  { id: 'C', label: 'Pívots' },
                ].map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => setPickerPosFilter(pos.id)}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      pickerPosFilter === pos.id
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Candidate List */}
            <div className="overflow-y-auto divide-y divide-[#1E293B] flex-1">
              {pickerCandidates.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No se encontraron jugadores con esos filtros.
                </div>
              ) : (
                pickerCandidates.map(({ player, alreadyInLineup, salary }) => (
                  <button
                    key={player.id}
                    type="button"
                    disabled={alreadyInLineup}
                    onClick={() => handleSelectPlayerForSlot(player)}
                    className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                      alreadyInLineup
                        ? 'opacity-45 cursor-not-allowed bg-[#0B1120]/40'
                        : 'hover:bg-[#182338]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerAvatar
                        playerId={player.id}
                        name={player.name}
                        headshotUrl={player.headshotUrl}
                        teamAbbr={player.teamAbbr}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {player.name}
                          {alreadyInLineup && (
                            <span className="ml-2 text-[10px] font-normal text-amber-300">
                              (ya en este quinteto)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {player.teamAbbr} · {player.position || '—'} ·{' '}
                          {player.height || '—'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] shrink-0">
                      <div className="text-right">
                        <div className="text-slate-100 font-semibold">
                          {(player.ptsAvg ?? 0).toFixed(1)} PTS · {(player.rebAvg ?? 0).toFixed(1)} REB ·{' '}
                          {(player.astAvg ?? 0).toFixed(1)} AST
                        </div>
                        <div className="text-slate-400">
                          3P {(player.fg3Pct ?? 0).toFixed(1)}% · USG {(player.usgAvg ?? 0).toFixed(1)}%
                          {salary ? ` · ${formatSalaryShort(salary)}` : ''}
                        </div>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

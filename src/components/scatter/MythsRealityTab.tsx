import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Scale,
  Search,
  Shield,
  Star,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  NbaClutchEntry,
  NbaDefenseHustleEntry,
  NbaScoringSplitsEntry,
  PlayerSummary,
  TeamSummary,
} from '../../types/nba';
import type { IndexedZeroCostAnalytics } from '../../utils/zeroCostClient';
import {
  MYTH_CATEGORY_LABELS,
  MYTH_VERDICT_META,
  buildLeagueMythsRealityReport,
  evaluatePlayerMyths,
  evaluateTeamMyths,
  type MythAdvancedPlayerLayers,
  type MythCategoryId,
  type MythCheckResult,
  type MythVerdict,
} from '../../utils/mythsRealityEngine';
import { swrFetchJson } from '../../utils/swrHttpClient';
import {
  buildTableSnapshotBlob,
  type SnapshotCellTone,
  type TableSnapshotColumn,
  type TableSnapshotRow,
} from '../../utils/exportImageCard';
import { normalizeSearchText } from '../../utils/analytics';
import { ExportImageButton } from '../ExportImageButton';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';

export interface MythNavigationTarget {
  entityType: 'team' | 'player';
  entityId: string;
  teamAbbr?: string;
  nonce: number;
}

interface MythsRealityTabProps {
  teams: TeamSummary[];
  players: PlayerSummary[];
  zeroCostData: IndexedZeroCostAnalytics | null;
  seasonToken?: string;
  watchlistIds: Set<string>;
  onInspectEntity: (type: 'player' | 'team', id: string) => void;
  initialTarget?: MythNavigationTarget | null;
}

type ViewMode = 'radar' | 'audit';
type EntityScopeFilter = 'all' | 'team' | 'player';
type VerdictFilter = 'all' | MythVerdict;
type CategoryFilter = 'all' | MythCategoryId;

function verdictClasses(verdict: MythVerdict): {
  text: string;
  surface: string;
  Icon: typeof CheckCircle2;
  tone: SnapshotCellTone;
} {
  if (verdict === 'confirmed') {
    return {
      text: 'text-emerald-400',
      surface: 'bg-emerald-500/10 border-emerald-500/30',
      Icon: CheckCircle2,
      tone: 'positive',
    };
  }
  if (verdict === 'busted') {
    return {
      text: 'text-rose-400',
      surface: 'bg-rose-500/10 border-rose-500/30',
      Icon: XCircle,
      tone: 'negative',
    };
  }
  return {
    text: 'text-amber-300',
    surface: 'bg-amber-500/10 border-amber-500/30',
    Icon: HelpCircle,
    tone: 'warning',
  };
}

function metricToneText(tone?: SnapshotCellTone): string {
  switch (tone) {
    case 'positive':
      return 'text-emerald-400';
    case 'negative':
      return 'text-rose-400';
    case 'warning':
      return 'text-amber-300';
    case 'accent':
      return 'text-orange-400';
    case 'sky':
      return 'text-sky-400';
    case 'muted':
      return 'text-slate-500';
    default:
      return 'text-slate-100';
  }
}

export default function MythsRealityTab({
  teams,
  players,
  zeroCostData,
  seasonToken = '2027',
  watchlistIds,
  onInspectEntity,
  initialTarget = null,
}: MythsRealityTabProps) {
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    initialTarget?.entityId ? 'audit' : 'radar'
  );
  const [scopeFilter, setScopeFilter] = useState<EntityScopeFilter>('all');
  const [verdictFilter, setVerdictFilter] = useState<VerdictFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [onlyWatchlist, setOnlyWatchlist] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Entity Audit Selector state
  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [teams]
  );
  const qualifiedPlayers = useMemo(
    () =>
      [...players]
        .filter((p) => (p.gamesPlayed || p.games.length) >= 5 && (p.minutesAvg || 0) >= 12)
        .sort((a, b) => (b.ptsAvg || 0) - (a.ptsAvg || 0)),
    [players]
  );

  const [auditEntityType, setAuditEntityType] = useState<'team' | 'player'>(() =>
    initialTarget?.entityType || 'team'
  );
  const [auditTeamId, setAuditTeamId] = useState<string>(() => {
    if (initialTarget?.entityType === 'team') return initialTarget.entityId;
    return sortedTeams[0]?.id || '';
  });
  const [auditPlayerId, setAuditPlayerId] = useState<string>(() => {
    if (initialTarget?.entityType === 'player') return initialTarget.entityId;
    return qualifiedPlayers[0]?.id || '';
  });
  const [auditSearch, setAuditSearch] = useState<string>('');

  // Sync external deep link from Entity Inspector or Cmd+K
  useEffect(() => {
    if (!initialTarget) return;
    if (!initialTarget.entityId) {
      setViewMode('radar');
      return;
    }
    setViewMode('audit');
    setAuditEntityType(initialTarget.entityType);
    if (initialTarget.entityType === 'team') {
      const match =
        teams.find((t) => String(t.id) === String(initialTarget.entityId)) ||
        (initialTarget.teamAbbr
          ? teams.find(
              (t) =>
                String(t.abbreviation || '').toUpperCase() ===
                initialTarget.teamAbbr!.toUpperCase()
            )
          : undefined);
      if (match) setAuditTeamId(match.id);
    } else {
      const match = players.find(
        (p) => String(p.id) === String(initialTarget.entityId)
      );
      if (match) setAuditPlayerId(match.id);
    }
  }, [initialTarget, teams, players]);

  // Lazy-fetch player advanced layers (clutch, scoring, defense_hustle) via shared SWR cache
  const [advancedLayers, setAdvancedLayers] = useState<MythAdvancedPlayerLayers>({});
  const [loadingLayers, setLoadingLayers] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoadingLayers(true);
    Promise.all([
      swrFetchJson<{ items?: NbaClutchEntry[] }>({
        key: `myths:clutch:player:${seasonToken}`,
        url: `/api/nba/advanced/players?category=clutch&season=${encodeURIComponent(
          seasonToken
        )}`,
        freshTtlMs: 30 * 60 * 1000,
      }).catch(() => ({ items: [] as NbaClutchEntry[] })),
      swrFetchJson<{ items?: NbaScoringSplitsEntry[] }>({
        key: `myths:scoring:player:${seasonToken}`,
        url: `/api/nba/advanced/players?category=scoring&season=${encodeURIComponent(
          seasonToken
        )}`,
        freshTtlMs: 30 * 60 * 1000,
      }).catch(() => ({ items: [] as NbaScoringSplitsEntry[] })),
      swrFetchJson<{ items?: NbaDefenseHustleEntry[] }>({
        key: `myths:defhustle:player:${seasonToken}`,
        url: `/api/nba/advanced/players?category=defense_hustle&season=${encodeURIComponent(
          seasonToken
        )}`,
        freshTtlMs: 30 * 60 * 1000,
      }).catch(() => ({ items: [] as NbaDefenseHustleEntry[] })),
    ])
      .then(([clutchRes, scoringRes, defRes]) => {
        if (!active) return;
        const clutchByPlayerId: Record<string, NbaClutchEntry> = {};
        for (const r of clutchRes?.items || []) {
          if (r?.entityId) clutchByPlayerId[String(r.entityId)] = r;
        }
        const scoringByPlayerId: Record<string, NbaScoringSplitsEntry> = {};
        for (const r of scoringRes?.items || []) {
          if (r?.entityId) scoringByPlayerId[String(r.entityId)] = r;
        }
        const defHustleByPlayerId: Record<string, NbaDefenseHustleEntry> = {};
        for (const r of defRes?.items || []) {
          if (r?.entityId) defHustleByPlayerId[String(r.entityId)] = r;
        }
        setAdvancedLayers({
          clutchByPlayerId,
          scoringByPlayerId,
          defHustleByPlayerId,
        });
      })
      .finally(() => {
        if (active) setLoadingLayers(false);
      });

    return () => {
      active = false;
    };
  }, [seasonToken]);

  const report = useMemo(
    () =>
      buildLeagueMythsRealityReport(teams, players, zeroCostData, advancedLayers),
    [teams, players, zeroCostData, advancedLayers]
  );

  // Filtered Global Radar list
  const filteredRadar = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    const source =
      q || onlyWatchlist || scopeFilter !== 'all' || verdictFilter !== 'all' || categoryFilter !== 'all'
        ? report.allMyths
        : report.topLeagueRadar;

    const out: MythCheckResult[] = [];
    const perEntity = new Map<string, number>();

    for (const m of source) {
      if (scopeFilter !== 'all' && m.entityType !== scopeFilter) continue;
      if (verdictFilter !== 'all' && m.verdict !== verdictFilter) continue;
      if (categoryFilter !== 'all' && m.category !== categoryFilter) continue;
      if (onlyWatchlist) {
        const key = `${m.entityType}:${m.entityId}`;
        const teamKey = `team:${
          teams.find((t) => String(t.abbreviation || '').toUpperCase() === m.teamAbbr)?.id || ''
        }`;
        if (!watchlistIds.has(key) && !watchlistIds.has(teamKey)) continue;
      }
      if (q) {
        const hay = normalizeSearchText(
          `${m.entityName} ${m.teamAbbr} ${m.claimQuestionEs} ${m.headlineEs} ${m.categoryLabelEs}`
        );
        if (!hay.includes(q)) continue;
      }

      const entityKey = `${m.entityType}:${m.entityId}`;
      const count = perEntity.get(entityKey) || 0;
      if (!q && count >= 2) continue;
      perEntity.set(entityKey, count + 1);
      out.push(m);
      if (out.length >= 36) break;
    }
    return out;
  }, [
    report,
    searchQuery,
    onlyWatchlist,
    scopeFilter,
    verdictFilter,
    categoryFilter,
    watchlistIds,
    teams,
  ]);

  // Selected entity audit dossier
  const selectedAuditTeam = useMemo(
    () => teams.find((t) => t.id === auditTeamId) || sortedTeams[0] || null,
    [teams, sortedTeams, auditTeamId]
  );
  const selectedAuditPlayer = useMemo(
    () => players.find((p) => p.id === auditPlayerId) || qualifiedPlayers[0] || null,
    [players, qualifiedPlayers, auditPlayerId]
  );

  const filteredAuditEntities = useMemo(() => {
    const q = normalizeSearchText(auditSearch);
    if (auditEntityType === 'team') {
      return sortedTeams.filter((t) =>
        !q
          ? true
          : normalizeSearchText(`${t.name} ${t.abbreviation}`).includes(q)
      );
    }
    return qualifiedPlayers
      .filter((p) =>
        !q
          ? true
          : normalizeSearchText(`${p.name} ${p.teamAbbr} ${p.teamName}`).includes(q)
      )
      .slice(0, 80);
  }, [auditEntityType, auditSearch, sortedTeams, qualifiedPlayers]);

  const auditDossierMyths = useMemo(() => {
    if (auditEntityType === 'team' && selectedAuditTeam) {
      return evaluateTeamMyths(selectedAuditTeam, teams, players, zeroCostData);
    }
    if (auditEntityType === 'player' && selectedAuditPlayer) {
      return evaluatePlayerMyths(
        selectedAuditPlayer,
        teams,
        zeroCostData,
        advancedLayers
      );
    }
    return [];
  }, [
    auditEntityType,
    selectedAuditTeam,
    selectedAuditPlayer,
    teams,
    players,
    zeroCostData,
    advancedLayers,
  ]);

  const handleOpenAudit = useCallback((m: MythCheckResult) => {
    setViewMode('audit');
    setAuditEntityType(m.entityType);
    if (m.entityType === 'team') {
      setAuditTeamId(m.entityId);
    } else {
      setAuditPlayerId(m.entityId);
    }
  }, []);

  // PNG Dual Export helper for a single Myth Card
  const buildSingleMythPng = useCallback(async (m: MythCheckResult) => {
    const vMeta = MYTH_VERDICT_META[m.verdict];
    const columns: TableSnapshotColumn[] = [
      { key: 'val', label: 'Dato Real', align: 'right', widthWeight: 1.0 },
      { key: 'bench', label: 'Referencia NBA', align: 'right', widthWeight: 1.1 },
    ];
    const rows: TableSnapshotRow[] = m.evidenceMetrics.map((ev, idx) => ({
      rank: idx + 1,
      teamAbbr: m.teamAbbr,
      entityName: ev.label,
      cells: {
        val: { text: ev.value, tone: ev.tone || 'neutral' },
        bench: { text: ev.benchmark || '—', tone: 'muted' },
      },
    }));

    return buildTableSnapshotBlob({
      filename: `mito-vs-realidad-${m.teamAbbr.toLowerCase()}-${m.checkerId}`,
      categoryTag: `Mitos vs Realidad · ${m.categoryLabelEs}`,
      title: m.claimQuestionEs,
      subtitle: `${m.entityName} (${m.teamAbbr}) · Muestra: ${m.sampleLabelEs}`,
      entityColumnLabel: 'Evidencia Estadística',
      entityColumnWeight: 2.0,
      showRank: false,
      kpis: [
        {
          label: 'Veredicto Oficial',
          value: vMeta.labelEs,
          sublabel: m.categoryLabelEs,
          tone: vMeta.tone,
        },
        {
          label: 'Entidad',
          value: m.entityName,
          sublabel: m.teamAbbr,
          tone: 'accent',
        },
        {
          label: 'Muestra',
          value: m.sampleLabelEs,
          tone: 'neutral',
        },
      ],
      columns,
      rows,
      editorialVerdict: `${vMeta.labelEs}: ${m.headlineEs}. ${m.explanationEs}`,
      editorialVerdictLabel: 'VEREDICTO MITOS VS REALIDAD · RADARNBA',
      editorialVerdictTone: vMeta.tone,
      footerNote: 'Verificación determinista 100 % basada en datos reales NBA 2026–27',
    });
  }, []);

  // PNG Dual Export for Global Radar OR Full Entity Dossier
  const buildActiveViewPng = useCallback(async () => {
    if (viewMode === 'audit') {
      const entityName =
        auditEntityType === 'team'
          ? selectedAuditTeam?.name || 'Franquicia NBA'
          : selectedAuditPlayer?.name || 'Jugador NBA';
      const entityAbbr =
        auditEntityType === 'team'
          ? selectedAuditTeam?.abbreviation || 'NBA'
          : selectedAuditPlayer?.teamAbbr || 'NBA';

      const columns: TableSnapshotColumn[] = [
        { key: 'verdict', label: 'Veredicto', align: 'right', widthWeight: 1.0 },
        { key: 'ev1', label: 'Evidencia #1', align: 'right', widthWeight: 1.1 },
        { key: 'ev2', label: 'Evidencia #2', align: 'right', widthWeight: 1.1 },
      ];
      const rows: TableSnapshotRow[] = auditDossierMyths.map((m, idx) => {
        const vm = MYTH_VERDICT_META[m.verdict];
        return {
          rank: idx + 1,
          teamAbbr: m.teamAbbr,
          entityName: m.claimQuestionEs,
          entitySubtext: m.headlineEs,
          cells: {
            verdict: { text: vm.shortEs, tone: vm.tone },
            ev1: {
              text: m.evidenceMetrics[0]?.value || '—',
              subtext: m.evidenceMetrics[0]?.label,
              tone: m.evidenceMetrics[0]?.tone || 'neutral',
            },
            ev2: {
              text: m.evidenceMetrics[1]?.value || '—',
              subtext: m.evidenceMetrics[1]?.label,
              tone: m.evidenceMetrics[1]?.tone || 'neutral',
            },
          },
        };
      });

      const lead = auditDossierMyths[0];
      return buildTableSnapshotBlob({
        filename: `expediente-mitos-${entityAbbr.toLowerCase()}`,
        categoryTag: 'Expediente Completo · Mitos vs Realidad NBA',
        title: `${entityName} (${entityAbbr})`,
        subtitle: `${auditDossierMyths.length} narrativas contrastadas con datos reales 2026–27`,
        entityColumnLabel: 'Narrativa Auditada',
        entityColumnWeight: 2.3,
        showRank: true,
        kpis: [
          {
            label: 'Realidades',
            value: String(
              auditDossierMyths.filter((x) => x.verdict === 'confirmed').length
            ),
            tone: 'positive',
          },
          {
            label: 'Mitos Desmontados',
            value: String(
              auditDossierMyths.filter((x) => x.verdict === 'busted').length
            ),
            tone: 'negative',
          },
          {
            label: 'Con Matices',
            value: String(
              auditDossierMyths.filter((x) => x.verdict === 'nuanced').length
            ),
            tone: 'warning',
          },
        ],
        columns,
        rows,
        editorialVerdict: lead
          ? `${MYTH_VERDICT_META[lead.verdict].labelEs} — ${lead.headlineEs}.`
          : `Expediente completo de ${entityName} sobre datos reales 2026–27.`,
        editorialVerdictLabel: 'CONCLUSIÓN PRINCIPAL · RADARNBA',
        editorialVerdictTone: lead ? MYTH_VERDICT_META[lead.verdict].tone : 'accent',
      });
    }

    // Global Radar Top 12 PNG
    const topRows = filteredRadar.slice(0, 12);
    const columns: TableSnapshotColumn[] = [
      { key: 'cat', label: 'Eje', align: 'right', widthWeight: 0.85 },
      { key: 'verdict', label: 'Veredicto', align: 'right', widthWeight: 1.0 },
      { key: 'proof', label: 'Dato Clave', align: 'right', widthWeight: 1.2 },
    ];
    const rows: TableSnapshotRow[] = topRows.map((m, idx) => {
      const vm = MYTH_VERDICT_META[m.verdict];
      return {
        rank: idx + 1,
        teamAbbr: m.teamAbbr,
        entityName: `${m.entityName} — ${m.claimQuestionEs}`,
        entitySubtext: m.headlineEs,
        cells: {
          cat: { text: m.categoryLabelEs, tone: 'muted' },
          verdict: { text: vm.shortEs, tone: vm.tone },
          proof: {
            text: m.evidenceMetrics[0]?.value || '—',
            subtext: m.evidenceMetrics[0]?.label,
            tone: m.evidenceMetrics[0]?.tone || 'neutral',
          },
        },
      };
    });

    const lead = topRows[0];
    return buildTableSnapshotBlob({
      filename: 'radar-mitos-vs-realidad-nba',
      categoryTag: 'Verificador Automático · Mitos vs Realidad NBA',
      title: 'Radar Global de Narrativas NBA (2026–27)',
      subtitle: `${report.summaryCounts.teamsEvaluated} franquicias y ${report.summaryCounts.playersEvaluated} jugadores auditados`,
      entityColumnLabel: 'Entidad y Narrativa',
      entityColumnWeight: 2.5,
      showRank: true,
      kpis: [
        {
          label: 'Mitos Desmontados',
          value: String(report.summaryCounts.busted),
          tone: 'negative',
        },
        {
          label: 'Realidades Confirmadas',
          value: String(report.summaryCounts.confirmed),
          tone: 'positive',
        },
        {
          label: 'Con Matices',
          value: String(report.summaryCounts.nuanced),
          tone: 'warning',
        },
      ],
      columns,
      rows,
      editorialVerdict: lead
        ? `Hallazgo #1: ${lead.entityName} — ${lead.headlineEs} (${MYTH_VERDICT_META[lead.verdict].labelEs}).`
        : 'Auditoría determinista de narrativas NBA 2026–27.',
      editorialVerdictLabel: 'RADAR MITOS VS REALIDAD · RADARNBA',
      editorialVerdictTone: lead ? MYTH_VERDICT_META[lead.verdict].tone : 'accent',
    });
  }, [
    viewMode,
    auditEntityType,
    selectedAuditTeam,
    selectedAuditPlayer,
    auditDossierMyths,
    filteredRadar,
    report.summaryCounts,
  ]);

  const renderMythCard = (m: MythCheckResult, showAuditButton: boolean) => {
    const style = verdictClasses(m.verdict);
    const Icon = style.Icon;
    return (
      <article
        key={m.id}
        className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 flex flex-col justify-between gap-3.5"
      >
        <div className="space-y-2.5">
          {/* Quiet unboxed metadata line */}
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span className="font-medium text-slate-300">{m.categoryLabelEs}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{m.sampleLabelEs}</span>
            </div>
            <div className="shrink-0">
              <ExportImageButton
                label="PNG"
                compactOnMobile
                title={`Exportar tarjeta de ${m.entityName} en PNG dual`}
                onBuildImage={() => buildSingleMythPng(m)}
              />
            </div>
          </div>

          {/* Entity Identity + Claim Question */}
          <div className="flex items-start gap-2.5">
            {m.entityType === 'team' ? (
              <TeamLogo abbr={m.teamAbbr} teamId={m.entityId} size="sm" />
            ) : (
              <PlayerAvatar
                playerId={m.entityId}
                name={m.entityName}
                teamAbbr={m.teamAbbr}
                size="sm"
              />
            )}
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onInspectEntity(m.entityType, m.entityId)}
                className="text-xs font-semibold text-slate-300 hover:text-orange-300 transition-colors text-left truncate block"
              >
                {m.entityName} ({m.teamAbbr})
              </button>
              <h4 className="text-sm font-bold text-slate-100 leading-snug mt-0.5">
                {m.claimQuestionEs}
              </h4>
            </div>
          </div>

          {/* Explicit Verdict Bar (color + icon + explicit text label) */}
          <div
            className={`px-3 py-2 rounded-md border flex items-start gap-2 ${style.surface}`}
          >
            <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.text}`} />
            <div className="min-w-0">
              <div className={`text-[11px] font-bold tracking-wide ${style.text}`}>
                {m.verdictLabelEs}
              </div>
              <p className="text-xs font-semibold text-slate-100 mt-0.5 leading-snug">
                {m.headlineEs}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">{m.explanationEs}</p>

          {/* Claim-to-Proof Adjacency: 3 Evidence KPIs */}
          <div className="grid grid-cols-3 bg-[#0B1120] border border-[#1E293B] rounded-lg divide-x divide-[#1E293B]">
            {m.evidenceMetrics.slice(0, 3).map((ev) => (
              <div key={ev.label} className="p-2.5 min-w-0">
                <div className="text-[10px] text-slate-400 truncate">{ev.label}</div>
                <div
                  className={`font-mono tabular-nums text-xs font-bold mt-0.5 truncate ${metricToneText(
                    ev.tone
                  )}`}
                >
                  {ev.value}
                </div>
                {ev.benchmark && (
                  <div className="text-[10px] font-mono tabular-nums text-slate-500 truncate mt-0.5">
                    {ev.benchmark}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Action Footer */}
        <div className="pt-2.5 border-t border-[#1E293B] flex items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => onInspectEntity(m.entityType, m.entityId)}
            className="text-slate-400 hover:text-orange-300 font-medium transition-colors"
          >
            Abrir ficha completa →
          </button>
          {showAuditButton && (
            <button
              type="button"
              onClick={() => handleOpenAudit(m)}
              className="inline-flex items-center gap-1 text-orange-400 hover:text-orange-300 font-semibold transition-colors"
            >
              <span>Auditar {m.entityType === 'team' ? 'equipo' : 'jugador'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      {/* Executive 4-KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        <div className="p-3.5 sm:p-4">
          <div className="text-xs text-slate-400">Mitos Desmontados</div>
          <div className="font-mono tabular-nums text-xl font-bold text-rose-400 mt-1">
            {report.summaryCounts.busted}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Narrativas desmentidas por los datos
          </div>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="text-xs text-slate-400">Realidades Confirmadas</div>
          <div className="font-mono tabular-nums text-xl font-bold text-emerald-400 mt-1">
            {report.summaryCounts.confirmed}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Tendencias sólidas con respaldo real
          </div>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="text-xs text-slate-400">Con Matices</div>
          <div className="font-mono tabular-nums text-xl font-bold text-amber-300 mt-1">
            {report.summaryCounts.nuanced}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Lecturas intermedias o muestra mixta
          </div>
        </div>
        <div className="p-3.5 sm:p-4">
          <div className="text-xs text-slate-400">Cobertura Auditada</div>
          <div className="font-mono tabular-nums text-xl font-bold text-slate-100 mt-1">
            {report.summaryCounts.teamsEvaluated} Eq · {report.summaryCounts.playersEvaluated} Jug
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
            <span>12 verificadores deterministas</span>
            {loadingLayers && (
              <Loader2 className="w-3 h-3 text-orange-400 animate-spin" />
            )}
          </div>
        </div>
      </div>

      {/* Unified Control Bar */}
      <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Primary Mode Switch: Radar Global vs Entity Audit */}
          <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('radar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'radar'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Radar Global de Liga</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('audit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'audit'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Auditar Equipo o Jugador</span>
            </button>
          </div>

          <ExportImageButton
            label={viewMode === 'audit' ? 'Exportar Expediente PNG' : 'Exportar Radar PNG'}
            compactOnMobile
            title="Descargar informe de Mitos vs Realidad en PNG dual con veredicto editorial"
            onBuildImage={buildActiveViewPng}
          />
        </div>

        {/* Mode-specific filters */}
        {viewMode === 'radar' ? (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1E293B]">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar equipo, jugador o mito (ej. triple, clutch, BOS)..."
                className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#0B1120] border border-[#334155] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
              />
            </div>

            {/* Scope segmented filter */}
            <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'team', label: 'Equipos' },
                  { id: 'player', label: 'Jugadores' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScopeFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    scopeFilter === opt.id
                      ? 'bg-[#1E293B] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Verdict selector */}
            <select
              value={verdictFilter}
              onChange={(e) => setVerdictFilter(e.target.value as VerdictFilter)}
              aria-label="Filtrar por veredicto"
              className="h-9 px-2.5 rounded-lg bg-[#0B1120] border border-[#334155] text-xs text-slate-200 focus:outline-none focus:border-orange-500"
            >
              <option value="all">Todos los veredictos</option>
              <option value="busted">Mito desmontado</option>
              <option value="confirmed">Realidad confirmada</option>
              <option value="nuanced">Con matices</option>
            </select>

            {/* Category selector */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
              aria-label="Filtrar por categoría"
              className="h-9 px-2.5 rounded-lg bg-[#0B1120] border border-[#334155] text-xs text-slate-200 focus:outline-none focus:border-orange-500"
            >
              <option value="all">Todas las temáticas</option>
              {(Object.keys(MYTH_CATEGORY_LABELS) as MythCategoryId[]).map((cat) => (
                <option key={cat} value={cat}>
                  {MYTH_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOnlyWatchlist((v) => !v)}
              className={`h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                onlyWatchlist
                  ? 'bg-orange-500/20 border-orange-500/50 text-orange-300'
                  : 'bg-[#0B1120] border-[#334155] text-slate-300 hover:text-white'
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              <span>Mi NBA</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#1E293B]">
            <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setAuditEntityType('team');
                  setAuditSearch('');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  auditEntityType === 'team'
                    ? 'bg-[#1E293B] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Franquicia (30)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuditEntityType('player');
                  setAuditSearch('');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  auditEntityType === 'player'
                    ? 'bg-[#1E293B] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Jugador NBA</span>
              </button>
            </div>

            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder={
                  auditEntityType === 'team'
                    ? 'Filtrar franquicia...'
                    : 'Filtrar jugador por nombre o equipo...'
                }
                className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#0B1120] border border-[#334155] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
              />
            </div>

            {auditEntityType === 'team' ? (
              <select
                value={selectedAuditTeam?.id || ''}
                onChange={(e) => setAuditTeamId(e.target.value)}
                aria-label="Elegir franquicia a auditar"
                className="h-9 px-3 rounded-lg bg-[#0B1120] border border-[#334155] text-xs font-semibold text-slate-100 focus:outline-none focus:border-orange-500 min-w-[220px]"
              >
                {(filteredAuditEntities as TeamSummary[]).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.wins}-{t.losses})
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={selectedAuditPlayer?.id || ''}
                onChange={(e) => setAuditPlayerId(e.target.value)}
                aria-label="Elegir jugador a auditar"
                className="h-9 px-3 rounded-lg bg-[#0B1120] border border-[#334155] text-xs font-semibold text-slate-100 focus:outline-none focus:border-orange-500 min-w-[240px]"
              >
                {(filteredAuditEntities as PlayerSummary[]).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.teamAbbr} · {(p.ptsAvg || 0).toFixed(1)} PTS)
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </section>

      {/* Main Content Area */}
      {viewMode === 'radar' ? (
        filteredRadar.length === 0 ? (
          <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-200">
              No hay narrativas que coincidan con estos filtros
            </p>
            <p className="text-xs text-slate-400">
              Prueba a ampliar la temática, desactivar Mi NBA o limpiar el buscador.
            </p>
            <button
              type="button"
              onClick={() => {
                setScopeFilter('all');
                setVerdictFilter('all');
                setCategoryFilter('all');
                setOnlyWatchlist(false);
                setSearchQuery('');
              }}
              className="mt-2 px-3 py-1.5 rounded-lg bg-orange-500 text-slate-950 text-xs font-semibold hover:bg-orange-400 transition-colors"
            >
              Restablecer filtros
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredRadar.map((m) => renderMythCard(m, true))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          {/* Entity Audit Banner */}
          {auditEntityType === 'team' && selectedAuditTeam && (
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <TeamLogo
                  abbr={selectedAuditTeam.abbreviation}
                  teamId={selectedAuditTeam.id}
                  size="md"
                />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-100 truncate">
                    Expediente Mitos vs Realidad · {selectedAuditTeam.name}
                  </h3>
                  <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    {selectedAuditTeam.wins}-{selectedAuditTeam.losses} · NetRtg{' '}
                    {(selectedAuditTeam.netRtg ?? selectedAuditTeam.differential) >= 0 ? '+' : ''}
                    {(selectedAuditTeam.netRtg ?? selectedAuditTeam.differential).toFixed(1)} ·{' '}
                    {auditDossierMyths.length} verificaciones activas
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onInspectEntity('team', selectedAuditTeam.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1120] border border-[#334155] text-xs font-semibold text-slate-200 hover:border-orange-500/60 hover:text-orange-300 transition-colors"
              >
                <span>Abrir ficha de equipo</span>
                <ArrowRight className="w-3.5 h-3.5 text-orange-400" />
              </button>
            </div>
          )}

          {auditEntityType === 'player' && selectedAuditPlayer && (
            <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <PlayerAvatar
                  playerId={selectedAuditPlayer.id}
                  name={selectedAuditPlayer.name}
                  teamAbbr={selectedAuditPlayer.teamAbbr}
                  size="md"
                />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-100 truncate">
                    Expediente Mitos vs Realidad · {selectedAuditPlayer.name}
                  </h3>
                  <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    {selectedAuditPlayer.teamAbbr} ·{' '}
                    {(selectedAuditPlayer.ptsAvg || 0).toFixed(1)} PTS ·{' '}
                    {(selectedAuditPlayer.tsPct || 0).toFixed(1)}% TS ·{' '}
                    {auditDossierMyths.length} verificaciones activas
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onInspectEntity('player', selectedAuditPlayer.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1120] border border-[#334155] text-xs font-semibold text-slate-200 hover:border-orange-500/60 hover:text-orange-300 transition-colors"
              >
                <span>Abrir ficha de jugador</span>
                <ArrowRight className="w-3.5 h-3.5 text-orange-400" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {auditDossierMyths.map((m) => renderMythCard(m, false))}
          </div>
        </div>
      )}
    </div>
  );
}

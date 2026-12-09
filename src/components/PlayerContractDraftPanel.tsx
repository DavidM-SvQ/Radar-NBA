import { useMemo } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Briefcase,
  ChevronRight,
  GraduationCap,
  RefreshCw,
  Scale,
} from 'lucide-react';
import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  PlayerSummary,
  SearchPlayerResult,
} from '../types/nba';
import {
  formatSalaryExact,
  formatSalaryShort,
  getCbaTierVisualMeta,
  getEfficiencyTierMeta,
} from '../utils/contractsClient';
import { formatSigned } from '../utils/analytics';
import { getDraftTierMeta } from '../utils/draftClient';
import {
  getContractOptionMeta,
  resolvePlayerContractDraftProfile,
  type PlayerContractClauseItem,
} from '../utils/playerContractDraftResolver';
import { PlayerAvatar, TeamLogo } from './NbaVisuals';
import { StickyTableScrollContainer } from './StickyTableScrollContainer';
import { useHoverPreview } from '../context/HoverPreviewContext';

export interface PlayerContractDraftSharedProps {
  player: PlayerSummary;
  contractsData: LeagueContractsPayload | null;
  draftData: DraftHistoryPayload | null;
  loadingContracts?: boolean;
  loadingDraft?: boolean;
}

interface PlayerContractDraftSummaryStripProps
  extends PlayerContractDraftSharedProps {
  onOpenFullTab: () => void;
}

function getClauseToneClass(tone: PlayerContractClauseItem['tone']): string {
  switch (tone) {
    case 'warning':
      return 'text-amber-300';
    case 'info':
      return 'text-sky-300';
    case 'accent':
      return 'text-orange-300';
    case 'danger':
      return 'text-rose-400';
    default:
      return 'text-slate-300';
  }
}

export function PlayerContractDraftSummaryStrip({
  player,
  contractsData,
  draftData,
  loadingContracts = false,
  loadingDraft = false,
  onOpenFullTab,
}: PlayerContractDraftSummaryStripProps) {
  const profile = useMemo(
    () => resolvePlayerContractDraftProfile(player, contractsData, draftData),
    [player, contractsData, draftData]
  );

  const isLoadingBoth =
    (loadingContracts && !contractsData) || (loadingDraft && !draftData);

  if (isLoadingBoth && !profile.contract && !profile.draft && !profile.isUndrafted) {
    return (
      <section
        aria-label="Cargando resumen de contrato y draft"
        className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#1E293B] flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-200">
            Contrato y Draft
          </span>
          <span className="text-[11px] text-slate-500 font-mono">
            Cargando datos...
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-[#1E293B]">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className="p-3.5 space-y-2 animate-pulse">
              <div className="h-3 w-20 bg-[#1E293B] rounded" />
              <div className="h-5 w-24 bg-[#1E293B] rounded" />
              <div className="h-3 w-28 bg-[#1E293B]/70 rounded" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  const c = profile.contract;
  const d = profile.draft;
  const effMeta = c ? getEfficiencyTierMeta(c.record.efficiencyTier) : null;

  return (
    <section
      aria-label="Resumen de contrato y origen en el Draft"
      className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden"
    >
      <div className="px-4 py-2.5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Briefcase className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          <h3 className="text-xs font-bold text-slate-100 truncate">
            Contrato y Draft
          </h3>
          <span className="text-[11px] text-slate-500 hidden sm:inline">
            · Salario 2026–27, horizonte y comparativa de camada
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenFullTab}
          className="inline-flex items-center gap-1 text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0"
        >
          <span>Ver desglose completo</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-[#1E293B] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[#1E293B] lg:[&>*]:border-b-0 lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0">
        {/* 1. Salario 2026-27 */}
        <div className="p-3.5">
          <div className="text-[11px] text-slate-400 truncate">Salario 2026–27</div>
          {c ? (
            <>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-100">
                {formatSalaryShort(c.record.salary)}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 truncate">
                {c.record.capPct.toFixed(1)}% Cap
                {c.salaryRankInTeam ? ` · #${c.salaryRankInTeam} en ${c.record.teamAbbr}` : ''}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-sm font-semibold text-slate-400">Sin registro</div>
              <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                Nómina 2026–27 no asignada
              </div>
            </>
          )}
        </div>

        {/* 2. Horizonte y cláusula */}
        <div className="p-3.5">
          <div className="text-[11px] text-slate-400 truncate">Horizonte contractual</div>
          {c ? (
            <>
              <div className="mt-1 text-sm sm:text-base font-bold font-mono tabular-nums text-slate-100 truncate">
                {c.isExpiring
                  ? 'Expiring 2027'
                  : `${formatSalaryShort(c.totalCommitted)}`}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                {c.primaryHorizonLabel}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-sm font-semibold text-slate-400">—</div>
              <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                Ver Cap Sheet del equipo
              </div>
            </>
          )}
        </div>

        {/* 3. Eficiencia salarial */}
        <div className="p-3.5">
          <div className="text-[11px] text-slate-400 truncate">Eficiencia salarial</div>
          {c && effMeta ? (
            <>
              <div className={`mt-1 text-base sm:text-lg font-bold truncate ${effMeta.textClass}`}>
                {effMeta.label}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 truncate">
                {c.record.valuePerMillion > 0
                  ? `${c.record.valuePerMillion.toFixed(2)} val/$M`
                  : 'Muestra en curso'}
                {c.clauses.length > 0 ? ` · ${c.clauses[0].code}` : ''}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-sm font-semibold text-slate-400">—</div>
              <div className="mt-0.5 text-[11px] text-slate-500 truncate">Sin valoración CBA</div>
            </>
          )}
        </div>

        {/* 4. Origen en el Draft y Re-Draft */}
        <div className="p-3.5">
          <div className="text-[11px] text-slate-400 truncate">Origen Draft & Re-Draft</div>
          {d ? (
            <>
              <div className="mt-1 flex items-baseline gap-1.5 min-w-0">
                <span className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-100 shrink-0">
                  {d.pick.year} · #{d.pick.overall}
                </span>
                <span className="text-[11px] font-mono text-slate-400 truncate">
                  R{d.pick.round} · {d.pick.draftedByTeamAbbr}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums truncate">
                <span className={d.verdictMeta.textClass}>
                  Re-Draft #{d.pick.redraftRank}
                </span>
                <span className="text-slate-400">
                  {' · '}
                  {d.pick.rankDelta === 0
                    ? 'igual pick'
                    : `${formatSigned(d.pick.rankDelta, 0)} puestos`}
                </span>
              </div>
            </>
          ) : profile.isUndrafted ? (
            <>
              <div className="mt-1 text-base sm:text-lg font-bold text-emerald-400">
                Undrafted
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                Agente libre no elegido en Draft
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-sm font-semibold text-slate-400">—</div>
              <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                Archivo Draft 2001–2026
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

interface PlayerContractDraftPanelProps extends PlayerContractDraftSharedProps {
  contractsError?: string | null;
  draftError?: string | null;
  onRetryContracts?: () => void;
  onRetryDraft?: () => void;
  onSelectPeerPlayer: (item: SearchPlayerResult) => Promise<void>;
  onOpenTradeMachine?: (payload: {
    teamAbbr: string;
    contractRecordId?: string | null;
    playerId: string;
    playerName: string;
  }) => void;
  onOpenTeamCapSheet?: (teamAbbr: string) => void;
  onOpenDraftClass?: (year: number) => void;
}

export function PlayerContractDraftPanel({
  player,
  contractsData,
  draftData,
  loadingContracts = false,
  loadingDraft = false,
  contractsError = null,
  draftError = null,
  onRetryContracts,
  onRetryDraft,
  onSelectPeerPlayer,
  onOpenTradeMachine,
  onOpenTeamCapSheet,
  onOpenDraftClass,
}: PlayerContractDraftPanelProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const profile = useMemo(
    () => resolvePlayerContractDraftProfile(player, contractsData, draftData),
    [player, contractsData, draftData]
  );

  const c = profile.contract;
  const d = profile.draft;
  const teamAbbr = c?.record.teamAbbr || player.teamAbbr || '';
  const teamCap = c?.teamCapSheet || profile.teamCapSheetFallback;
  const cbaTierMeta = teamCap ? getCbaTierVisualMeta(teamCap.cbaTier) : null;
  const effMeta = c ? getEfficiencyTierMeta(c.record.efficiencyTier) : null;

  const capBarPct = c ? Math.min(100, Math.max(2, (c.record.capPct / 40) * 100)) : 0;

  return (
    <div className="space-y-5">
      {/* Top Cross-Section Action Bar */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-100">
            Situación Contractual y Origen en el Draft
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {player.name} · {teamAbbr} · Datos oficiales 2026–2030 y archivo histórico 2001–2026
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenTradeMachine && teamAbbr && (
            <button
              type="button"
              onClick={() =>
                onOpenTradeMachine({
                  teamAbbr,
                  contractRecordId: c?.record.id ?? null,
                  playerId: player.id,
                  playerName: player.name,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span>Abrir en Trade Machine</span>
            </button>
          )}
          {onOpenTeamCapSheet && teamAbbr && (
            <button
              type="button"
              onClick={() => onOpenTeamCapSheet(teamAbbr)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Scale className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Ver Cap Sheet {teamAbbr}</span>
            </button>
          )}
          {onOpenDraftClass && d && (
            <button
              type="button"
              onClick={() => onOpenDraftClass(d.pick.year)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#0B1120] hover:bg-[#182338] border border-[#1E293B] text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <GraduationCap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>Ver camada Draft {d.pick.year}</span>
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* BLOCK A: CONTRACT & MULTI-YEAR 2026-2030                              */}
      {/* ===================================================================== */}
      <section
        aria-label="Contrato oficial y horizonte 2026–2030"
        className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden"
      >
        <div className="px-4 py-3 sm:px-5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <TeamLogo abbr={teamAbbr} teamId={player.teamId} size="xs" />
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-slate-100 truncate">
                Contrato Oficial y Horizonte 2026–2030
              </h4>
              <p className="text-[11px] text-slate-400 truncate">
                {teamCap && cbaTierMeta
                  ? `${teamCap.teamName} · Escalón CBA: ${cbaTierMeta.labelEs} · Nómina ${formatSalaryShort(teamCap.activePayroll)}`
                  : `Límite salarial 2026–27 · Datos CBA`}
              </p>
            </div>
          </div>

          {c && (
            <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
              {c.record.dataQuality === 'official_espn'
                ? 'Contrato oficial verificado'
                : 'Estimación contractual'}
              {' · Cap '}
              {formatSalaryShort(c.thresholds.salaryCap)}
            </span>
          )}
        </div>

        {loadingContracts && !contractsData ? (
          <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-400">
            <RefreshCw className="w-4 h-4 text-orange-400 animate-spin" />
            <span>Cargando nóminas oficiales y estructura CBA 2026–2030...</span>
          </div>
        ) : contractsError && !contractsData ? (
          <div className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{contractsError}</span>
            </div>
            {onRetryContracts && (
              <button
                type="button"
                onClick={onRetryContracts}
                className="px-3 py-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-200 hover:text-white text-xs font-medium"
              >
                Reintentar
              </button>
            )}
          </div>
        ) : !c ? (
          <div className="p-5 text-xs text-slate-400 space-y-1">
            <p className="text-slate-200 font-medium">
              No figura un contrato activo 2026–27 asignado directamente a {player.name}.
            </p>
            <p>
              Puede corresponder a un acuerdo temporal reciente (10 días), corte o agente libre sin nómina publicada en el snapshot actual.
            </p>
          </div>
        ) : (
          <>
            {/* 4-Col Contract KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#1E293B] [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-[#1E293B] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[#1E293B] lg:[&>*]:border-b-0 lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0">
              <div className="p-4">
                <div className="text-[11px] text-slate-400">Salario 2026–27</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-100">
                  {formatSalaryShort(c.record.salary)}
                </div>
                <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                  {formatSalaryExact(c.record.salary)}
                </div>
              </div>

              <div className="p-4">
                <div className="text-[11px] text-slate-400">Peso sobre Salary Cap</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-bold font-mono tabular-nums text-orange-400">
                    {c.record.capPct.toFixed(1)}%
                  </span>
                  {c.teamPayrollPct !== null && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      ({c.teamPayrollPct.toFixed(1)}% nómina)
                    </span>
                  )}
                </div>
                <div className="mt-2 h-1.5 w-full bg-[#0B1120] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-orange-400 rounded-full"
                    style={{ width: `${capBarPct}%` }}
                  />
                </div>
              </div>

              <div className="p-4">
                <div className="text-[11px] text-slate-400">Compromiso 2026–2030</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-100">
                  {formatSalaryShort(c.totalCommitted)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                  {c.primaryHorizonLabel}
                </div>
              </div>

              <div className="p-4">
                <div className="text-[11px] text-slate-400">Eficiencia & Posición</div>
                <div
                  className={`mt-1 text-xl font-bold ${
                    effMeta?.textClass || 'text-slate-100'
                  }`}
                >
                  {effMeta?.label || '—'}
                </div>
                <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400 truncate">
                  {c.salaryRankInTeam && c.teamRosterCount
                    ? `#${c.salaryRankInTeam} de ${c.teamRosterCount} en ${c.record.teamAbbr}`
                    : c.record.teamAbbr}
                  {c.record.valuePerMillion > 0
                    ? ` · ${c.record.valuePerMillion.toFixed(2)} val/$M`
                    : ''}
                </div>
              </div>
            </div>

            {/* Multi-Year 2026-2030 Schedule */}
            <div className="border-b border-[#1E293B]">
              <div className="px-4 py-2.5 sm:px-5 bg-[#0F172A]/60 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Calendario Salarial Plurianual (2026–27 a 2029–30)
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  Valor traspaso: Saliente {formatSalaryShort(c.record.outgoingTradeValue)} · Entrante{' '}
                  {formatSalaryShort(c.record.incomingTradeValue)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-[#1E293B] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[#1E293B] sm:[&>*]:border-b-0 sm:[&>*]:border-r sm:[&>*:last-child]:border-r-0">
                {(c.record.yearlySalaries || []).map((slot) => {
                  const hasSal = typeof slot.salary === 'number' && slot.salary > 0;
                  const optMeta = hasSal
                    ? getContractOptionMeta(slot.option || 'GTD')
                    : getContractOptionMeta(null);
                  const barWidth =
                    hasSal && c.maxSlotSalary > 0
                      ? Math.max(8, Math.round(((slot.salary || 0) / c.maxSlotSalary) * 100))
                      : 0;
                  const isCurrent = slot.season === '2026-27';

                  return (
                    <div
                      key={slot.season}
                      className={`p-3.5 sm:p-4 ${
                        isCurrent ? 'bg-[#0F172A]/45' : ''
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-mono font-semibold text-slate-300">
                          {slot.season}
                        </span>
                        {isCurrent && (
                          <span className="text-[10px] font-mono text-orange-400">
                            Actual
                          </span>
                        )}
                      </div>

                      <div
                        className={`mt-1.5 text-base font-bold font-mono tabular-nums ${
                          hasSal ? 'text-slate-100' : 'text-slate-500'
                        }`}
                      >
                        {hasSal ? formatSalaryShort(slot.salary) : 'Agente Libre'}
                      </div>

                      <div className="mt-2 h-1.5 w-full bg-[#0B1120] rounded-full overflow-hidden">
                        {hasSal && (
                          <div
                            className={`h-full rounded-full ${
                              slot.option === 'PO'
                                ? 'bg-amber-400'
                                : slot.option === 'TO'
                                ? 'bg-sky-400'
                                : slot.option === 'TWO_WAY'
                                ? 'bg-orange-400'
                                : 'bg-emerald-400/80'
                            }`}
                            style={{ width: `${barWidth}%` }}
                          />
                        )}
                      </div>

                      <div
                        className={`mt-1.5 text-[11px] truncate ${
                          hasSal ? getClauseToneClass(optMeta.tone) : 'text-slate-500'
                        }`}
                      >
                        {hasSal ? optMeta.labelEs : 'Sin contrato garantizado'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cláusulas y Reglas CBA */}
            <div className="px-4 py-3.5 sm:px-5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Cláusulas y Condiciones CBA
              </div>
              {c.clauses.length === 0 ? (
                <p className="text-xs text-slate-300">
                  Contrato estándar garantizado sin opciones activas ni restricciones especiales de traspaso en la temporada actual.
                </p>
              ) : (
                <div className="divide-y divide-[#1E293B]/80">
                  {c.clauses.map((cl) => (
                    <div
                      key={`${cl.code}-${cl.labelEs}`}
                      className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 text-xs"
                    >
                      <span
                        className={`font-semibold whitespace-nowrap ${getClauseToneClass(
                          cl.tone
                        )}`}
                      >
                        {cl.labelEs}
                      </span>
                      <span className="text-slate-400 sm:text-right">
                        {cl.detailEs}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* ===================================================================== */}
      {/* BLOCK B: DRAFT ORIGIN, RE-DRAFT & CLASS TOP 5                         */}
      {/* ===================================================================== */}
      <section
        aria-label="Origen en el Draft y comparativa con su camada"
        className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden"
      >
        <div className="px-4 py-3 sm:px-5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {d ? (
              <TeamLogo abbr={d.pick.draftedByTeamAbbr} size="xs" />
            ) : (
              <GraduationCap className="w-4 h-4 text-amber-300 shrink-0" />
            )}
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-slate-100 truncate">
                {d
                  ? `Draft NBA ${d.pick.year} · Ronda ${d.pick.round} · Pick #${d.pick.overall}`
                  : profile.isUndrafted
                  ? 'Origen: No elegido en el Draft (Undrafted)'
                  : 'Origen en el Draft y Comparativa de Camada'}
              </h4>
              <p className="text-[11px] text-slate-400 truncate">
                {d
                  ? `Elegido por ${d.pick.draftedByTeamName} (${d.pick.draftedByTeamAbbr})${
                      d.pick.origin ? ` · Procedencia: ${d.pick.origin}` : ''
                    }${d.tradedNoteEs ? ` · ${d.tradedNoteEs}` : ''}`
                  : profile.isUndrafted
                  ? 'Llegó a la NBA como agente libre fuera de las 60 elecciones del Draft'
                  : 'Archivo histórico NBA 2001–2026'}
              </p>
            </div>
          </div>

          {d && (
            <span
              className={`text-[11px] font-mono font-semibold whitespace-nowrap ${
                getDraftTierMeta(d.pick.tier).textClass
              }`}
            >
              {getDraftTierMeta(d.pick.tier).labelEs}
            </span>
          )}
        </div>

        {loadingDraft && !draftData ? (
          <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-400">
            <RefreshCw className="w-4 h-4 text-orange-400 animate-spin" />
            <span>Cargando archivo histórico del Draft y evaluando su camada...</span>
          </div>
        ) : draftError && !draftData ? (
          <div className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{draftError}</span>
            </div>
            {onRetryDraft && (
              <button
                type="button"
                onClick={onRetryDraft}
                className="px-3 py-1.5 rounded-md bg-[#0B1120] border border-[#1E293B] text-slate-200 hover:text-white text-xs font-medium"
              >
                Reintentar
              </button>
            )}
          </div>
        ) : profile.isUndrafted ? (
          <div className="p-4 sm:p-5 space-y-2.5 text-xs">
            <p className="text-slate-200 leading-relaxed">
              {profile.undraftedBenchmark?.activeUndraftedContextEs ||
                `${player.name} no figura entre las elecciones del Draft NBA (2001–2026), llegando a la liga como agente libre no seleccionado.`}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400">
              <span>
                Producción 26–27:{' '}
                {(
                  player.ptsAvg ??
                  (player.games.length > 0
                    ? player.games.reduce((a, g) => a + Number(g.points || 0), 0) /
                      player.games.length
                    : 0)
                ).toFixed(1)}{' '}
                PTS ·{' '}
                {(
                  player.rebAvg ??
                  (player.games.length > 0
                    ? player.games.reduce((a, g) => a + Number(g.rebounds || 0), 0) /
                      player.games.length
                    : 0)
                ).toFixed(1)}{' '}
                REB ·{' '}
                {(
                  player.astAvg ??
                  (player.games.length > 0
                    ? player.games.reduce((a, g) => a + Number(g.assists || 0), 0) /
                      player.games.length
                    : 0)
                ).toFixed(1)}{' '}
                AST
              </span>
              {profile.undraftedBenchmark?.activeSecondRoundAvgPts27 !== null &&
                profile.undraftedBenchmark?.activeSecondRoundAvgPts27 !== undefined && (
                  <span>
                    · Ref. 2ª ronda activa NBA:{' '}
                    {profile.undraftedBenchmark.activeSecondRoundAvgPts27.toFixed(1)} PTS/PJ
                  </span>
                )}
            </div>
          </div>
        ) : !d ? (
          <div className="p-5 text-xs text-slate-400">
            Sin datos de Draft disponibles para este jugador.
          </div>
        ) : (
          <>
            {/* 3-Column Re-Draft & Value Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#1E293B] border-b border-[#1E293B]">
              <div className="p-4">
                <div className="text-[11px] text-slate-400">Posición en Re-Draft</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-bold font-mono tabular-nums text-slate-100">
                    #{d.pick.redraftRank}
                  </span>
                  <span
                    className={`text-xs font-mono font-semibold tabular-nums ${
                      d.pick.rankDelta > 0
                        ? 'text-emerald-400'
                        : d.pick.rankDelta < 0
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {d.pick.rankDelta === 0
                      ? 'Mantiene pick'
                      : `${formatSigned(d.pick.rankDelta, 0)} vs #${d.pick.overall}`}
                  </span>
                </div>
                <div
                  className={`mt-0.5 text-[11px] font-semibold ${d.verdictMeta.textClass}`}
                >
                  {d.verdictMeta.labelEs}
                </div>
              </div>

              <div className="p-4">
                <div className="text-[11px] text-slate-400">Valor Real vs Esperado</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-bold font-mono tabular-nums text-slate-100">
                    {d.pick.redraftScore.toFixed(1)}
                  </span>
                  <span
                    className={`text-xs font-mono font-semibold tabular-nums ${
                      d.pick.valueOverExpected >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatSigned(d.pick.valueOverExpected, 1)} vs esp.
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                  Expectativa pick #{d.pick.overall}: {d.pick.expectedScore.toFixed(1)} pts
                </div>
              </div>

              <div className="p-4">
                <div className="text-[11px] text-slate-400">Percentil en Camada {d.pick.year}</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-bold font-mono tabular-nums text-orange-400">
                    P{d.classPercentile}
                  </span>
                  <span className="text-xs font-mono text-slate-300">
                    Nota camada {d.evaluatedClass.classGrade}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                  {d.evaluatedClass.activeIn2027Count} de {d.evaluatedClass.pickCount} activos en 26–27
                </div>
              </div>
            </div>

            {/* Editorial Verdict Line */}
            <div className="px-4 py-2.5 sm:px-5 border-b border-[#1E293B] bg-[#0F172A]/45 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-200">{d.verdictMeta.summaryEs}</span>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {d.classAvgCareerPpg !== null
                  ? `Media carrera camada: ${d.classAvgCareerPpg.toFixed(1)} PTS`
                  : ''}
                {d.classAvgSeason27Pts !== null
                  ? ` · Media activos 26–27: ${d.classAvgSeason27Pts.toFixed(1)} PTS`
                  : ''}
              </span>
            </div>

            {/* Top 5 of the Draft Class (Re-Draft) */}
            <div>
              <div className="px-4 py-2.5 sm:px-5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Top 5 de la Camada {d.pick.year} (Re-Draft)
                  {!d.isInTop5 ? ` · + puesto actual de ${player.name}` : ''}
                </span>
                <span className="text-[11px] text-slate-500">
                  Clic en cualquier jugador para abrir su ficha
                </span>
              </div>

              <StickyTableScrollContainer>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1E293B] bg-[#0B1120]/70 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="py-2 pl-4 pr-2 w-14">Re-Dr.</th>
                      <th className="py-2 px-2 sticky-col-first">Jugador</th>
                      <th className="py-2 px-2 text-right">Pick</th>
                      <th className="py-2 px-2 text-right">Salto</th>
                      <th className="py-2 px-2 text-right">Carrera (P/R/A)</th>
                      <th className="py-2 px-2 text-right">26–27 PTS</th>
                      <th className="py-2 pl-2 pr-4 text-right">Índice</th>
                    </tr>
                  </thead>
                <tbody className="divide-y divide-[#1E293B]/75 text-xs">
                  {(d.isInTop5 ? d.top5Peers : [...d.top5Peers, d.pick]).map(
                    (peer, idx) => {
                      const isCurrentPlayer = peer.id === d.pick.id;
                      const isAppendedRow = !d.isInTop5 && idx === d.top5Peers.length;
                      const canOpenPeer = !isCurrentPlayer && Boolean(peer.playerId);

                      return (
                        <tr
                          key={peer.id}
                          onClick={() => {
                            if (!canOpenPeer || !peer.playerId) return;
                            void onSelectPeerPlayer({
                              id: peer.playerId,
                              name: peer.playerName,
                              teamAbbr: peer.currentTeamAbbr || peer.draftedByTeamAbbr,
                              teamName: peer.draftedByTeamName,
                              position: peer.position,
                              headshotUrl: peer.headshotUrl,
                            });
                          }}
                          className={`${
                            isCurrentPlayer
                              ? 'bg-orange-500/10'
                              : canOpenPeer
                              ? 'hover:bg-[#182338] cursor-pointer'
                              : ''
                          } ${
                            isAppendedRow ? 'border-t-2 border-[#334155]' : ''
                          } transition-colors`}
                        >
                          <td className="py-2 pl-4 pr-2 font-mono font-bold tabular-nums text-slate-200">
                            #{peer.redraftRank}
                          </td>
                          <td
                            className="py-2 px-2 sticky-col-first"
                            onMouseEnter={(e) => {
                              if (!isCurrentPlayer) {
                                showPreview(
                                  {
                                    type: 'player',
                                    id: peer.playerId || undefined,
                                    name: peer.playerName,
                                    abbr: peer.currentTeamAbbr || peer.draftedByTeamAbbr,
                                  },
                                  e.currentTarget
                                );
                              }
                            }}
                            onMouseLeave={hidePreview}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <PlayerAvatar
                                playerId={peer.playerId}
                                name={peer.playerName}
                                headshotUrl={peer.headshotUrl}
                                teamAbbr={peer.currentTeamAbbr || peer.draftedByTeamAbbr}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <div
                                  className={`font-semibold truncate ${
                                    isCurrentPlayer
                                      ? 'text-orange-300'
                                      : 'text-slate-100'
                                  }`}
                                >
                                  {peer.playerName}
                                  {isCurrentPlayer ? ' (actual)' : ''}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400 truncate">
                                  Draft: {peer.draftedByTeamAbbr}
                                  {peer.currentTeamAbbr &&
                                  peer.currentTeamAbbr !== peer.draftedByTeamAbbr
                                    ? ` → Hoy: ${peer.currentTeamAbbr}`
                                    : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                            #{peer.overall}
                          </td>
                          <td
                            className={`py-2 px-2 text-right font-mono font-semibold tabular-nums ${
                              peer.rankDelta > 0
                                ? 'text-emerald-400'
                                : peer.rankDelta < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {peer.rankDelta === 0
                              ? '—'
                              : formatSigned(peer.rankDelta, 0)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                            {peer.careerPpg !== null
                              ? `${peer.careerPpg.toFixed(1)} / ${(peer.careerRpg ?? 0).toFixed(1)} / ${(peer.careerApg ?? 0).toFixed(1)}`
                              : '—'}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-200">
                            {peer.season27PtsPg !== null
                              ? peer.season27PtsPg.toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-2 pl-2 pr-4 text-right font-mono font-bold tabular-nums text-orange-300">
                            {peer.redraftScore.toFixed(1)}
                          </td>
                        </tr>
                      );
                    }
                  )}
                </tbody>
                </table>
              </StickyTableScrollContainer>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

import { useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  DollarSign,
  ExternalLink,
  Layers,
  Scale,
} from 'lucide-react';
import type {
  NbaTransactionItem,
  TransactionTradeAsset,
  TransactionTradeSide,
} from '../../types/nba';
import {
  formatSalaryCompact,
  formatSalaryShort,
  formatSignedSalaryShort,
  getCbaTierVisualMeta,
} from '../../utils/contractsClient';
import { formatTransactionDateEs } from '../../utils/transactionsClient';
import {
  buildTradeMachineSnapshotBlob,
  type TradeMachineSnapshotAsset,
} from '../../utils/exportImageCard';
import { ExportImageButton } from '../ExportImageButton';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import { NBA_TEAMS_MAP } from '../../utils/teamLogos';

export interface TradeBreakdownCardProps {
  transaction: NbaTransactionItem;
  defaultExpanded?: boolean;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
  onOpenCapSheet: (teamAbbr: string) => void;
  onOpenInTradeMachine: (transaction: NbaTransactionItem) => void;
  onOpenFuturePicks: () => void;
}

function formatAssetKindLabel(asset: TransactionTradeAsset): string {
  switch (asset.kind) {
    case 'pick':
      return asset.isSwap ? 'Swap Draft' : 'Ronda Draft';
    case 'cash':
      return 'Efectivo';
    case 'tpe':
      return 'TPE';
    case 'draft_rights':
      return 'Derechos Draft';
    default:
      return asset.player?.position || 'Jugador';
  }
}

export function TradeBreakdownCard({
  transaction,
  defaultExpanded = true,
  onInspectEntity,
  onOpenCapSheet,
  onOpenInTradeMachine,
  onOpenFuturePicks,
}: TradeBreakdownCardProps) {
  const { showPreview, hidePreview } = useHoverPreview();
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const tb = transaction.tradeBreakdown;
  if (!tb) return null;

  const gridColsClass =
    tb.teamCount >= 4
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
      : tb.teamCount === 3
      ? 'grid-cols-1 md:grid-cols-3'
      : 'grid-cols-1 md:grid-cols-2';

  const handleExportTradePng = async () => {
    const abbrSlug = tb.sides.map((s) => s.teamAbbr.toLowerCase()).join('-');
    const teamsForCard = tb.sides.map((side: TransactionTradeSide) => {
      const preMeta = side.preCbaTier ? getCbaTierVisualMeta(side.preCbaTier) : null;
      const postMeta = side.postCbaTier ? getCbaTierVisualMeta(side.postCbaTier) : null;

      const incomingAssets: TradeMachineSnapshotAsset[] = side.received.map((asset) => {
        if (asset.kind === 'player') {
          return {
            name: asset.label,
            meta: [asset.player?.position, asset.fromTeamAbbr ? `de ${asset.fromTeamAbbr}` : null]
              .filter(Boolean)
              .join(' · '),
            valueText:
              asset.player?.salary2026_27 != null
                ? formatSalaryShort(asset.player.salary2026_27)
                : '—',
            isPick: false,
          };
        }
        return {
          name: asset.label,
          meta: [formatAssetKindLabel(asset), asset.fromTeamAbbr ? `de ${asset.fromTeamAbbr}` : null]
            .filter(Boolean)
            .join(' · '),
          valueText: asset.kind === 'cash' ? 'Cash' : asset.kind === 'tpe' ? 'TPE' : 'Pick',
          isPick: true,
        };
      });

      const picksIn = side.received.filter((a) => a.kind === 'pick' || a.kind === 'draft_rights').length;
      const picksOut = side.sent.filter((a) => a.kind === 'pick' || a.kind === 'draft_rights').length;

      return {
        teamAbbr: side.teamAbbr,
        teamName: side.teamName,
        preTierLabel: preMeta?.shortLabel || 'NBA',
        postTierLabel: postMeta?.shortLabel || 'NBA',
        tierChanged: side.tierChanged,
        postPayrollText:
          side.postPayrollEstimated != null
            ? formatSalaryCompact(side.postPayrollEstimated)
            : '—',
        salaryDeltaText: formatSignedSalaryShort(side.netSalaryDelta),
        salaryDeltaTone:
          side.netSalaryDelta < -500_000
            ? ('positive' as const)
            : side.netSalaryDelta > 500_000
            ? ('warning' as const)
            : ('neutral' as const),
        taxDeltaText: side.tpeCreatedEstimated
          ? `TPE ~${formatSalaryCompact(side.tpeCreatedEstimated)}`
          : 'Sin TPE relevante',
        taxDeltaTone: side.tpeCreatedEstimated ? ('sky' as const) : ('neutral' as const),
        isValid: true,
        statusLabel: 'OFICIAL NBA',
        incomingAssets,
        outgoingCountLabel: `${side.sent.length} saliente${side.sent.length === 1 ? '' : 's'}`,
        outgoingSalaryText: formatSalaryCompact(side.outgoingSalary2026_27),
        picksBalanceText:
          picksIn > 0 || picksOut > 0 ? `+${picksIn} / -${picksOut} rondas` : undefined,
        ptsDeltaText: `${side.received.filter((a) => a.kind === 'player').length} jug. in`,
        ptsDeltaTone: 'neutral' as const,
        rebDeltaText: `${side.sent.filter((a) => a.kind === 'player').length} jug. out`,
        astDeltaText: formatTransactionDateEs(transaction.date),
        impactDeltaText: side.tierChanged
          ? `${preMeta?.shortLabel || ''} → ${postMeta?.shortLabel || ''}`
          : postMeta?.shortLabel || 'Estable',
        impactDeltaTone: side.tierChanged ? ('accent' as const) : ('neutral' as const),
      };
    });

    return buildTradeMachineSnapshotBlob({
      filename: `radarnba-traspaso-${abbrSlug}-${transaction.date}.png`,
      categoryTag: `TRASPASO OFICIAL NBA · ${tb.teamCount} BANDAS · ${transaction.date}`,
      title: transaction.headlineEs,
      subtitle: `${tb.totalPlayersMoved} jugador${tb.totalPlayersMoved === 1 ? '' : 'es'}${
        tb.totalPicksAssets > 0
          ? ` · ${tb.totalPicksAssets} activo${tb.totalPicksAssets === 1 ? '' : 's'} de Draft`
          : ''
      }${tb.totalSalaryMoved > 0 ? ` · ${formatSalaryCompact(tb.totalSalaryMoved)} en salarios 26-27` : ''} · Fuente: ${transaction.sourceLabel}`,
      verdictBadgeText: 'TRASPASO OFICIAL',
      verdictBadgeTone: 'positive',
      showWatermark: true,
      kpis: [
        {
          label: 'FRANQUICIAS',
          value: `${tb.teamCount} equipos`,
          sublabel: tb.sides.map((s) => s.teamAbbr).join(' ↔ '),
          tone: 'accent',
        },
        {
          label: 'JUGADORES',
          value: `${tb.totalPlayersMoved}`,
          sublabel: 'Contratos implicados',
          tone: 'neutral',
        },
        {
          label: 'VOLUMEN SALARIAL',
          value: tb.totalSalaryMoved > 0 ? formatSalaryCompact(tb.totalSalaryMoved) : '—',
          sublabel: 'Salarios 2026-27 movidos',
          tone: 'sky',
        },
      ],
      teams: teamsForCard,
      editorialVerdict: transaction.summaryEs,
      footerNote: `Centro de Fichajes RadarNBA · ${formatTransactionDateEs(transaction.date)}`,
    });
  };

  return (
    <article className="bg-[#131C2E] border border-[#1E293B] rounded-lg overflow-hidden transition-colors hover:border-[#334155]">
      {/* Top Header Strip */}
      <div className="p-4 sm:p-5 flex flex-col gap-3">
        {/* Metadata + Primary Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-slate-400 min-w-0">
            <span className="font-semibold text-orange-400">
              Traspaso a {tb.teamCount} bandas
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatTransactionDateEs(transaction.date)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {tb.totalPlayersMoved} jugador{tb.totalPlayersMoved === 1 ? '' : 'es'}
            </span>
            {tb.totalPicksAssets > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {tb.totalPicksAssets} ronda{tb.totalPicksAssets === 1 ? '' : 's'} Draft
                </span>
              </>
            )}
            {tb.totalSalaryMoved > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {formatSalaryCompact(tb.totalSalaryMoved)} movidos
                </span>
              </>
            )}
            {tb.hasCash && (
              <>
                <span aria-hidden="true">·</span>
                <span>Efectivo incluido</span>
              </>
            )}
            {tb.hasTpe && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-400">TPE generada</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{transaction.sourceLabel}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => onOpenInTradeMachine(transaction)}
              className="h-9 px-3.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Abrir en Trade Machine</span>
            </button>

            <ExportImageButton
              onBuildImage={handleExportTradePng}
              label="PNG"
              compactOnMobile
              showEditorialToggle={false}
              showThemeToggle
            />

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              aria-label={expanded ? 'Plegar desglose del traspaso' : 'Desplegar desglose del traspaso'}
              className="h-9 px-3 rounded-lg border border-[#334155] bg-[#0B1120]/60 hover:bg-[#1E293B] text-slate-200 text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <span>{expanded ? 'Ocultar' : 'Desglose'}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Full-Width Headline & Summary */}
        <div className="space-y-1.5 w-full">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center -space-x-1.5 shrink-0">
              {tb.sides.map((side) => (
                <button
                  key={side.teamAbbr}
                  type="button"
                  onClick={() => {
                    const meta = NBA_TEAMS_MAP[side.teamAbbr];
                    if (meta) onInspectEntity('team', meta.id);
                  }}
                  aria-label={`Ver ficha de ${side.teamName}`}
                  className="rounded-full ring-2 ring-[#131C2E] hover:z-10 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                >
                  <TeamLogo abbr={side.teamAbbr} size="xs" />
                </button>
              ))}
            </div>
            <h3 className="font-display text-base sm:text-lg font-bold text-slate-100 leading-snug w-full">
              {transaction.headlineEs}
            </h3>
          </div>

          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed w-full">
            {transaction.summaryEs}
          </p>
        </div>
      </div>

      {/* Multi-Team Breakdown Grid */}
      {expanded && (
        <div className="border-t border-[#1E293B]">
          <div className={`grid ${gridColsClass} divide-y md:divide-y-0 md:divide-x divide-[#1E293B]`}>
            {tb.sides.map((side) => {
              const preMeta = side.preCbaTier
                ? getCbaTierVisualMeta(side.preCbaTier)
                : null;
              const postMeta = side.postCbaTier
                ? getCbaTierVisualMeta(side.postCbaTier)
                : null;
              const teamMeta = NBA_TEAMS_MAP[side.teamAbbr];

              return (
                <div key={side.teamAbbr} className="p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    {/* Franchise Header */}
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#1E293B]/80">
                      <button
                        type="button"
                        onClick={() => {
                          if (teamMeta) onInspectEntity('team', teamMeta.id);
                        }}
                        onMouseEnter={(e) => {
                          if (teamMeta) {
                            showPreview(
                              {
                                type: 'team',
                                id: teamMeta.id,
                                name: side.teamName,
                                abbr: side.teamAbbr,
                              },
                              e.currentTarget
                            );
                          }
                        }}
                        onMouseLeave={hidePreview}
                        className="flex items-center gap-2 text-left group min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded"
                      >
                        <TeamLogo abbr={side.teamAbbr} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-100 group-hover:text-sky-400 transition-colors truncate">
                            {side.teamName}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                            {side.netSalaryDelta === 0
                              ? 'Δ Salario $0'
                              : `Δ Salario ${formatSignedSalaryShort(side.netSalaryDelta)}`}
                            {side.tpeCreatedEstimated
                              ? ` · TPE ~${formatSalaryCompact(side.tpeCreatedEstimated)}`
                              : ''}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenCapSheet(side.teamAbbr)}
                        title={`Ver Cap Sheet de ${side.teamName}`}
                        className="text-[11px] font-medium text-slate-400 hover:text-emerald-400 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded px-1 py-0.5"
                      >
                        <DollarSign className="w-3 h-3" />
                        <span>Cap Sheet</span>
                      </button>
                    </div>

                    {/* Received Assets */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold text-emerald-400 tracking-wide">
                        Recibe ({side.received.length})
                      </div>
                      <ul className="space-y-1.5">
                        {side.received.map((asset, idx) => {
                          if (asset.kind === 'player' && asset.player) {
                            const p = asset.player;
                            return (
                              <li
                                key={`${side.teamAbbr}-rec-${idx}-${asset.label}`}
                                className="flex items-center justify-between gap-2 py-1 border-b border-[#1E293B]/50 last:border-b-0"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <PlayerAvatar
                                    name={p.name}
                                    playerId={p.playerId || undefined}
                                    teamAbbr={side.teamAbbr}
                                    size="xs"
                                  />
                                  <div className="min-w-0">
                                    {p.playerId ? (
                                      <button
                                        type="button"
                                        onClick={() => onInspectEntity('player', p.playerId!)}
                                        onMouseEnter={(e) =>
                                          showPreview(
                                            {
                                              type: 'player',
                                              id: p.playerId!,
                                              name: p.name,
                                              abbr: side.teamAbbr,
                                            },
                                            e.currentTarget
                                          )
                                        }
                                        onMouseLeave={hidePreview}
                                        className="text-xs font-semibold text-slate-100 hover:text-sky-400 transition-colors truncate block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded"
                                      >
                                        {p.name}
                                      </button>
                                    ) : (
                                      <span className="text-xs font-semibold text-slate-100 truncate block">
                                        {p.name}
                                      </span>
                                    )}
                                    <div className="text-[11px] text-slate-400 truncate">
                                      {[
                                        p.position,
                                        asset.fromTeamAbbr ? `de ${asset.fromTeamAbbr}` : null,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </div>
                                  </div>
                                </div>
                                <div className="text-right shrink-0 font-mono tabular-nums">
                                  <div className="text-xs font-semibold text-slate-200">
                                    {p.salary2026_27 != null
                                      ? `${p.salarySource === 'cba_estimate' ? '~' : ''}${formatSalaryShort(p.salary2026_27)}`
                                      : '—'}
                                  </div>
                                  {p.salarySource === 'cba_estimate' ? (
                                    <div className="text-[10.5px] text-slate-400">Est. CBA</div>
                                  ) : p.capPct != null && p.capPct > 0 ? (
                                    <div className="text-[10.5px] text-slate-400">
                                      {p.capPct}% Cap
                                    </div>
                                  ) : null}
                                </div>
                              </li>
                            );
                          }

                          const isGenericDraft =
                            asset.kind === 'pick' &&
                            asset.label === 'Consideración de Draft';
                          const pickBadgeText =
                            asset.kind === 'cash'
                              ? 'Cash'
                              : asset.kind === 'tpe'
                              ? 'TPE'
                              : asset.pickYear && asset.pickRound
                              ? `${asset.pickRound === 1 ? '1ªR' : '2ªR'} ${asset.pickYear}`
                              : asset.pickRound
                              ? `${asset.pickRound === 1 ? '1ªR' : '2ªR'}`
                              : 'Draft';

                          return (
                            <li
                              key={`${side.teamAbbr}-rec-np-${idx}-${asset.label}`}
                              className="flex items-center justify-between gap-2 py-1 border-b border-[#1E293B]/50 last:border-b-0"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-sky-300 leading-snug">
                                  {isGenericDraft
                                    ? 'Ronda de Draft (condiciones pendientes de publicación oficial)'
                                    : asset.label}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {[
                                    formatAssetKindLabel(asset),
                                    asset.fromTeamAbbr ? `de ${asset.fromTeamAbbr}` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </div>
                              <span className="text-[11px] font-mono tabular-nums text-sky-400/90 shrink-0">
                                {pickBadgeText}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {/* Sent Summary */}
                    {side.sent.length > 0 && (
                      <div className="pt-2 border-t border-[#1E293B]/70 text-[11px] text-slate-400 leading-relaxed">
                        <span className="font-semibold text-slate-300">Envía: </span>
                        {side.sent.map((a) => {
                          if (a.kind === 'player' && a.player?.salary2026_27) {
                            return `${a.label} (${formatSalaryShort(a.player.salary2026_27)})`;
                          }
                          return a.label;
                        }).join(', ')}
                        {side.outgoingSalary2026_27 > 0 && (
                          <span className="font-mono tabular-nums text-slate-300">
                            {' '}
                            · Total saliente {formatSalaryCompact(side.outgoingSalary2026_27)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* CBA Pre -> Post & Post-Move Cap Margin Footer */}
                  {preMeta && postMeta && (
                    <div className="pt-2.5 border-t border-[#1E293B]/80 space-y-1 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Scale className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-slate-400 truncate">
                            CBA:{' '}
                            <span className={preMeta.textClass}>{preMeta.shortLabel}</span>
                            {side.tierChanged && (
                              <>
                                <span className="mx-1 text-slate-500">→</span>
                                <span className={`font-semibold ${postMeta.textClass}`}>
                                  {postMeta.shortLabel}
                                </span>
                              </>
                            )}
                          </span>
                        </div>
                        {side.postPayrollEstimated != null && (
                          <span className="font-mono tabular-nums text-slate-200 font-semibold shrink-0">
                            Nómina {formatSalaryCompact(side.postPayrollEstimated)}
                          </span>
                        )}
                      </div>
                      {side.postCapStatusSummaryEs && (
                        <div className={`font-mono tabular-nums text-[11px] ${postMeta.textClass}`}>
                          {side.postCapStatusSummaryEs}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Bottom Cross-Links Bar */}
          <div className="px-4 py-2.5 border-t border-[#1E293B] bg-[#0B1120]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center flex-wrap gap-3 text-[11px] text-slate-400">
              <span>Enlaces rápidos:</span>
              {tb.sides.map((side) => (
                <button
                  key={`link-${side.teamAbbr}`}
                  type="button"
                  onClick={() => onOpenCapSheet(side.teamAbbr)}
                  className="text-slate-300 hover:text-orange-400 font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 rounded"
                >
                  <span>Cap {side.teamAbbr}</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              ))}
              {tb.totalPicksAssets > 0 && (
                <button
                  type="button"
                  onClick={onOpenFuturePicks}
                  className="text-sky-400 hover:text-sky-300 font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded"
                >
                  <Layers className="w-3 h-3" />
                  <span>Inventario Rondas Futuras (2027–2033)</span>
                </button>
              )}
            </div>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              Ref. {tb.tradeGroupId}
            </span>
          </div>
        </div>
      )}
    </article>
  );
}

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  CbaSeasonThresholds,
  TeamCapSheet,
  TeamFutureDraftInventory,
} from '../../types/nba';
import {
  formatSalaryCompact,
  formatSalaryShort,
  getCbaTierVisualMeta,
} from '../../utils/contractsClient';
import {
  PROJECTED_CBA_GROWTH_RATE,
  WAR_ROOM_SEASONS,
  buildFranchiseWarRoomProjection,
  buildWarRoomOptionPreset,
  type OptionDecision,
  type SeasonWarRoomSummary,
  type WarRoomOptionPresetId,
} from '../../utils/multiYearWarRoomEngine';
import {
  buildTableSnapshotBlob,
  type SnapshotCellTone,
  type TableSnapshotRow,
} from '../../utils/exportImageCard';
import { ExportImageButton } from '../ExportImageButton';
import { PlayerAvatar } from '../NbaVisuals';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';

interface CapSheetMultiYearWarRoomPanelProps {
  teamSheet: TeamCapSheet;
  baseThresholds: CbaSeasonThresholds;
  futurePicksInventory: TeamFutureDraftInventory | null;
  onInspectPlayer?: (playerId: string) => void;
  onOpenDraftInventory?: () => void;
}

const MAX_BAR_SCALE_MULTIPLIER = 1.15;

function tierSnapshotTone(tier: SeasonWarRoomSummary['cbaTier']): SnapshotCellTone {
  if (tier === 'second_apron') return 'negative';
  if (tier === 'first_apron' || tier === 'luxury_tax') return 'warning';
  if (tier === 'under_cap' || tier === 'under_floor') return 'positive';
  return 'sky';
}

export function CapSheetMultiYearWarRoomPanel({
  teamSheet,
  baseThresholds,
  futurePicksInventory,
  onInspectPlayer,
  onOpenDraftInventory,
}: CapSheetMultiYearWarRoomPanelProps) {
  const [optionOverrides, setOptionOverrides] = useState<Record<string, OptionDecision>>({});
  const [activePreset, setActivePreset] = useState<WarRoomOptionPresetId>('realistic');
  const [showOnlyOptions, setShowOnlyOptions] = useState(false);
  const [showMethodology, setShowMethodology] = useState(false);

  // Reset overrides when switching franchise
  useEffect(() => {
    setOptionOverrides({});
    setActivePreset('realistic');
    setShowOnlyOptions(false);
  }, [teamSheet.teamAbbr]);

  const projection = useMemo(
    () =>
      buildFranchiseWarRoomProjection({
        teamSheet,
        baseThresholds,
        futurePicksInventory,
        optionOverrides,
      }),
    [teamSheet, baseThresholds, futurePicksInventory, optionOverrides]
  );

  const handleToggleOption = (overrideKey: string) => {
    setOptionOverrides((prev) => {
      const current = prev[overrideKey] || 'accepted';
      const next: OptionDecision = current === 'accepted' ? 'declined' : 'accepted';
      const copy = { ...prev };
      if (next === 'accepted') {
        delete copy[overrideKey];
      } else {
        copy[overrideKey] = 'declined';
      }
      return copy;
    });
    setActivePreset('realistic');
  };

  const handleApplyPreset = (preset: WarRoomOptionPresetId) => {
    setActivePreset(preset);
    setOptionOverrides(buildWarRoomOptionPreset(teamSheet, preset));
  };

  const visiblePlayerRows = useMemo(() => {
    if (!showOnlyOptions) return projection.playerRows;
    return projection.playerRows.filter((row) => row.hasInteractiveOption);
  }, [projection.playerRows, showOnlyOptions]);

  const nextSeasonSummary = projection.seasons[1] || projection.seasons[0];

  const handleExportWarRoomPng = async (): Promise<{ blob: Blob; filename: string }> => {
    const filename = `radarnba_proyeccion_2026_2030_${teamSheet.teamAbbr.toLowerCase()}.png`;

    const rows: TableSnapshotRow[] = projection.seasons.map((s) => {
      const tierMeta = getCbaTierVisualMeta(s.cbaTier);
      return {
        teamAbbr: teamSheet.teamAbbr,
        entityName: `${s.season}${s.thresholds.isProjected ? ' (proy.)' : ' (actual)'}`,
        entitySubtext: `${s.activeContractsCount} contratos · ${s.expiringPlayers.length} expirings`,
        cells: {
          payroll: {
            text: formatSalaryCompact(s.activePayroll),
            subtext:
              s.declinedOptionSavings > 0
                ? `−${formatSalaryCompact(s.declinedOptionSavings)} opc.`
                : `GTD ${formatSalaryCompact(s.guaranteedPayroll)}`,
            tone: 'neutral',
          },
          capSpace: {
            text: s.capSpace > 0 ? formatSalaryCompact(s.capSpace) : 'Sin espacio',
            subtext: `Cap ${formatSalaryShort(s.thresholds.salaryCap)}`,
            tone: s.capSpace >= 15_000_000 ? 'positive' : s.capSpace > 0 ? 'sky' : 'muted',
          },
          apron2: {
            text:
              s.distanceToSecondApron >= 0
                ? `+${formatSalaryCompact(s.distanceToSecondApron)}`
                : `−${formatSalaryCompact(Math.abs(s.distanceToSecondApron))}`,
            subtext: `2º Apron ${formatSalaryShort(s.thresholds.secondApron)}`,
            tone:
              s.distanceToSecondApron < 0
                ? 'negative'
                : s.distanceToFirstApron < 0
                ? 'warning'
                : 'positive',
          },
          tier: {
            text: tierMeta.shortLabel,
            subtext:
              s.estimatedTaxBill > 0
                ? `Tax est. ${formatSalaryCompact(s.estimatedTaxBill)}`
                : 'Sin Luxury Tax',
            tone: tierSnapshotTone(s.cbaTier),
          },
        },
      };
    });

    return buildTableSnapshotBlob({
      filename,
      categoryTag: 'PROYECCIÓN PLURIANUAL CBA 2026–2030',
      title: `${teamSheet.teamName} · Horizonte Salarial y Rondas`,
      subtitle: `${
        projection.activeDeclinedCount > 0
          ? `Escenario interactivo: ${projection.activeDeclinedCount} opción${
              projection.activeDeclinedCount > 1 ? 'es' : ''
            } PO/TO rechazada${projection.activeDeclinedCount > 1 ? 's' : ''} (${formatSalaryCompact(
              projection.totalDeclinedSavings
            )} liberados)`
          : 'Escenario base: todas las opciones PO/TO vigentes aceptadas'
      } · Crecimiento CBA +${Math.round(PROJECTED_CBA_GROWTH_RATE * 100)}%/año`,
      entityColumnLabel: 'Temporada',
      entityColumnWeight: 1.5,
      showRank: false,
      kpis: [
        {
          label: 'Cap Space pico',
          value:
            projection.peakCapSpaceSeason.capSpace > 0
              ? formatSalaryCompact(projection.peakCapSpaceSeason.capSpace)
              : '$0.0M',
          sublabel: `Temporada ${projection.peakCapSpaceSeason.season}`,
          tone: projection.peakCapSpaceSeason.capSpace >= 15_000_000 ? 'positive' : 'neutral',
        },
        {
          label: 'Masa 2027–28',
          value: formatSalaryCompact(nextSeasonSummary.activePayroll),
          sublabel: getCbaTierVisualMeta(nextSeasonSummary.cbaTier).shortLabel,
          tone: tierSnapshotTone(nextSeasonSummary.cbaTier),
        },
        {
          label: 'Opciones PO/TO',
          value: `${projection.totalInteractiveOptions}`,
          sublabel:
            projection.activeDeclinedCount > 0
              ? `${projection.activeDeclinedCount} rechazadas en vivo`
              : 'Simulables 2027–2030',
          tone: 'accent',
        },
        {
          label: 'Draft 2027–2033',
          value: projection.draftCapital.hasData
            ? `${projection.draftCapital.firstRoundTotal}×1ª · ${projection.draftCapital.secondRoundTotal}×2ª`
            : 'N/D',
          sublabel: projection.draftCapital.hasData
            ? `${projection.draftCapital.tradableFirstsEst} 1ªs traspasables`
            : 'Sin inventario cargado',
          tone: 'sky',
        },
      ],
      columns: [
        { key: 'payroll', label: 'Masa Activa', align: 'right', widthWeight: 1.1 },
        { key: 'capSpace', label: 'Cap Space', align: 'right', widthWeight: 1.05 },
        { key: 'apron2', label: 'Margen 2º Apron', align: 'right', widthWeight: 1.15 },
        { key: 'tier', label: 'Tramo CBA', align: 'right', widthWeight: 1.15 },
      ],
      rows,
      editorialVerdict: projection.editorialVerdictEs,
      editorialVerdictLabel: 'VEREDICTO HORIZONTE 2026–2030 · RADARNBA',
      editorialVerdictTone: 'accent',
      footerNote:
        'Contratos oficiales Spotrac/CBA cruzados con rondas futuras 2027–2033 y umbrales proyectados (+7% anual).',
    });
  };

  return (
    <div className="space-y-5">
      {/* Executive 4-KPI Summary Strip (Single Elevation Hairline) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#0B1120] border border-[#1E293B] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        <div className="p-3">
          <div className="text-[11px] text-slate-400">Cap Space pico (27–30)</div>
          <div
            className={`font-mono tabular-nums text-base font-bold mt-0.5 ${
              projection.peakCapSpaceSeason.capSpace >= 15_000_000
                ? 'text-emerald-400'
                : 'text-slate-100'
            }`}
          >
            {projection.peakCapSpaceSeason.capSpace > 0
              ? formatSalaryCompact(projection.peakCapSpaceSeason.capSpace)
              : '$0.0M'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
            Ventana {projection.peakCapSpaceSeason.season}
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">Masa comprometida 2027–28</div>
          <div className="font-mono tabular-nums text-base font-bold text-slate-100 mt-0.5">
            {formatSalaryCompact(nextSeasonSummary.activePayroll)}
          </div>
          <div
            className={`text-[11px] font-semibold mt-0.5 ${
              getCbaTierVisualMeta(nextSeasonSummary.cbaTier).textClass
            }`}
          >
            {getCbaTierVisualMeta(nextSeasonSummary.cbaTier).shortLabel}
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">Opciones PO / TO (27–30)</div>
          <div className="font-mono tabular-nums text-base font-bold text-amber-300 mt-0.5">
            {projection.totalInteractiveOptions}{' '}
            <span className="text-xs font-normal text-slate-400">
              ({projection.activeDeclinedCount} rech.)
            </span>
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {projection.totalDeclinedSavings > 0
              ? `Ahorro simulado: ${formatSalaryCompact(projection.totalDeclinedSavings)}`
              : 'Pulsa PO/TO en tabla'}
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">Capital Draft 2027–2033</div>
          <div className="font-mono tabular-nums text-base font-bold text-sky-300 mt-0.5">
            {projection.draftCapital.hasData
              ? `${projection.draftCapital.firstRoundTotal}×1ª · ${projection.draftCapital.secondRoundTotal}×2ª`
              : 'Sin cargar'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {projection.draftCapital.hasData
              ? `${projection.draftCapital.tradableFirstsEst} primeras traspasables`
              : 'Disponible en pestaña Draft'}
          </div>
        </div>
      </div>

      {/* Editorial Verdict + Interactive Scenario Controls + Dual-Theme PNG Export */}
      <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 inline-flex items-center gap-1 mr-1">
              <SlidersHorizontal className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              Escenario opciones:
            </span>
            {(
              [
                { id: 'realistic', label: 'Base vigente' },
                { id: 'decline_to', label: 'Rechazar todas TO' },
                { id: 'decline_all_options', label: 'Rechazar PO y TO' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset.id)}
                disabled={projection.totalInteractiveOptions === 0}
                className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                  activePreset === preset.id &&
                  (preset.id !== 'realistic' || projection.activeDeclinedCount === 0)
                    ? 'bg-orange-500 text-slate-950'
                    : 'bg-[#131C2E] border border-[#1E293B] text-slate-300 hover:text-white hover:border-slate-500'
                }`}
              >
                {preset.label}
              </button>
            ))}

            {projection.activeDeclinedCount > 0 && (
              <button
                type="button"
                onClick={() => handleApplyPreset('reset')}
                className="h-7 px-2.5 rounded-md text-[11px] font-semibold bg-[#131C2E] border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/15 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                Restablecer
              </button>
            )}
          </div>

          <div className="shrink-0">
            <ExportImageButton
              onBuildImage={handleExportWarRoomPng}
              label="Exportar PNG 26–30"
              copyLabel="Copiar"
              showCopyLabel={false}
              compactOnMobile
              title="Exportar proyección plurianual 2026–2030 en PNG (Claro/Oscuro)"
            />
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed border-t border-[#1E293B] pt-2.5">
          {projection.editorialVerdictEs}
        </p>
      </div>

      {/* 4-Season Trajectory Cards (2026-27 to 2029-30) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {projection.seasons.map((s) => {
          const tierMeta = getCbaTierVisualMeta(s.cbaTier);
          const scaleMax = Math.max(
            s.thresholds.secondApron * MAX_BAR_SCALE_MULTIPLIER,
            s.activePayroll * 1.05
          );
          const pct = (val: number) => Math.min(100, Math.max(0, (val / scaleMax) * 100));

          return (
            <div
              key={s.season}
              className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2.5 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-mono tabular-nums text-xs font-bold text-slate-100">
                      {s.season}
                    </span>
                  </div>
                  <span className={`text-[11px] font-semibold ${tierMeta.textClass}`}>
                    {tierMeta.shortLabel}
                  </span>
                </div>

                {/* Active Payroll & Savings */}
                <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                  <span className="text-base font-bold text-white">
                    {formatSalaryCompact(s.activePayroll)}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {s.activeContractsCount} contr.
                  </span>
                </div>

                {/* Stacked Bar: Guaranteed (sky) + PO (amber) + TO (purple/emerald) + NG (slate) */}
                <div className="space-y-1">
                  <div className="relative h-3 bg-[#1E293B] rounded-full overflow-hidden flex">
                    {s.guaranteedPayroll > 0 && (
                      <div
                        title={`Garantizado: ${formatSalaryShort(s.guaranteedPayroll)}`}
                        className="h-full bg-sky-400/90 transition-all duration-300"
                        style={{ width: `${pct(s.guaranteedPayroll)}%` }}
                      />
                    )}
                    {s.playerOptionPayroll > 0 && (
                      <div
                        title={`Player Options (PO): ${formatSalaryShort(s.playerOptionPayroll)}`}
                        className="h-full bg-amber-400 transition-all duration-300"
                        style={{ width: `${pct(s.playerOptionPayroll)}%` }}
                      />
                    )}
                    {s.teamOptionPayroll > 0 && (
                      <div
                        title={`Team Options (TO): ${formatSalaryShort(s.teamOptionPayroll)}`}
                        className="h-full bg-emerald-400 transition-all duration-300"
                        style={{ width: `${pct(s.teamOptionPayroll)}%` }}
                      />
                    )}
                    {s.nonGuaranteedPayroll > 0 && (
                      <div
                        title={`No garantizado: ${formatSalaryShort(s.nonGuaranteedPayroll)}`}
                        className="h-full bg-slate-400 transition-all duration-300"
                        style={{ width: `${pct(s.nonGuaranteedPayroll)}%` }}
                      />
                    )}
                    {/* Threshold markers */}
                    <div
                      title={`Salary Cap: ${formatSalaryShort(s.thresholds.salaryCap)}`}
                      className="absolute top-0 bottom-0 w-0.5 bg-emerald-200"
                      style={{ left: `${pct(s.thresholds.salaryCap)}%` }}
                    />
                    <div
                      title={`Luxury Tax: ${formatSalaryShort(s.thresholds.luxuryTax)}`}
                      className="absolute top-0 bottom-0 w-0.5 bg-amber-200"
                      style={{ left: `${pct(s.thresholds.luxuryTax)}%` }}
                    />
                    <div
                      title={`2º Apron: ${formatSalaryShort(s.thresholds.secondApron)}`}
                      className="absolute top-0 bottom-0 w-0.5 bg-rose-400"
                      style={{ left: `${pct(s.thresholds.secondApron)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
                    <span>Cap {formatSalaryShort(s.thresholds.salaryCap)}</span>
                    <span>2ºA {formatSalaryShort(s.thresholds.secondApron)}</span>
                  </div>
                </div>

                {/* Cap Space / Apron Margin Rows */}
                <div className="space-y-1 pt-1 border-t border-[#1E293B] text-[11px] font-mono tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-sans text-slate-400">Cap Space</span>
                    <span
                      className={
                        s.capSpace > 0 ? 'text-emerald-400 font-semibold' : 'text-slate-500'
                      }
                    >
                      {s.capSpace > 0 ? formatSalaryCompact(s.capSpace) : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-sans text-slate-400">Margen 2º Apron</span>
                    <span
                      className={
                        s.distanceToSecondApron < 0
                          ? 'text-rose-400 font-semibold'
                          : 'text-slate-300'
                      }
                    >
                      {s.distanceToSecondApron >= 0
                        ? `+${formatSalaryCompact(s.distanceToSecondApron)}`
                        : `−${formatSalaryCompact(Math.abs(s.distanceToSecondApron))}`}
                    </span>
                  </div>
                  {s.declinedOptionSavings > 0 && (
                    <div className="flex items-center justify-between text-emerald-300">
                      <span className="font-sans">Ahorro PO/TO</span>
                      <span className="font-semibold">
                        −{formatSalaryCompact(s.declinedOptionSavings)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Expiring Players Note */}
              <div className="pt-2 border-t border-[#1E293B] text-[10px] text-slate-400 truncate">
                {s.expiringPlayers.length > 0 ? (
                  <>
                    <span className="text-slate-500">Expirings ({s.expiringPlayers.length}): </span>
                    <span className="text-slate-300">
                      {s.expiringPlayers
                        .slice(0, 2)
                        .map((e) => e.name.split(' ').slice(-1)[0])
                        .join(', ')}
                      {s.expiringPlayers.length > 2 ? ` +${s.expiringPlayers.length - 2}` : ''}
                    </span>
                  </>
                ) : (
                  <span className="text-slate-500">Sin expirings registrados</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive 4-Season Roster Matrix (Click PO/TO cells live) */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-slate-100">
              Matriz Salarial Interactiva 2026–2030 ({visiblePlayerRows.length} jugadores)
            </h4>
            <p className="text-[11px] text-slate-400">
              Pulsa cualquier celda marcada como <span className="text-amber-300 font-semibold">PO</span> o{' '}
              <span className="text-emerald-300 font-semibold">TO</span> para simular aceptarla o rechazarla en vivo.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Compact Legend (zero pills) */}
            <div className="flex items-center gap-2.5 text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-sky-400 inline-block" /> GTD
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> PO (Jugador)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" /> TO (Equipo)
              </span>
            </div>

            {projection.totalInteractiveOptions > 0 && (
              <button
                type="button"
                onClick={() => setShowOnlyOptions((prev) => !prev)}
                className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  showOnlyOptions
                    ? 'bg-orange-500/15 border-orange-500/50 text-orange-300'
                    : 'bg-[#0B1120] border-[#1E293B] text-slate-300 hover:text-white'
                }`}
              >
                {showOnlyOptions ? 'Mostrar toda la plantilla' : 'Solo contratos con PO/TO'}
              </button>
            )}
          </div>
        </div>

        <StickyTableScrollContainer>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[11px] text-slate-400 border-b border-[#1E293B]">
                <th className="py-2.5 px-3 font-medium sticky-col-first">Jugador</th>
                {WAR_ROOM_SEASONS.map((season) => (
                  <th
                    key={season}
                    className="py-2.5 px-2.5 text-right font-mono tabular-nums font-medium whitespace-nowrap"
                  >
                    {season}
                  </th>
                ))}
                <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Total 4A</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]/60 text-xs">
              {visiblePlayerRows.map((row) => (
                <tr key={row.playerKey} className="hover:bg-[#182338]/70 transition-colors">
                  <td className="py-2 px-3 sticky-col-first">
                    <div className="flex items-center gap-2 min-w-[150px]">
                      <PlayerAvatar
                        playerId={row.nbaPlayerId || row.playerKey}
                        name={row.name}
                        headshotUrl={row.headshotUrl || undefined}
                        teamAbbr={teamSheet.teamAbbr}
                        size="xs"
                      />
                      <div className="min-w-0">
                        {row.nbaPlayerId && onInspectPlayer ? (
                          <button
                            type="button"
                            onClick={() => onInspectPlayer(row.nbaPlayerId!)}
                            className="font-semibold text-slate-100 hover:text-orange-300 transition-colors truncate block text-left"
                          >
                            {row.name}
                          </button>
                        ) : (
                          <div className="font-semibold text-slate-100 truncate">{row.name}</div>
                        )}
                        <div className="text-[10px] text-slate-400">
                          {row.position}
                          {row.age ? ` · ${row.age}a` : ''}
                          {row.isTwoWay ? ' · Two-Way' : ''}
                        </div>
                      </div>
                    </div>
                  </td>

                  {WAR_ROOM_SEASONS.map((season) => {
                    const cell = row.cells[season];
                    if (cell.rawSalary <= 0) {
                      return (
                        <td
                          key={season}
                          className="py-2 px-2.5 text-right font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap"
                        >
                          {cell.optionKind === 'RFA' || cell.optionKind === 'UFA'
                            ? cell.optionKind
                            : '—'}
                        </td>
                      );
                    }

                    if (cell.isInteractive) {
                      const isPo = cell.optionKind === 'PO';
                      return (
                        <td key={season} className="py-1.5 px-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleOption(cell.overrideKey)}
                            title={
                              cell.isDeclined
                                ? `Opción ${cell.optionKind} rechazada en simulación · Pulsa para volver a aceptarla`
                                : `Opción ${cell.optionKind} aceptada (${formatSalaryShort(cell.rawSalary)}) · Pulsa para simular rechazarla`
                            }
                            className={`inline-flex items-center justify-end gap-1.5 px-2 py-1 rounded-md border font-mono tabular-nums text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              cell.isDeclined
                                ? 'bg-rose-950/25 border-rose-500/40 text-rose-300 line-through'
                                : isPo
                                ? 'bg-amber-500/12 border-amber-500/40 text-amber-200 hover:bg-amber-500/20'
                                : 'bg-emerald-500/12 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/20'
                            }`}
                          >
                            <span>{formatSalaryShort(cell.rawSalary)}</span>
                            <span className="text-[9px] font-bold uppercase tracking-wide opacity-90">
                              {cell.optionKind}
                            </span>
                            {cell.isDeclined ? (
                              <X className="w-3 h-3 shrink-0" />
                            ) : (
                              <Check className="w-3 h-3 shrink-0" />
                            )}
                          </button>
                        </td>
                      );
                    }

                    return (
                      <td
                        key={season}
                        className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap"
                      >
                        <span>{formatSalaryShort(cell.effectiveSalary)}</span>
                        {cell.optionKind === 'NG' && (
                          <span className="ml-1 text-[9px] text-slate-400">NG</span>
                        )}
                      </td>
                    );
                  })}

                  <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-100 whitespace-nowrap">
                    {row.totalCommitted4Yr > 0 ? formatSalaryCompact(row.totalCommitted4Yr) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-[#1E293B] bg-[#0B1120] font-mono tabular-nums text-xs">
                <td className="py-2.5 px-3 font-sans font-bold text-slate-200 sticky-col-first">
                  Total proyectado
                </td>
                {projection.seasons.map((s) => (
                  <td key={s.season} className="py-2.5 px-2.5 text-right font-bold text-slate-100 whitespace-nowrap">
                    {formatSalaryCompact(s.activePayroll)}
                  </td>
                ))}
                <td className="py-2.5 px-3 text-right text-slate-400 whitespace-nowrap">
                  4 temporadas
                </td>
              </tr>
            </tfoot>
          </table>
        </StickyTableScrollContainer>
      </div>

      {/* Integrated 2027–2033 Draft Capital Timeline */}
      <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-slate-100">
              Capital de Draft 2027–2033 · Rondas controladas y Regla Stepien
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {projection.draftCapital.hasData
                ? `${projection.draftCapital.firstRoundTotal} primeras rondas (${projection.draftCapital.ownFirstRoundCount} propias · ${projection.draftCapital.externalFirstRoundCount} externas), ${projection.draftCapital.secondRoundTotal} segundas, ${projection.draftCapital.swapsTotal} swaps · ${projection.draftCapital.tradableFirstsEst} primeras traspasables hoy.`
                : 'No hay inventario de rondas futuras cargado en esta sesión.'}
            </p>
          </div>
          {onOpenDraftInventory && (
            <button
              type="button"
              onClick={onOpenDraftInventory}
              className="text-[11px] font-semibold text-orange-300 hover:text-orange-200 inline-flex items-center gap-1 self-start sm:self-auto whitespace-nowrap shrink-0"
            >
              <span>Ver mapa completo Draft</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </button>
          )}
        </div>

        {projection.draftCapital.hasData && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {projection.draftCapital.byYear.map((bucket) => {
                const isStepienEmpty = bucket.firstRoundCount === 0;
                return (
                  <div
                    key={bucket.year}
                    className={`rounded-md border p-2.5 space-y-1 text-center ${
                      isStepienEmpty
                        ? 'bg-rose-950/15 border-rose-500/35'
                        : 'bg-[#131C2E] border-[#1E293B]'
                    }`}
                  >
                    <div className="font-mono tabular-nums text-xs font-bold text-slate-100">
                      {bucket.year}
                    </div>
                    <div className="font-mono tabular-nums text-xs">
                      <span
                        className={
                          bucket.firstRoundCount >= 2
                            ? 'text-emerald-400 font-bold'
                            : bucket.firstRoundCount === 1
                            ? 'text-sky-300 font-semibold'
                            : 'text-rose-400 font-semibold'
                        }
                      >
                        {bucket.firstRoundCount}×1ª
                      </span>
                      <span className="text-slate-600 mx-1">·</span>
                      <span className="text-slate-300">{bucket.secondRoundCount}×2ª</span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {isStepienEmpty
                        ? 'Sin 1ª ronda'
                        : bucket.swapCount > 0
                        ? `${bucket.swapCount} swap${bucket.swapCount > 1 ? 's' : ''}`
                        : bucket.ownFirstAvailable
                        ? 'Propia'
                        : 'Externa'}
                    </div>
                  </div>
                );
              })}
            </div>

            {projection.draftCapital.stepienWarningYears.length > 0 && (
              <div className="flex items-start gap-2 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-md px-3 py-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Restricción Stepien: sin primera ronda comprometida en{' '}
                  <strong className="font-mono">
                    {projection.draftCapital.stepienWarningYears.join(', ')}
                  </strong>
                  ; las rondas adyacentes quedan bloqueadas salvo adquirir otra primera en el mismo año.
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Collapsible CBA Projection Methodology */}
      <div>
        <button
          type="button"
          onClick={() => setShowMethodology((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Cómo se proyectan los umbrales CBA 2027–2030 (+7%/año)</span>
          {showMethodology ? (
            <ChevronUp className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          )}
        </button>

        {showMethodology && (
          <p className="mt-2 text-[11px] text-slate-400 leading-relaxed bg-[#0B1120] border border-[#1E293B] rounded-lg px-3.5 py-2.5">
            Los umbrales salariales de 2026–27 corresponden al convenio CBA vigente; para 2027–28, 2028–29 y 2029–30 se proyecta un crecimiento anual conservador del +7% (por debajo del techo CBA del 10% anual) aplicado a Salary Cap, Luxury Tax, 1er Apron y 2º Apron. Rechazar una PO o TO en esta tabla simula el ahorro inmediato en memoria sin modificar los contratos oficiales.
          </p>
        )}
      </div>
    </div>
  );
}

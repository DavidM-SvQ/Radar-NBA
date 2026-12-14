import { useState } from 'react';
import { ArrowLeftRight, BookOpen, Minus, Plus, Scale } from 'lucide-react';
import type {
  CbaSeasonThresholds,
  CbaTeamTier,
  LeagueContractsPayload,
} from '../../types/nba';

type TeamPayrollItem = LeagueContractsPayload['teams'][number];
import {
  formatSalaryCompact,
  formatSalaryShort,
  getCbaTierVisualMeta,
} from '../../utils/contractsClient';
import { TeamLogo } from '../NbaVisuals';

const CBA_TIER_ORDER: CbaTeamTier[] = [
  'second_apron',
  'first_apron',
  'luxury_tax',
  'over_cap',
  'under_cap',
  'under_floor',
];

const CBA_RULES_MATRIX: Array<{
  tier: CbaTeamTier;
  matchRule: string;
  aggregation: string;
  mleAccess: string;
  signAndTrade: string;
  draftPenalty: string;
}> = [
  {
    tier: 'under_floor',
    matchRule: 'Absorbe hasta el Cap sin igualar salarios',
    aggregation: 'Permitida sin límites',
    mleAccess: 'Cap Space + Room MLE ($9.4M)',
    signAndTrade: 'Permitido recibir y enviar',
    draftPenalty: 'Sin penalización (debe llegar al 90% del Cap)',
  },
  {
    tier: 'under_cap',
    matchRule: 'Absorbe contratos con Cap Space libre',
    aggregation: 'Permitida sin límites',
    mleAccess: 'Cap Space + Room MLE ($9.4M)',
    signAndTrade: 'Permitido recibir y enviar',
    draftPenalty: 'Sin penalización',
  },
  {
    tier: 'over_cap',
    matchRule: '200%+$250K / +$8.5M / 125%+$250K (sin cruzar 1er Apron)',
    aggregation: 'Permitida',
    mleAccess: 'Non-Tax MLE ($15.0M) + BAE ($5.5M)',
    signAndTrade: 'Permitido (activa Hard Cap en 1er Apron)',
    draftPenalty: 'Sin penalización',
  },
  {
    tier: 'luxury_tax',
    matchRule: 'Tramos estándar sin cruzar el 1er Apron al alza',
    aggregation: 'Permitida',
    mleAccess: 'Taxpayer MLE ($6.1M; fija Hard Cap 2º Apron)',
    signAndTrade: 'Restringido si supera el 1er Apron',
    draftPenalty: 'Multa fiscal progresiva por dólar excedido',
  },
  {
    tier: 'first_apron',
    matchRule: '100% estricto (entrante ≤ saliente)',
    aggregation: 'Permitida (sin superar 100%)',
    mleAccess: 'Taxpayer MLE ($6.1M); sin TPE previas',
    signAndTrade: 'Prohibido recibir en Sign-and-Trade',
    draftPenalty: 'No puede fichar cortados (buyouts) con sueldo > Non-Tax MLE',
  },
  {
    tier: 'second_apron',
    matchRule: '100% estricto (entrante ≤ saliente)',
    aggregation: 'Prohibido sumar salarios por 1 contrato mayor',
    mleAccess: 'Solo contratos mínimos (pierde toda MLE)',
    signAndTrade: 'Prohibido enviar efectivo ni usar TPE',
    draftPenalty: 'Congela 1ª ronda a 7 años; cae al pick #30 si repite 3 de 5 años',
  },
];

const CBA_GLOSSARY_ITEMS: Array<{
  code: string;
  title: string;
  explanation: string;
}> = [
  {
    code: 'PO',
    title: 'Player Option (Opción de Jugador)',
    explanation:
      'El jugador decide al final de temporada si continúa un año más por ese salario o sale a la agencia libre.',
  },
  {
    code: 'TO',
    title: 'Team Option (Opción de Equipo)',
    explanation:
      'La franquicia tiene el control para renovar automáticamente el último año o liberar ese espacio salarial.',
  },
  {
    code: 'GTD',
    title: 'Contrato Garantizado',
    explanation:
      'Salario comprometido al 100% en nómina; si el jugador es cortado, sigue contando contra el Salary Cap (Dead Cap).',
  },
  {
    code: 'TWO-WAY',
    title: 'Contrato Dual (NBA / G-League)',
    explanation:
      'Permite hasta 50 partidos de temporada regular NBA sin computar contra el tope salarial ni ocupar plaza estándar.',
  },
  {
    code: 'KICKER',
    title: 'Trade Kicker (Prima de Traspaso)',
    explanation:
      'Bonificación (hasta el 15%) que eleva el salario computable si el jugador es traspasado, dificultando el encaje salarial.',
  },
  {
    code: 'HARD CAP',
    title: 'Tope Duro (Hard Cap)',
    explanation:
      'Techo infranqueable en el 1er o 2º Apron que se activa al usar ciertas excepciones (Non-Tax MLE, BAE o recibir Sign-and-Trade).',
  },
  {
    code: 'TPE',
    title: 'Trade Player Exception',
    explanation:
      'Crédito salarial temporal (1 año) generado al enviar más salario del recibido; inusable si el equipo supera el 1er Apron.',
  },
  {
    code: 'BIRD',
    title: 'Derechos Bird',
    explanation:
      'Permiten a una franquicia renovar a sus propios jugadores tras 3 temporadas superando el Salary Cap sin restricción.',
  },
  {
    code: 'AGREGACIÓN',
    title: 'Agregación de Contratos',
    explanation:
      'Sumar 2 o más contratos salientes para cuadrar el salario de una estrella entrante. Prohibida por completo sobre el 2º Apron.',
  },
];

export interface CbaGuideTabProps {
  thresholds: CbaSeasonThresholds;
  teamsList: TeamPayrollItem[];
  teamsByCbaTier: Record<CbaTeamTier, TeamPayrollItem[]>;
  onOpenTradeMachine: () => void;
  onSelectTeamSheet: (teamAbbr: string) => void;
}

export default function CbaGuideTab({
  thresholds: th,
  teamsList,
  teamsByCbaTier,
  onOpenTradeMachine,
  onSelectTeamSheet,
}: CbaGuideTabProps) {
  const [expandedGuideTiers, setExpandedGuideTiers] = useState<
    Partial<Record<CbaTeamTier, boolean>>
  >({});

  return (
    <div className="space-y-6">
      {/* Intro Header */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-5 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-base font-display font-bold text-slate-100 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-orange-400 shrink-0" />
            Guía Didáctica del Convenio Colectivo CBA 2023 (Temporada 2026–27)
          </h3>
          <button
            type="button"
            onClick={onOpenTradeMachine}
            className="h-8 px-3 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Probar reglas en Trade Machine
          </button>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed max-w-4xl">
          El convenio NBA divide a las 30 franquicias en seis escalones salariales. Cada línea que cruza un equipo activa nuevas herramientas o restricciones estrictas en traspasos, excepciones de agencia libre y rondas futuras del Draft. Haz clic en cualquier equipo del mapa para abrir su nómina detallada.
        </p>
      </div>

      {/* 6 Escalones CBA Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          {
            tier: 'under_floor' as CbaTeamTier,
            range: `< ${formatSalaryShort(th.salaryFloor)}`,
            headline: 'Reconstrucción y Espacio Máximo',
            body: 'Por debajo del 90% del Salary Cap. Pueden absorber grandes contratos a cambio de rondas de Draft, pero deben alcanzar el suelo salarial al final del curso para cobrar su parte del reparto del impuesto de lujo.',
          },
          {
            tier: 'under_cap' as CbaTeamTier,
            range: `${formatSalaryShort(th.salaryFloor)} – ${formatSalaryShort(th.salaryCap)}`,
            headline: 'Flexibilidad Directa (Cap Space)',
            body: 'Operan con espacio libre bajo el tope salarial. Pueden firmar agentes libres directamente, absorber contratos sin devolver salario equivalente y disponen de la Room MLE ($9.4M) tras agotar su margen.',
          },
          {
            tier: 'over_cap' as CbaTeamTier,
            range: `${formatSalaryShort(th.salaryCap)} – ${formatSalaryShort(th.luxuryTax)}`,
            headline: 'Zona Competitiva sin Impuesto',
            body: 'Superan el tope gracias a derechos Bird y renovaciones, pero no pagan multa fiscal. Tienen acceso pleno a la Non-Taxpayer MLE ($15.0M) y a la Bi-Annual Exception ($5.5M), además de los tramos holgados de emparejamiento en traspasos.',
          },
          {
            tier: 'luxury_tax' as CbaTeamTier,
            range: `${formatSalaryShort(th.luxuryTax)} – ${formatSalaryShort(th.firstApron)}`,
            headline: 'Zona Pagadora Progresiva',
            body: 'Cada dólar sobre los $200.4M conlleva multas escalonadas (desde 1.50x hasta más de 5x). Conservan flexibilidad moderada en traspasos siempre que la operación no les haga cruzar el muro del 1er Apron.',
          },
          {
            tier: 'first_apron' as CbaTeamTier,
            range: `${formatSalaryShort(th.firstApron)} – ${formatSalaryShort(th.secondApron)}`,
            headline: 'Regla del 100% en Traspasos',
            body: 'Prohibido recibir más salario del que se envía (match 100% estricto). No pueden adquirir jugadores vía Sign-and-Trade, no pueden usar excepciones de traspaso previas (TPE) ni firmar buyouts con salario superior a la Non-Tax MLE.',
          },
          {
            tier: 'second_apron' as CbaTeamTier,
            range: `> ${formatSalaryShort(th.secondApron)}`,
            headline: 'El Muro Definitivo del CBA',
            body: 'Bloqueo máximo: prohibido agregar dos o más contratos para fichar a un jugador más caro, sin Taxpayer MLE (solo mínimos), prohibido enviar efectivo en traspasos y congelación de su primera ronda del Draft a 7 años.',
          },
        ].map((item) => {
          const meta = getCbaTierVisualMeta(item.tier);
          const tierTeams = teamsByCbaTier[item.tier] || [];
          const count = tierTeams.length;
          const isExpanded = Boolean(expandedGuideTiers[item.tier]);
          return (
            <div
              key={item.tier}
              className={`bg-[#131C2E] border ${meta.borderClass} rounded-lg p-5 space-y-3 flex flex-col justify-between`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold font-mono ${meta.textClass}`}>
                    {meta.labelEs}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-300">
                    {item.range}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-slate-100">{item.headline}</h4>
                <p className="text-xs text-slate-400 leading-relaxed">{item.body}</p>
              </div>

              <div className="pt-2.5 border-t border-[#1E293B] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-mono tabular-nums font-semibold ${meta.textClass}`}>
                    {count} franquicia{count === 1 ? '' : 's'} en 2026–27
                  </span>
                  {count > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGuideTiers((prev) => ({
                          ...prev,
                          [item.tier]: !prev[item.tier],
                        }))
                      }
                      aria-expanded={isExpanded}
                      className="h-6 px-2 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/60 text-[11px] font-medium text-slate-200 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                    >
                      {isExpanded ? (
                        <>
                          <Minus className="w-3 h-3 text-orange-400" />
                          <span>Ocultar</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3 h-3 text-orange-400" />
                          <span>Detalle</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {count > 0 && !isExpanded && (
                  <div className="flex items-center flex-wrap gap-1.5">
                    {tierTeams.map((t) => (
                      <button
                        key={t.teamAbbr}
                        type="button"
                        onClick={() => onSelectTeamSheet(t.teamAbbr)}
                        title={`${t.teamName} · ${formatSalaryCompact(t.activePayroll)} (clic para ver nómina)`}
                        className="p-0.5 rounded-md bg-[#0B1120] border border-[#1E293B] hover:border-orange-500/70 transition-colors"
                      >
                        <TeamLogo
                          abbr={t.teamAbbr}
                          teamId={t.teamId}
                          logoUrl={t.logoUrl}
                          size="sm"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {count > 0 && isExpanded && (
                  <div className="bg-[#0B1120] border border-[#1E293B] rounded-lg divide-y divide-[#1E293B]/60 max-h-56 overflow-y-auto">
                    {tierTeams.map((t) => (
                      <button
                        key={t.teamAbbr}
                        type="button"
                        onClick={() => onSelectTeamSheet(t.teamAbbr)}
                        className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#182338] transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <TeamLogo
                            abbr={t.teamAbbr}
                            teamId={t.teamId}
                            logoUrl={t.logoUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {t.teamName}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                              {t.capPct}% Cap · {t.rosterCount} jug.
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono tabular-nums text-xs font-bold text-slate-100">
                            {formatSalaryShort(t.activePayroll)}
                          </div>
                          <div className="text-[10px] text-orange-400">Ver nómina →</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive 30-Team League Map by CBA Tier */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Scale className="w-4 h-4 text-orange-400" />
              Mapa Interactivo de las 30 Franquicias por Escalón CBA (2026–27)
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Haz clic en cualquier franquicia para inspeccionar su Cap Sheet completo.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {teamsList.length} equipos clasificados en vivo
          </span>
        </div>

        <div className="space-y-3">
          {CBA_TIER_ORDER.map((tier) => {
            const meta = getCbaTierVisualMeta(tier);
            const tierTeams = teamsByCbaTier[tier] || [];
            return (
              <div
                key={tier}
                className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-bold ${meta.textClass}`}>
                    {meta.labelEs}
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {tierTeams.length} equipo{tierTeams.length === 1 ? '' : 's'}
                  </span>
                </div>
                {tierTeams.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2">
                    {tierTeams.map((t) => (
                      <button
                        key={t.teamAbbr}
                        type="button"
                        onClick={() => onSelectTeamSheet(t.teamAbbr)}
                        className="p-2 rounded-lg bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/60 flex items-center gap-2 text-left transition-colors"
                      >
                        <TeamLogo
                          abbr={t.teamAbbr}
                          teamId={t.teamId}
                          logoUrl={t.logoUrl}
                          size="sm"
                          framed
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-100 truncate">
                            {t.teamAbbr}
                          </div>
                          <div className="font-mono tabular-nums text-[10px] text-slate-400">
                            {formatSalaryCompact(t.activePayroll)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">
                    Ninguna franquicia se encuentra actualmente en este tramo.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Comparative Rules Matrix */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-5 space-y-3">
        <div>
          <h4 className="text-sm font-bold text-slate-100">
            Matriz Comparativa: Qué puedes hacer en cada escalón
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            Resumen operativo de las reglas aplicadas por la Trade Machine en Modo Estricto CBA.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-[#1E293B]">
                <th className="py-2.5 px-3 font-medium">Escalón CBA</th>
                <th className="py-2.5 px-3 font-medium">Emparejamiento Salarial</th>
                <th className="py-2.5 px-3 font-medium">Agregación</th>
                <th className="py-2.5 px-3 font-medium">Excepciones (MLE / BAE)</th>
                <th className="py-2.5 px-3 font-medium">Sign-and-Trade</th>
                <th className="py-2.5 px-3 font-medium">Restricciones Adicionales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]/60">
              {CBA_RULES_MATRIX.map((row) => {
                const meta = getCbaTierVisualMeta(row.tier);
                return (
                  <tr key={row.tier} className="hover:bg-[#182338]/50">
                    <td className={`py-2.5 px-3 font-bold whitespace-nowrap ${meta.textClass}`}>
                      {meta.shortLabel}
                    </td>
                    <td className="py-2.5 px-3 text-slate-200">{row.matchRule}</td>
                    <td className="py-2.5 px-3 text-slate-300">{row.aggregation}</td>
                    <td className="py-2.5 px-3 text-slate-300">{row.mleAccess}</td>
                    <td className="py-2.5 px-3 text-slate-300">{row.signAndTrade}</td>
                    <td className="py-2.5 px-3 text-slate-400">{row.draftPenalty}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Contract Clauses Glossary */}
      <div className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-5 space-y-3">
        <h4 className="text-sm font-bold text-slate-100">
          Diccionario Rápido de Cláusulas y Conceptos Salariales
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {CBA_GLOSSARY_ITEMS.map((item) => (
            <div
              key={item.code}
              className="bg-[#0B1120] border border-[#1E293B] rounded-lg p-3.5 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-100">{item.title}</span>
                <span className="font-mono text-[10px] font-bold text-orange-400 shrink-0">
                  {item.code}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {item.explanation}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

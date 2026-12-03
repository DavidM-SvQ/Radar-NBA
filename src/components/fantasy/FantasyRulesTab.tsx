import { SortableTh } from '../MetricUiHelpers';
import { STICKY_THEAD_CLASS, sortRows, useTableSort } from '../../utils/tableSort';
import { formatFptsExact } from '../../utils/fantasyScoring';
import {
  OFFICIAL_SCORING_CATEGORIES_ROWS,
  type EnrichedFantasyItem,
} from './fantasyAssistantHelpers';

interface FantasyRulesTabProps {
  activeSeasonLabel: string;
  referenceValidationPlayers: EnrichedFantasyItem[];
  onInspectAuditPlayer: (playerId: string) => void;
}

export function FantasyRulesTab({
  activeSeasonLabel,
  referenceValidationPlayers,
  onInspectAuditPlayer,
}: FantasyRulesTabProps) {
  const {
    sortKey: rulesSortKey,
    sortAsc: rulesSortAsc,
    toggleSort: toggleRulesSort,
  } = useTableSort<'action' | 'code' | 'fpts' | 'description'>(null, false, [
    'action',
    'code',
    'description',
  ]);

  return (
    <section className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-5 sm:p-6 space-y-6 text-xs text-slate-300">
      <div className="space-y-1 pb-4 border-b border-[#1E293B]">
        <h2 className="text-base sm:text-lg font-bold text-slate-100">
          5. Reglamento Oficial y Criterios de Puntuación de la Liga
        </h2>
        <p className="text-slate-400">
          Resumen íntegro de las normas operativas de plantilla, bloqueo semanal de los lunes, gestión manual del mercado y tabla oficial de pesos FPTS aplicada en todos los cálculos de la plataforma.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-2 border-b border-[#1E293B]">
        {/* 1. ESTRUCTURA Y BLOQUEO */}
        <div className="space-y-3">
          <h3 className="font-semibold text-slate-100 text-sm">
            01. Estructura de Plantilla, Mercado y Bloqueo Semanal
          </h3>
          <ul className="space-y-2.5 text-slate-400 leading-relaxed">
            <li>
              <strong className="text-slate-200">Tope estricto de 12 contratos:</strong>{' '}
              Ningún equipo puede superar los <strong className="text-orange-400">12 jugadores</strong> simultáneos. Con la plantilla llena (12/12), cualquier fichaje de Agente Libre exige cortar obligatoriamente a 1 jugador (Alta × Corte).
            </li>
            <li>
              <strong className="text-slate-200">10 Titulares + 2 Reservas:</strong>{' '}
              Únicamente los 10 jugadores alineados como titulares suman puntos durante la semana; los 2 jugadores en banquillo quedan de reserva sin puntuar.
            </li>
            <li>
              <strong className="text-slate-200">Bloqueo semanal estricto (Madrugada del lunes):</strong>{' '}
              Las alineaciones se cierran con el salto inicial del primer partido del lunes. No existen cambios diarios ni sustituciones entre semana.
            </li>
            <li>
              <strong className="text-slate-200">Penalización real por baja o descanso (0.0 FPTS):</strong>{' '}
              Todo partido perdido por lesión (OUT), sanción o descanso tras el cierre del lunes computa <strong className="text-rose-400">0.0 FPTS</strong> sin reemplazo posible.
            </li>
            <li>
              <strong className="text-slate-200">Volumen semanal esperado:</strong>{' '}
              Se rige por la relación <span className="font-mono text-slate-200">Partidos de la Semana × Media FPTS/Partido</span>, ponderando disponibilidad física antes del bloqueo.
            </li>
          </ul>
        </div>

        {/* 2. COMPROBACIÓN EN VIVO DE PUNTOS */}
        <div className="space-y-3">
          <h3 className="font-semibold text-slate-100 text-sm">
            02. Comprobación en Vivo sobre Temporada {activeSeasonLabel}
          </h3>
          <p className="text-slate-400 leading-relaxed">
            Cálculo automático verificado sobre las actas oficiales {activeSeasonLabel} aplicando exactamente la tabla inferior. Pulsa sobre cualquier jugador para inspeccionar el desglose tiro a tiro de cada noche:
          </p>
          <div className="divide-y divide-[#1E293B] border border-[#1E293B] rounded-lg bg-[#0B1120] overflow-hidden">
            {referenceValidationPlayers.map((item) => (
              <div
                key={item.player.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-100 block truncate">
                    {item.player.name} ({item.player.teamAbbr})
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {item.stats.currentSeasonGamesPlayed} partidos jugados en {activeSeasonLabel}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                  <div className="text-right">
                    <span className="text-emerald-400 font-bold block">
                      {formatFptsExact(item.stats.seasonTotalFpts)} FPTS
                    </span>
                    <span className="text-[11px] text-orange-400">
                      Media {item.stats.seasonAvgFpts.toFixed(1)} / PJ
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectAuditPlayer(item.player.id)}
                    className="px-2.5 py-1 rounded bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/60 text-slate-200 font-sans text-[11px] transition-colors"
                  >
                    Ver partidos
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. TABLA OFICIAL DE PUNTUACIÓN */}
      <div className="space-y-3">
        <h3 className="font-semibold text-slate-100 text-sm">
          03. Tabla Oficial del Sistema de Puntuación (13 Categorías FPTS)
        </h3>
        <div className="overflow-auto max-h-[60vh] border border-[#1E293B] rounded-lg bg-[#0B1120]">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead className={STICKY_THEAD_CLASS}>
              <tr className="border-b border-[#1E293B] text-slate-400">
                <SortableTh
                  label="Acción Estadística"
                  align="left"
                  active={rulesSortKey === 'action'}
                  asc={rulesSortAsc}
                  onSort={() => toggleRulesSort('action')}
                  className="py-2.5 px-3.5 font-sans"
                />
                <SortableTh
                  label="Código"
                  align="left"
                  active={rulesSortKey === 'code'}
                  asc={rulesSortAsc}
                  onSort={() => toggleRulesSort('code')}
                  className="py-2.5 px-3 font-sans"
                />
                <SortableTh
                  label="Valor FPTS"
                  align="right"
                  active={rulesSortKey === 'fpts'}
                  asc={rulesSortAsc}
                  onSort={() => toggleRulesSort('fpts')}
                  className="py-2.5 px-3 font-sans"
                />
                <SortableTh
                  label="Aplicación Exacta en el Cálculo"
                  align="left"
                  active={rulesSortKey === 'description'}
                  asc={rulesSortAsc}
                  onSort={() => toggleRulesSort('description')}
                  className="py-2.5 px-3.5 font-sans"
                />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]/80">
              {(rulesSortKey
                ? sortRows(
                    OFFICIAL_SCORING_CATEGORIES_ROWS,
                    (r) => {
                      switch (rulesSortKey) {
                        case 'action':
                          return r.action;
                        case 'code':
                          return r.code;
                        case 'fpts':
                          return r.fptsVal;
                        case 'description':
                          return r.description;
                        default:
                          return r.action;
                      }
                    },
                    rulesSortAsc
                  )
                : OFFICIAL_SCORING_CATEGORIES_ROWS
              ).map((r) => (
                <tr key={r.code} className="hover:bg-[#182338]/60 transition-colors">
                  <td className="py-2 px-3.5 font-sans font-semibold text-slate-200">
                    {r.action}
                  </td>
                  <td className="py-2 px-3 text-orange-400">{r.code}</td>
                  <td
                    className={`py-2 px-3 text-right font-bold ${
                      r.tone === 'positive' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {r.fptsDisplay}
                  </td>
                  <td className="py-2 px-3.5 text-slate-400 font-sans">{r.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

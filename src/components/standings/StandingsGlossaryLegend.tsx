import type { ExperienceMode } from '../../types/nba';

export type StandingsLegendVariant = 'standings' | 'interconf' | 'divisions';

interface StandingsGlossaryLegendProps {
  variant: StandingsLegendVariant;
  experienceMode?: ExperienceMode;
  isPartial?: boolean;
}

interface LegendItem {
  abbr: string;
  desc: string;
}

export function StandingsGlossaryLegend({
  variant,
  experienceMode = 'advanced',
  isPartial = false,
}: StandingsGlossaryLegendProps) {
  const items: LegendItem[] =
    variant === 'standings'
      ? [
          { abbr: 'Pos', desc: 'Posición en conferencia (1º–15º) o liga global (1º–30º)' },
          ...(isPartial
            ? [
                {
                  abbr: 'Δ Pos',
                  desc: 'Variación de puesto en este tramo o split frente a la tabla general de temporada (▲ sube, ▼ baja)',
                },
                {
                  abbr: 'Δ NetRtg',
                  desc: 'Diferencia del NetRtg en el tramo o split respecto al NetRtg global de la temporada',
                },
                {
                  abbr: 'Clutch ≤5',
                  desc: 'Partidos cerrados resueltos por una diferencia final de 5 puntos o menos',
                },
              ]
            : []),
          { abbr: 'V / D', desc: 'Victorias y derrotas acumuladas en el tramo activo' },
          { abbr: '%V', desc: 'Porcentaje de victorias (formato NBA de 3 decimales)' },
          {
            abbr: 'GB',
            desc: 'Partidos de distancia respecto al líder: ((V líder − V) + (D − D líder)) / 2',
          },
          { abbr: 'Casa / Fuera', desc: 'Balance de victorias y derrotas como local y visitante' },
          { abbr: 'Conf.', desc: 'Balance frente a equipos de la misma conferencia' },
          { abbr: 'Div.', desc: 'Balance frente a rivales de la misma división' },
          {
            abbr: 'vs >.500',
            desc: isPartial
              ? 'Balance en el tramo ante rivales con más del 50% de victorias en la temporada'
              : 'Balance frente a rivales con más del 50% de victorias',
          },
          { abbr: 'L10', desc: 'Balance en los últimos 10 partidos dentro del periodo mostrado' },
          { abbr: 'Últ. 5', desc: 'Secuencia cronológica de los últimos 5 partidos (V victoria, D derrota)' },
          { abbr: 'Racha', desc: 'Racha vigente de victorias (V) o derrotas (D) consecutivas' },
          { abbr: 'Dif.', desc: 'Diferencial medio de puntos por partido (anotados menos recibidos)' },
          ...(experienceMode === 'advanced' || isPartial
            ? [
                {
                  abbr: 'NetRtg',
                  desc: 'Diferencial neto estimado por cada 100 posesiones (OffRtg − DefRtg)',
                },
              ]
            : []),
        ]
      : variant === 'interconf'
      ? [
          { abbr: 'PJ', desc: 'Partidos jugados entre equipos de distinta conferencia' },
          { abbr: 'Conf.', desc: 'Conferencia del equipo (Este u Oeste)' },
          { abbr: 'vs Otra Conf.', desc: 'Balance V-D ante equipos de la conferencia contraria' },
          { abbr: '%V Inter.', desc: 'Porcentaje de victorias en duelos interconferencia' },
          { abbr: 'Dif. Inter.', desc: 'Diferencial medio de puntos por partido ante la otra conferencia' },
          { abbr: 'vs Misma Conf.', desc: 'Balance V-D frente a rivales de su propia conferencia' },
          { abbr: 'Balance Global', desc: 'Récord total V-D del equipo en el tramo seleccionado' },
        ]
      : [
          { abbr: 'Global V-D', desc: 'Suma de victorias y derrotas de los 5 equipos de la división' },
          { abbr: '%V Global', desc: 'Porcentaje de victorias conjunto de toda la división' },
          { abbr: 'vs Otras Div.', desc: 'Balance acumulado frente a las otras 5 divisiones NBA' },
          { abbr: '%V Inter-Div.', desc: 'Porcentaje de victorias en duelos fuera de la propia división' },
          { abbr: 'vs Otra Conf.', desc: 'Balance acumulado de la división ante la conferencia rival' },
          { abbr: 'Dif. Medio', desc: 'Promedio del diferencial de puntos por partido de sus 5 equipos' },
          { abbr: 'P / PI', desc: 'Equipos de la división en zona Playoffs (1º–6º) y Play-In (7º–10º)' },
          { abbr: 'GB Div.', desc: 'Distancia en partidos respecto al líder de cada división (tarjetas)' },
        ];

  return (
    <section
      aria-label="Leyenda de siglas de la clasificación"
      className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden"
    >
      <div className="px-4 py-2.5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-display text-xs sm:text-sm font-bold text-slate-200">
          Leyenda de siglas
        </h4>
        <span className="text-[11px] text-slate-400">
          Pulsa cualquier cabecera de tabla para ordenar · Desempates oficiales NBA por defecto
        </span>
      </div>

      <dl className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-2.5 text-xs">
        {items.map((item) => (
          <div key={item.abbr} className="flex items-baseline gap-2 min-w-0">
            <dt className="font-mono tabular-nums font-semibold text-orange-300 shrink-0 whitespace-nowrap">
              {item.abbr}
            </dt>
            <dd className="text-slate-400 leading-snug">{item.desc}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

import { useMemo } from 'react';
import { ArrowRight, RefreshCw, Target } from 'lucide-react';
import type { GameShotMapPayload, ShotZoneId } from '../../types/nba';
import { buildGameShotMapInsights } from '../../utils/shotZonesMapEngine';
import { InteractiveShotZonesCourt } from './InteractiveShotZonesCourt';

interface ChronicleShotMapPreviewCardProps {
  shotMap: GameShotMapPayload | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenFullShotMap: (initialZoneId?: ShotZoneId | null) => void;
}

export function ChronicleShotMapPreviewCard({
  shotMap,
  loading,
  error,
  onRetry,
  onOpenFullShotMap,
}: ChronicleShotMapPreviewCardProps) {
  const insights = useMemo(
    () => (shotMap ? buildGameShotMapInsights(shotMap) : null),
    [shotMap]
  );

  if (loading && !shotMap) {
    return (
      <section className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="h-4 w-56 rounded bg-slate-800/80 animate-pulse" />
          <div className="h-7 w-40 rounded bg-slate-800/80 animate-pulse" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-5 h-[220px] rounded-xl bg-slate-800/50 animate-pulse" />
          <div className="md:col-span-7 space-y-2.5">
            <div className="h-4 w-full rounded bg-slate-800/70 animate-pulse" />
            <div className="h-4 w-11/12 rounded bg-slate-800/70 animate-pulse" />
            <div className="h-4 w-4/5 rounded bg-slate-800/70 animate-pulse" />
          </div>
        </div>
      </section>
    );
  }

  if (error && !shotMap) {
    return (
      <section className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Target className="w-4 h-4 text-orange-400 shrink-0" />
          <span>No se pudo cargar el resumen de mapa de disparos ({error}).</span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-orange-500/50 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reintentar
        </button>
      </section>
    );
  }

  if (!shotMap || shotMap.totalShots === 0) {
    return null;
  }

  const awayPaint =
    shotMap.away.zones.restrictedArea.pts + shotMap.away.zones.paintNonRa.pts;
  const homePaint =
    shotMap.home.zones.restrictedArea.pts + shotMap.home.zones.paintNonRa.pts;

  const awayThreeFgm =
    shotMap.away.zones.leftCorner3.fgm +
    shotMap.away.zones.rightCorner3.fgm +
    shotMap.away.zones.aboveBreak3.fgm;
  const awayThreeFga =
    shotMap.away.zones.leftCorner3.fga +
    shotMap.away.zones.rightCorner3.fga +
    shotMap.away.zones.aboveBreak3.fga;
  const homeThreeFgm =
    shotMap.home.zones.leftCorner3.fgm +
    shotMap.home.zones.rightCorner3.fgm +
    shotMap.home.zones.aboveBreak3.fgm;
  const homeThreeFga =
    shotMap.home.zones.leftCorner3.fga +
    shotMap.home.zones.rightCorner3.fga +
    shotMap.home.zones.aboveBreak3.fga;

  return (
    <section className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-800/70">
        <div className="flex items-center gap-2 min-w-0">
          <Target className="w-4 h-4 text-orange-400 shrink-0" />
          <h3 className="text-sm font-bold text-slate-100 tracking-tight">
            Mapa de Disparos · Radiografía Zonal
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-400 hidden sm:inline">
            · {shotMap.totalShots} tiros de campo
          </span>
        </div>

        <button
          type="button"
          onClick={() => onOpenFullShotMap(null)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/12 px-3 py-1.5 text-xs font-semibold text-orange-300 hover:bg-orange-500/20 hover:text-orange-200 transition-colors whitespace-nowrap shrink-0"
        >
          <span>Abrir Mapa de Tiro completo</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-5">
          <InteractiveShotZonesCourt
            zones={shotMap.overall.zones}
            showShots={false}
            compact
            maxWidthClass="max-w-[270px]"
            onSelectZone={(zoneId) => onOpenFullShotMap(zoneId)}
          />
          <p className="mt-1.5 text-center text-[10px] text-slate-400">
            Haz clic en cualquier zona para abrir el mapa filtrado
          </p>
        </div>

        <div className="md:col-span-7 flex flex-col justify-between gap-3.5">
          {/* Compact comparison strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-slate-800/70 bg-slate-950/50 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Pintura (PTS)
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-100 font-bold">
                {shotMap.awayAbbr} {awayPaint} · {shotMap.homeAbbr} {homePaint}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800/70 bg-slate-950/50 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Triples (T3)
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-100 font-bold">
                {awayThreeFgm}/{awayThreeFga} · {homeThreeFgm}/{homeThreeFga}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800/70 bg-slate-950/50 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                eFG% Partido
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-100 font-bold">
                {shotMap.away.totalEfgPct.toFixed(1)}% · {shotMap.home.totalEfgPct.toFixed(1)}%
              </div>
            </div>
          </div>

          {/* 3 editorial shot-map bullets */}
          {insights && insights.bullets.length > 0 && (
            <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
              {insights.bullets.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-orange-400/80 shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

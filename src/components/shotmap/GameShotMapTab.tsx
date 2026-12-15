import { useMemo, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  RefreshCw,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  GameShotMapPayload,
  ShotDominatorMode,
  ShotQuarterFilter,
  ShotZoneId,
} from '../../types/nba';
import {
  SHOT_ZONE_IDS,
  SHOT_ZONE_META,
  buildGameShotMapInsights,
  computeGameZoneDominators,
  filterGameShotMap,
} from '../../utils/shotZonesMapEngine';
import { buildSvgChartSnapshotBlob } from '../../utils/exportImageCard';
import { ExportImageButton } from '../ExportImageButton';
import { InteractiveShotZonesCourt } from './InteractiveShotZonesCourt';

type ShotScopeMode = 'all' | 'away' | 'home' | 'compare' | 'player';

interface GameShotMapTabProps {
  shotMap: GameShotMapPayload | null;
  loading: boolean;
  error: string | null;
  initialZoneId?: ShotZoneId | null;
  onRetry: () => void;
  onInspectPlayer?: (playerId: string) => void;
}

export function GameShotMapTab({
  shotMap,
  loading,
  error,
  initialZoneId = null,
  onRetry,
  onInspectPlayer,
}: GameShotMapTabProps) {
  const [scope, setScope] = useState<ShotScopeMode>('all');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [quarter, setQuarter] = useState<ShotQuarterFilter>('all');
  const [showShots, setShowShots] = useState<boolean>(false); // Default OFF per user spec
  const [selectedZoneId, setSelectedZoneId] = useState<ShotZoneId | null>(initialZoneId);
  const [dominatorMode, setDominatorMode] = useState<ShotDominatorMode>('absolute'); // Default ABSOLUTE per user spec

  const hasOtShots = useMemo(
    () => Boolean(shotMap?.shots.some((s) => s.period >= 5)),
    [shotMap]
  );
  const hasClutchShots = useMemo(
    () => Boolean(shotMap?.shots.some((s) => s.isClutch)),
    [shotMap]
  );

  const effectivePlayerId = useMemo(() => {
    if (!shotMap || shotMap.players.length === 0) return '';
    if (selectedPlayerId && shotMap.players.some((p) => p.playerId === selectedPlayerId)) {
      return selectedPlayerId;
    }
    return shotMap.players[0].playerId;
  }, [shotMap, selectedPlayerId]);

  const filtered = useMemo(() => {
    if (!shotMap) return null;
    return filterGameShotMap(shotMap, {
      scope: scope === 'compare' ? 'all' : scope,
      playerId: scope === 'player' ? effectivePlayerId : null,
      quarter,
    });
  }, [shotMap, scope, effectivePlayerId, quarter]);

  const dominators = useMemo(() => {
    if (!filtered) return [];
    return computeGameZoneDominators(filtered.quarterPayload, dominatorMode);
  }, [filtered, dominatorMode]);

  const insights = useMemo(
    () => (shotMap ? buildGameShotMapInsights(shotMap) : null),
    [shotMap]
  );

  const selectedPlayerObj = useMemo(
    () => shotMap?.players.find((p) => p.playerId === effectivePlayerId) || null,
    [shotMap, effectivePlayerId]
  );

  const svgContainerId = `game-shotmap-svg-${shotMap?.eventId || 'empty'}`;

  if (loading && !shotMap) {
    return (
      <div className="space-y-4">
        <div className="h-12 rounded-xl border border-slate-800/80 bg-slate-900/50 animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 h-[380px] rounded-xl border border-slate-800/80 bg-slate-900/50 animate-pulse" />
          <div className="lg:col-span-6 h-[380px] rounded-xl border border-slate-800/80 bg-slate-900/50 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !shotMap) {
    return (
      <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-8 text-center space-y-3">
        <Target className="w-8 h-8 text-orange-400 mx-auto" />
        <h3 className="text-sm font-bold text-slate-100">
          No se pudo cargar el mapa de disparos
        </h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/15 px-3.5 py-2 text-xs font-semibold text-orange-300 hover:bg-orange-500/25 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reintentar carga
        </button>
      </div>
    );
  }

  if (!shotMap || shotMap.totalShots === 0 || !filtered) {
    return (
      <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-8 text-center space-y-2">
        <Target className="w-8 h-8 text-slate-500 mx-auto" />
        <h3 className="text-sm font-bold text-slate-200">
          Sin coordenadas oficiales de lanzamiento
        </h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          El feed de Play-by-Play todavía no dispone de coordenadas de tiros de campo para este partido.
        </p>
      </div>
    );
  }

  const activeScopeTitle =
    scope === 'all'
      ? `${shotMap.awayAbbr} @ ${shotMap.homeAbbr} · Partido completo`
      : scope === 'away'
      ? `${shotMap.awayAbbr} (Visitante)`
      : scope === 'home'
      ? `${shotMap.homeAbbr} (Local)`
      : scope === 'compare'
      ? `Comparativa ${shotMap.awayAbbr} vs ${shotMap.homeAbbr}`
      : selectedPlayerObj
      ? `${selectedPlayerObj.playerName} (${selectedPlayerObj.teamAbbr})`
      : 'Jugador';

  const quarterOptions: Array<{ id: ShotQuarterFilter; label: string }> = [
    { id: 'all', label: 'Todo' },
    { id: '1', label: '1C' },
    { id: '2', label: '2C' },
    { id: '3', label: '3C' },
    { id: '4', label: '4C' },
    ...(hasOtShots ? [{ id: 'ot' as ShotQuarterFilter, label: 'OT' }] : []),
    ...(hasClutchShots ? [{ id: 'clutch' as ShotQuarterFilter, label: 'Clutch' }] : []),
  ];

  const handleExportPng = async () => {
    const b = filtered.bucket;
    return buildSvgChartSnapshotBlob({
      containerId: svgContainerId,
      filename: `mapa-tiro-${shotMap.awayAbbr}-${shotMap.homeAbbr}-${shotMap.gameDate || shotMap.eventId}.png`,
      categoryTag: 'MAPA DE DISPAROS · ZONAS NBA',
      title: `${shotMap.awayAbbr} @ ${shotMap.homeAbbr} — ${activeScopeTitle}`,
      subtitle: `${shotMap.gameDate || ''} · ${b.totalFgm}/${b.totalFga} TC (${b.totalFgPct.toFixed(1)}%) · eFG% ${b.totalEfgPct.toFixed(1)}% · ${b.totalPts} PTS en juego`,
      kpis: [
        {
          label: 'TIROS DE CAMPO',
          value: `${b.totalFgm}/${b.totalFga}`,
          sublabel: `${b.totalFgPct.toFixed(1)}% TC`,
        },
        {
          label: 'ARO (RA)',
          value: `${b.zones.restrictedArea.fgPct.toFixed(1)}%`,
          sublabel: `${b.zones.restrictedArea.fgm}/${b.zones.restrictedArea.fga} · ${b.zones.restrictedArea.pts} pts`,
        },
        {
          label: 'TRIPLE FRONTAL',
          value: `${b.zones.aboveBreak3.fgPct.toFixed(1)}%`,
          sublabel: `${b.zones.aboveBreak3.fgm}/${b.zones.aboveBreak3.fga} · ${b.zones.aboveBreak3.pts} pts`,
        },
        {
          label: 'EFG% ZONAL',
          value: `${b.totalEfgPct.toFixed(1)}%`,
          sublabel: `${b.totalPts} PTS totales`,
        },
      ],
      editorialVerdict: insights?.verdictLine,
    });
  };

  const awayShotsQuarter = filtered.quarterPayload.shots.filter(
    (s) => s.teamAbbr === shotMap.awayAbbr
  );
  const homeShotsQuarter = filtered.quarterPayload.shots.filter(
    (s) => s.teamAbbr === shotMap.homeAbbr
  );

  return (
    <div className="space-y-5">
      {/* Control Toolbar */}
      <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Scope Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Partido' },
                { id: 'away', label: shotMap.awayAbbr },
                { id: 'home', label: shotMap.homeAbbr },
                { id: 'compare', label: 'Comparativa' },
                { id: 'player', label: 'Jugador' },
              ] as Array<{ id: ShotScopeMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScope(opt.id)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  scope === opt.id
                    ? 'border-orange-500/60 bg-orange-500/15 text-orange-300'
                    : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {scope === 'player' && shotMap.players.length > 0 && (
              <select
                value={effectivePlayerId}
                onChange={(e) => setSelectedPlayerId(e.target.value)}
                aria-label="Seleccionar jugador del partido"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-orange-500 focus:outline-none"
              >
                {shotMap.players.map((p) => (
                  <option key={`${p.teamAbbr}-${p.playerId}`} value={p.playerId}>
                    {p.playerName} ({p.teamAbbr}) · {p.totalFgm}/{p.totalFga}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Right actions: Individual Shots Toggle + PNG Export */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowShots((prev) => !prev)}
              aria-pressed={showShots}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showShots
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-600 hover:text-white'
              }`}
            >
              {showShots ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>
                {showShots ? 'Ocultar tiros individuales' : 'Mostrar tiros individuales (● / ×)'}
              </span>
            </button>

            <ExportImageButton
              onBuildImage={handleExportPng}
              label="Exportar PNG"
              compactOnMobile
            />
          </div>
        </div>

        {/* Quarter Filter Strip + Active Zone Pill Clear */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] font-semibold text-slate-400 mr-1.5">Tramo:</span>
            {quarterOptions.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setQuarter(q.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-mono font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  quarter === q.id
                    ? 'bg-slate-200 text-slate-950'
                    : 'bg-slate-950/60 text-slate-400 hover:text-slate-100'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400">
            <span>
              {filtered.bucket.totalFgm}/{filtered.bucket.totalFga} TC ({filtered.bucket.totalFgPct.toFixed(1)}%) · eFG% {filtered.bucket.totalEfgPct.toFixed(1)}%
            </span>
            {selectedZoneId && (
              <button
                type="button"
                onClick={() => setSelectedZoneId(null)}
                className="rounded-md border border-orange-500/40 bg-orange-500/10 px-2 py-0.5 text-[11px] font-sans font-semibold text-orange-300 hover:bg-orange-500/20 whitespace-nowrap shrink-0"
              >
                Zona: {SHOT_ZONE_META[selectedZoneId].shortLabelEs} ×
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Court + 6-Zone Breakdown Grid */}
      {scope === 'compare' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
            <InteractiveShotZonesCourt
              zones={filtered.awayBucket.zones}
              shots={awayShotsQuarter}
              showShots={showShots}
              selectedZoneId={selectedZoneId}
              onSelectZone={setSelectedZoneId}
              title={`${shotMap.awayAbbr} (Visitante)`}
              subtitle={`${filtered.awayBucket.totalFgm}/${filtered.awayBucket.totalFga} · ${filtered.awayBucket.totalFgPct.toFixed(1)}% TC · ${filtered.awayBucket.totalPts} PTS`}
              svgContainerId={svgContainerId}
              maxWidthClass="max-w-[360px]"
            />
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
            <InteractiveShotZonesCourt
              zones={filtered.homeBucket.zones}
              shots={homeShotsQuarter}
              showShots={showShots}
              selectedZoneId={selectedZoneId}
              onSelectZone={setSelectedZoneId}
              title={`${shotMap.homeAbbr} (Local)`}
              subtitle={`${filtered.homeBucket.totalFgm}/${filtered.homeBucket.totalFga} · ${filtered.homeBucket.totalFgPct.toFixed(1)}% TC · ${filtered.homeBucket.totalPts} PTS`}
              maxWidthClass="max-w-[360px]"
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Interactive SVG Court */}
          <div className="lg:col-span-6 rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
            <InteractiveShotZonesCourt
              zones={filtered.bucket.zones}
              shots={filtered.filteredShots}
              showShots={showShots}
              selectedZoneId={selectedZoneId}
              onSelectZone={setSelectedZoneId}
              title={activeScopeTitle}
              subtitle={`${filtered.bucket.totalFgm}/${filtered.bucket.totalFga} TC · ${filtered.bucket.totalPts} PTS`}
              svgContainerId={svgContainerId}
              maxWidthClass="max-w-[400px]"
            />
          </div>

          {/* 6-Zone Breakdown Table */}
          <div className="lg:col-span-6 rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-800/70">
              <div className="flex items-center gap-2">
                <Crosshair className="w-4 h-4 text-orange-400 shrink-0" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Desglose por las 6 Zonas Oficiales
                </h4>
              </div>
              <span className="text-[11px] text-slate-400">Pulsa una fila para aislar</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 text-left font-semibold">Zona</th>
                    <th className="py-2 text-right font-semibold">TC</th>
                    <th className="py-2 text-right font-semibold">%TC</th>
                    <th className="py-2 text-right font-semibold">Vol%</th>
                    <th className="py-2 text-right font-semibold">PTS</th>
                    <th className="py-2 text-right font-semibold">vs NBA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {SHOT_ZONE_IDS.map((zid) => {
                    const z = filtered.bucket.zones[zid];
                    const meta = SHOT_ZONE_META[zid];
                    const delta = z.fga > 0 ? z.fgPct - meta.nbaAvgFgPct : null;
                    const isSel = selectedZoneId === zid;
                    return (
                      <tr
                        key={zid}
                        onClick={() => setSelectedZoneId(isSel ? null : zid)}
                        className={`cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-orange-500/12'
                            : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 pr-2 font-semibold text-slate-200">
                          {meta.labelEs}
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-slate-300">
                          {z.fgm}/{z.fga}
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums font-bold text-slate-100">
                          {z.fga > 0 ? `${z.fgPct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-slate-400">
                          {z.fga > 0 ? `${z.freqPct.toFixed(1)}%` : '0%'}
                        </td>
                        <td className="py-2.5 px-1.5 text-right font-mono tabular-nums font-semibold text-slate-200">
                          {z.pts}
                        </td>
                        <td
                          className={`py-2.5 pl-1.5 text-right font-mono tabular-nums font-semibold ${
                            delta === null
                              ? 'text-slate-500'
                              : delta >= 2.5
                              ? 'text-emerald-400'
                              : delta <= -3.5
                              ? 'text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {delta === null
                            ? '—'
                            : `${delta > 0 ? '+' : ''}${delta.toFixed(1)}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Dominadores por Zona del Partido */}
      <section className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-800/70">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-orange-400 shrink-0" />
            <div>
              <h4 className="text-sm font-bold text-slate-100">
                Dominadores por Zona del Partido
              </h4>
              <p className="text-[11px] text-slate-400">
                {dominatorMode === 'absolute'
                  ? 'Ordenado por mayor producción absoluta (puntos y canastas anotadas en la zona).'
                  : 'Ordenado por mejor acierto porcentual (%TC) respetando volumen mínimo por zona.'}
              </p>
            </div>
          </div>

          <div
            className="inline-flex rounded-lg border border-slate-800 bg-slate-950/70 p-0.5"
            role="group"
            aria-label="Modo de clasificación de dominadores"
          >
            <button
              type="button"
              onClick={() => setDominatorMode('absolute')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                dominatorMode === 'absolute'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Absoluto (Volumen)
            </button>
            <button
              type="button"
              onClick={() => setDominatorMode('relative')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                dominatorMode === 'relative'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Relativo (%TC)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {dominators.map((row) => {
            const meta = SHOT_ZONE_META[row.zoneId];
            const isSel = selectedZoneId === row.zoneId;
            return (
              <div
                key={row.zoneId}
                className={`rounded-lg border p-3.5 transition-colors ${
                  isSel
                    ? 'border-orange-500/60 bg-orange-500/8'
                    : 'border-slate-800/80 bg-slate-950/45'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800/70">
                  <button
                    type="button"
                    onClick={() => setSelectedZoneId(isSel ? null : row.zoneId)}
                    className="text-xs font-bold text-slate-100 hover:text-orange-300 transition-colors text-left"
                  >
                    {meta.labelEs}
                  </button>
                  {dominatorMode === 'relative' && (
                    <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                      mín. {row.minPlayerFga} TC
                    </span>
                  )}
                </div>

                <div className="space-y-2 text-xs">
                  {/* Best Team */}
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] text-slate-400">Equipo:</span>
                    {row.bestTeam ? (
                      <span className="font-mono tabular-nums text-slate-100">
                        <strong className="font-sans text-orange-300 mr-1.5">
                          {row.bestTeam.teamAbbr}
                        </strong>
                        {row.bestTeam.fgm}/{row.bestTeam.fga} · {row.bestTeam.fgPct.toFixed(1)}% ·{' '}
                        {row.bestTeam.pts}p
                      </span>
                    ) : (
                      <span className="text-slate-500">Sin tiros</span>
                    )}
                  </div>

                  {/* Best Overall Player */}
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] text-slate-400 shrink-0">Líder:</span>
                    {row.bestOverallPlayer ? (
                      <div className="text-right min-w-0 truncate">
                        {onInspectPlayer && !row.bestOverallPlayer.playerId.startsWith('name:') ? (
                          <button
                            type="button"
                            onClick={() => onInspectPlayer(row.bestOverallPlayer!.playerId)}
                            className="font-semibold text-slate-100 hover:text-orange-300 hover:underline transition-colors mr-1.5"
                          >
                            {row.bestOverallPlayer.playerName}
                          </button>
                        ) : (
                          <span className="font-semibold text-slate-100 mr-1.5">
                            {row.bestOverallPlayer.playerName}
                          </span>
                        )}
                        <span className="font-mono tabular-nums text-slate-300">
                          {row.bestOverallPlayer.fgm}/{row.bestOverallPlayer.fga} (
                          {row.bestOverallPlayer.fgPct.toFixed(0)}%)
                        </span>
                      </div>
                    ) : (
                      <span className="text-slate-500">Sin líder</span>
                    )}
                  </div>

                  {/* Per-team top player comparison */}
                  <div className="pt-2 mt-1 border-t border-slate-800/60 grid grid-cols-2 gap-2 text-[11px]">
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono text-slate-500 flex items-center gap-1">
                        <Users className="w-2.5 h-2.5" />
                        {shotMap.awayAbbr}
                      </div>
                      {row.bestAwayPlayer ? (
                        <div className="truncate text-slate-300">
                          <span className="font-medium">{row.bestAwayPlayer.playerName}</span>{' '}
                          <span className="font-mono tabular-nums text-slate-400">
                            {row.bestAwayPlayer.fgm}/{row.bestAwayPlayer.fga}
                          </span>
                        </div>
                      ) : (
                        <div className="text-slate-500">—</div>
                      )}
                    </div>
                    <div className="min-w-0 text-right">
                      <div className="text-[10px] font-mono text-slate-500">
                        {shotMap.homeAbbr}
                      </div>
                      {row.bestHomePlayer ? (
                        <div className="truncate text-slate-300">
                          <span className="font-medium">{row.bestHomePlayer.playerName}</span>{' '}
                          <span className="font-mono tabular-nums text-slate-400">
                            {row.bestHomePlayer.fgm}/{row.bestHomePlayer.fga}
                          </span>
                        </div>
                      ) : (
                        <div className="text-slate-500">—</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

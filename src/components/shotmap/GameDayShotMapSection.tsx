import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Crosshair,
  RefreshCw,
  Target,
  Trophy,
} from 'lucide-react';
import type {
  GameDayShotMapPayload,
  ShotDominatorMode,
  ShotZoneId,
} from '../../types/nba';
import {
  SHOT_ZONE_META,
  computeGameDayZoneDominators,
} from '../../utils/shotZonesMapEngine';
import {
  fetchGameDayShotMapClient,
  peekCachedGameDayShotMapClient,
} from '../../utils/shotMapClient';
import { buildSvgChartSnapshotBlob } from '../../utils/exportImageCard';
import { ExportImageButton } from '../ExportImageButton';
import {
  InteractiveShotZonesCourt,
  type ZoneLeaderOverlayItem,
} from './InteractiveShotZonesCourt';

interface GameDayShotMapSectionProps {
  date: string;
  onOpenReport?: (eventId: string) => void;
  onInspectPlayer?: (playerId: string) => void;
}

export function GameDayShotMapSection({
  date,
  onOpenReport,
  onInspectPlayer,
}: GameDayShotMapSectionProps) {
  const [payload, setPayload] = useState<GameDayShotMapPayload | null>(() =>
    peekCachedGameDayShotMapClient(date)
  );
  const [loading, setLoading] = useState<boolean>(() => !peekCachedGameDayShotMapClient(date));
  const [error, setError] = useState<string | null>(null);
  const [courtMode, setCourtMode] = useState<'stats' | 'leaders'>('stats');
  const [dominatorMode, setDominatorMode] = useState<ShotDominatorMode>('absolute'); // Default ABSOLUTE per user spec
  const [selectedZoneId, setSelectedZoneId] = useState<ShotZoneId | null>(null);
  const [expandedZones, setExpandedZones] = useState<Partial<Record<ShotZoneId, boolean>>>({});
  const [topTabByZone, setTopTabByZone] = useState<Partial<Record<ShotZoneId, 'players' | 'teams'>>>({});
  const reqIdRef = useRef(0);

  const toggleZoneTop5 = useCallback((zoneId: ShotZoneId) => {
    setExpandedZones((prev) => ({ ...prev, [zoneId]: !prev[zoneId] }));
  }, []);

  const loadShotMap = useCallback(
    async (forceRefresh = false) => {
      const reqId = ++reqIdRef.current;
      const cached = !forceRefresh ? peekCachedGameDayShotMapClient(date) : null;
      if (cached) {
        setPayload(cached);
        setLoading(false);
        setError(null);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const res = await fetchGameDayShotMapClient(date, forceRefresh);
        if (reqId !== reqIdRef.current) return;
        setPayload(res);
        setError(null);
      } catch (err: any) {
        if (reqId !== reqIdRef.current) return;
        setError(err?.message || 'Error al calcular el mapa de disparos de la jornada.');
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [date]
  );

  useEffect(() => {
    void loadShotMap(false);
  }, [loadShotMap]);

  const dominators = useMemo(
    () => (payload ? computeGameDayZoneDominators(payload, dominatorMode) : []),
    [payload, dominatorMode]
  );

  const leaderOverlays = useMemo(() => {
    const out: Partial<Record<ShotZoneId, ZoneLeaderOverlayItem>> = {};
    for (const row of dominators) {
      if (!row.bestTeam) continue;
      out[row.zoneId] = {
        primaryLabel: row.bestTeam.teamAbbr,
        secondaryLabel:
          dominatorMode === 'absolute'
            ? `${row.bestTeam.fgm}/${row.bestTeam.fga} · ${row.bestTeam.pts}p`
            : `${row.bestTeam.fgPct.toFixed(0)}% (${row.bestTeam.fgm}/${row.bestTeam.fga})`,
        fgPct: row.bestTeam.fgPct,
        fga: row.bestTeam.fga,
      };
    }
    return out;
  }, [dominators, dominatorMode]);

  const svgContainerId = `gameday-shotmap-svg-${date || 'latest'}`;

  const handleExportPng = async () => {
    if (!payload) {
      throw new Error('Sin datos de mapa de tiro de la jornada.');
    }
    const ov = payload.overall;
    const raKing = dominators.find((d) => d.zoneId === 'restrictedArea')?.bestTeam;
    const arcKing = dominators.find((d) => d.zoneId === 'aboveBreak3')?.bestTeam;

    return buildSvgChartSnapshotBlob({
      containerId: svgContainerId,
      filename: `mapa-tiro-jornada-${payload.date || date}.png`,
      categoryTag: 'CRÓNICA DE LA JORNADA · MAPA DE DISPAROS',
      title: `Radiografía Zonal NBA · ${payload.date || date}`,
      subtitle: `${payload.gamesWithShotMap} partidos indexados · ${payload.totalShots} tiros de campo · ${ov.totalFgPct.toFixed(1)}% TC global · eFG% ${ov.totalEfgPct.toFixed(1)}%`,
      kpis: [
        {
          label: 'TIROS DE LA NOCHE',
          value: `${ov.totalFgm}/${ov.totalFga}`,
          sublabel: `${ov.totalFgPct.toFixed(1)}% TC global`,
        },
        {
          label: 'ARO (RA)',
          value: `${ov.zones.restrictedArea.fgPct.toFixed(1)}%`,
          sublabel: raKing ? `Líder: ${raKing.teamAbbr} (${raKing.fgm}/${raKing.fga})` : `${ov.zones.restrictedArea.fgm}/${ov.zones.restrictedArea.fga}`,
        },
        {
          label: 'TRIPLE FRONTAL',
          value: `${ov.zones.aboveBreak3.fgPct.toFixed(1)}%`,
          sublabel: arcKing ? `Líder: ${arcKing.teamAbbr} (${arcKing.fgm}/${arcKing.fga})` : `${ov.zones.aboveBreak3.fgm}/${ov.zones.aboveBreak3.fga}`,
        },
        {
          label: 'EFG% JORNADA',
          value: `${ov.totalEfgPct.toFixed(1)}%`,
          sublabel: `${ov.totalPts} PTS en TC`,
        },
      ],
      editorialVerdict:
        raKing && arcKing
          ? `Dominio de la noche: ${raKing.teamAbbr} mandó en el aro (${raKing.fgm}/${raKing.fga}) y ${arcKing.teamAbbr} lideró desde el triple frontal (${arcKing.fgm}/${arcKing.fga}).`
          : `Eficiencia colectiva de la jornada: ${ov.totalFgm}/${ov.totalFga} TC (${ov.totalFgPct.toFixed(1)}%) en ${payload.gamesWithShotMap} partidos.`,
    });
  };

  if (loading && !payload) {
    return (
      <section
        id="chronicle-shotmap"
        className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-5 space-y-4 scroll-mt-24"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-orange-400 animate-pulse" />
            <span className="text-sm font-bold text-slate-200">
              Calculando Mapa de Disparos de la Jornada...
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Procesando tiros PBP y archivando fecha
          </span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 h-[330px] rounded-xl bg-slate-800/50 animate-pulse" />
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-[100px] rounded-lg bg-slate-800/45 animate-pulse" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (error && !payload) {
    return (
      <section
        id="chronicle-shotmap"
        className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-5 flex flex-wrap items-center justify-between gap-3 scroll-mt-24"
      >
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Target className="w-4 h-4 text-orange-400 shrink-0" />
          <span>No se pudo cargar el mapa de disparos de la jornada ({error}).</span>
        </div>
        <button
          type="button"
          onClick={() => void loadShotMap(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-orange-500/50 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reintentar
        </button>
      </section>
    );
  }

  if (!payload || payload.totalShots === 0) {
    return null;
  }

  return (
    <section
      id="chronicle-shotmap"
      className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 sm:p-6 space-y-5 scroll-mt-24"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800/70">
        <div>
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-orange-400 shrink-0" />
            <h3 className="text-base font-bold text-slate-100 tracking-tight">
              Mapa de Disparos de la Jornada
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {payload.gamesWithShotMap} partido{payload.gamesWithShotMap === 1 ? '' : 's'} ·{' '}
            {payload.totalShots} tiros de campo · {payload.overall.totalFgPct.toFixed(1)}% TC ·{' '}
            eFG% {payload.overall.totalEfgPct.toFixed(1)}%
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Court Overlay Mode Toggle */}
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950/70 p-0.5">
            <button
              type="button"
              onClick={() => setCourtMode('stats')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                courtMode === 'stats'
                  ? 'bg-slate-200 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Media de la noche
            </button>
            <button
              type="button"
              onClick={() => setCourtMode('leaders')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                courtMode === 'leaders'
                  ? 'bg-slate-200 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Líder por zona
            </button>
          </div>

          {/* Absolute / Relative Dominators Toggle */}
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950/70 p-0.5">
            <button
              type="button"
              onClick={() => setDominatorMode('absolute')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                dominatorMode === 'absolute'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Absoluto
            </button>
            <button
              type="button"
              onClick={() => setDominatorMode('relative')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                dominatorMode === 'relative'
                  ? 'bg-orange-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Relativo (%TC)
            </button>
          </div>

          <ExportImageButton
            onBuildImage={handleExportPng}
            label="Exportar PNG"
            compactOnMobile
          />
        </div>
      </div>

      {/* Main Content: Global Court + 6-Zone Night Dominators */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Global SVG Half-Court */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800/70 bg-slate-950/40 p-4">
          <InteractiveShotZonesCourt
            zones={payload.overall.zones}
            showShots={false}
            overlayMode={courtMode}
            leaderOverlays={leaderOverlays}
            selectedZoneId={selectedZoneId}
            onSelectZone={setSelectedZoneId}
            title={
              courtMode === 'stats'
                ? 'Eficiencia global de la noche'
                : `Equipo líder por zona (${dominatorMode === 'absolute' ? 'Volumen' : '%TC'})`
            }
            subtitle={`${payload.overall.totalFgm}/${payload.overall.totalFga} TC`}
            svgContainerId={svgContainerId}
            maxWidthClass="max-w-[370px]"
          />

          {/* Compact 6-zone frequency summary below court */}
          <div className="mt-3 pt-3 border-t border-slate-800/60 grid grid-cols-3 gap-2 text-center">
            {(['restrictedArea', 'midRange', 'aboveBreak3'] as ShotZoneId[]).map((zid) => {
              const z = payload.overall.zones[zid];
              return (
                <button
                  key={zid}
                  type="button"
                  onClick={() => setSelectedZoneId(selectedZoneId === zid ? null : zid)}
                  className={`rounded-lg border px-2 py-1.5 transition-colors ${
                    selectedZoneId === zid
                      ? 'border-orange-500/60 bg-orange-500/10'
                      : 'border-slate-800/70 bg-slate-900/50 hover:border-slate-700'
                  }`}
                >
                  <div className="text-[10px] text-slate-400 truncate">
                    {SHOT_ZONE_META[zid].shortLabelEs}
                  </div>
                  <div className="text-xs font-mono tabular-nums font-bold text-slate-100">
                    {z.fgPct.toFixed(1)}%
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-slate-500">
                    {z.freqPct.toFixed(0)}% vol
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 6-Zone Night Dominators Grid */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Trophy className="w-3.5 h-3.5 text-orange-400" />
              <span>Dominadores de la Noche por Zona</span>
            </div>
            <span className="text-[11px] text-slate-400">
              {dominatorMode === 'absolute'
                ? 'Más pts y canastas (desempate %TC)'
                : 'Mejor %TC (mín. 4 TCI · 2 en esquina)'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {dominators.map((row) => {
              const meta = SHOT_ZONE_META[row.zoneId];
              const isSel = selectedZoneId === row.zoneId;
              const zoneGlobal = payload.overall.zones[row.zoneId];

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
                      className="text-xs font-bold text-slate-100 hover:text-orange-300 transition-colors flex items-center gap-1.5 text-left"
                    >
                      <Crosshair className="w-3 h-3 text-orange-400/80 shrink-0" />
                      <span>{meta.labelEs}</span>
                    </button>
                    <span className="text-[10px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                      NBA hoy: {zoneGlobal.fgPct.toFixed(1)}%
                    </span>
                  </div>

                  {/* Mejor Equipo de la Noche */}
                  <div className="space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold flex items-center gap-1.5">
                          <span>Mejor Equipo</span>
                          {row.teamTieCountAtTop > 1 && (
                            <span className="text-amber-300/90 normal-case font-mono">
                              · Empate ×{row.teamTieCountAtTop}
                            </span>
                          )}
                        </div>
                        {row.bestTeam ? (
                          <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-orange-300">
                              {row.bestTeam.teamAbbr}
                            </span>
                            <span className="font-mono tabular-nums text-slate-200">
                              {row.bestTeam.fgm}/{row.bestTeam.fga} ({row.bestTeam.fgPct.toFixed(1)}%) ·{' '}
                              {row.bestTeam.pts}p
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </div>

                      {row.bestTeam?.eventId && onOpenReport && (
                        <button
                          type="button"
                          onClick={() => onOpenReport(row.bestTeam!.eventId!)}
                          title={`Abrir informe ${row.bestTeam.matchupLabel || ''}`}
                          className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0 pt-3"
                        >
                          <span>{row.bestTeam.matchupLabel || 'Acta'}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {/* Mejor Jugador de la Noche */}
                    <div className="pt-2 border-t border-slate-800/60 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold flex items-center gap-1.5">
                          <span>Mejor Jugador</span>
                          {row.playerTieCountAtTop > 1 && (
                            <span className="text-amber-300/90 normal-case font-mono">
                              · Empate ×{row.playerTieCountAtTop}
                            </span>
                          )}
                        </div>
                        {row.bestPlayer ? (
                          <div className="mt-0.5 truncate">
                            {onInspectPlayer && !row.bestPlayer.playerId.startsWith('name:') ? (
                              <button
                                type="button"
                                onClick={() => onInspectPlayer(row.bestPlayer!.playerId)}
                                className="font-semibold text-slate-100 hover:text-orange-300 hover:underline transition-colors mr-1.5"
                              >
                                {row.bestPlayer.playerName}
                              </button>
                            ) : (
                              <span className="font-semibold text-slate-100 mr-1.5">
                                {row.bestPlayer.playerName}
                              </span>
                            )}
                            <span className="text-[11px] font-mono text-slate-400">
                              {row.bestPlayer.teamAbbr}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </div>

                      {row.bestPlayer && (
                        <div className="text-right font-mono tabular-nums whitespace-nowrap shrink-0 pt-3 text-slate-200">
                          {row.bestPlayer.fgm}/{row.bestPlayer.fga} ·{' '}
                          <span className="font-bold text-emerald-400">
                            {row.bestPlayer.fgPct.toFixed(0)}%
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Desplegable Top 5 de la jornada en esta zona */}
                    {(row.topPlayers.length > 0 || row.topTeams.length > 0) && (() => {
                      const isExpanded = Boolean(expandedZones[row.zoneId]);
                      const activeTab = topTabByZone[row.zoneId] ?? 'players';
                      const playerList = row.topPlayers;
                      const teamList = row.topTeams;
                      const activeTieCount =
                        activeTab === 'players' ? row.playerTieCountAtTop : row.teamTieCountAtTop;

                      return (
                        <div className="pt-2 border-t border-slate-800/60">
                          <button
                            type="button"
                            onClick={() => toggleZoneTop5(row.zoneId)}
                            aria-expanded={isExpanded}
                            className="w-full flex items-center justify-between gap-2 py-1 text-[11px] font-semibold text-slate-300 hover:text-orange-300 transition-colors"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <span>
                                Top 5 de la zona ({activeTab === 'players' ? playerList.length : teamList.length})
                              </span>
                              {activeTieCount > 1 && (
                                <span className="font-mono text-[10px] text-amber-300/90">
                                  · Empate ×{activeTieCount}
                                </span>
                              )}
                            </span>
                            <span className="inline-flex items-center gap-1 text-slate-400 shrink-0">
                              <span>{isExpanded ? 'Ocultar' : 'Desplegar'}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </span>
                          </button>

                          {isExpanded && (
                            <div className="mt-2 pt-2 border-t border-slate-800/50 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="inline-flex rounded border border-slate-800 bg-slate-900/80 p-0.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setTopTabByZone((prev) => ({ ...prev, [row.zoneId]: 'players' }))
                                    }
                                    className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                      activeTab === 'players'
                                        ? 'bg-orange-500 text-slate-950'
                                        : 'text-slate-400 hover:text-slate-100'
                                    }`}
                                  >
                                    Jugadores
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setTopTabByZone((prev) => ({ ...prev, [row.zoneId]: 'teams' }))
                                    }
                                    className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                      activeTab === 'teams'
                                        ? 'bg-orange-500 text-slate-950'
                                        : 'text-slate-400 hover:text-slate-100'
                                    }`}
                                  >
                                    Equipos
                                  </button>
                                </div>
                                {dominatorMode === 'relative' && (
                                  <span className="text-[10px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                                    Mín. {activeTab === 'players' ? row.minPlayerFga : row.minTeamFga} TCI
                                  </span>
                                )}
                              </div>

                              {activeTieCount > 1 && (
                                <p className="text-[10px] text-amber-300/90 leading-snug">
                                  Empate en cabeza ({activeTieCount}{' '}
                                  {activeTab === 'players' ? 'jugadores' : 'equipos'}) · Desempate por puntos en el partido
                                </p>
                              )}

                              {activeTab === 'players' ? (
                                <div className="divide-y divide-slate-800/50">
                                  {playerList.map((pl, idx) => (
                                    <div
                                      key={`${row.zoneId}-p-${pl.playerId}-${pl.eventId || idx}`}
                                      className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                    >
                                      <div className="min-w-0 flex items-center gap-1.5 truncate">
                                        <span className="font-mono tabular-nums text-[10px] font-bold text-slate-500 w-4 shrink-0">
                                          #{idx + 1}
                                        </span>
                                        {onInspectPlayer && !pl.playerId.startsWith('name:') ? (
                                          <button
                                            type="button"
                                            onClick={() => onInspectPlayer(pl.playerId)}
                                            className="font-medium text-slate-200 hover:text-orange-300 hover:underline truncate transition-colors"
                                          >
                                            {pl.playerName}
                                          </button>
                                        ) : (
                                          <span className="font-medium text-slate-200 truncate">
                                            {pl.playerName}
                                          </span>
                                        )}
                                        <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                          {pl.teamAbbr}
                                        </span>
                                        {dominatorMode === 'relative' && pl.isFallbackSample && (
                                          <span
                                            className="font-mono text-[9px] text-slate-500 shrink-0"
                                            title={`Por debajo del mínimo de ${row.minPlayerFga} intentos`}
                                          >
                                            (&lt;{row.minPlayerFga} TCI)
                                          </span>
                                        )}
                                      </div>

                                      <div className="font-mono tabular-nums whitespace-nowrap shrink-0 flex items-center gap-1.5 text-slate-300">
                                        <span>
                                          {pl.fgm}/{pl.fga}
                                        </span>
                                        <span className="font-semibold text-emerald-400">
                                          {pl.fgPct.toFixed(0)}%
                                        </span>
                                        <span className="text-slate-400">{pl.pts}p</span>
                                        {activeTieCount > 1 && typeof pl.gamePts === 'number' && (
                                          <span
                                            className="text-[10px] text-amber-300/90"
                                            title="Puntos totales del jugador en el partido"
                                          >
                                            · {pl.gamePts} pts part.
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="divide-y divide-slate-800/50">
                                  {teamList.map((tm, idx) => (
                                    <div
                                      key={`${row.zoneId}-t-${tm.teamAbbr}-${tm.eventId || idx}`}
                                      className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                    >
                                      <div className="min-w-0 flex items-center gap-1.5 truncate">
                                        <span className="font-mono tabular-nums text-[10px] font-bold text-slate-500 w-4 shrink-0">
                                          #{idx + 1}
                                        </span>
                                        <span className="font-semibold text-orange-300 shrink-0">
                                          {tm.teamAbbr}
                                        </span>
                                        {tm.eventId && onOpenReport ? (
                                          <button
                                            type="button"
                                            onClick={() => onOpenReport(tm.eventId!)}
                                            className="font-mono text-[10px] text-slate-400 hover:text-orange-300 truncate transition-colors"
                                          >
                                            {tm.matchupLabel || 'Acta →'}
                                          </button>
                                        ) : tm.matchupLabel ? (
                                          <span className="font-mono text-[10px] text-slate-400 truncate">
                                            {tm.matchupLabel}
                                          </span>
                                        ) : null}
                                        {dominatorMode === 'relative' && tm.isFallbackSample && (
                                          <span
                                            className="font-mono text-[9px] text-slate-500 shrink-0"
                                            title={`Por debajo del mínimo de ${row.minTeamFga} intentos`}
                                          >
                                            (&lt;{row.minTeamFga} TCI)
                                          </span>
                                        )}
                                      </div>

                                      <div className="font-mono tabular-nums whitespace-nowrap shrink-0 flex items-center gap-1.5 text-slate-300">
                                        <span>
                                          {tm.fgm}/{tm.fga}
                                        </span>
                                        <span className="font-semibold text-emerald-400">
                                          {tm.fgPct.toFixed(0)}%
                                        </span>
                                        <span className="text-slate-400">{tm.pts}p</span>
                                        {activeTieCount > 1 && typeof tm.gamePts === 'number' && (
                                          <span
                                            className="text-[10px] text-amber-300/90"
                                            title="Puntos totales del equipo en el partido"
                                          >
                                            · {tm.gamePts} pts part.
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

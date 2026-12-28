import { useMemo } from 'react';
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  MessageSquareQuote,
  RefreshCw,
  Shield,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import type {
  GameDayChroniclePayload,
  GameDayHeroicClincher,
  GameDayPayload,
} from '../../types/nba';
import {
  renderEditorialParagraphs,
  renderHighlightedInline,
} from '../editorialTextRenderers';
import { PlayerAvatar, TeamLogo } from '../NbaVisuals';
import { GameDayShotMapSection } from '../shotmap/GameDayShotMapSection';
import { useThemeStyle } from '../../context/ThemeStyleContext';
import {
  findChronicleMatchupInText,
  formatChronicleDynamicSections,
} from '../../utils/chronicleHeadingsFormatter';
import type { CalendarChipDate } from './gamedayHelpers';

interface GameDayChronicleBodyProps {
  chronicle: GameDayChroniclePayload;
  data: GameDayPayload;
  activeDateFormatted: CalendarChipDate;
  brokenCount: number;
  extendedCount: number;
  loadingChronicle: boolean;
  onRefreshChronicle: (date: string, forceRefresh?: boolean) => void;
  onOpenReport: (eventId: string) => void;
  onInspectEntity: (entityType: 'player' | 'team', entityId: string) => void;
}

export default function GameDayChronicleBody({
  chronicle: ch,
  data,
  activeDateFormatted,
  brokenCount,
  extendedCount,
  loadingChronicle,
  onRefreshChronicle,
  onOpenReport,
  onInspectEntity,
}: GameDayChronicleBodyProps) {
  const { isV3 } = useThemeStyle();

  const chronicleHighlightEntities = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    if (data.mvpOfTheNight?.playerName) set.add(data.mvpOfTheNight.playerName);
    if (data.statementTeamWin?.teamName) set.add(data.statementTeamWin.teamName);
    for (const p of data.idealFive) {
      if (p.playerName) set.add(p.playerName);
    }
    for (const e of data.explosions) {
      if (e.playerName) set.add(e.playerName);
    }
    for (const s of data.slumps) {
      if (s.playerName) set.add(s.playerName);
    }
    for (const r of data.roleShifts) {
      if (r.playerName) set.add(r.playerName);
    }
    for (const st of data.streakShifts) {
      if (st.playerName) set.add(st.playerName);
    }
    for (const m of data.matchups) {
      for (const side of [m.away, m.home]) {
        if (side.name) set.add(side.name);
        if (side.topPlayer?.playerName) set.add(side.topPlayer.playerName);
        for (const rp of side.rotationPlayers) {
          if (rp.playerName) set.add(rp.playerName);
        }
      }
    }
    return Array.from(set);
  }, [data]);

                const effectiveTacticalCollective =
                  ch.engineMode !== 'upcoming_not_played' ? ch.tacticalCollective : undefined;

                const hasNightQuotes = Boolean(ch.nightQuotes && ch.nightQuotes.length > 0);
                const clincherMap = new Map<string, GameDayHeroicClincher>();
                const addClincherItem = (hc: GameDayHeroicClincher | undefined | null) => {
                  if (!hc || (hc.shotType !== 'buzzer_beater' && hc.shotType !== 'game_winner')) return;
                  const eid = String(hc.eventId || hc.gameId || '');
                  const key = `${eid}:${hc.shotType}`;
                  if (!eid || clincherMap.has(key)) return;
                  clincherMap.set(key, { ...hc, eventId: eid });
                };
                for (const hc of ch.heroicClinchers || []) addClincherItem(hc);
                for (const m of data.matchups) {
                  for (const hc of m.heroicClinchers || []) addClincherItem(hc);
                }
                const effectiveClinchers = Array.from(clincherMap.values());
                const clinchersByEvent = new Map<string, GameDayHeroicClincher[]>();
                for (const hc of effectiveClinchers) {
                  const arr = clinchersByEvent.get(hc.eventId) || [];
                  arr.push(hc);
                  clinchersByEvent.set(hc.eventId, arr);
                }
                const matchCardByEvent = new Map(data.matchups.map((m) => [m.eventId, m]));
                const renderedClincherKeysInChapters = new Set<string>();
                const matchParagraphClinchers = (paraText: string): GameDayHeroicClincher[] => {
                  if (effectiveClinchers.length === 0) return [];
                  const low = paraText.toLowerCase();
                  const hasTerm = (term: string | undefined | null) => {
                    const clean = String(term || '').trim().toLowerCase();
                    if (!clean || clean.length < 2) return false;
                    if (clean.length <= 3) {
                      const esc = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                      return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(low);
                    }
                    return low.includes(clean);
                  };
                  const matched: GameDayHeroicClincher[] = [];
                  for (const hc of effectiveClinchers) {
                    const dedupKey = `${hc.eventId}:${hc.shotType}`;
                    if (renderedClincherKeysInChapters.has(dedupKey)) continue;
                    const mc = matchCardByEvent.get(hc.eventId);
                    const scoreMatch = mc
                      ? low.includes(`${mc.away.score}-${mc.home.score}`) ||
                        low.includes(`${mc.home.score}-${mc.away.score}`)
                      : false;
                    const teamA = mc
                      ? hasTerm(mc.away.abbr) || hasTerm(mc.away.shortName) || hasTerm(mc.away.name)
                      : hasTerm(hc.teamAbbr);
                    const teamB = mc
                      ? hasTerm(mc.home.abbr) || hasTerm(mc.home.shortName) || hasTerm(mc.home.name)
                      : hasTerm(hc.opponentAbbr);
                    const fullPlayer = String(hc.playerName || '').trim();
                    const surname = fullPlayer.split(/\s+/).slice(-1)[0] || '';
                    const playerMentioned =
                      hasTerm(fullPlayer) || (surname.length >= 4 && hasTerm(surname));
                    if (scoreMatch || (teamA && teamB) || (playerMentioned && (teamA || teamB))) {
                      renderedClincherKeysInChapters.add(dedupKey);
                      matched.push(hc);
                    }
                  }
                  return matched;
                };

                let anchorIdx = 1;
                const jumpAnchors = [
                  ...ch.dynamicSections.map((sec, i) => ({
                    id: `chron-dyn-${i}`,
                    label: `${String(anchorIdx++).padStart(2, '0')}. ${i === 0 ? 'Foco principal' : i === 1 ? 'Segundo foco' : 'Panorama de la cartelera'}`,
                  })),
                  { id: 'chron-sec-pizarras', label: `${String(anchorIdx++).padStart(2, '0')}. Pizarras` },
                  ...(ch.tacticalRadar ? [{ id: 'chron-sec-radar', label: `${String(anchorIdx++).padStart(2, '0')}. Radar Táctico` }] : []),
                  ...(ch.engineMode !== 'upcoming_not_played'
                    ? [{ id: 'chronicle-shotmap', label: `${String(anchorIdx++).padStart(2, '0')}. Mapa de Tiro` }]
                    : []),
                  { id: 'chron-sec-hitos', label: `${String(anchorIdx++).padStart(2, '0')}. Hitos` },
                  { id: 'chron-sec-espanoles', label: `${String(anchorIdx++).padStart(2, '0')}. Españoles` },
                  ...(hasNightQuotes ? [{ id: 'chron-sec-voces', label: `${String(anchorIdx++).padStart(2, '0')}. Voces` }] : []),
                  { id: 'chron-sec-claves', label: `${String(anchorIdx++).padStart(2, '0')}. Claves` },
                ];

                return (
                  <article className="space-y-7">
                    {/* EDITORIAL FRONT-PAGE MASTHEAD */}
                    <header className="space-y-3 border-b border-[#1E293B] pb-5">
                      <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-2">
                        <span className="font-semibold text-orange-400">
                          RadarNBA · Revista Matinal de Scouting
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {activeDateFormatted.fullLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {ch.gamesCount} partidos analizados
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-300">
                          {ch.chronicleVersion === 'v1_classic' ? 'v1 Clásica' : ch.tacticalRadar ? 'v2 Táctica' : 'v1 Clásica'}
                        </span>
                        {ch.groundingUsed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-sky-400">AP/ESPN + Web</span>
                          </>
                        )}
                      </div>

                      {/* CHRONICLE TYPE & TIME METADATA BADGES */}
                      <div className="flex flex-wrap items-center gap-2 pt-1 pb-0.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                            ch.engineMode === 'gemini_search'
                              ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                              : ch.engineMode === 'upcoming_not_played'
                              ? 'bg-slate-800/80 text-slate-300 border border-slate-700/70'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          <Sparkles
                            className={`w-3.5 h-3.5 shrink-0 ${
                              ch.engineMode === 'gemini_search'
                                ? 'text-cyan-400'
                                : ch.engineMode === 'upcoming_not_played'
                                ? 'text-slate-400'
                                : 'text-amber-400'
                            }`}
                          />
                          <span>
                            {ch.engineMode === 'gemini_search'
                              ? 'Crónica Periodística con IA (Gemini)'
                              : ch.engineMode === 'upcoming_not_played'
                              ? ch.slateStatus === 'cooldown_1h'
                                ? 'Jornada Finalizada · Cierre Oficial (1h)'
                                : ch.slateStatus === 'in_progress'
                                ? 'Jornada en Curso · Esperando Final'
                                : 'Jornada Pendiente de Disputa'
                              : 'Crónica Determinista de Emergencia'}
                          </span>

                          {ch.engineMode !== 'gemini_search' && ch.engineMode !== 'upcoming_not_played' && (
                            <span
                              className="group/diag relative inline-flex items-center ml-0.5 cursor-help"
                              tabIndex={0}
                              aria-label="Motivo de la crónica determinista"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 hover:text-amber-200 transition-colors shrink-0" />
                              <span
                                role="tooltip"
                                className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-72 sm:w-80 p-2.5 rounded-lg bg-slate-900/95 text-slate-200 border border-amber-500/40 shadow-2xl text-[11px] leading-relaxed font-normal opacity-0 group-hover/diag:opacity-100 group-focus-within/diag:opacity-100 transition-opacity z-50 backdrop-blur-md"
                              >
                                <span className="block font-semibold text-amber-300 mb-1">
                                  {ch.missingApiKey
                                    ? 'Falta GEMINI_API_KEY en el entorno'
                                    : ch.quotaExhausted || ch.fallbackReason === 'quota_exhausted_429'
                                    ? 'Límite de cuota diaria alcanzado (Free Tier)'
                                    : ch.overload503 || String(ch.fallbackReason || '').startsWith('overload_503')
                                    ? 'Alta demanda temporal en Gemini'
                                    : 'Agotado tiempo de respuesta de IA'}
                                </span>
                                {ch.missingApiKey
                                  ? 'El backend no detecta la variable GEMINI_API_KEY en este entorno de ejecución (Vercel Preview/Dev o local). Asegúrate de que la variable esté asignada a todos los entornos en Vercel o en tu .env.'
                                  : ch.quotaExhausted || ch.fallbackReason === 'quota_exhausted_429'
                                  ? 'Has alcanzado el límite diario de 20 peticiones del plan gratuito (Free Tier) de Google AI Studio para este modelo. La cuota se restablece automáticamente cada 24 horas, o puedes utilizar una clave con facturación habilitada.'
                                  : ch.overload503 || String(ch.fallbackReason || '').startsWith('overload_503')
                                  ? 'Los modelos de Gemini experimentaron un pico puntual de demanda (503). Se muestra esta crónica determinista de respaldo sin pérdida de datos. Pulsa "Reintentar con IA" en unos segundos.'
                                  : 'La llamada a los modelos de Gemini agotó el tiempo de espera o la API no respondió a tiempo. Se muestra esta crónica determinista de respaldo sin pérdida de datos. Pulsa "Reintentar con IA" para volver a intentar la generación.'}
                                <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900/95" />
                              </span>
                            </span>
                          )}
                        </span>

                        {ch.engineMode !== 'gemini_search' && ch.engineMode !== 'upcoming_not_played' && (
                          <button
                            type="button"
                            disabled={loadingChronicle}
                            onClick={() => void onRefreshChronicle(data.selectedDate)}
                            className="inline-flex items-center gap-1.5 min-h-[30px] px-3 py-1 rounded-md text-xs font-semibold bg-orange-500 hover:bg-orange-400 text-slate-950 disabled:opacity-60 transition-colors whitespace-nowrap"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loadingChronicle ? 'animate-spin' : ''}`} />
                            <span>{loadingChronicle ? 'Generando con IA...' : 'Reintentar con IA'}</span>
                          </button>
                        )}

                        {ch.engineMode === 'upcoming_not_played' &&
                          (ch.slateStatus === 'cooldown_1h' || ch.slateStatus === 'in_progress') && (
                            <button
                              type="button"
                              disabled={loadingChronicle}
                              onClick={() => void onRefreshChronicle(data.selectedDate, false)}
                              className="inline-flex items-center gap-1.5 min-h-[30px] px-3 py-1 rounded-md text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/70 disabled:opacity-60 transition-colors whitespace-nowrap"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loadingChronicle ? 'animate-spin' : ''}`} />
                              <span>{loadingChronicle ? 'Comprobando...' : 'Comprobar estado'}</span>
                            </button>
                          )}

                        {ch.engineMode === 'upcoming_not_played' && ch.chronicleReadyAt ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-slate-800/80 text-slate-300 border border-slate-700/60 font-mono">
                            <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            Auto-generación:{' '}
                            {new Date(ch.chronicleReadyAt).toLocaleString('es-ES', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-slate-800/80 text-slate-300 border border-slate-700/60 font-mono">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            Elaborada:{' '}
                            {new Date(ch.generatedAt).toLocaleString('es-ES', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}

                        {ch.engineMode !== 'upcoming_not_played' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-slate-800/80 text-slate-300 border border-slate-700/60 font-mono">
                            <Zap className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                            Tiempo de Redacción: {ch.generationTimeMs ? `${(ch.generationTimeMs / 1000).toFixed(1)}s` : '0.8s'}
                          </span>
                        )}
                      </div>

                      <h3 className="font-display text-xl sm:text-2xl lg:text-[28px] font-bold text-slate-100 leading-tight w-full">
                        {ch.headline}
                      </h3>

                      <p className="text-sm sm:text-base text-slate-200 font-medium leading-relaxed w-full text-justify hyphens-auto">
                        {renderHighlightedInline(
                          ch.lead,
                          chronicleHighlightEntities
                        )}
                      </p>

                      {/* Quick Section Jump Index */}
                      <nav
                        aria-label="Índice de la crónica de la jornada"
                        className="pt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400"
                      >
                        <span className="text-slate-500">Apartados:</span>
                        {jumpAnchors.map((anc, aIdx) => (
                          <span
                            key={anc.id}
                            className="inline-flex items-center gap-2.5"
                          >
                            {aIdx > 0 && (
                              <span className="text-slate-600" aria-hidden="true">
                                ·
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                document
                                  .getElementById(anc.id)
                                  ?.scrollIntoView({
                                    behavior: 'smooth',
                                    block: 'start',
                                  })
                              }
                              className="hover:text-orange-300 transition-colors text-left truncate max-w-[220px]"
                            >
                              {anc.label}
                            </button>
                          </span>
                        ))}
                      </nav>
                    </header>

                    {/* DYNAMIC CHAPTERS (1-3 AI-Curated Chapters for Tonight's Slate) */}
                    {formatChronicleDynamicSections(ch.dynamicSections, data.matchups).map((sec, idx) => {
                      const displayTitle = String(sec.title || '').trim();
                      const isPanoramaSec =
                        idx >= 2 || /panorama de la cartelera/i.test(String(sec.kicker || ''));
                      const displayParagraphs = String(sec.body || '')
                        .trim()
                        .split(/\n{2,}/)
                        .map((b) => b.trim().replace(/^\*{1,2}\s+(?=\S)/, ''))
                        .filter(Boolean);

                      return (
                      <section
                        key={idx}
                        id={`chron-dyn-${idx}`}
                        className={
                          idx === 0
                            ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
                            : 'pt-6 border-t border-[#1E293B] space-y-2.5'
                        }
                      >
                        <div
                          className={`${
                            idx === 0
                              ? 'lg:col-span-8 space-y-2.5'
                              : 'space-y-2.5'
                          }${isV3 ? ' v3-editorial-prose' : ''}`}
                        >
                          <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                            0{idx + 1} · {sec.kicker || 'Tema de Apertura'}
                          </p>
                          <h4 className="font-display text-base sm:text-lg font-bold text-slate-100 w-full">
                            {displayTitle}
                          </h4>
                          <div
                            className={`${
                              isPanoramaSec ? 'space-y-4 pt-1' : 'space-y-3.5'
                            } text-[14px] sm:text-[15px] leading-[1.76] text-slate-300 w-full`}
                          >
                            {displayParagraphs.map((para, pIdx) => {
                                const paraClinchers = matchParagraphClinchers(para);
                                const matchedPanRef = isPanoramaSec
                                  ? findChronicleMatchupInText(para, data.matchups).matched
                                  : null;
                                const matchedPanGame =
                                  matchedPanRef?.eventId
                                    ? matchCardByEvent.get(matchedPanRef.eventId) ?? null
                                    : null;
                                let displayParaText = para.replace(/\n/g, ' ');
                                if (matchedPanGame) {
                                  const stripped = displayParaText.replace(
                                    /^\*\*[^*\n]{3,130}\b\d{2,3}\s*[-–—]\s*\d{2,3}\b[^*\n]*\*\*\s*/,
                                    ''
                                  );
                                  if (stripped.length >= 40) {
                                    displayParaText = stripped;
                                  }
                                }
                                return (
                                  <div
                                    key={pIdx}
                                    className={
                                      isPanoramaSec
                                        ? 'pt-4 border-t border-[#1E293B]/75 first:pt-0 first:border-t-0 space-y-2'
                                        : 'space-y-2'
                                    }
                                  >
                                    {matchedPanGame && (
                                      <div className="flex flex-wrap items-center justify-between gap-2 pb-0.5">
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-[13px]">
                                          <span className="inline-flex items-center gap-1.5">
                                            <TeamLogo abbr={matchedPanGame.away.abbr} size="xs" />
                                            <span
                                              className={
                                                matchedPanGame.away.isWinner
                                                  ? 'font-bold text-white'
                                                  : 'font-medium text-slate-300'
                                              }
                                            >
                                              {matchedPanGame.away.name}
                                            </span>
                                          </span>
                                          <span className="font-mono tabular-nums font-bold text-orange-300 px-1.5 py-0.5 rounded bg-[#0B1120] border border-[#1E293B]">
                                            {matchedPanGame.away.score} - {matchedPanGame.home.score}
                                          </span>
                                          <span className="inline-flex items-center gap-1.5">
                                            <span
                                              className={
                                                matchedPanGame.home.isWinner
                                                  ? 'font-bold text-white'
                                                  : 'font-medium text-slate-300'
                                              }
                                            >
                                              {matchedPanGame.home.name}
                                            </span>
                                            <TeamLogo abbr={matchedPanGame.home.abbr} size="xs" />
                                          </span>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => onOpenReport(matchedPanGame.eventId)}
                                          className="text-[11px] font-medium text-slate-400 hover:text-orange-300 transition-colors whitespace-nowrap"
                                        >
                                          Ver informe →
                                        </button>
                                      </div>
                                    )}
                                    {paraClinchers.map((hc, hcIdx) => {
                                      const isBB = hc.shotType === 'buzzer_beater';
                                      return (
                                        <div
                                          key={hc.id || `${hc.eventId}-${hc.shotType}-${hcIdx}`}
                                          className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border px-2.5 py-1.5 text-xs leading-snug ${
                                            isBB
                                              ? 'bg-orange-500/10 border-orange-500/35 text-orange-100'
                                              : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                                          }`}
                                        >
                                          <span
                                            className={`inline-flex items-center gap-1.5 font-semibold ${
                                              isBB ? 'text-orange-300' : 'text-emerald-300'
                                            }`}
                                          >
                                            {isBB ? (
                                              <Zap className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                            ) : (
                                              <Target className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                            )}
                                            <span>
                                              {isBB
                                                ? 'Buzzer Beater sobre la bocina'
                                                : 'Game Winner decisivo'}
                                            </span>
                                          </span>
                                          <span className="font-mono text-[11px] text-slate-300">
                                            ({isBB ? `0.0s · reloj ${hc.clock}` : hc.clock} · {hc.periodLabel})
                                          </span>
                                          <span className="text-slate-500" aria-hidden="true">
                                            ·
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              hc.playerId && onInspectEntity('player', hc.playerId)
                                            }
                                            className="font-semibold text-white hover:text-orange-300 hover:underline underline-offset-2"
                                          >
                                            {hc.playerName} ({hc.teamAbbr})
                                          </button>
                                          {hc.actionEs ? (
                                            <span className="text-slate-300">— {hc.actionEs}</span>
                                          ) : null}
                                          {hc.scoreDisplay ? (
                                            <button
                                              type="button"
                                              onClick={() => onOpenReport(hc.eventId)}
                                              className="ml-auto font-mono text-[11px] text-orange-300 hover:text-orange-200 underline-offset-2 hover:underline"
                                            >
                                              {hc.scoreDisplay} →
                                            </button>
                                          ) : null}
                                        </div>
                                      );
                                    })}
                                    <p
                                      className={`text-justify hyphens-auto ${
                                        idx === 0 && pIdx === 0
                                          ? 'first-letter:float-left first-letter:font-display first-letter:text-3xl sm:first-letter:text-4xl first-letter:font-bold first-letter:leading-none first-letter:mr-2.5 first-letter:mt-1 first-letter:text-orange-400'
                                          : ''
                                      }`.trim()}
                                    >
                                      {renderHighlightedInline(
                                        displayParaText,
                                        chronicleHighlightEntities
                                      )}
                                    </p>
                                  </div>
                                );
                              })}
                          </div>
                        </div>

                        {/* Embedded Proof Card on Chapter 1: Quinteto Ideal de la Noche */}
                        {idx === 0 && data.idealFive.length > 0 && (
                          <aside className="lg:col-span-4 bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                              <span className="text-xs font-semibold text-slate-200">
                                Quinteto Ideal del Día
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                Top 5 GmSc
                              </span>
                            </div>

                            <div className="divide-y divide-[#1E293B]/80">
                              {data.idealFive.slice(0, 5).map((p, pIdx) => (
                                <button
                                  key={p.playerId}
                                  type="button"
                                  onClick={() =>
                                    onInspectEntity('player', p.playerId)
                                  }
                                  className="w-full py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-left hover:text-orange-300 transition-colors"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <PlayerAvatar
                                      playerId={p.playerId}
                                      name={p.playerName}
                                      teamAbbr={p.teamAbbr}
                                      size="xs"
                                    />
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold text-slate-100 truncate">
                                        <span className="font-mono text-orange-400 mr-1">
                                          {pIdx + 1}.
                                        </span>
                                        {p.playerName}{' '}
                                        <span className="font-mono font-normal text-slate-400">
                                          ({p.teamAbbr})
                                        </span>
                                      </p>
                                      <p className="font-mono tabular-nums text-[11px] text-slate-400">
                                        {p.points}P · {p.rebounds}R · {p.assists}A
                                      </p>
                                    </div>
                                  </div>
                                  <span className="font-mono tabular-nums text-xs font-semibold text-orange-300 shrink-0">
                                    {p.gameScore.toFixed(1)}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </aside>
                        )}
                      </section>
                      );
                    })}

                    {/* FIXED SECTION: PIZARRAS (Radar Táctico de la Noche + 70% Tactical Prose / 30% Vertical Chalkboard Leaders) */}
                    <section
                      id="chron-sec-pizarras"
                      className="pt-6 border-t border-[#1E293B] space-y-5"
                    >
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                            0{ch.dynamicSections.length + 1} · Lectura Táctica Colectiva
                          </p>
                          <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                            Pizarras
                          </h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
                          <span>Pace medio {data.pulse.avgPace.toFixed(1)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ch.gamesCount} partidos</span>
                          {effectiveTacticalCollective?.b2bSplit ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-300">
                                B2B {effectiveTacticalCollective.b2bSplit.b2bWins}-
                                {effectiveTacticalCollective.b2bSplit.b2bLosses} (
                                {effectiveTacticalCollective.b2bSplit.b2bNetRtg >= 0 ? '+' : ''}
                                {effectiveTacticalCollective.b2bSplit.b2bNetRtg.toFixed(1)} NetRtg)
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      {/* RADAR TÁCTICO DE LA NOCHE (Relocated into Section 04) */}
                      {ch.tacticalRadar && (
                        <div
                          id="chron-sec-radar"
                          className="space-y-4 border-b border-[#1E293B] pb-5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Shield className="w-4 h-4 text-orange-400 shrink-0" />
                              <h5 className="font-display text-sm sm:text-base font-bold text-slate-100">
                                Radar Táctico de la Noche
                              </h5>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              4 Four Factors · Cartelera completa
                            </span>
                          </div>

                          {/* 4 Dedicated Four Factors Tactical Cards (2x2 balanced grid; graceful 3-col fallback for older archived chronicles) */}
                          {ch.tacticalRadar.keys.length > 0 && (
                            <div
                              className={`grid grid-cols-1 ${
                                ch.tacticalRadar.keys.length >= 4
                                  ? 'md:grid-cols-2'
                                  : 'md:grid-cols-3'
                              } gap-3.5`}
                            >
                              {ch.tacticalRadar.keys.slice(0, 4).map((k, kIdx) => (
                                <div
                                  key={kIdx}
                                  className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-3.5 space-y-1.5"
                                >
                                  <div className="flex items-baseline gap-2">
                                    <span className="font-mono tabular-nums text-[11px] font-bold text-orange-400">
                                      0{kIdx + 1}
                                    </span>
                                    <h6 className="text-xs sm:text-[13px] font-semibold text-slate-100 leading-snug">
                                      {k.title}
                                    </h6>
                                  </div>
                                  <p className="text-xs text-slate-300 leading-relaxed">
                                    {renderHighlightedInline(
                                      k.summary,
                                      chronicleHighlightEntities
                                    )}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* 4 Clickable Four Factors & Defensive Extremes */}
                          {ch.tacticalRadar.extremes.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                              {ch.tacticalRadar.extremes.map((ext, eIdx) => {
                                const extClincher = (clinchersByEvent.get(ext.eventId) || [])[0];
                                const lowerIsBetter =
                                  typeof ext.lowerIsBetter === 'boolean'
                                    ? ext.lowerIsBetter
                                    : /tov/i.test(ext.label);
                                const hasDelta =
                                  typeof ext.deltaVsTeamSeason === 'number' &&
                                  Number.isFinite(ext.deltaVsTeamSeason);
                                const deltaVal = hasDelta ? ext.deltaVsTeamSeason! : 0;
                                const isFavorableDelta = lowerIsBetter
                                  ? deltaVal < 0
                                  : deltaVal > 0;
                                const deltaToneClass =
                                  !hasDelta || Math.abs(deltaVal) < 0.05
                                    ? 'text-slate-300'
                                    : isFavorableDelta
                                    ? 'text-emerald-400'
                                    : 'text-rose-400';
                                const hasBenchmarks =
                                  typeof ext.slateAvg === 'number' ||
                                  typeof ext.nbaSeasonAvg === 'number' ||
                                  typeof ext.teamSeasonAvg === 'number';

                                return (
                                  <button
                                    key={`${ext.eventId}-${eIdx}`}
                                    type="button"
                                    onClick={() => onOpenReport(ext.eventId)}
                                    className="text-left bg-[#0B1120] hover:bg-[#131C2E] border border-[#1E293B] hover:border-orange-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 rounded-lg p-3 transition-colors group flex flex-col justify-between"
                                  >
                                    <div>
                                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                                        <span className="truncate inline-flex items-center gap-1">
                                          {extClincher && (
                                            extClincher.shotType === 'buzzer_beater' ? (
                                              <Zap className="w-3 h-3 text-orange-400 shrink-0" />
                                            ) : (
                                              <Target className="w-3 h-3 text-emerald-400 shrink-0" />
                                            )
                                          )}
                                          <span className="truncate">{ext.label}</span>
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 font-mono font-bold text-orange-400 group-hover:text-orange-300 shrink-0">
                                          <TeamLogo abbr={ext.teamAbbr} size="xs" />
                                          <span>{ext.teamAbbr}</span>
                                        </span>
                                      </div>
                                      <div className="mt-1 flex items-baseline justify-between gap-2">
                                        <span className="font-mono tabular-nums text-base sm:text-lg font-bold text-slate-100">
                                          {ext.valueDisplay}
                                        </span>
                                        <span className="text-[10px] font-mono tabular-nums text-slate-400 truncate">
                                          {ext.matchupLabel}
                                        </span>
                                      </div>
                                    </div>

                                    {hasBenchmarks && (
                                      <div className="mt-2.5 pt-2 border-t border-[#1E293B]/80 space-y-1 text-[11px] font-mono tabular-nums">
                                        {typeof ext.teamSeasonAvg === 'number' && hasDelta && (
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="text-slate-400 truncate">
                                              vs media {ext.teamAbbr} ({ext.teamSeasonAvg.toFixed(1)}%)
                                            </span>
                                            <span className={`font-semibold shrink-0 ${deltaToneClass}`}>
                                              {deltaVal > 0 ? '+' : ''}
                                              {deltaVal.toFixed(1)} pp
                                            </span>
                                          </div>
                                        )}
                                        {typeof ext.slateAvg === 'number' && (
                                          <div className="flex items-center justify-between gap-2 text-slate-400">
                                            <span>Media jornada</span>
                                            <span className="text-slate-200">
                                              {ext.slateAvg.toFixed(1)}%
                                            </span>
                                          </div>
                                        )}
                                        {typeof ext.nbaSeasonAvg === 'number' && (
                                          <div className="flex items-center justify-between gap-2 text-slate-400">
                                            <span>Media NBA</span>
                                            <span className="text-slate-200">
                                              {ext.nbaSeasonAvg.toFixed(1)}%
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* 3-4 Tactical Prose Paragraphs (Left) + Vertical Official Chalkboard Leaders (Right) */}
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        <div
                          className={`${
                            effectiveTacticalCollective &&
                            effectiveTacticalCollective.chalkboardLeaders.length > 0
                              ? 'lg:col-span-8'
                              : 'lg:col-span-12'
                          } space-y-2.5${isV3 ? ' v3-editorial-prose' : ''}`}
                        >
                          {renderEditorialParagraphs(ch.pizarrasSection, {
                            highlightEntities: chronicleHighlightEntities,
                          })}
                        </div>

                        {effectiveTacticalCollective &&
                          effectiveTacticalCollective.chalkboardLeaders.length > 0 && (
                            <aside className="lg:col-span-4 bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
                              <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                                <span className="text-xs font-semibold text-slate-200">
                                  Líderes de Pizarra Oficial
                                </span>
                                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                                  Acta oficial
                                </span>
                              </div>

                              <div className="divide-y divide-[#1E293B]/80 text-xs">
                                {effectiveTacticalCollective.chalkboardLeaders.map((leader) => {
                                  const hasBenchmarks =
                                    typeof leader.teamSeasonAvg === 'number' ||
                                    typeof leader.slateAvg === 'number' ||
                                    typeof leader.nbaSeasonAvg === 'number';
                                  const hasDelta =
                                    typeof leader.deltaVsTeamSeason === 'number' &&
                                    Number.isFinite(leader.deltaVsTeamSeason);
                                  const deltaVal = leader.deltaVsTeamSeason ?? 0;
                                  const deltaToneClass = !hasDelta
                                    ? 'text-slate-400'
                                    : Math.abs(deltaVal) < 0.05
                                    ? 'text-slate-300'
                                    : deltaVal > 0
                                    ? 'text-emerald-400'
                                    : 'text-rose-400';

                                  return (
                                    <button
                                      key={`${leader.key}-${leader.eventId}-${leader.teamAbbr}`}
                                      type="button"
                                      onClick={() => onOpenReport(leader.eventId)}
                                      className="w-full py-2.5 first:pt-0 last:pb-0 text-left hover:text-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 rounded transition-colors group"
                                    >
                                      <div className="flex items-center justify-between gap-2.5">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          <TeamLogo abbr={leader.teamAbbr} size="sm" />
                                          <div className="min-w-0">
                                            <p className="text-[11px] text-slate-400 truncate">
                                              {leader.label}
                                            </p>
                                            <p className="font-semibold text-slate-100 group-hover:text-orange-300 truncate transition-colors">
                                              {leader.teamAbbr}{' '}
                                              <span className="font-mono font-normal text-[11px] text-slate-400">
                                                · {leader.matchupLabel}
                                              </span>
                                            </p>
                                            <p className="text-[11px] text-slate-400 truncate">
                                              {leader.detailText}
                                            </p>
                                          </div>
                                        </div>
                                        <div className="text-right shrink-0 space-y-0.5">
                                          <p className="font-mono tabular-nums text-xs font-semibold text-orange-300">
                                            {leader.value} PTS
                                          </p>
                                          <p className="text-[10px] text-slate-500 group-hover:text-orange-400 font-medium transition-colors">
                                            Acta →
                                          </p>
                                        </div>
                                      </div>

                                      {hasBenchmarks && (
                                        <div className="mt-2 pt-1.5 border-t border-[#1E293B]/60 space-y-0.5 text-[11px] font-mono tabular-nums">
                                          {typeof leader.teamSeasonAvg === 'number' && hasDelta && (
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="text-slate-400 truncate">
                                                vs media {leader.teamAbbr} ({leader.teamSeasonAvg.toFixed(1)} PTS)
                                              </span>
                                              <span className={`font-semibold shrink-0 ${deltaToneClass}`}>
                                                {deltaVal > 0 ? '+' : ''}
                                                {deltaVal.toFixed(1)} pts
                                              </span>
                                            </div>
                                          )}
                                          {typeof leader.slateAvg === 'number' && (
                                            <div className="flex items-center justify-between gap-2 text-slate-400">
                                              <span>Media jornada</span>
                                              <span className="text-slate-200">
                                                {leader.slateAvg.toFixed(1)} PTS
                                              </span>
                                            </div>
                                          )}
                                          {typeof leader.nbaSeasonAvg === 'number' && (
                                            <div className="flex items-center justify-between gap-2 text-slate-400">
                                              <span>Media NBA</span>
                                              <span className="text-slate-200">
                                                {leader.nbaSeasonAvg.toFixed(1)} PTS
                                              </span>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </aside>
                          )}
                      </div>
                    </section>

                    {/* FASE 36: MAPA DE DISPAROS DE LA JORNADA (Zonas + Dominadores Absoluto/Relativo) */}
                    {ch.engineMode !== 'upcoming_not_played' && data.selectedDate && (
                      <div className="pt-6 border-t border-[#1E293B]">
                        <GameDayShotMapSection
                          date={data.selectedDate}
                          onOpenReport={onOpenReport}
                          onInspectPlayer={(pid) => onInspectEntity('player', pid)}
                        />
                      </div>
                    )}

                    {/* FIXED SECTION: HITOS (70% Prose / 30% Explosions & Streaks Card) */}
                    <section
                      id="chron-sec-hitos"
                      className="pt-6 border-t border-[#1E293B] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                    >
                      <div className={`lg:col-span-8 space-y-2.5${isV3 ? ' v3-editorial-prose' : ''}`}>
                        <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                          0{ch.dynamicSections.length + 2} · Récords, Explosiones y Rachas
                        </p>
                        <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                          Hitos
                        </h4>
                        {renderEditorialParagraphs(ch.hitosSection, {
                          highlightEntities: chronicleHighlightEntities,
                        })}
                      </div>

                      <aside className="lg:col-span-4 bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                          <span className="text-xs font-semibold text-slate-200">
                            Radar de Picos y Rachas
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-400">
                            {extendedCount} seg. · {brokenCount} rot.
                          </span>
                        </div>

                        <div className="divide-y divide-[#1E293B]/80 text-xs">
                          {data.explosions.slice(0, 2).map((exp) => (
                            <button
                              key={`exp-${exp.playerId}`}
                              type="button"
                              onClick={() =>
                                onInspectEntity('player', exp.playerId)
                              }
                              className="w-full py-2 first:pt-0 flex items-center justify-between gap-2 text-left hover:text-orange-300 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <PlayerAvatar
                                  playerId={exp.playerId}
                                  name={exp.playerName}
                                  teamAbbr={exp.teamAbbr}
                                  size="xs"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-100 truncate">
                                    {exp.playerName}{' '}
                                    <span className="font-mono font-normal text-slate-400">
                                      ({exp.teamAbbr})
                                    </span>
                                  </p>
                                  <p className="text-[11px] text-slate-400 truncate">
                                    Explosión · Media {exp.ptsAvg.toFixed(1)} PTS
                                  </p>
                                </div>
                              </div>
                              <span className="font-mono tabular-nums font-semibold text-emerald-400 shrink-0">
                                {exp.points} PTS (+{exp.ptsDelta.toFixed(1)})
                              </span>
                            </button>
                          ))}

                          {data.streakShifts.slice(0, 2).map((st, idx) => (
                            <button
                              key={`st-${st.playerId}-${idx}`}
                              type="button"
                              onClick={() =>
                                onInspectEntity('player', st.playerId)
                              }
                              className="w-full py-2 last:pb-0 flex items-center justify-between gap-2 text-left hover:text-orange-300 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <PlayerAvatar
                                  playerId={st.playerId}
                                  name={st.playerName}
                                  teamAbbr={st.teamAbbr}
                                  size="xs"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-100 truncate">
                                    {st.playerName}{' '}
                                    <span className="font-mono font-normal text-slate-400">
                                      ({st.teamAbbr})
                                    </span>
                                  </p>
                                  <p className="text-[11px] text-slate-400 truncate">
                                    {st.thresholdLabel}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                                  st.status === 'broken'
                                    ? 'text-rose-400'
                                    : 'text-amber-300'
                                }`}
                              >
                                {st.status === 'broken'
                                  ? `Fin (${st.streakCount} PJ)`
                                  : `${st.streakCount} PJ`}
                              </span>
                            </button>
                          ))}
                        </div>
                      </aside>
                    </section>

                    {/* FIXED SECTION: ESPAÑOLES (70% Prose / 30% Radar Español Card) */}
                    <section
                      id="chron-sec-espanoles"
                      className="pt-6 border-t border-[#1E293B] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                    >
                      <div className={`lg:col-span-8 space-y-2.5${isV3 ? ' v3-editorial-prose' : ''}`}>
                        <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                          0{ch.dynamicSections.length + 3} · Seguimiento Especial
                        </p>
                        <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                          Españoles
                        </h4>
                        {renderEditorialParagraphs(ch.espanolesSection, {
                          highlightEntities: chronicleHighlightEntities,
                        })}
                      </div>

                      <aside className="lg:col-span-4 bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2 border-b border-[#1E293B] pb-2">
                          <span className="text-xs font-semibold text-slate-200">
                            Acta de Españoles
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-400">
                            {data.selectedDate}
                          </span>
                        </div>
                        {(() => {
                          const rawText =
                            ch.spanishPlayersSummary ||
                            'Sin minutos registrados en los encuentros de esta fecha.';
                          const items = rawText
                            .split(/\s*·\s*|\n+/)
                            .map((p) => p.trim())
                            .filter(Boolean);
                          return (
                            <div className="space-y-2 pt-1">
                              {items.map((itemText, idx) => (
                                <div
                                  key={idx}
                                  className="p-2.5 rounded-lg border border-[#1E293B] bg-[#0B1120] text-xs tabular-nums text-slate-200 leading-relaxed"
                                >
                                  {renderHighlightedInline(
                                    itemText,
                                    chronicleHighlightEntities
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </aside>
                    </section>

                    {/* V2 TACTICAL BLOCK: VOCES DE LA NOCHE (Strictly conditional on verified quotes) */}
                    {hasNightQuotes && ch.nightQuotes && (
                      <section
                        id="chron-sec-voces"
                        className="pt-6 border-t border-[#1E293B] space-y-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                              0{ch.dynamicSections.length + 4} · Declaraciones Post-Partido Verificadas
                            </p>
                            <h4 className="font-display text-base sm:text-lg font-bold text-slate-100 flex items-center gap-2">
                              <MessageSquareQuote className="w-4 h-4 text-orange-400 shrink-0" />
                              <span>Voces de la Noche</span>
                            </h4>
                          </div>
                        </div>

                        <div
                          className={`grid grid-cols-1 ${
                            ch.nightQuotes.length >= 3
                              ? 'lg:grid-cols-3'
                              : ch.nightQuotes.length === 2
                              ? 'md:grid-cols-2'
                              : ''
                          } gap-3.5`}
                        >
                          {ch.nightQuotes.map((q, qIdx) => (
                            <blockquote
                              key={qIdx}
                              className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 flex flex-col justify-between gap-3"
                            >
                              <p className="text-xs sm:text-[13px] text-slate-200 italic leading-relaxed">
                                «{q.quoteEs}»
                              </p>
                              <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]/80 text-[11px]">
                                <span className="font-semibold text-slate-100">
                                  {q.speaker}
                                  {q.teamAbbr ? (
                                    <span className="font-mono text-orange-400 ml-1.5">
                                      {q.teamAbbr}
                                    </span>
                                  ) : null}
                                  {q.matchup ? (
                                    <span className="font-mono text-slate-400 ml-1.5">
                                      · {q.matchup}
                                    </span>
                                  ) : null}
                                </span>
                                {q.sourceTitle && (
                                  <span className="text-slate-400">
                                    Vía {q.sourceTitle}
                                  </span>
                                )}
                              </footer>
                            </blockquote>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* FIXED SECTION: CLAVES (Numbered Visual Takeaway Grid) */}
                    {ch.clavesList.length > 0 && (
                      <section
                        id="chron-sec-claves"
                        className="pt-6 border-t border-[#1E293B] space-y-3.5"
                      >
                        <div>
                          <p className="text-[11px] font-medium text-orange-400 tracking-wide">
                            0{ch.dynamicSections.length + (hasNightQuotes ? 5 : 4)} · Síntesis Ejecutiva
                          </p>
                          <h4 className="font-display text-base sm:text-lg font-bold text-slate-100">
                            Claves
                          </h4>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          {ch.clavesList.map((item, cIdx) => (
                            <div
                              key={cIdx}
                              className="bg-[#131C2E] border border-[#1E293B] rounded-lg p-4 space-y-1.5"
                            >
                              <div className="flex items-baseline gap-2">
                                <span className="font-mono tabular-nums text-xs font-bold text-orange-400">
                                  0{cIdx + 1}.
                                </span>
                                <h5 className="text-sm font-semibold text-slate-100">
                                  {item.title}
                                </h5>
                              </div>
                              <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed text-justify hyphens-auto">
                                {renderHighlightedInline(
                                  item.detail,
                                  chronicleHighlightEntities
                                )}
                              </p>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Grounding News Sources */}
                    {ch.sources.length > 0 && (
                      <footer className="pt-4 border-t border-[#1E293B] space-y-1.5">
                        <p className="text-[11px] text-slate-400">
                          Fuentes oficiales y referencias de actualidad NBA consultadas:
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                          {ch.sources.slice(0, 8).map((src, idx) => (
                            <a
                              key={idx}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-orange-400 hover:text-orange-300 hover:underline"
                            >
                              <span className="truncate max-w-[240px]">
                                {src.title}
                              </span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </footer>
                    )}
                  </article>
                );
}

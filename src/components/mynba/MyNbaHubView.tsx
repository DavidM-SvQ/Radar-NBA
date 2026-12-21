import { useEffect, useMemo, useState, type FocusEvent, type MouseEvent } from 'react';
import {
  Activity,
  ArrowUpRight,
  BellRing,
  CalendarDays,
  Flame,
  HeartPulse,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import { useHoverPreview } from '../../context/HoverPreviewContext';
import type {
  AnomalySignal,
  ExperienceMode,
  InjuriesRotationPayload,
  PlayerSummary,
  ScoreboardGame,
  StreakEntry,
  TeamSummary,
} from '../../types/nba';
import type {
  SocialCardExportConfig,
  SocialExportFormat,
} from '../../utils/exportSocialCard';
import { buildInjuriesLookupIndex } from '../../utils/injuriesClient';
import { buildNextDaySlatePreview } from '../../utils/matchupPreviewEngine';
import {
  evaluateScoutingRules,
  loadScoutingRules,
  saveScoutingRules,
  type ScoutingRule,
} from '../../utils/scoutingRulesEngine';
import { buildStandingsReport } from '../../utils/standingsPlayoffsEngine';
import { STATIC_SCHEDULE_2027, getEasternTodayIso } from '../../utils/staticSchedule';
import { PlayerAvatar, TeamLogo, getTeamBrandColors } from '../NbaVisuals';
import { SocialExportToolbar } from '../standings/SocialExportToolbar';
import { MyNbaFavoritePicker } from './MyNbaFavoritePicker';
import { MyNbaL5Sparkline } from './MyNbaL5Sparkline';
import { MyNbaScoutingRulesPanel } from './MyNbaScoutingRulesPanel';

interface MyNbaHubViewProps {
  teams: TeamSummary[];
  players: PlayerSummary[];
  scoreboard: ScoreboardGame[];
  injuriesData: InjuriesRotationPayload | null;
  streaks: StreakEntry[];
  anomalies: AnomalySignal[];
  seasonLabel: string;
  experienceMode: ExperienceMode;
  watchlistIds: Set<string>;
  onToggleWatchlist: (entityKey: string) => void;
  onInspectEntity: (type: 'player' | 'team', id: string) => void;
  onOpenGamedayDate: (dateIso: string) => void;
}

interface NextTeamFixture {
  abbr: string;
  opponentAbbr: string;
  isHome: boolean;
  dateIso: string;
  tipoffEs: string;
  winProb: number | null;
  oppWinProb: number | null;
  isImmediateSlate: boolean;
  gameId: string;
  awayAbbr: string;
  homeAbbr: string;
  awayWinProb: number | null;
  homeWinProb: number | null;
  awayOutCount: number;
  homeOutCount: number;
}

function formatShortDateEs(iso: string): string {
  if (!iso || iso.length < 10) return '';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

function formatTipoffMadrid(utcIso?: string): string {
  if (!utcIso) return 'Por confirmar';
  try {
    const d = new Date(utcIso);
    if (!Number.isFinite(d.getTime())) return 'Por confirmar';
    return d.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Madrid',
    });
  } catch {
    return 'Por confirmar';
  }
}

export function MyNbaHubView({
  teams,
  players,
  scoreboard,
  injuriesData,
  streaks,
  anomalies,
  seasonLabel,
  experienceMode,
  watchlistIds,
  onToggleWatchlist,
  onInspectEntity,
  onOpenGamedayDate,
}: MyNbaHubViewProps) {
  const [pickerManualToggle, setPickerManualToggle] = useState<boolean | null>(null);
  const [activeMyNbaTab, setActiveMyNbaTab] = useState<'overview' | 'rules'>('overview');
  const [scoutingRules, setScoutingRules] = useState<ScoutingRule[]>(() =>
    loadScoutingRules()
  );
  const { showPreview, hidePreview } = useHoverPreview();

  useEffect(() => {
    saveScoutingRules(scoutingRules);
  }, [scoutingRules]);

  const scoutingMatches = useMemo(
    () =>
      evaluateScoutingRules({
        rules: scoutingRules,
        players,
        teams,
        watchlistIds,
      }),
    [scoutingRules, players, teams, watchlistIds]
  );

  const getTeamHoverProps = (teamId: string) => ({
    onMouseEnter: (e: MouseEvent<HTMLElement>) =>
      showPreview({ type: 'team', id: teamId, name: teamId }, e.currentTarget),
    onMouseLeave: () => hidePreview(),
    onFocus: (e: FocusEvent<HTMLElement>) =>
      showPreview({ type: 'team', id: teamId, name: teamId }, e.currentTarget),
    onBlur: () => hidePreview(),
  });

  const getPlayerHoverProps = (playerId: string) => ({
    onMouseEnter: (e: MouseEvent<HTMLElement>) =>
      showPreview({ type: 'player', id: playerId, name: playerId }, e.currentTarget),
    onMouseLeave: () => hidePreview(),
    onFocus: (e: FocusEvent<HTMLElement>) =>
      showPreview({ type: 'player', id: playerId, name: playerId }, e.currentTarget),
    onBlur: () => hidePreview(),
  });

  const report = useMemo(
    () => buildStandingsReport(teams, seasonLabel),
    [teams, seasonLabel]
  );

  const teamSummaryByAbbr = useMemo(() => {
    const m = new Map<string, TeamSummary>();
    for (const t of teams) {
      m.set(t.abbreviation.toUpperCase(), t);
    }
    return m;
  }, [teams]);

  const injuryIdx = useMemo(
    () => buildInjuriesLookupIndex(injuriesData),
    [injuriesData]
  );

  const nextSlate = useMemo(
    () => buildNextDaySlatePreview({ teams, players, scoreboard, injuriesData }),
    [teams, players, scoreboard, injuriesData]
  );

  // Build upcoming game map per team: prioritizes immediate tactical preview, falls back to next scheduled game in STATIC_SCHEDULE_2027
  const nextFixtureByAbbr = useMemo(() => {
    const map = new Map<string, NextTeamFixture>();
    const completedIds = new Set<string>();
    for (const t of teams) {
      for (const g of t.games || []) {
        if (g.eventId) completedIds.add(String(g.eventId));
      }
    }
    for (const sg of scoreboard) {
      if (sg.isCompleted && sg.id) completedIds.add(String(sg.id));
    }

    if (nextSlate) {
      for (const g of nextSlate.games) {
        const awayOut = injuryIdx.byTeamAbbr.get(g.away.abbr)?.outOrIrCount || 0;
        const homeOut = injuryIdx.byTeamAbbr.get(g.home.abbr)?.outOrIrCount || 0;
        map.set(g.away.abbr, {
          abbr: g.away.abbr,
          opponentAbbr: g.home.abbr,
          isHome: false,
          dateIso: nextSlate.dateIso,
          tipoffEs: g.tipoffEs,
          winProb: g.thermometer.awayWinProb,
          oppWinProb: g.thermometer.homeWinProb,
          isImmediateSlate: true,
          gameId: g.gameId,
          awayAbbr: g.away.abbr,
          homeAbbr: g.home.abbr,
          awayWinProb: g.thermometer.awayWinProb,
          homeWinProb: g.thermometer.homeWinProb,
          awayOutCount: awayOut,
          homeOutCount: homeOut,
        });
        map.set(g.home.abbr, {
          abbr: g.home.abbr,
          opponentAbbr: g.away.abbr,
          isHome: true,
          dateIso: nextSlate.dateIso,
          tipoffEs: g.tipoffEs,
          winProb: g.thermometer.homeWinProb,
          oppWinProb: g.thermometer.awayWinProb,
          isImmediateSlate: true,
          gameId: g.gameId,
          awayAbbr: g.away.abbr,
          homeAbbr: g.home.abbr,
          awayWinProb: g.thermometer.awayWinProb,
          homeWinProb: g.thermometer.homeWinProb,
          awayOutCount: awayOut,
          homeOutCount: homeOut,
        });
      }
    }

    const todayEt = getEasternTodayIso();
    for (const sg of STATIC_SCHEDULE_2027) {
      if (sg.dateIso < todayEt) continue;
      if (completedIds.has(sg.gameId)) continue;
      const away = sg.awayAbbr.toUpperCase();
      const home = sg.homeAbbr.toUpperCase();
      const tipoffEs = formatTipoffMadrid(sg.dateTimeUtc);
      const awayOut = injuryIdx.byTeamAbbr.get(away)?.outOrIrCount || 0;
      const homeOut = injuryIdx.byTeamAbbr.get(home)?.outOrIrCount || 0;

      if (!map.has(away)) {
        map.set(away, {
          abbr: away,
          opponentAbbr: home,
          isHome: false,
          dateIso: sg.dateIso,
          tipoffEs,
          winProb: null,
          oppWinProb: null,
          isImmediateSlate: false,
          gameId: sg.gameId,
          awayAbbr: away,
          homeAbbr: home,
          awayWinProb: null,
          homeWinProb: null,
          awayOutCount: awayOut,
          homeOutCount: homeOut,
        });
      }
      if (!map.has(home)) {
        map.set(home, {
          abbr: home,
          opponentAbbr: away,
          isHome: true,
          dateIso: sg.dateIso,
          tipoffEs,
          winProb: null,
          oppWinProb: null,
          isImmediateSlate: false,
          gameId: sg.gameId,
          awayAbbr: away,
          homeAbbr: home,
          awayWinProb: null,
          homeWinProb: null,
          awayOutCount: awayOut,
          homeOutCount: homeOut,
        });
      }
    }

    return map;
  }, [teams, scoreboard, nextSlate, injuryIdx]);

  const favoriteTeams = useMemo(() => {
    return report.league
      .filter((r) => watchlistIds.has(`team:${r.teamId}`))
      .map((row) => {
        const rawTeam = teamSummaryByAbbr.get(row.abbr);
        const sortedGames = [...(rawTeam?.games || [])].sort((a, b) =>
          String(b.date || '').localeCompare(String(a.date || ''))
        );
        const last5 = sortedGames.slice(0, 5);
        const lastGame = sortedGames[0] || null;
        const teamInj = injuryIdx.byTeamAbbr.get(row.abbr) || null;
        const fixture = nextFixtureByAbbr.get(row.abbr) || null;
        return {
          row,
          last5,
          lastGame,
          teamInj,
          fixture,
        };
      });
  }, [report.league, watchlistIds, teamSummaryByAbbr, injuryIdx, nextFixtureByAbbr]);

  const favoritePlayers = useMemo(() => {
    return players
      .filter((p) => watchlistIds.has(`player:${p.id}`))
      .map((p) => {
        const games = [...(p.games || [])].sort((a, b) =>
          String(b.date || '').localeCompare(String(a.date || ''))
        );
        const gp = games.length;
        const sum = games.reduce(
          (acc, g) => {
            acc.pts += Number(g.points || 0);
            acc.reb += Number(g.rebounds || 0);
            acc.ast += Number(g.assists || 0);
            acc.min += Number(g.minutes || 0);
            acc.fga += Number(g.fga || 0);
            acc.fta += Number(g.fta || 0);
            acc.gmsc += Number(g.gameScore || 0);
            return acc;
          },
          { pts: 0, reb: 0, ast: 0, min: 0, fga: 0, fta: 0, gmsc: 0 }
        );
        const ppg = gp > 0 ? sum.pts / gp : 0;
        const rpg = gp > 0 ? sum.reb / gp : 0;
        const apg = gp > 0 ? sum.ast / gp : 0;
        const mpg = gp > 0 ? sum.min / gp : 0;
        const gmscPg = gp > 0 ? sum.gmsc / gp : 0;
        const tsa = 2 * (sum.fga + 0.44 * sum.fta);
        const tsPct = tsa > 0 ? (sum.pts / tsa) * 100 : 0;

        const l5 = games.slice(0, 5);
        const l5Ppg =
          l5.length > 0
            ? l5.reduce((s, g) => s + Number(g.points || 0), 0) / l5.length
            : ppg;
        const lastGame = games[0] || null;

        const injury = injuryIdx.byPlayerId.get(p.id) || null;
        const activeStreaks = streaks.filter((s) => s.entityId === p.id).slice(0, 2);
        const activeAnomalies = anomalies
          .filter((a) => a.entityId === p.id)
          .slice(0, 1);

        return {
          player: p,
          gamesNewestFirst: games,
          gp,
          ppg,
          rpg,
          apg,
          mpg,
          gmscPg,
          tsPct,
          l5Ppg,
          l5Delta: l5Ppg - ppg,
          lastGame,
          injury,
          activeStreaks,
          activeAnomalies,
        };
      })
      .sort((a, b) => b.ppg - a.ppg);
  }, [players, watchlistIds, injuryIdx, streaks, anomalies]);

  const hasAnyFavorites = favoriteTeams.length > 0 || favoritePlayers.length > 0;
  const isPickerOpen = pickerManualToggle !== null ? pickerManualToggle : !hasAnyFavorites;

  // Deduplicated upcoming games across followed teams AND teams of followed players
  const upcomingMatchups = useMemo(() => {
    const trackedAbbrs = new Set<string>();
    const reasonsByGameId = new Map<string, string[]>();
    const fixtureByGameId = new Map<string, NextTeamFixture>();

    for (const ft of favoriteTeams) {
      trackedAbbrs.add(ft.row.abbr);
      if (ft.fixture) {
        fixtureByGameId.set(ft.fixture.gameId, ft.fixture);
        const arr = reasonsByGameId.get(ft.fixture.gameId) || [];
        arr.push(ft.row.abbr);
        reasonsByGameId.set(ft.fixture.gameId, arr);
      }
    }
    for (const fp of favoritePlayers) {
      const abbr = fp.player.teamAbbr.toUpperCase();
      trackedAbbrs.add(abbr);
      const fx = nextFixtureByAbbr.get(abbr);
      if (fx) {
        if (!fixtureByGameId.has(fx.gameId)) {
          fixtureByGameId.set(fx.gameId, fx);
        }
        const arr = reasonsByGameId.get(fx.gameId) || [];
        const shortName = fp.player.name.split(' ').slice(-1)[0] || fp.player.name;
        if (!arr.includes(shortName)) arr.push(shortName);
        reasonsByGameId.set(fx.gameId, arr);
      }
    }

    return Array.from(fixtureByGameId.entries())
      .map(([gameId, fixture]) => ({
        gameId,
        fixture,
        reasons: reasonsByGameId.get(gameId) || [],
        involvesTracked:
          trackedAbbrs.has(fixture.awayAbbr) || trackedAbbrs.has(fixture.homeAbbr),
      }))
      .sort((a, b) => {
        if (a.fixture.isImmediateSlate !== b.fixture.isImmediateSlate) {
          return a.fixture.isImmediateSlate ? -1 : 1;
        }
        return a.fixture.dateIso.localeCompare(b.fixture.dateIso);
      })
      .slice(0, 6);
  }, [favoriteTeams, favoritePlayers, nextFixtureByAbbr]);

  // Executive KPIs
  const teamsInPostseason = favoriteTeams.filter(
    (ft) => ft.row.zone === 'playoffs' || ft.row.zone === 'playin'
  ).length;
  const teamsDirectPlayoffs = favoriteTeams.filter(
    (ft) => ft.row.zone === 'playoffs'
  ).length;
  const immediateGamesCount = upcomingMatchups.filter(
    (m) => m.fixture.isImmediateSlate
  ).length;

  const bestRecentPlayer = useMemo(() => {
    let best: (typeof favoritePlayers)[number] | null = null;
    let bestScore = -Infinity;
    for (const fp of favoritePlayers) {
      if (!fp.lastGame) continue;
      const sc =
        Number(fp.lastGame.gameScore ?? 0) ||
        Number(fp.lastGame.points || 0) +
          Number(fp.lastGame.rebounds || 0) * 0.7 +
          Number(fp.lastGame.assists || 0) * 0.8;
      if (sc > bestScore) {
        bestScore = sc;
        best = fp;
      }
    }
    return best;
  }, [favoritePlayers]);

  const totalActiveAlerts = useMemo(() => {
    let count = scoutingMatches.length;
    for (const ft of favoriteTeams) {
      if (ft.teamInj && ft.teamInj.outOrIrCount > 0) count += ft.teamInj.outOrIrCount;
    }
    for (const fp of favoritePlayers) {
      if (fp.injury) count += 1;
      count += fp.activeStreaks.length;
      count += fp.activeAnomalies.length;
    }
    return count;
  }, [favoriteTeams, favoritePlayers, scoutingMatches]);

  const buildSocialConfig = (format: SocialExportFormat): SocialCardExportConfig => {
    const rows: SocialCardExportConfig['rows'] = [
      ...favoriteTeams.map(({ row: t }) => ({
        rank: `#${t.confRank}${t.conference[0]}`,
        teamAbbr: t.abbr,
        label: t.name,
        sublabel: `L10 ${t.l10.label} · vs >.500: ${t.vsOver500.label} · Racha ${t.streakCode}`,
        primaryValue: `${t.wins}-${t.losses}`,
        secondaryValue: `NetRtg ${t.netRtg > 0 ? '+' : ''}${t.netRtg.toFixed(1)}`,
        accent: (t.zone === 'playoffs'
          ? 'emerald'
          : t.zone === 'playin'
          ? 'amber'
          : 'neutral') as 'emerald' | 'amber' | 'neutral',
      })),
      ...favoritePlayers.map((fp) => ({
        rank: fp.player.teamAbbr,
        teamAbbr: fp.player.teamAbbr,
        label: fp.player.name,
        sublabel: fp.lastGame
          ? `Últ.: ${fp.lastGame.points}P / ${fp.lastGame.rebounds}R / ${fp.lastGame.assists}A (${fp.lastGame.isHome ? 'vs' : '@'}${fp.lastGame.opponentAbbr})`
          : `${fp.gp} PJ en ${seasonLabel}`,
        primaryValue: `${fp.ppg.toFixed(1)} PTS`,
        secondaryValue: `${fp.rpg.toFixed(1)}R · ${fp.apg.toFixed(1)}A · ${fp.tsPct.toFixed(1)}% TS`,
        accent: (fp.l5Delta >= 1.5
          ? 'emerald'
          : fp.l5Delta <= -1.5
          ? 'rose'
          : 'sky') as 'emerald' | 'rose' | 'sky',
      })),
    ];

    return {
      format,
      filename: `radarnba-mi-nba-${format.replace(':', 'x')}.png`,
      kicker: `MI NBA · ${seasonLabel}`,
      title: 'Mi Portada Personalizada de Equipos y Estrellas',
      subtitle: `${favoriteTeams.length} franquicias · ${favoritePlayers.length} jugadores en seguimiento`,
      highlightLeft: {
        label: 'Próxima jornada',
        value: `${immediateGamesCount} cruces`,
        sub: nextSlate ? formatShortDateEs(nextSlate.dateIso) : 'Calendario activo',
      },
      highlightRight: {
        label: 'Alertas activas',
        value: String(totalActiveAlerts),
        sub: 'Bajas, rachas y anomalías',
      },
      rows,
      editorialVerdict: bestRecentPlayer?.lastGame
        ? `Destacado reciente: ${bestRecentPlayer.player.name} (${bestRecentPlayer.lastGame.points}P / ${bestRecentPlayer.lastGame.rebounds}R / ${bestRecentPlayer.lastGame.assists}A).`
        : `Seguimiento personalizado de tu lista en RadarNBA (${seasonLabel}).`,
    };
  };

  return (
    <div className="space-y-6">
      {/* Editorial Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-1">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>Portada personal</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">{seasonLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {favoriteTeams.length}{' '}
              {favoriteTeams.length === 1 ? 'equipo' : 'equipos'} ·{' '}
              {favoritePlayers.length}{' '}
              {favoritePlayers.length === 1 ? 'jugador' : 'jugadores'}
            </span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
            Mi NBA
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Pulso diario de tus franquicias y jugadores marcados con estrella: último partido, próximos cruces, gráficas de forma L5 y alertas médicas o estadísticas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setPickerManualToggle(!isPickerOpen)}
            aria-expanded={isPickerOpen}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              isPickerOpen
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-[#131C2E] hover:bg-[#182338] border-[#1E293B] text-slate-100'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>{isPickerOpen ? 'Ocultar selector' : 'Configurar favoritos'}</span>
          </button>

          <SocialExportToolbar
            onBuildConfig={buildSocialConfig}
            disabled={!hasAnyFavorites}
          />
        </div>
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131C2E] border border-[#1E293B] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">Tus equipos en postemporada</div>
          <div className="font-mono tabular-nums text-lg font-bold text-emerald-300 mt-0.5">
            {favoriteTeams.length > 0
              ? `${teamsInPostseason} / ${favoriteTeams.length}`
              : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {favoriteTeams.length > 0
              ? `${teamsDirectPlayoffs} en Playoffs directos · ${
                  teamsInPostseason - teamsDirectPlayoffs
                } en Play-In`
              : 'Añade equipos para seguir su plaza'}
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">Próxima jornada NBA</div>
          <div className="font-mono tabular-nums text-lg font-bold text-orange-300 mt-0.5">
            {immediateGamesCount > 0
              ? `${immediateGamesCount} ${
                  immediateGamesCount === 1 ? 'partido' : 'partidos'
                }`
              : upcomingMatchups.length > 0
              ? `${upcomingMatchups.length} en agenda`
              : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {nextSlate && immediateGamesCount > 0
              ? `Fecha ${formatShortDateEs(nextSlate.dateIso)} con presencia de tu lista`
              : upcomingMatchups.length > 0
              ? `Siguiente cruce: ${formatShortDateEs(upcomingMatchups[0].fixture.dateIso)}`
              : 'Sin cruces pendientes vinculados'}
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          <div className="text-[11px] text-slate-400">Mejor noche reciente</div>
          <div className="font-display text-base sm:text-lg font-bold text-slate-100 mt-0.5 truncate">
            {bestRecentPlayer ? bestRecentPlayer.player.name : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-amber-300 mt-0.5 truncate">
            {bestRecentPlayer?.lastGame
              ? `${bestRecentPlayer.lastGame.points}P · ${bestRecentPlayer.lastGame.rebounds}R · ${bestRecentPlayer.lastGame.assists}A (${
                  bestRecentPlayer.lastGame.isHome ? 'vs' : '@'
                }${bestRecentPlayer.lastGame.opponentAbbr})`
              : 'Añade jugadores para ver su última noche'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveMyNbaTab('rules')}
          className="p-3.5 sm:p-4 text-left hover:bg-[#182338]/60 transition-colors rounded-br-xl lg:rounded-r-xl"
          title="Abrir Reglas de Scouting Personalizadas"
        >
          <div className="text-[11px] text-slate-400">Radar de alertas</div>
          <div className="font-mono tabular-nums text-lg font-bold text-sky-300 mt-0.5">
            {hasAnyFavorites || scoutingMatches.length > 0 ? totalActiveAlerts : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {scoutingMatches.length > 0
              ? `${scoutingMatches.length} por tus reglas · bajas y rachas`
              : 'Bajas confirmadas, rachas y reglas'}
          </div>
        </button>
      </div>

      {/* Editorial Sub-Navigation: Resumen y Seguimiento | Reglas de Scouting */}
      <div className="flex items-center gap-1 border-b border-[#1E293B]">
        <button
          type="button"
          onClick={() => setActiveMyNbaTab('overview')}
          className={`px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
            activeMyNbaTab === 'overview'
              ? 'border-orange-500 text-slate-100'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Resumen y Seguimiento
        </button>
        <button
          type="button"
          onClick={() => setActiveMyNbaTab('rules')}
          className={`px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
            activeMyNbaTab === 'rules'
              ? 'border-orange-500 text-slate-100'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <BellRing className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          <span>Reglas de Scouting</span>
          <span
            className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded ${
              scoutingMatches.length > 0
                ? 'bg-orange-500/15 text-orange-300'
                : 'bg-[#182338] text-slate-400'
            }`}
          >
            {scoutingMatches.length}
          </span>
        </button>
      </div>

      {/* TAB 2 — REGLAS DE SCOUTING PERSONALIZADAS (Works even with 0 favorites) */}
      {activeMyNbaTab === 'rules' && (
        <MyNbaScoutingRulesPanel
          players={players}
          teams={teams}
          watchlistIds={watchlistIds}
          seasonLabel={seasonLabel}
          rules={scoutingRules}
          matches={scoutingMatches}
          onChangeRules={setScoutingRules}
          onToggleWatchlist={onToggleWatchlist}
          onInspectEntity={onInspectEntity}
        />
      )}

      {/* TAB 1 — RESUMEN Y SEGUIMIENTO */}
      {activeMyNbaTab === 'overview' && isPickerOpen && (
        <MyNbaFavoritePicker
          report={report}
          players={players}
          watchlistIds={watchlistIds}
          onToggleWatchlist={onToggleWatchlist}
          onClose={() => setPickerManualToggle(false)}
          showCloseButton={hasAnyFavorites}
        />
      )}

      {/* Compact Active Scouting Rules Strip in Overview when rules fire */}
      {activeMyNbaTab === 'overview' && scoutingMatches.length > 0 && (
        <section className="bg-[#131C2E] border border-orange-500/30 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-orange-400 shrink-0" />
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-100">
                Alertas de tus Reglas de Scouting
              </h3>
              <span className="font-mono tabular-nums text-xs font-semibold text-orange-300">
                ({scoutingMatches.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveMyNbaTab('rules')}
              className="text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1 transition-colors"
            >
              <span>Gestionar reglas y ver todas</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {scoutingMatches.slice(0, 4).map((m) => (
              <div
                key={`overview-match-${m.id}`}
                className="p-2.5 rounded-lg bg-[#0B1120] border border-[#1E293B] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {m.entityType === 'player' ? (
                    <PlayerAvatar
                      playerId={m.entityId}
                      name={m.entityName}
                      teamAbbr={m.teamAbbr}
                      size="xs"
                    />
                  ) : (
                    <TeamLogo abbr={m.teamAbbr} size="xs" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onInspectEntity(m.entityType, m.entityId)}
                        className="text-xs font-semibold text-slate-100 hover:text-orange-400 transition-colors truncate"
                      >
                        {m.entityName}
                      </button>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {m.teamAbbr}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-orange-300 truncate">
                      {m.headline}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] text-slate-500 shrink-0 max-w-[110px] truncate hidden sm:inline">
                  {m.ruleName}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Content Blocks (Rendered as soon as at least 1 team or player is followed) */}
      {activeMyNbaTab === 'overview' && hasAnyFavorites && (
        <div className="space-y-8">
          {/* BLOCK 1 — PULSO DIARIO: ÚLTIMO PARTIDO Y PRÓXIMO CRUCE */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-slate-100">
                Pulso Diario de tu Lista
              </h3>
              <span className="text-xs text-slate-500">
                Lo más reciente en pista y los próximos cruces
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
              {/* Left Column: Latest Completed Results & Top Player Boxscores */}
              <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col">
                <div className="flex items-center justify-between pb-3 border-b border-[#1E293B]">
                  <h4 className="font-display text-sm font-bold text-slate-100">
                    Último partido de tus favoritos
                  </h4>
                  <span className="text-[11px] text-slate-500">Resultados y hojas</span>
                </div>

                <div className="divide-y divide-[#1E293B]/80 flex-1">
                  {favoriteTeams
                    .filter((ft) => Boolean(ft.lastGame))
                    .slice(0, 4)
                    .map(({ row, lastGame }) => {
                      if (!lastGame) return null;
                      const won = lastGame.result === 'W';
                      return (
                        <div
                          key={`last-team-${row.abbr}`}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TeamLogo abbr={row.abbr} size="xs" />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onInspectEntity('team', row.teamId)}
                                {...getTeamHoverProps(row.teamId)}
                                className="font-semibold text-slate-100 hover:text-orange-300 transition-colors truncate block text-left"
                              >
                                {row.abbr}{' '}
                                <span className="text-slate-400 font-normal">
                                  {lastGame.isHome ? 'vs' : '@'} {lastGame.opponentAbbr}
                                </span>
                              </button>
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                {formatShortDateEs(lastGame.date)} · Dif.{' '}
                                {lastGame.differential > 0 ? '+' : ''}
                                {lastGame.differential}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <span
                              className={`font-mono tabular-nums font-bold ${
                                won ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {won ? 'G' : 'P'} {lastGame.pointsFor}-{lastGame.pointsAgainst}
                            </span>
                            {lastGame.date && (
                              <button
                                type="button"
                                onClick={() => onOpenGamedayDate(lastGame.date.slice(0, 10))}
                                title="Ver jornada completa"
                                className="text-[11px] text-slate-400 hover:text-orange-300 transition-colors inline-flex items-center gap-0.5"
                              >
                                <span>Jornada</span>
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                  {favoritePlayers
                    .filter((fp) => Boolean(fp.lastGame))
                    .slice(0, 4)
                    .map((fp) => {
                      const lg = fp.lastGame!;
                      const won = lg.result === 'W';
                      return (
                        <div
                          key={`last-player-${fp.player.id}`}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar
                              playerId={fp.player.id}
                              name={fp.player.name}
                              teamAbbr={fp.player.teamAbbr}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onInspectEntity('player', fp.player.id)}
                                {...getPlayerHoverProps(fp.player.id)}
                                className="font-semibold text-slate-100 hover:text-orange-300 transition-colors truncate block text-left"
                              >
                                {fp.player.name}
                              </button>
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                {formatShortDateEs(lg.date)} ·{' '}
                                {lg.isHome ? 'vs' : '@'} {lg.opponentAbbr} ·{' '}
                                <span className={won ? 'text-emerald-400' : 'text-rose-400'}>
                                  {won ? 'G' : 'P'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-slate-100 font-bold">
                              {lg.points}P · {lg.rebounds}R · {lg.assists}A
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {lg.minutes} MIN · {lg.fgm}/{lg.fga} TC
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Right Column: Next Scheduled Matchups with Analytical Win Probability Bar */}
              <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-4 sm:p-5 flex flex-col">
                <div className="flex items-center justify-between pb-3 border-b border-[#1E293B]">
                  <h4 className="font-display text-sm font-bold text-slate-100">
                    Próximos cruces de tus favoritos
                  </h4>
                  <span className="text-[11px] text-slate-500">Hora España · Prob. analítica</span>
                </div>

                {upcomingMatchups.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-500">
                    No hay próximos partidos programados para los favoritos actuales.
                  </div>
                ) : (
                  <div className="divide-y divide-[#1E293B]/80 flex-1">
                    {upcomingMatchups.map(({ gameId, fixture, reasons }) => {
                      const awayColors = getTeamBrandColors(fixture.awayAbbr);
                      const homeColors = getTeamBrandColors(fixture.homeAbbr);
                      const hasOdds =
                        typeof fixture.awayWinProb === 'number' &&
                        typeof fixture.homeWinProb === 'number';
                      const awayPct = hasOdds ? fixture.awayWinProb! : 50;
                      const homePct = hasOdds ? fixture.homeWinProb! : 50;

                      return (
                        <div key={gameId} className="py-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <TeamLogo abbr={fixture.awayAbbr} size="xs" />
                              <span className="font-mono font-bold text-slate-100">
                                {fixture.awayAbbr}
                              </span>
                              <span className="text-slate-500">@</span>
                              <TeamLogo abbr={fixture.homeAbbr} size="xs" />
                              <span className="font-mono font-bold text-slate-100">
                                {fixture.homeAbbr}
                              </span>
                              <span className="text-[11px] text-amber-300/90 truncate hidden sm:inline">
                                · {reasons.slice(0, 3).join(', ')}
                              </span>
                            </div>
                            <div className="font-mono tabular-nums text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                              {formatShortDateEs(fixture.dateIso)} · {fixture.tipoffEs}
                            </div>
                          </div>

                          {hasOdds ? (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                                <span>
                                  {fixture.awayAbbr} {awayPct}%
                                  {fixture.awayOutCount > 0
                                    ? ` · ${fixture.awayOutCount} baja${fixture.awayOutCount > 1 ? 's' : ''}`
                                    : ''}
                                </span>
                                <span>
                                  {fixture.homeOutCount > 0
                                    ? `${fixture.homeOutCount} baja${fixture.homeOutCount > 1 ? 's' : ''} · `
                                    : ''}
                                  {homePct}% {fixture.homeAbbr}
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full overflow-hidden bg-[#080E1B] flex">
                                <div
                                  style={{
                                    width: `${awayPct}%`,
                                    backgroundColor: awayColors.primary,
                                  }}
                                />
                                <div
                                  style={{
                                    width: `${homePct}%`,
                                    backgroundColor: homeColors.primary,
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500">
                              Próxima fecha en calendario oficial · Seguimiento:{' '}
                              {reasons.slice(0, 3).join(', ')}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* BLOCK 2 — MIS EQUIPOS FAVORITOS */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-slate-100">
                Mis Equipos ({favoriteTeams.length})
              </h3>
              <button
                type="button"
                onClick={() => setPickerManualToggle(true)}
                className="text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors"
              >
                + Añadir o editar equipos
              </button>
            </div>

            {favoriteTeams.length === 0 ? (
              <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-400">
                  Aún no sigues ninguna franquicia. Selecciona tus equipos para seguir clasificación, forma de últimos 5 partidos y bajas médicas.
                </p>
                <button
                  type="button"
                  onClick={() => setPickerManualToggle(true)}
                  className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Elegir franquicias
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {favoriteTeams.map(({ row: t, last5, teamInj, fixture }) => {
                  const brand = getTeamBrandColors(t.abbr, t.teamId);
                  const zoneLabel =
                    t.zone === 'playoffs'
                      ? 'Playoffs directos'
                      : t.zone === 'playin'
                      ? 'Zona Play-In'
                      : 'Fuera de Play-In';
                  const zoneTone =
                    t.zone === 'playoffs'
                      ? 'text-emerald-300'
                      : t.zone === 'playin'
                      ? 'text-amber-300'
                      : 'text-slate-400';

                  const topInjuries = (teamInj?.injuries || []).slice(0, 3);

                  return (
                    <article
                      key={t.abbr}
                      className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden flex flex-col"
                    >
                      {/* Subtle 2px official team color accent hairline */}
                      <div
                        className="h-[2px] w-full"
                        style={{
                          background: `linear-gradient(90deg, ${brand.primary}, ${brand.secondary})`,
                        }}
                      />

                      <div className="p-4 space-y-3.5 flex-1 flex flex-col">
                        {/* Team Header */}
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onInspectEntity('team', t.teamId)}
                            {...getTeamHoverProps(t.teamId)}
                            className="flex items-center gap-3 text-left group min-w-0"
                          >
                            <TeamLogo abbr={t.abbr} size="md" />
                            <div className="min-w-0">
                              <div className="font-display font-bold text-base text-slate-100 group-hover:text-orange-300 transition-colors truncate">
                                {t.name}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                                #{t.confRank} {t.conference} · {t.division} ·{' '}
                                <span className={`font-sans font-semibold ${zoneTone}`}>
                                  {zoneLabel}
                                </span>
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleWatchlist(`team:${t.teamId}`)}
                            aria-label={`Quitar ${t.name} de Mi NBA`}
                            title="Quitar de Mi NBA"
                            className="p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-[#0B1120] transition-colors shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Record + Last 5 Visual Strip */}
                        <div className="flex items-center justify-between gap-3 py-2.5 border-y border-[#1E293B]">
                          <div>
                            <div className="font-mono tabular-nums text-xl font-bold text-slate-100 leading-none">
                              {t.wins}-{t.losses}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-1">
                              {(t.winPct * 100).toFixed(1)}% · GB {t.gbLabel} · Racha{' '}
                              <span
                                className={
                                  t.streakSigned > 0
                                    ? 'text-emerald-300 font-semibold'
                                    : t.streakSigned < 0
                                    ? 'text-rose-300 font-semibold'
                                    : 'text-slate-300'
                                }
                              >
                                {t.streakCode}
                              </span>
                            </div>
                          </div>

                          <div className="text-right space-y-1">
                            <div className="text-[10px] text-slate-500">Últimos 5</div>
                            <div className="flex items-center gap-1 justify-end font-mono text-[10px] font-bold">
                              {[...last5].reverse().map((g, idx) => {
                                const won = g.result === 'W';
                                return (
                                  <span
                                    key={`${g.eventId || idx}`}
                                    title={`${formatShortDateEs(g.date)} ${
                                      g.isHome ? 'vs' : '@'
                                    } ${g.opponentAbbr} (${g.pointsFor}-${g.pointsAgainst})`}
                                    className={`w-5 h-5 rounded inline-flex items-center justify-center ${
                                      won
                                        ? 'bg-emerald-500/20 text-emerald-300'
                                        : 'bg-rose-500/20 text-rose-300'
                                    }`}
                                  >
                                    {won ? 'G' : 'P'}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Clean Tabular Splits Row (No nested cards) */}
                        <div className="grid grid-cols-4 gap-2 text-center font-mono tabular-nums">
                          <div>
                            <div className="text-[10px] text-slate-500">L10</div>
                            <div className="text-xs font-bold text-slate-100 mt-0.5">
                              {t.l10.label}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">Casa</div>
                            <div className="text-xs font-bold text-slate-200 mt-0.5">
                              {t.home.label}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">vs &gt;.500</div>
                            <div className="text-xs font-bold text-slate-200 mt-0.5">
                              {t.vsOver500.label}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">NetRtg</div>
                            <div
                              className={`text-xs font-bold mt-0.5 ${
                                t.netRtg >= 0 ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {t.netRtg > 0 ? '+' : ''}
                              {t.netRtg.toFixed(1)}
                            </div>
                          </div>
                        </div>

                        {experienceMode === 'advanced' && (
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                            <span>OffRtg {t.offRtg.toFixed(1)}</span>
                            <span>DefRtg {t.defRtg.toFixed(1)}</span>
                            <span>Fuera {t.road.label}</span>
                          </div>
                        )}

                        {/* Injuries & Next Fixture */}
                        <div className="pt-2.5 border-t border-[#1E293B] space-y-1.5 text-[11px] mt-auto">
                          {fixture ? (
                            <div className="flex items-center justify-between gap-2 text-slate-300">
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <CalendarDays className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                <span className="truncate">
                                  Próximo:{' '}
                                  <strong className="text-slate-100">
                                    {fixture.isHome ? 'vs' : '@'} {fixture.opponentAbbr}
                                  </strong>{' '}
                                  ({formatShortDateEs(fixture.dateIso)})
                                </span>
                              </span>
                              <span className="font-mono tabular-nums text-slate-400 shrink-0">
                                {fixture.tipoffEs}
                                {typeof fixture.winProb === 'number'
                                  ? ` · ${fixture.winProb}%`
                                  : ''}
                              </span>
                            </div>
                          ) : (
                            <div className="text-slate-500">Sin próximo partido en agenda</div>
                          )}

                          {topInjuries.length > 0 ? (
                            <div className="flex items-start gap-1.5 text-rose-300">
                              <HeartPulse className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span className="line-clamp-2 leading-snug">
                                <strong className="font-semibold">
                                  {teamInj?.outOrIrCount || 0} Out
                                  {teamInj && teamInj.totalInjured > teamInj.outOrIrCount
                                    ? ` · ${teamInj.totalInjured - teamInj.outOrIrCount} duda`
                                    : ''}
                                  :
                                </strong>{' '}
                                <span className="text-slate-300">
                                  {topInjuries
                                    .map((inj) => `${inj.name} (${inj.shortTag})`)
                                    .join(', ')}
                                </span>
                              </span>
                            </div>
                          ) : (
                            <div className="text-emerald-400/80">
                              Plantilla sin bajas activas en el parte médico
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* BLOCK 3 — MIS JUGADORES FAVORITOS (TARJETAS CON GRÁFICA L5 Y ALERTAS) */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-slate-100">
                Mis Jugadores ({favoritePlayers.length})
              </h3>
              <button
                type="button"
                onClick={() => setPickerManualToggle(true)}
                className="text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors"
              >
                + Añadir o editar jugadores
              </button>
            </div>

            {favoritePlayers.length === 0 ? (
              <div className="bg-[#131C2E] border border-[#1E293B] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-400">
                  Aún no sigues ningún jugador. Añade a tus estrellas para ver sus gráficas de tendencia L5, último partido y alertas de rachas o lesiones.
                </p>
                <button
                  type="button"
                  onClick={() => setPickerManualToggle(true)}
                  className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Elegir jugadores
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {favoritePlayers.map((fp) => {
                  const brand = getTeamBrandColors(fp.player.teamAbbr);
                  return (
                    <article
                      key={fp.player.id}
                      className="bg-[#131C2E] border border-[#1E293B] rounded-xl overflow-hidden flex flex-col"
                    >
                      <div
                        className="h-[2px] w-full"
                        style={{ backgroundColor: brand.primary }}
                      />

                      <div className="p-4 space-y-3.5 flex-1 flex flex-col">
                        {/* Player Header */}
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onInspectEntity('player', fp.player.id)}
                            {...getPlayerHoverProps(fp.player.id)}
                            className="flex items-center gap-3 text-left group min-w-0"
                          >
                            <PlayerAvatar
                              playerId={fp.player.id}
                              name={fp.player.name}
                              teamAbbr={fp.player.teamAbbr}
                              size="md"
                            />
                            <div className="min-w-0">
                              <div className="font-display font-bold text-base text-slate-100 group-hover:text-orange-300 transition-colors truncate">
                                {fp.player.name}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono tabular-nums">
                                <TeamLogo abbr={fp.player.teamAbbr} size="xs" />
                                <span>{fp.player.teamAbbr}</span>
                                <span aria-hidden="true">·</span>
                                <span>{fp.player.position || 'NBA'}</span>
                                <span aria-hidden="true">·</span>
                                <span>{fp.gp} PJ</span>
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onToggleWatchlist(`player:${fp.player.id}`)
                            }
                            aria-label={`Quitar ${fp.player.name} de Mi NBA`}
                            title="Quitar de Mi NBA"
                            className="p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-[#0B1120] transition-colors shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Core Tabular Averages */}
                        <div
                          className={`grid ${
                            experienceMode === 'advanced'
                              ? 'grid-cols-6'
                              : 'grid-cols-4'
                          } gap-1.5 text-center font-mono tabular-nums py-2.5 border-y border-[#1E293B]`}
                        >
                          <div>
                            <div className="text-[10px] text-slate-500">PTS</div>
                            <div className="text-sm font-bold text-amber-300 mt-0.5">
                              {fp.ppg.toFixed(1)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">REB</div>
                            <div className="text-sm font-bold text-slate-100 mt-0.5">
                              {fp.rpg.toFixed(1)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">AST</div>
                            <div className="text-sm font-bold text-slate-100 mt-0.5">
                              {fp.apg.toFixed(1)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">TS%</div>
                            <div className="text-sm font-bold text-slate-200 mt-0.5">
                              {fp.tsPct.toFixed(1)}%
                            </div>
                          </div>
                          {experienceMode === 'advanced' && (
                            <>
                              <div>
                                <div className="text-[10px] text-slate-500">MIN</div>
                                <div className="text-sm font-bold text-slate-300 mt-0.5">
                                  {fp.mpg.toFixed(1)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-500">GmSc</div>
                                <div className="text-sm font-bold text-sky-300 mt-0.5">
                                  {fp.gmscPg.toFixed(1)}
                                </div>
                              </div>
                            </>
                          )}
                        </div>

                        {/* Inline SVG L5 Trend Sparkline */}
                        <MyNbaL5Sparkline
                          gamesNewestFirst={fp.gamesNewestFirst}
                          seasonPpg={fp.ppg}
                          accentHex={brand.primary}
                        />

                        {/* Last Game + Unified Alerts */}
                        <div className="pt-2.5 border-t border-[#1E293B] space-y-1.5 text-[11px] mt-auto">
                          {fp.lastGame && (
                            <div className="flex items-center justify-between gap-2 text-slate-300">
                              <span className="text-slate-400 truncate">
                                Últ. ({formatShortDateEs(fp.lastGame.date)}{' '}
                                {fp.lastGame.isHome ? 'vs' : '@'}{' '}
                                {fp.lastGame.opponentAbbr}):
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-slate-100 shrink-0">
                                {fp.lastGame.points}P · {fp.lastGame.rebounds}R ·{' '}
                                {fp.lastGame.assists}A
                              </span>
                            </div>
                          )}

                          {fp.injury && (
                            <div className="flex items-start gap-1.5 text-rose-300">
                              <HeartPulse className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span className="line-clamp-2 leading-snug">
                                <strong>{fp.injury.statusLabelEs}:</strong>{' '}
                                {fp.injury.detailEs}
                              </span>
                            </div>
                          )}

                          {fp.activeStreaks.map((st) => (
                            <div
                              key={st.id}
                              className="flex items-center gap-1.5 text-amber-300"
                            >
                              <Flame className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                {st.streakLabel} ({st.count} PJ)
                              </span>
                            </div>
                          ))}

                          {fp.activeAnomalies.map((an) => (
                            <div
                              key={an.id}
                              className="flex items-center gap-1.5 text-sky-300"
                            >
                              <Activity className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                Anomalía en {an.metricLabel}
                              </span>
                            </div>
                          ))}

                          {!fp.injury &&
                            fp.activeStreaks.length === 0 &&
                            fp.activeAnomalies.length === 0 && (
                              <div className="text-slate-500">
                                Sin alertas médicas ni rachas extremas activas
                              </div>
                            )}
                        </div>

                        <div className="pt-2 flex items-center justify-between border-t border-[#1E293B]/60">
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-400/90">
                            <Star className="w-3 h-3 fill-amber-400" />
                            <span>En Mi NBA</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => onInspectEntity('player', fp.player.id)}
                            className="text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1 transition-colors"
                          >
                            <span>Abrir ficha</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

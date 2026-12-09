import { formatSigned, mean, round1 } from '../analytics';
import {
  type InspectorNbaKpiDef,
  fmtPctOrRaw,
  fmtPerOrTot,
  fmtTotOrPerFromTotals,
  getClutch,
  getDefHustle,
  getFourFactors,
  getGp,
  getPlayerActiveGames,
  getPlaytypesDef,
  getPlaytypesOff,
  getScoring,
  getTeamAvgOrTot,
  getTracking,
  getViolations,
  getZones,
  isCustomPlayerSample,
  playtypeCard,
  shotZoneCards,
  violationCard,
} from './kpiTypesAndHelpers';

export const BASIC_AND_ADVANCED_KPIS_CATALOG: InspectorNbaKpiDef[] = [
  // =========================================================================
  // 1. BÁSICAS & CAJA
  // =========================================================================
  {
    key: 'basic_gp',
    layer: 'basic',
    label: 'Partidos Jugados (PJ)',
    shortLabel: 'PJ',
    helpKey: 'gp',
    scope: 'both',
    getDisplay: (ctx) => ({ text: `${getGp(ctx)}` }),
  },
  {
    key: 'basic_winPct',
    layer: 'basic',
    label: '% Victorias (Win%)',
    shortLabel: 'Win%',
    helpKey: 'winPct',
    scope: 'team',
    keywords: 'victorias record balance porcentaje',
    getDisplay: (ctx) => {
      const t = ctx.team;
      if (!t) return { text: '—' };
      const total = t.wins + t.losses;
      const pct = total > 0 ? (t.wins / total) * 100 : (t.winPct || 0) * 100;
      return {
        text: `${pct.toFixed(1)}%`,
        subtext: `${t.wins}-${t.losses}`,
        tone: pct >= 55 ? 'positive' : pct < 45 ? 'negative' : 'neutral',
      };
    },
  },
  {
    key: 'basic_min',
    layer: 'basic',
    label: 'Minutos',
    shortLabel: 'MIN',
    helpKey: 'minBase',
    scope: 'player',
    getDisplay: (ctx) => {
      if (ctx.sampleGames && ctx.sampleGames.length > 0) {
        return { text: fmtPerOrTot(mean(ctx.sampleGames.map((g) => g.minutes)), ctx, 1, 0) };
      }
      const m = getViolations(ctx)?.min ?? ctx.player?.minutesAvg;
      return { text: fmtPerOrTot(m, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_pts',
    layer: 'basic',
    label: 'Puntos',
    shortLabel: 'PTS',
    helpKey: 'ptsBase',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? ctx.sampleGames && ctx.sampleGames.length > 0
            ? mean(ctx.sampleGames.map((g) => g.points))
            : ctx.player?.ptsAvg
          : ctx.team?.avgPointsFor;
      return { text: fmtPerOrTot(v, ctx, 1, 0), tone: 'accent' };
    },
  },
  {
    key: 'basic_opp_pts',
    layer: 'basic',
    label: 'Puntos Contra (Rival)',
    shortLabel: 'PTS Contra',
    helpKey: 'avgPointsAgainst',
    scope: 'team',
    getDisplay: (ctx) => ({
      text: fmtPerOrTot(ctx.team?.avgPointsAgainst, ctx, 1, 0),
    }),
  },
  {
    key: 'basic_diff',
    layer: 'basic',
    label: 'Diferencial de Puntos',
    shortLabel: 'DIF',
    helpKey: 'differential',
    scope: 'team',
    getDisplay: (ctx) => {
      const d = ctx.team?.differential ?? 0;
      return {
        text: fmtPerOrTot(d, ctx, 1, 0, '', true),
        tone: d >= 0 ? 'positive' : 'negative',
      };
    },
  },
  {
    key: 'basic_reb',
    layer: 'basic',
    label: 'Rebotes Totales (REB)',
    shortLabel: 'REB',
    helpKey: 'rebBase',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? ctx.sampleGames && ctx.sampleGames.length > 0
            ? mean(ctx.sampleGames.map((g) => g.rebounds))
            : ctx.player?.rebAvg
          : getTeamAvgOrTot(ctx, (g) => (g.oreb || 0) + (g.dreb || 0));
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_oreb',
    layer: 'basic',
    label: 'Rebotes Ofensivos (OREB)',
    shortLabel: 'OREB',
    helpKey: 'orebBase',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? mean(getPlayerActiveGames(ctx).map((g) => g.oreb))
          : getTeamAvgOrTot(ctx, (g) => g.oreb || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_dreb',
    layer: 'basic',
    label: 'Rebotes Defensivos (DREB)',
    shortLabel: 'DREB',
    helpKey: 'drebBase',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? mean(getPlayerActiveGames(ctx).map((g) => g.dreb))
          : getTeamAvgOrTot(ctx, (g) => g.dreb || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_ast',
    layer: 'basic',
    label: 'Asistencias (AST)',
    shortLabel: 'AST',
    helpKey: 'astBase',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? ctx.sampleGames && ctx.sampleGames.length > 0
            ? mean(ctx.sampleGames.map((g) => g.assists))
            : ctx.player?.astAvg
          : getTeamAvgOrTot(ctx, (g) => g.ast || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_stl',
    layer: 'basic',
    label: 'Robos (STL)',
    shortLabel: 'ROB',
    helpKey: 'steals',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? ctx.sampleGames && ctx.sampleGames.length > 0
            ? mean(ctx.sampleGames.map((g) => g.steals))
            : ctx.player?.stlAvg
          : getDefHustle(ctx)?.stl ?? getTeamAvgOrTot(ctx, (g) => g.stl || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_blk',
    layer: 'basic',
    label: 'Tapones (BLK)',
    shortLabel: 'TAP',
    helpKey: 'blocks',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? ctx.sampleGames && ctx.sampleGames.length > 0
            ? mean(ctx.sampleGames.map((g) => g.blocks))
            : ctx.player?.blkAvg
          : getDefHustle(ctx)?.blk ?? getTeamAvgOrTot(ctx, (g) => g.blk || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_stocks',
    layer: 'basic',
    label: 'Robos + Tapones (STK)',
    shortLabel: 'STK',
    helpKey: 'stocksBase',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? ctx.sampleGames && ctx.sampleGames.length > 0
            ? mean(ctx.sampleGames.map((g) => g.stocks))
            : (ctx.player?.stlAvg || 0) + (ctx.player?.blkAvg || 0)
          : (getDefHustle(ctx)?.stl ?? getTeamAvgOrTot(ctx, (g) => g.stl || 0) ?? 0) +
            (getDefHustle(ctx)?.blk ?? getTeamAvgOrTot(ctx, (g) => g.blk || 0) ?? 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_fgPct',
    layer: 'basic',
    label: '% Tiros de Campo (FG%)',
    shortLabel: 'FG%',
    helpKey: 'fgPct',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? ctx.sampleGames && ctx.sampleGames.length > 0
            ? (() => {
                const fgm = ctx.sampleGames.reduce((s, g) => s + g.fgm, 0);
                const fga = ctx.sampleGames.reduce((s, g) => s + g.fga, 0);
                return fga > 0 ? round1((fgm / fga) * 100) : 0;
              })()
            : ctx.player?.fgPct
          : (() => {
              const g = ctx.team?.games || [];
              const fgm = g.reduce((s, x) => s + (x.fgm || 0), 0);
              const fga = g.reduce((s, x) => s + (x.fga || 0), 0);
              return fga > 0 ? round1((fgm / fga) * 100) : 0;
            })();
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'basic_fg3m',
    layer: 'basic',
    label: 'Triples Anotados (3PM)',
    shortLabel: '3PM',
    helpKey: 'fg3m',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? mean(getPlayerActiveGames(ctx).map((g) => g.fg3m))
          : getTeamAvgOrTot(ctx, (g) => g.fg3m || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_fg3a',
    layer: 'basic',
    label: 'Triples Intentados (3PA)',
    shortLabel: '3PA',
    helpKey: 'fg3a',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? mean(getPlayerActiveGames(ctx).map((g) => g.fg3a))
          : getTeamAvgOrTot(ctx, (g) => g.fg3a || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_fg3Pct',
    layer: 'basic',
    label: '% Triples (3P%)',
    shortLabel: '3P%',
    helpKey: 'fg3Pct',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? ctx.sampleGames && ctx.sampleGames.length > 0
            ? (() => {
                const fg3m = ctx.sampleGames.reduce((s, g) => s + g.fg3m, 0);
                const fg3a = ctx.sampleGames.reduce((s, g) => s + g.fg3a, 0);
                return fg3a > 0 ? round1((fg3m / fg3a) * 100) : 0;
              })()
            : ctx.player?.fg3Pct
          : ctx.team?.fg3Pct;
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'basic_ftPct',
    layer: 'basic',
    label: '% Tiros Libres (FT%)',
    shortLabel: 'FT%',
    helpKey: 'ftPct',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? ctx.sampleGames && ctx.sampleGames.length > 0
            ? (() => {
                const ftm = ctx.sampleGames.reduce((s, g) => s + g.ftm, 0);
                const fta = ctx.sampleGames.reduce((s, g) => s + g.fta, 0);
                return fta > 0 ? round1((ftm / fta) * 100) : 0;
              })()
            : ctx.player?.ftPct
          : ctx.team?.ftPct;
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'basic_plusMinus',
    layer: 'basic',
    label: 'Más / Menos (+/-)',
    shortLabel: '+/-',
    helpKey: 'plusMinusBase',
    scope: 'player',
    getDisplay: (ctx) => {
      const v = mean(getPlayerActiveGames(ctx).map((g) => g.plusMinus));
      return {
        text: fmtPerOrTot(v, ctx, 1, 0, '', true),
        tone: v >= 0 ? 'positive' : 'negative',
      };
    },
  },
  {
    key: 'basic_pra',
    layer: 'basic',
    label: 'Producción PRA (PTS+REB+AST)',
    shortLabel: 'PRA',
    helpKey: 'pra',
    scope: 'player',
    getDisplay: (ctx) => {
      const v = mean(getPlayerActiveGames(ctx).map((g) => g.pra));
      return { text: fmtPerOrTot(v, ctx, 1, 0), tone: 'accent' };
    },
  },
  {
    key: 'basic_fgm',
    layer: 'basic',
    label: 'Tiros de Campo Anotados (FGM)',
    shortLabel: 'FGM',
    helpKey: 'fgmMade',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? mean(getPlayerActiveGames(ctx).map((g) => g.fgm))
          : getTeamAvgOrTot(ctx, (g) => g.fgm || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_fga',
    layer: 'basic',
    label: 'Tiros de Campo Intentados (FGA)',
    shortLabel: 'FGA',
    helpKey: 'fga',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? mean(getPlayerActiveGames(ctx).map((g) => g.fga))
          : getTeamAvgOrTot(ctx, (g) => g.fga || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_fg2m',
    layer: 'basic',
    label: 'Tiros de 2 Anotados (2PM)',
    shortLabel: '2PM',
    helpKey: 'fg2m',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? mean(getPlayerActiveGames(ctx).map((g) => Math.max(0, g.fgm - g.fg3m)))
          : getTeamAvgOrTot(ctx, (g) => Math.max(0, (g.fgm || 0) - (g.fg3m || 0)));
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_fg2a',
    layer: 'basic',
    label: 'Tiros de 2 Intentados (2PA)',
    shortLabel: '2PA',
    helpKey: 'fg2a',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? mean(getPlayerActiveGames(ctx).map((g) => Math.max(0, g.fga - g.fg3a)))
          : getTeamAvgOrTot(ctx, (g) => Math.max(0, (g.fga || 0) - (g.fg3a || 0)));
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_fg2Pct',
    layer: 'basic',
    label: '% Tiros de 2 (2P%)',
    shortLabel: '2P%',
    helpKey: 'fg2Pct',
    scope: 'both',
    getDisplay: (ctx) => {
      const gs =
        ctx.entityType === 'player'
          ? getPlayerActiveGames(ctx)
          : ctx.team?.games || [];
      const m2 = gs.reduce((s, g) => s + Math.max(0, (g.fgm || 0) - (g.fg3m || 0)), 0);
      const a2 = gs.reduce((s, g) => s + Math.max(0, (g.fga || 0) - (g.fg3a || 0)), 0);
      const v = a2 > 0 ? round1((m2 / a2) * 100) : 0;
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'basic_ftm',
    layer: 'basic',
    label: 'Tiros Libres Anotados (FTM)',
    shortLabel: 'FTM',
    helpKey: 'ftmMade',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? mean(getPlayerActiveGames(ctx).map((g) => g.ftm))
          : getTeamAvgOrTot(ctx, (g) => g.ftm || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'basic_fta',
    layer: 'basic',
    label: 'Tiros Libres Intentados (FTA)',
    shortLabel: 'FTA',
    helpKey: 'fta',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        ctx.entityType === 'player'
          ? mean(getPlayerActiveGames(ctx).map((g) => g.fta))
          : getTeamAvgOrTot(ctx, (g) => g.fta || 0);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },

  // =========================================================================
  // 2. AVANZADAS, 4 FACTORES & ON/OFF
  // =========================================================================
  {
    key: 'adv_offRtg',
    layer: 'advanced',
    label: 'Offensive Rating (OffRtg)',
    shortLabel: 'OffRtg',
    helpKey: 'offRtg',
    scope: 'both',
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const ff = getFourFactors(ctx);
      const v =
        ff?.offRtg ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.offRtg
          : ctx.team?.offRtg);
      return { text: fmtPctOrRaw(v, 1) };
    },
  },
  {
    key: 'adv_defRtg',
    layer: 'advanced',
    label: 'Defensive Rating (DefRtg)',
    shortLabel: 'DefRtg',
    helpKey: 'defRtg',
    scope: 'both',
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const ff = getFourFactors(ctx);
      const v =
        ff?.defRtg ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.defRtg
          : ctx.team?.defRtg);
      return { text: fmtPctOrRaw(v, 1) };
    },
  },
  {
    key: 'adv_netRtg',
    layer: 'advanced',
    label: 'Net Rating (NetRtg)',
    shortLabel: 'NetRtg',
    helpKey: 'netRtg',
    scope: 'both',
    isDefaultPlayer: true,
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const ff = getFourFactors(ctx);
      const v =
        ff?.netRtg ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.netRtg
          : ctx.team?.netRtg);
      return {
        text: fmtPctOrRaw(v, 1, '', true),
        tone: (v ?? 0) >= 0 ? 'positive' : 'negative',
      };
    },
  },
  {
    key: 'adv_pace',
    layer: 'advanced',
    label: 'Ritmo (Pace)',
    shortLabel: 'Pace',
    helpKey: 'paceSimple',
    scope: 'both',
    getDisplay: (ctx) => {
      const ff = getFourFactors(ctx);
      const v =
        ff?.pace ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.pace
          : ctx.team?.pace);
      return { text: fmtPctOrRaw(v, 1) };
    },
  },
  {
    key: 'adv_efgPct',
    layer: 'advanced',
    label: 'Tiro Efectivo (eFG%)',
    shortLabel: 'eFG%',
    helpKey: 'efgPct',
    scope: 'both',
    getDisplay: (ctx) => {
      if (isCustomPlayerSample(ctx)) {
        const gs = ctx.sampleGames!;
        const fgm = gs.reduce((s, g) => s + g.fgm, 0);
        const fg3m = gs.reduce((s, g) => s + g.fg3m, 0);
        const fga = gs.reduce((s, g) => s + g.fga, 0);
        return { text: fga > 0 ? `${(((fgm + 0.5 * fg3m) / fga) * 100).toFixed(1)}%` : '—' };
      }
      const ff = getFourFactors(ctx);
      const v =
        ff?.efgPct ??
        (ctx.entityType === 'player' ? ctx.player?.efgPct : ctx.team?.efgPct);
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'adv_tsPct',
    layer: 'advanced',
    label: 'Acierto Real (TS%)',
    shortLabel: 'TS%',
    helpKey: 'tsPct',
    scope: 'both',
    getDisplay: (ctx) => {
      if (isCustomPlayerSample(ctx)) {
        const gs = ctx.sampleGames!;
        const pts = gs.reduce((s, g) => s + g.points, 0);
        const fga = gs.reduce((s, g) => s + g.fga, 0);
        const fta = gs.reduce((s, g) => s + g.fta, 0);
        const den = 2 * (fga + 0.44 * fta);
        return { text: den > 0 ? `${((pts / den) * 100).toFixed(1)}%` : '—' };
      }
      const ff = getFourFactors(ctx);
      const v =
        ff?.tsPct ??
        (ctx.entityType === 'player' ? ctx.player?.tsPct : ctx.team?.tsPct);
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'adv_usgPct',
    layer: 'advanced',
    label: 'Uso Ofensivo (USG%)',
    shortLabel: 'USG%',
    helpKey: 'usgPct',
    scope: 'player',
    getDisplay: (ctx) => {
      if (isCustomPlayerSample(ctx)) {
        const gs = ctx.sampleGames!;
        const m = gs.reduce((s, g) => s + g.minutes, 0);
        const u =
          m > 0
            ? gs.reduce((s, g) => s + g.usgEst * g.minutes, 0) / m
            : mean(gs.map((g) => g.usgEst));
        return { text: fmtPctOrRaw(u, 1, '%') };
      }
      const v = getFourFactors(ctx)?.usgPct ?? ctx.player?.usgAvg;
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'adv_pie',
    layer: 'advanced',
    label: 'Impacto Global NBA.com (PIE%)',
    shortLabel: 'PIE%',
    helpKey: 'pie',
    scope: 'both',
    isDefaultPlayer: true,
    getDisplay: (ctx) => {
      const ff = getFourFactors(ctx);
      const v =
        ff?.pie ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.pie
          : ctx.team?.advanced?.pie);
      return { text: fmtPctOrRaw(v, 1, '%'), tone: 'accent' };
    },
  },
  {
    key: 'adv_astPct',
    layer: 'advanced',
    label: '% Asistencias (AST%)',
    shortLabel: 'AST%',
    helpKey: 'astPct',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getFourFactors(ctx)?.astPct ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.astPct
          : ctx.team?.advanced?.astPct);
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'adv_astRatio',
    layer: 'advanced',
    label: 'Ratio Asistencias (AST Ratio)',
    shortLabel: 'AST Ratio',
    helpKey: 'astRatio',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getFourFactors(ctx)?.astRatio ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.astRatio
          : ctx.team?.advanced?.astRatio);
      return { text: fmtPctOrRaw(v, 1) };
    },
  },
  {
    key: 'adv_astTo',
    layer: 'advanced',
    label: 'Ratio Asist./Pérdidas (AST/TO)',
    shortLabel: 'AST/TO',
    helpKey: 'astTo',
    scope: 'both',
    getDisplay: (ctx) => {
      if (isCustomPlayerSample(ctx)) {
        const gs = ctx.sampleGames!;
        const ast = gs.reduce((s, g) => s + g.assists, 0);
        const tov = gs.reduce((s, g) => s + g.turnovers, 0);
        const ratio = tov > 0 ? ast / tov : ast;
        return { text: fmtPctOrRaw(ratio, 2) };
      }
      const v =
        getFourFactors(ctx)?.astTo ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.astTo
          : ctx.team?.advanced?.astTo);
      return { text: fmtPctOrRaw(v, 2) };
    },
  },
  {
    key: 'adv_orebPct',
    layer: 'advanced',
    label: '% Rebote Ofensivo (OREB%)',
    shortLabel: 'OREB%',
    helpKey: 'orebPct',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getFourFactors(ctx)?.orebPct ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.orebPct
          : ctx.team?.orebPct);
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'adv_drebPct',
    layer: 'advanced',
    label: '% Rebote Defensivo (DREB%)',
    shortLabel: 'DREB%',
    helpKey: 'drebPct',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getFourFactors(ctx)?.drebPct ??
        getDefHustle(ctx)?.drebPct ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.drebPct
          : ctx.team?.advanced?.drebPct);
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'adv_rebPct',
    layer: 'advanced',
    label: '% Rebote Total (REB%)',
    shortLabel: 'REB%',
    helpKey: 'rebPct',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getFourFactors(ctx)?.rebPct ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.rebPct
          : ctx.team?.advanced?.rebPct);
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'adv_tovPct',
    layer: 'advanced',
    label: '% Pérdidas (TOV%)',
    shortLabel: 'TOV%',
    helpKey: 'tovPct',
    scope: 'both',
    getDisplay: (ctx) => {
      if (isCustomPlayerSample(ctx)) {
        const gs = ctx.sampleGames!;
        const tov = gs.reduce((s, g) => s + g.turnovers, 0);
        const fga = gs.reduce((s, g) => s + g.fga, 0);
        const fta = gs.reduce((s, g) => s + g.fta, 0);
        const den = fga + 0.44 * fta + tov;
        return { text: den > 0 ? `${((tov / den) * 100).toFixed(1)}%` : '—' };
      }
      const v =
        getFourFactors(ctx)?.tmTovPct ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.tovPct
          : ctx.team?.tovPct);
      return { text: fmtPctOrRaw(v, 1, '%') };
    },
  },
  {
    key: 'adv_ftaRate',
    layer: 'advanced',
    label: '4F: Tasa Tiros Libres (FTA Rate)',
    shortLabel: 'FTA Rate',
    helpKey: 'ftRate',
    scope: 'both',
    getDisplay: (ctx) => {
      if (isCustomPlayerSample(ctx)) {
        const gs = ctx.sampleGames!;
        const fta = gs.reduce((s, g) => s + g.fta, 0);
        const fga = gs.reduce((s, g) => s + g.fga, 0);
        return { text: fga > 0 ? `${((fta / fga) * 100).toFixed(1)}%` : '—' };
      }
      const raw = getFourFactors(ctx)?.ftaRate ?? ctx.team?.ftRate;
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return { text: '—' };
      const pct = raw > 0 && raw < 1.5 ? raw * 100 : raw;
      return { text: `${pct.toFixed(1)}%` };
    },
  },
  {
    key: 'adv_oppEfgPct',
    layer: 'advanced',
    label: '4F Rival: Opp eFG%',
    shortLabel: 'Opp eFG%',
    helpKey: 'oppFourFactors',
    scope: 'both',
    getDisplay: (ctx) => ({
      text: fmtPctOrRaw(getFourFactors(ctx)?.oppEfgPct, 1, '%'),
    }),
  },
  {
    key: 'adv_oppTovPct',
    layer: 'advanced',
    label: '4F Rival: Opp TOV%',
    shortLabel: 'Opp TOV%',
    helpKey: 'oppFourFactors',
    scope: 'both',
    getDisplay: (ctx) => ({
      text: fmtPctOrRaw(getFourFactors(ctx)?.oppTovPct, 1, '%'),
    }),
  },
  {
    key: 'adv_oppOrebPct',
    layer: 'advanced',
    label: '4F Rival: Opp OREB%',
    shortLabel: 'Opp OREB%',
    helpKey: 'oppFourFactors',
    scope: 'both',
    getDisplay: (ctx) => ({
      text: fmtPctOrRaw(getFourFactors(ctx)?.oppOrebPct, 1, '%'),
    }),
  },
  {
    key: 'adv_oppFtaRate',
    layer: 'advanced',
    label: '4F Rival: Opp FTA Rate',
    shortLabel: 'Opp FTr',
    helpKey: 'oppFourFactors',
    scope: 'both',
    getDisplay: (ctx) => {
      const raw = getFourFactors(ctx)?.oppFtaRate;
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return { text: '—' };
      const pct = raw > 0 && raw < 1.5 ? raw * 100 : raw;
      return { text: `${pct.toFixed(1)}%` };
    },
  },
  {
    key: 'adv_onOffNetDiff',
    layer: 'advanced',
    label: 'On/Off Net Swing (+/-)',
    shortLabel: 'On/Off Swing',
    helpKey: 'onOffSwing',
    scope: 'player',
    keywords: 'on off court impacto',
    isDefaultPlayer: true,
    getDisplay: (ctx) => {
      const o = ctx.playerDossier?.onOffSplit;
      if (!o) return { text: '—' };
      return {
        text: formatSigned(o.netDiff, 1),
        subtext: `ON ${formatSigned(o.netRtgOn)} / OFF ${formatSigned(o.netRtgOff)}`,
        tone: o.netDiff >= 0 ? 'positive' : 'negative',
      };
    },
  },
  {
    key: 'adv_onOffNetOn',
    layer: 'advanced',
    label: 'On-Court NetRtg (en pista)',
    shortLabel: 'NetRtg ON',
    helpKey: 'onOffSwing',
    scope: 'player',
    getDisplay: (ctx) => {
      const o = ctx.playerDossier?.onOffSplit;
      if (!o) return { text: '—' };
      return {
        text: formatSigned(o.netRtgOn, 1),
        subtext: `${o.minOn.toFixed(1)} min/PJ ON`,
        tone: o.netRtgOn >= 0 ? 'positive' : 'negative',
      };
    },
  },
  {
    key: 'adv_onOffNetOff',
    layer: 'advanced',
    label: 'Off-Court NetRtg (banquillo)',
    shortLabel: 'NetRtg OFF',
    helpKey: 'onOffSwing',
    scope: 'player',
    getDisplay: (ctx) => {
      const o = ctx.playerDossier?.onOffSplit;
      if (!o) return { text: '—' };
      return {
        text: formatSigned(o.netRtgOff, 1),
        subtext: `${o.minOff.toFixed(1)} min/PJ OFF`,
      };
    },
  },
  {
    key: 'adv_gmSc',
    layer: 'advanced',
    label: 'Valoración Game Score (GmSc)',
    shortLabel: 'GmSc',
    helpKey: 'gmSc',
    scope: 'player',
    getDisplay: (ctx) => {
      const v = mean(getPlayerActiveGames(ctx).map((g) => g.gameScore));
      return { text: fmtPctOrRaw(v, 1) };
    },
  },
  {
    key: 'adv_ptsPerShot',
    layer: 'advanced',
    label: 'Puntos por Tiro (PTS/FGA)',
    shortLabel: 'PTS/TCI',
    helpKey: 'ptsPerShot',
    scope: 'both',
    getDisplay: (ctx) => {
      if (ctx.entityType === 'player') {
        const gs = getPlayerActiveGames(ctx);
        const pts = gs.reduce((s, g) => s + g.points, 0);
        const fga = gs.reduce((s, g) => s + g.fga, 0);
        return { text: fga > 0 ? (pts / fga).toFixed(2) : '—' };
      }
      const gs = ctx.team?.games || [];
      const pts = gs.reduce((s, g) => s + g.pointsFor, 0);
      const fga = gs.reduce((s, g) => s + g.fga, 0);
      return { text: fga > 0 ? (pts / fga).toFixed(2) : '—' };
    },
  },
  {
    key: 'adv_ptsPer36',
    layer: 'advanced',
    label: 'Puntos por 36 min',
    shortLabel: 'PTS/36',
    helpKey: 'ptsPer36',
    scope: 'player',
    getDisplay: (ctx) => {
      const gs = getPlayerActiveGames(ctx);
      const pts = gs.reduce((s, g) => s + g.points, 0);
      const min = gs.reduce((s, g) => s + g.minutes, 0);
      return { text: min > 0 ? ((pts / min) * 36).toFixed(1) : '—' };
    },
  },
  {
    key: 'adv_rebPer36',
    layer: 'advanced',
    label: 'Rebotes por 36 min',
    shortLabel: 'REB/36',
    helpKey: 'rebPer36',
    scope: 'player',
    getDisplay: (ctx) => {
      const gs = getPlayerActiveGames(ctx);
      const reb = gs.reduce((s, g) => s + g.rebounds, 0);
      const min = gs.reduce((s, g) => s + g.minutes, 0);
      return { text: min > 0 ? ((reb / min) * 36).toFixed(1) : '—' };
    },
  },
  {
    key: 'adv_astPer36',
    layer: 'advanced',
    label: 'Asistencias por 36 min',
    shortLabel: 'AST/36',
    helpKey: 'astPer36',
    scope: 'player',
    getDisplay: (ctx) => {
      const gs = getPlayerActiveGames(ctx);
      const ast = gs.reduce((s, g) => s + g.assists, 0);
      const min = gs.reduce((s, g) => s + g.minutes, 0);
      return { text: min > 0 ? ((ast / min) * 36).toFixed(1) : '—' };
    },
  },
  {
    key: 'adv_praPer36',
    layer: 'advanced',
    label: 'PRA por 36 min',
    shortLabel: 'PRA/36',
    helpKey: 'praPer36',
    scope: 'player',
    getDisplay: (ctx) => {
      const gs = getPlayerActiveGames(ctx);
      const pra = gs.reduce((s, g) => s + g.pra, 0);
      const min = gs.reduce((s, g) => s + g.minutes, 0);
      return { text: min > 0 ? ((pra / min) * 36).toFixed(1) : '—' };
    },
  },
  {
    key: 'adv_stocksPer36',
    layer: 'advanced',
    label: 'Robos + Tapones por 36 min',
    shortLabel: 'STK/36',
    helpKey: 'stocksPer36',
    scope: 'player',
    getDisplay: (ctx) => {
      const gs = getPlayerActiveGames(ctx);
      const stk = gs.reduce((s, g) => s + g.stocks, 0);
      const min = gs.reduce((s, g) => s + g.minutes, 0);
      return { text: min > 0 ? ((stk / min) * 36).toFixed(1) : '—' };
    },
  },

];

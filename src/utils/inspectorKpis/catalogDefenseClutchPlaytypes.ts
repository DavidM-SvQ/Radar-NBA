import type { PlayerGameLog } from '../../types/nba';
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
  getPlayerSeasonGames,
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

export const DEFENSE_CLUTCH_PLAYTYPES_KPIS_CATALOG: InspectorNbaKpiDef[] = [
  // =========================================================================
  // 6. HUSTLE Y PINTURA
  // =========================================================================
  {
    key: 'hu_ptsPaint',
    layer: 'hustle',
    label: 'Puntos en la Pintura',
    shortLabel: 'PTS Pintura',
    helpKey: 'ptsPaint',
    scope: 'both',
    isDefaultPlayer: true,
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.ptsPaint ??
        getViolations(ctx)?.ptsPaint ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.ptsPaint
          : ctx.team?.advanced?.ptsPaint);
      return { text: fmtPerOrTot(v, ctx, 1, 0), tone: 'accent' };
    },
  },
  {
    key: 'hu_pts2ndChance',
    layer: 'hustle',
    label: 'Puntos 2ª Oportunidad',
    shortLabel: '2ª Jugada',
    helpKey: 'pts2ndChance',
    scope: 'both',
    isDefaultPlayer: true,
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.pts2ndChance ??
        getViolations(ctx)?.pts2ndChance ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.pts2ndChance
          : ctx.team?.advanced?.pts2ndChance);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'hu_ptsFb',
    layer: 'hustle',
    label: 'Puntos al Contraataque',
    shortLabel: 'Contraat.',
    helpKey: 'ptsFastBreak',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.ptsFb ??
        getViolations(ctx)?.ptsFb ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.ptsFastBreak
          : ctx.team?.advanced?.ptsFastBreak);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'hu_ptsOffTov',
    layer: 'hustle',
    label: 'Puntos tras Pérdida',
    shortLabel: 'PTS x Pérd.',
    helpKey: 'ptsOffTov',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.ptsOffTov ??
        getViolations(ctx)?.ptsOffTov ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.ptsOffTov
          : ctx.team?.advanced?.ptsOffTov);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'hu_contestedShots',
    layer: 'hustle',
    label: 'Tiros Punteados Totales',
    shortLabel: 'Punteados',
    helpKey: 'contestedShots',
    scope: 'both',
    isDefaultPlayer: true,
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const d = getDefHustle(ctx);
      const v =
        d?.contestedShots ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.contestedShots
          : ctx.team?.advanced?.contestedShots);
      const v2 = d?.contestedShots2pt ?? ctx.player?.advanced?.contestedShots2pt ?? ctx.team?.advanced?.contestedShots2pt;
      const v3 = d?.contestedShots3pt ?? ctx.player?.advanced?.contestedShots3pt ?? ctx.team?.advanced?.contestedShots3pt;
      return {
        text: fmtPerOrTot(v, ctx, 1, 0),
        subtext:
          v2 !== undefined && v3 !== undefined
            ? `${v2.toFixed(1)} 2P · ${v3.toFixed(1)} 3P`
            : undefined,
      };
    },
  },
  {
    key: 'hu_contestedShots2pt',
    layer: 'hustle',
    label: 'Tiros Punteados de 2P',
    shortLabel: 'Punt. 2P',
    helpKey: 'contestedShots',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.contestedShots2pt ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.contestedShots2pt
          : ctx.team?.advanced?.contestedShots2pt);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'hu_contestedShots3pt',
    layer: 'hustle',
    label: 'Tiros Punteados de 3P',
    shortLabel: 'Punt. 3P',
    helpKey: 'contestedShots',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.contestedShots3pt ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.contestedShots3pt
          : ctx.team?.advanced?.contestedShots3pt);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'hu_deflections',
    layer: 'hustle',
    label: 'Desvíos de Balón (Deflections)',
    shortLabel: 'Desvíos',
    helpKey: 'deflections',
    scope: 'both',
    isDefaultPlayer: true,
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.deflections ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.deflections
          : ctx.team?.advanced?.deflections);
      return { text: fmtPerOrTot(v, ctx, 1, 0), tone: 'positive' };
    },
  },
  {
    key: 'hu_chargesDrawn',
    layer: 'hustle',
    label: 'Cargas Ofensivas Provocadas',
    shortLabel: 'Cargas Prov.',
    helpKey: 'chargesDrawn',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.chargesDrawn ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.chargesDrawn
          : ctx.team?.advanced?.chargesDrawn);
      return { text: fmtPerOrTot(v, ctx, 2, 0) };
    },
  },
  {
    key: 'hu_screenAssists',
    layer: 'hustle',
    label: 'Asistencias de Pantalla (Screen AST)',
    shortLabel: 'Screen AST',
    helpKey: 'screenAssists',
    scope: 'both',
    getDisplay: (ctx) => {
      const d = getDefHustle(ctx);
      const v =
        d?.screenAssists ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.screenAssists
          : ctx.team?.advanced?.screenAssists);
      const pts =
        d?.screenAstPts ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.screenAstPts
          : ctx.team?.advanced?.screenAstPts);
      return {
        text: fmtPerOrTot(v, ctx, 1, 0),
        subtext: pts !== undefined ? `${pts.toFixed(1)} pts/PJ generados` : undefined,
      };
    },
  },
  {
    key: 'hu_screenAstPts',
    layer: 'hustle',
    label: 'Puntos tras Pantallas (Screen AST PTS)',
    shortLabel: 'Scr. AST PTS',
    helpKey: 'screenAstPts',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.screenAstPts ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.screenAstPts
          : ctx.team?.advanced?.screenAstPts);
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'hu_looseBalls',
    layer: 'hustle',
    label: 'Balones Sueltos Recuperados',
    shortLabel: 'Bal. Sueltos',
    helpKey: 'looseBalls',
    scope: 'both',
    getDisplay: (ctx) => {
      const d = getDefHustle(ctx);
      const v =
        d?.looseBalls ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.looseBalls
          : ctx.team?.advanced?.looseBalls);
      const of = d?.offLooseBalls ?? ctx.team?.advanced?.offLooseBalls;
      const df = d?.defLooseBalls ?? ctx.team?.advanced?.defLooseBalls;
      return {
        text: fmtPerOrTot(v, ctx, 1, 0),
        subtext:
          of !== undefined && df !== undefined
            ? `${of.toFixed(1)} Of · ${df.toFixed(1)} Def`
            : undefined,
      };
    },
  },
  {
    key: 'hu_offLooseBalls',
    layer: 'hustle',
    label: 'Balones Sueltos Ofensivos',
    shortLabel: 'Sueltos Of.',
    helpKey: 'looseBalls',
    scope: 'both',
    getDisplay: (ctx) => ({
      text: fmtPerOrTot(
        getDefHustle(ctx)?.offLooseBalls ?? ctx.team?.advanced?.offLooseBalls,
        ctx,
        1,
        0
      ),
    }),
  },
  {
    key: 'hu_defLooseBalls',
    layer: 'hustle',
    label: 'Balones Sueltos Defensivos',
    shortLabel: 'Sueltos Def.',
    helpKey: 'looseBalls',
    scope: 'both',
    getDisplay: (ctx) => ({
      text: fmtPerOrTot(
        getDefHustle(ctx)?.defLooseBalls ?? ctx.team?.advanced?.defLooseBalls,
        ctx,
        1,
        0
      ),
    }),
  },
  {
    key: 'hu_boxOuts',
    layer: 'hustle',
    label: 'Cierres de Rebote (Box-Outs)',
    shortLabel: 'Box-Outs',
    helpKey: 'offBoxOuts',
    scope: 'both',
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const d = getDefHustle(ctx);
      const v =
        d?.boxOuts ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.boxOuts
          : ctx.team?.advanced?.boxOuts);
      const of = d?.offBoxOuts ?? ctx.player?.advanced?.offBoxOuts ?? ctx.team?.advanced?.offBoxOuts;
      const df = d?.defBoxOuts ?? ctx.player?.advanced?.defBoxOuts ?? ctx.team?.advanced?.defBoxOuts;
      return {
        text: fmtPerOrTot(v, ctx, 1, 0),
        subtext:
          of !== undefined && df !== undefined
            ? `${of.toFixed(1)} Of · ${df.toFixed(1)} Def`
            : undefined,
      };
    },
  },
  {
    key: 'hu_offBoxOuts',
    layer: 'hustle',
    label: 'Box-Outs Ofensivos',
    shortLabel: 'Box-Out Of.',
    helpKey: 'offBoxOuts',
    scope: 'both',
    getDisplay: (ctx) => ({
      text: fmtPerOrTot(
        getDefHustle(ctx)?.offBoxOuts ??
          ctx.player?.advanced?.offBoxOuts ??
          ctx.team?.advanced?.offBoxOuts,
        ctx,
        1,
        0
      ),
    }),
  },
  {
    key: 'hu_defBoxOuts',
    layer: 'hustle',
    label: 'Box-Outs Defensivos',
    shortLabel: 'Box-Out Def.',
    helpKey: 'offBoxOuts',
    scope: 'both',
    getDisplay: (ctx) => ({
      text: fmtPerOrTot(
        getDefHustle(ctx)?.defBoxOuts ??
          ctx.player?.advanced?.defBoxOuts ??
          ctx.team?.advanced?.defBoxOuts,
        ctx,
        1,
        0
      ),
    }),
  },
  {
    key: 'hu_boxOutRebs',
    layer: 'hustle',
    label: 'Rebotes Tras Box-Out (Eq. / Jug.)',
    shortLabel: 'BoxOut Rebs',
    helpKey: 'offBoxOuts',
    scope: 'both',
    getDisplay: (ctx) => {
      const d = getDefHustle(ctx);
      if (!d) return { text: '—' };
      return {
        text: `${fmtPerOrTot(d.boxOutTeamRebs, ctx, 1, 0)} / ${fmtPerOrTot(d.boxOutPlayerRebs, ctx, 1, 0)}`,
        subtext: 'Equipo / Jugador',
      };
    },
  },

  // =========================================================================
  // 7. DEFENSA, DFG% Y STATS DEL RIVAL
  // =========================================================================
  {
    key: 'def_dFgPct',
    layer: 'defense',
    label: 'DFG% (Acierto Rival Defendido)',
    shortLabel: 'DFG%',
    helpKey: 'dFgPct',
    scope: 'both',
    isDefaultPlayer: true,
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const d = getDefHustle(ctx);
      if (!d) return { text: '—' };
      return {
        text: `${d.dFgPct.toFixed(1)}%`,
        subtext: `Esp. ${d.normalFgPct.toFixed(1)}% (${formatSigned(d.pctPlusMinus, 1, '%')})`,
        tone: d.pctPlusMinus <= -1 ? 'positive' : d.pctPlusMinus >= 1.5 ? 'negative' : 'neutral',
      };
    },
  },
  {
    key: 'def_pctPlusMinus',
    layer: 'defense',
    label: 'Diff% DFG (Impacto en Tiro Rival)',
    shortLabel: 'Diff% DFG',
    helpKey: 'dFgPct',
    scope: 'both',
    getDisplay: (ctx) => {
      const d = getDefHustle(ctx);
      if (!d) return { text: '—' };
      return {
        text: formatSigned(d.pctPlusMinus, 1, '%'),
        tone: d.pctPlusMinus <= -0.5 ? 'positive' : d.pctPlusMinus >= 1 ? 'negative' : 'neutral',
      };
    },
  },
  {
    key: 'def_dFgm',
    layer: 'defense',
    label: 'Tiros Defendidos Encajados (DFGM)',
    shortLabel: 'DFGM',
    helpKey: 'dFgPct',
    scope: 'both',
    getDisplay: (ctx) => ({ text: fmtPerOrTot(getDefHustle(ctx)?.dFgm, ctx, 1, 0) }),
  },
  {
    key: 'def_dFga',
    layer: 'defense',
    label: 'Tiros Defendidos (DFGA)',
    shortLabel: 'DFGA',
    helpKey: 'dFgPct',
    scope: 'both',
    getDisplay: (ctx) => ({ text: fmtPerOrTot(getDefHustle(ctx)?.dFga, ctx, 1, 0) }),
  },
  {
    key: 'def_normalFgPct',
    layer: 'defense',
    label: 'FG% Esperado del Rival',
    shortLabel: 'FG% Esp.',
    helpKey: 'dFgPct',
    scope: 'both',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getDefHustle(ctx)?.normalFgPct, 1, '%') }),
  },
  {
    key: 'def_freq',
    layer: 'defense',
    label: 'Frecuencia Defensiva (FREQ%)',
    shortLabel: 'Frec. Def.',
    helpKey: 'dFgPct',
    scope: 'both',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getDefHustle(ctx)?.defFreq, 1, '%') }),
  },
  {
    key: 'def_ws',
    layer: 'defense',
    label: 'Defensive Win Shares',
    shortLabel: 'Def WS',
    helpKey: 'defWs',
    scope: 'both',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getDefHustle(ctx)?.defWs, 3) }),
  },
  {
    key: 'def_pctStl',
    layer: 'defense',
    label: '% Robos del Equipo (%STL)',
    shortLabel: '%STL Eq.',
    helpKey: 'steals',
    scope: 'player',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getDefHustle(ctx)?.pctStl, 1, '%') }),
  },
  {
    key: 'def_pctBlk',
    layer: 'defense',
    label: '% Tapones del Equipo (%BLK)',
    shortLabel: '%BLK Eq.',
    helpKey: 'blocks',
    scope: 'player',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getDefHustle(ctx)?.pctBlk, 1, '%') }),
  },
  {
    key: 'def_oppPtsPaint',
    layer: 'defense',
    label: 'PTS Rival en Pintura',
    shortLabel: 'Opp Pintura',
    helpKey: 'oppPtsPaint',
    scope: 'both',
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.oppPtsPaint ??
        getViolations(ctx)?.oppPtsPaint ??
        ctx.team?.advanced?.oppPtsPaint;
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'def_oppPts2ndChance',
    layer: 'defense',
    label: 'PTS Rival 2ª Oportunidad',
    shortLabel: 'Opp 2ª Op.',
    helpKey: 'oppStats',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.oppPts2ndChance ??
        getViolations(ctx)?.oppPts2ndChance ??
        ctx.team?.advanced?.oppPts2ndChance;
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'def_oppPtsFb',
    layer: 'defense',
    label: 'PTS Rival Contraataque',
    shortLabel: 'Opp FB',
    helpKey: 'oppStats',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.oppPtsFb ??
        getViolations(ctx)?.oppPtsFb ??
        ctx.team?.advanced?.oppPtsFb;
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'def_oppPtsOffTov',
    layer: 'defense',
    label: 'PTS Rival tras Pérdida',
    shortLabel: 'Opp x Pérd.',
    helpKey: 'oppStats',
    scope: 'both',
    getDisplay: (ctx) => {
      const v =
        getDefHustle(ctx)?.oppPtsOffTov ??
        getViolations(ctx)?.oppPtsOffTov ??
        ctx.team?.advanced?.oppPtsOffTov;
      return { text: fmtPerOrTot(v, ctx, 1, 0) };
    },
  },
  {
    key: 'def_oppFgPct',
    layer: 'defense',
    label: 'Opp FG% Permitido al Rival',
    shortLabel: 'Opp FG%',
    helpKey: 'oppStats',
    scope: 'team',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getDefHustle(ctx)?.oppFgPct, 1, '%') }),
  },
  {
    key: 'def_oppFg3Pct',
    layer: 'defense',
    label: 'Opp 3P% Permitido al Rival',
    shortLabel: 'Opp 3P%',
    helpKey: 'oppStats',
    scope: 'team',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getDefHustle(ctx)?.oppFg3Pct, 1, '%') }),
  },
  {
    key: 'def_oppFg3m',
    layer: 'defense',
    label: 'Opp 3PM Recibidos',
    shortLabel: 'Opp 3PM',
    helpKey: 'oppStats',
    scope: 'team',
    getDisplay: (ctx) => ({ text: fmtPerOrTot(getDefHustle(ctx)?.oppFg3m, ctx, 1, 0) }),
  },
  {
    key: 'def_oppFtPct',
    layer: 'defense',
    label: 'Opp FT% del Rival',
    shortLabel: 'Opp FT%',
    helpKey: 'oppStats',
    scope: 'team',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getDefHustle(ctx)?.oppFtPct, 1, '%') }),
  },
  {
    key: 'def_oppReb',
    layer: 'defense',
    label: 'Opp REB del Rival',
    shortLabel: 'Opp REB',
    helpKey: 'oppStats',
    scope: 'team',
    getDisplay: (ctx) => ({ text: fmtPerOrTot(getDefHustle(ctx)?.oppReb, ctx, 1, 0) }),
  },
  {
    key: 'def_oppAst',
    layer: 'defense',
    label: 'Opp AST del Rival',
    shortLabel: 'Opp AST',
    helpKey: 'oppStats',
    scope: 'team',
    getDisplay: (ctx) => ({ text: fmtPerOrTot(getDefHustle(ctx)?.oppAst, ctx, 1, 0) }),
  },
  {
    key: 'def_oppTov',
    layer: 'defense',
    label: 'Opp TOV Provocadas al Rival',
    shortLabel: 'Opp TOV',
    helpKey: 'oppStats',
    scope: 'team',
    getDisplay: (ctx) => ({ text: fmtPerOrTot(getDefHustle(ctx)?.oppTov, ctx, 1, 0) }),
  },

  // =========================================================================
  // 8. CLUTCH (< 5 MIN, ±5 PTS)
  // =========================================================================
  {
    key: 'cl_gp',
    layer: 'clutch',
    label: 'Partidos Clutch (PJ / Balance)',
    shortLabel: 'PJ Clutch',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => {
      const c = getClutch(ctx);
      if (!c) return { text: '—' };
      return {
        text: `${c.gp}`,
        subtext: `${c.w}V-${c.l}D (${c.wPct.toFixed(1)}%)`,
      };
    },
  },
  {
    key: 'cl_pts',
    layer: 'clutch',
    label: 'Puntos Clutch',
    shortLabel: 'PTS Clutch',
    helpKey: 'clutch',
    scope: 'both',
    isDefaultPlayer: true,
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const c = getClutch(ctx);
      if (!c) return { text: '—' };
      const val = ctx.statScale === 'totals' ? c.pts * c.gp : c.pts;
      return {
        text: val.toFixed(ctx.statScale === 'totals' ? 0 : 1),
        subtext: `${c.gp} PJ · ${c.min.toFixed(1)} min`,
        tone: 'accent',
      };
    },
  },
  {
    key: 'cl_netRtg',
    layer: 'clutch',
    label: 'Net Rating Clutch',
    shortLabel: 'NetRtg Clutch',
    helpKey: 'clutch',
    scope: 'both',
    isDefaultPlayer: true,
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const c = getClutch(ctx);
      if (!c) return { text: '—' };
      return {
        text: formatSigned(c.netRtg, 1),
        subtext: `Off ${c.offRtg.toFixed(1)} / Def ${c.defRtg.toFixed(1)}`,
        tone: c.netRtg >= 0 ? 'positive' : 'negative',
      };
    },
  },
  {
    key: 'cl_offRtg',
    layer: 'clutch',
    label: 'OffRtg Clutch',
    shortLabel: 'OffRtg Cl.',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getClutch(ctx)?.offRtg, 1) }),
  },
  {
    key: 'cl_defRtg',
    layer: 'clutch',
    label: 'DefRtg Clutch',
    shortLabel: 'DefRtg Cl.',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getClutch(ctx)?.defRtg, 1) }),
  },
  {
    key: 'cl_fgPct',
    layer: 'clutch',
    label: 'FG% Clutch',
    shortLabel: 'FG% Cl.',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => {
      const c = getClutch(ctx);
      if (!c) return { text: '—' };
      return {
        text: `${c.fgPct.toFixed(1)}%`,
        subtext: `${c.fgm.toFixed(1)}/${c.fga.toFixed(1)} PJ`,
      };
    },
  },
  {
    key: 'cl_fg3Pct',
    layer: 'clutch',
    label: '3P% Clutch',
    shortLabel: '3P% Cl.',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => {
      const c = getClutch(ctx);
      if (!c) return { text: '—' };
      return {
        text: `${c.fg3Pct.toFixed(1)}%`,
        subtext: `${c.fg3m.toFixed(1)}/${c.fg3a.toFixed(1)} PJ`,
      };
    },
  },
  {
    key: 'cl_ftPct',
    layer: 'clutch',
    label: 'FT% Clutch',
    shortLabel: 'FT% Cl.',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => {
      const c = getClutch(ctx);
      if (!c) return { text: '—' };
      return {
        text: `${c.ftPct.toFixed(1)}%`,
        subtext: `${c.ftm.toFixed(1)}/${c.fta.toFixed(1)} PJ`,
      };
    },
  },
  {
    key: 'cl_tsPct',
    layer: 'clutch',
    label: 'TS% Clutch',
    shortLabel: 'TS% Cl.',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getClutch(ctx)?.tsPct, 1, '%') }),
  },
  {
    key: 'cl_efgPct',
    layer: 'clutch',
    label: 'eFG% Clutch',
    shortLabel: 'eFG% Cl.',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getClutch(ctx)?.efgPct, 1, '%') }),
  },
  {
    key: 'cl_usgPct',
    layer: 'clutch',
    label: 'USG% Clutch',
    shortLabel: 'USG% Cl.',
    helpKey: 'clutch',
    scope: 'player',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getClutch(ctx)?.usgPct, 1, '%') }),
  },
  {
    key: 'cl_pie',
    layer: 'clutch',
    label: 'PIE% Clutch',
    shortLabel: 'PIE% Cl.',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => ({ text: fmtPctOrRaw(getClutch(ctx)?.pie, 1, '%') }),
  },
  {
    key: 'cl_rebAst',
    layer: 'clutch',
    label: 'Rebotes / Asist. Clutch',
    shortLabel: 'REB/AST Cl.',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => {
      const c = getClutch(ctx);
      if (!c) return { text: '—' };
      const r = ctx.statScale === 'totals' ? c.reb * c.gp : c.reb;
      const a = ctx.statScale === 'totals' ? c.ast * c.gp : c.ast;
      const dec = ctx.statScale === 'totals' ? 0 : 1;
      return { text: `${r.toFixed(dec)} / ${a.toFixed(dec)}` };
    },
  },
  {
    key: 'cl_plusMinus',
    layer: 'clutch',
    label: '+/- Clutch',
    shortLabel: '+/- Cl.',
    helpKey: 'clutch',
    scope: 'both',
    getDisplay: (ctx) => {
      const c = getClutch(ctx);
      if (!c) return { text: '—' };
      const v = ctx.statScale === 'totals' ? c.plusMinus * c.gp : c.plusMinus;
      return {
        text: formatSigned(v, ctx.statScale === 'totals' ? 0 : 1),
        tone: v >= 0 ? 'positive' : 'negative',
      };
    },
  },

  // =========================================================================
  // 9. PLAYTYPES (SYNERGY OFENSIVO Y DEFENSIVO)
  // =========================================================================
  {
    key: 'pt_top_off',
    layer: 'playtypes',
    label: 'Principal Jugada Ofensiva (Top PPP)',
    shortLabel: 'Top Playtype',
    helpKey: 'ppp',
    scope: 'both',
    isDefaultPlayer: true,
    isDefaultTeam: true,
    getDisplay: (ctx) => {
      const list = getPlaytypesOff(ctx);
      if (!list.length) return { text: '—' };
      const top = [...list].sort((a, b) => b.possPct - a.possPct)[0];
      return {
        text: `${top.playTypeLabelEs}`,
        subtext: `${top.ppp.toFixed(2)} PPP · ${top.possPct.toFixed(1)}% pos (P${Math.round(top.percentile)})`,
        tone: 'accent',
      };
    },
  },
  playtypeCard('pt_spotup', 'Spot-Up (Anotar a pies quietos)', 'SpotUp PPP', 'Spotup', 'offensive'),
  playtypeCard('pt_prbh', 'Pick & Roll Manejador', 'P&R Man. PPP', 'PRBallHandler', 'offensive'),
  playtypeCard('pt_trans', 'Transición / Contraataque', 'Transic. PPP', 'Transition', 'offensive'),
  playtypeCard('pt_iso', 'Aislamiento (1vs1 Isolation)', 'Aislam. PPP', 'Isolation', 'offensive'),
  playtypeCard('pt_prr', 'Pick & Roll Continuador', 'P&R Cont. PPP', 'PRRollMan', 'offensive'),
  playtypeCard('pt_cut', 'Cortes sin balón (Cut)', 'Corte PPP', 'Cut', 'offensive'),
  playtypeCard('pt_post', 'Poste Bajo (Post-Up)', 'Poste PPP', 'Postup', 'offensive'),
  playtypeCard('pt_handoff', 'Mano a Mano (Handoff)', 'Handoff PPP', 'Handoff', 'offensive'),
  playtypeCard('pt_offscr', 'Salida de Bloqueos (OffScreen)', 'Sal. Bloq. PPP', 'OffScreen', 'offensive'),
  playtypeCard('pt_putback', 'Rebote Ofensivo (Putback)', 'Reb. Of. PPP', 'OffRebound', 'offensive'),
  playtypeCard('pt_misc', 'Otras Jugadas (Misc)', 'Misc PPP', 'Misc', 'offensive'),
  playtypeCard('pt_def_spotup', 'Defensa vs Spot-Up (PPP Rec.)', 'Def SpotUp', 'Spotup', 'defensive'),
  playtypeCard('pt_def_prbh', 'Defensa vs P&R Manejador', 'Def P&R Man.', 'PRBallHandler', 'defensive'),
  playtypeCard('pt_def_iso', 'Defensa vs Aislamiento (Iso)', 'Def Iso', 'Isolation', 'defensive'),
  playtypeCard('pt_def_post', 'Defensa vs Poste Bajo', 'Def Poste', 'Postup', 'defensive'),
  playtypeCard('pt_def_prr', 'Defensa vs P&R Continuador', 'Def P&R Cont.', 'PRRollMan', 'defensive'),
  playtypeCard('pt_def_trans', 'Defensa vs Transición', 'Def Transic.', 'Transition', 'defensive'),

  // =========================================================================
  // 10. INFRACCIONES, FALTAS Y HITOS (TODAS LAS 19 VIOLATIONS + BOX)
  // =========================================================================
  violationCard('vl_total', 'totalViolations', 'Total Infracciones (Violations)', 'Tot. Violac.', 'total', true),
  {
    key: 'vl_pf',
    layer: 'violations',
    label: 'Faltas Personales (PF)',
    shortLabel: 'PF',
    helpKey: 'personalFouls',
    scope: 'both',
    getDisplay: (ctx) => {
      const val =
        getViolations(ctx)?.pf ??
        getDefHustle(ctx)?.pf ??
        (ctx.entityType === 'player'
          ? mean(getPlayerSeasonGames(ctx.player).map((g) => g.fouls))
          : ctx.team?.advanced?.pf);
      return { text: fmtPerOrTot(val, ctx, 1, 0) };
    },
  },
  {
    key: 'vl_pfd',
    layer: 'violations',
    label: 'Faltas Recibidas (PFD)',
    shortLabel: 'PFD',
    helpKey: 'foulsDrawn',
    scope: 'both',
    isDefaultPlayer: true,
    getDisplay: (ctx) => {
      const val =
        getViolations(ctx)?.pfd ??
        getDefHustle(ctx)?.pfd ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.foulsDrawn
          : ctx.team?.advanced?.pfd);
      return { text: fmtPerOrTot(val, ctx, 1, 0), tone: 'positive' };
    },
  },
  {
    key: 'vl_blka',
    layer: 'violations',
    label: 'Tapones Recibidos (BLKA)',
    shortLabel: 'BLKA',
    helpKey: 'blka',
    scope: 'both',
    getDisplay: (ctx) => {
      const val =
        getViolations(ctx)?.blka ??
        getDefHustle(ctx)?.blka ??
        (ctx.entityType === 'player'
          ? ctx.player?.advanced?.blka
          : ctx.team?.advanced?.blka);
      return { text: fmtPerOrTot(val, ctx, 1, 0) };
    },
  },
  {
    key: 'vl_tov',
    layer: 'violations',
    label: 'Pérdidas de Balón (TOV)',
    shortLabel: 'TOV',
    helpKey: 'tov',
    scope: 'both',
    getDisplay: (ctx) => {
      const val =
        getViolations(ctx)?.tov ??
        (ctx.entityType === 'player'
          ? mean(getPlayerSeasonGames(ctx.player).map((g) => g.turnovers))
          : getTeamAvgOrTot(ctx, (g) => g.tov || 0));
      return { text: fmtPerOrTot(val, ctx, 1, 0) };
    },
  },
  violationCard('vl_travel', 'travel', 'Pasos (Travels)', 'Pasos', 'pasos traveling', true),
  violationCard('vl_doubleDribble', 'doubleDribble', 'Dobles (Double Dribble)', 'Dobles', 'dobles'),
  violationCard('vl_discontinuedDribble', 'discontinuedDribble', 'Acompañar Balón (Carry)', 'Acomp. Balón', 'carry'),
  violationCard('vl_palming', 'palming', 'Palming (Retener Balón)', 'Palming', 'palming'),
  violationCard('vl_offThreeSec', 'offThreeSec', '3 Segundos Ofensivos', '3s Ofens.', '3 segundos'),
  violationCard('vl_defThreeSec', 'defThreeSec', '3 Segundos Defensivos', '3s Defens.', '3 segundos'),
  violationCard('vl_shotClock', 'shotClock', 'Violación Reloj 24s', 'Reloj 24s', 'posesion'),
  violationCard('vl_fiveSec', 'fiveSec', 'Violación 5 Segundos', '5 Seg.', 'saque'),
  violationCard('vl_eightSec', 'eightSec', 'Violación 8 Segundos', '8 Seg.', 'campo'),
  violationCard('vl_backcourt', 'backcourt', 'Campo Atrás (Backcourt)', 'Campo Atrás', 'campo atras'),
  violationCard('vl_offFoul', 'offFoul', 'Falta en Ataque', 'Falta Ataque', 'ataque'),
  violationCard('vl_charge', 'charge', 'Carga Ofensiva', 'Carga Of.', 'carga'),
  violationCard('vl_kickedBall', 'kickedBall', 'Pie Intencionado (Kick Ball)', 'Kick Ball', 'pie'),
  violationCard('vl_lane', 'lane', 'Invasión Tiro Libre (Lane)', 'Invasión TL', 'tl'),
  violationCard('vl_offGoaltending', 'offGoaltending', 'Interferencia Ofensiva', 'Interf. Of.', 'goaltending'),
  violationCard('vl_defGoaltending', 'defGoaltending', 'Interferencia Defensiva', 'Interf. Def.', 'goaltending'),
  violationCard('vl_inbound', 'inbound', 'Violación de Saque', 'Saque', 'inbound'),
  violationCard('vl_jumpBall', 'jumpBall', 'Violación Salto Entre 2', 'Salto 2', 'jump'),
  violationCard('vl_delayOfGame', 'delayOfGame', 'Retraso de Juego', 'Retraso Juego', 'delay'),
  {
    key: 'vl_dd2',
    layer: 'violations',
    label: 'Dobles-Dobles (DD2)',
    shortLabel: 'DD2',
    helpKey: 'doubleDoubles',
    scope: 'player',
    getDisplay: (ctx) => {
      const calcFromGames = (gs: PlayerGameLog[]) =>
        gs.filter(
          (gm) =>
            [gm.points, gm.rebounds, gm.assists, gm.steals, gm.blocks].filter(
              (x) => x >= 10
            ).length >= 2
        ).length;
      const dd2 = isCustomPlayerSample(ctx)
        ? calcFromGames(ctx.sampleGames!)
        : getViolations(ctx)?.dd2 ?? calcFromGames(getPlayerSeasonGames(ctx.player));
      return { text: `${dd2}` };
    },
  },
  {
    key: 'vl_td3',
    layer: 'violations',
    label: 'Triples-Dobles (TD3)',
    shortLabel: 'TD3',
    helpKey: 'tripleDoubles',
    scope: 'player',
    getDisplay: (ctx) => {
      const calcFromGames = (gs: PlayerGameLog[]) =>
        gs.filter(
          (gm) =>
            [gm.points, gm.rebounds, gm.assists, gm.steals, gm.blocks].filter(
              (x) => x >= 10
            ).length >= 3
        ).length;
      const td3 = isCustomPlayerSample(ctx)
        ? calcFromGames(ctx.sampleGames!)
        : getViolations(ctx)?.td3 ?? calcFromGames(getPlayerSeasonGames(ctx.player));
      return { text: `${td3}` };
    },
  },
  {
    key: 'vl_nbaFantasyPts',
    layer: 'violations',
    label: 'NBA Fantasy PTS',
    shortLabel: 'NBA FPTS',
    helpKey: 'nbaFantasyPts',
    scope: 'player',
    getDisplay: (ctx) => {
      if (!isCustomPlayerSample(ctx)) {
        const v = getViolations(ctx)?.nbaFantasyPts;
        if (typeof v === 'number' && Number.isFinite(v)) {
          return { text: fmtPerOrTot(v, ctx, 1, 0), tone: 'accent' };
        }
      }
      const gamesRef = getPlayerActiveGames(ctx);
      const calc = gamesRef.length
        ? mean(
            gamesRef.map(
              (gm) =>
                gm.points +
                1.2 * gm.rebounds +
                1.5 * gm.assists +
                3 * gm.steals +
                3 * gm.blocks -
                gm.turnovers
            )
          )
        : 0;
      return { text: fmtPerOrTot(calc, ctx, 1, 0), tone: 'accent' };
    },
  },
];

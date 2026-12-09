import type { PlayerGameLog, TeamGameLog } from '../../types/nba';
import { round1 } from '../analytics';

// ============================================================================
// PER-GAME TIME SERIES RESOLVER FOR CHARTS (All game-log computable KPIs)
// ============================================================================
export interface ResolvedKpiGameSeries {
  playerGameValue?: (g: PlayerGameLog) => number;
  playerSliceValue?: (gs: PlayerGameLog[]) => number;
  teamGameValue?: (g: TeamGameLog) => number;
  teamSliceValue?: (gs: TeamGameLog[]) => number;
}

export function resolveKpiGameSeries(
  key: string,
  entityType: 'player' | 'team'
): ResolvedKpiGameSeries | null {
  if (entityType === 'player') {
    const sumP = (gs: PlayerGameLog[], fn: (g: PlayerGameLog) => number) =>
      gs.reduce((s, g) => s + fn(g), 0);
    const avgP = (gs: PlayerGameLog[], fn: (g: PlayerGameLog) => number) =>
      gs.length ? sumP(gs, fn) / gs.length : 0;

    switch (key) {
      case 'basic_min':
      case 'minutes':
        return { playerGameValue: (g) => g.minutes, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.minutes)) };
      case 'basic_pts':
      case 'points':
        return { playerGameValue: (g) => g.points, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.points)) };
      case 'basic_reb':
      case 'rebounds':
        return { playerGameValue: (g) => g.rebounds, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.rebounds)) };
      case 'basic_oreb':
      case 'oreb':
        return { playerGameValue: (g) => g.oreb, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.oreb)) };
      case 'basic_dreb':
      case 'dreb':
        return { playerGameValue: (g) => g.dreb, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.dreb)) };
      case 'basic_ast':
      case 'assists':
        return { playerGameValue: (g) => g.assists, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.assists)) };
      case 'basic_stl':
      case 'steals':
        return { playerGameValue: (g) => g.steals, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.steals)) };
      case 'basic_blk':
      case 'blocks':
        return { playerGameValue: (g) => g.blocks, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.blocks)) };
      case 'basic_stocks':
      case 'stocks':
        return { playerGameValue: (g) => g.stocks, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.stocks)) };
      case 'basic_fgPct':
      case 'fgPct':
        return {
          playerGameValue: (g) => g.fgPct,
          playerSliceValue: (gs) => {
            const m = sumP(gs, (g) => g.fgm);
            const a = sumP(gs, (g) => g.fga);
            return a > 0 ? round1((m / a) * 100) : 0;
          },
        };
      case 'basic_fgm':
      case 'fgm':
        return { playerGameValue: (g) => g.fgm, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.fgm)) };
      case 'basic_fga':
      case 'fga':
        return { playerGameValue: (g) => g.fga, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.fga)) };
      case 'basic_fg2m':
      case 'fg2m':
        return {
          playerGameValue: (g) => Math.max(0, g.fgm - g.fg3m),
          playerSliceValue: (gs) => round1(avgP(gs, (g) => Math.max(0, g.fgm - g.fg3m))),
        };
      case 'basic_fg2a':
      case 'fg2a':
        return {
          playerGameValue: (g) => Math.max(0, g.fga - g.fg3a),
          playerSliceValue: (gs) => round1(avgP(gs, (g) => Math.max(0, g.fga - g.fg3a))),
        };
      case 'basic_fg2Pct':
      case 'fg2Pct':
        return {
          playerGameValue: (g) => {
            const a2 = Math.max(0, g.fga - g.fg3a);
            return a2 > 0 ? round1((Math.max(0, g.fgm - g.fg3m) / a2) * 100) : 0;
          },
          playerSliceValue: (gs) => {
            const m2 = sumP(gs, (g) => Math.max(0, g.fgm - g.fg3m));
            const a2 = sumP(gs, (g) => Math.max(0, g.fga - g.fg3a));
            return a2 > 0 ? round1((m2 / a2) * 100) : 0;
          },
        };
      case 'basic_fg3m':
      case 'fg3m':
        return { playerGameValue: (g) => g.fg3m, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.fg3m)) };
      case 'basic_fg3a':
      case 'fg3a':
        return { playerGameValue: (g) => g.fg3a, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.fg3a)) };
      case 'basic_fg3Pct':
      case 'fg3Pct':
        return {
          playerGameValue: (g) => g.fg3Pct,
          playerSliceValue: (gs) => {
            const m = sumP(gs, (g) => g.fg3m);
            const a = sumP(gs, (g) => g.fg3a);
            return a > 0 ? round1((m / a) * 100) : 0;
          },
        };
      case 'basic_ftm':
      case 'ftm':
        return { playerGameValue: (g) => g.ftm, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.ftm)) };
      case 'basic_fta':
      case 'fta':
        return { playerGameValue: (g) => g.fta, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.fta)) };
      case 'basic_ftPct':
      case 'ftPct':
        return {
          playerGameValue: (g) => g.ftPct,
          playerSliceValue: (gs) => {
            const m = sumP(gs, (g) => g.ftm);
            const a = sumP(gs, (g) => g.fta);
            return a > 0 ? round1((m / a) * 100) : 0;
          },
        };
      case 'basic_plusMinus':
      case 'plusMinus':
        return { playerGameValue: (g) => g.plusMinus, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.plusMinus)) };
      case 'basic_pra':
      case 'pra':
        return { playerGameValue: (g) => g.pra, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.pra)) };
      case 'adv_efgPct':
      case 'efgPct':
        return {
          playerGameValue: (g) => g.efgPct,
          playerSliceValue: (gs) => {
            const fgm = sumP(gs, (g) => g.fgm);
            const fg3m = sumP(gs, (g) => g.fg3m);
            const fga = sumP(gs, (g) => g.fga);
            return fga > 0 ? round1(((fgm + 0.5 * fg3m) / fga) * 100) : 0;
          },
        };
      case 'adv_tsPct':
      case 'tsPct':
        return {
          playerGameValue: (g) => g.tsPct,
          playerSliceValue: (gs) => {
            const pts = sumP(gs, (g) => g.points);
            const fga = sumP(gs, (g) => g.fga);
            const fta = sumP(gs, (g) => g.fta);
            const den = 2 * (fga + 0.44 * fta);
            return den > 0 ? round1((pts / den) * 100) : 0;
          },
        };
      case 'adv_usgPct':
      case 'usgEst':
        return {
          playerGameValue: (g) => g.usgEst,
          playerSliceValue: (gs) => {
            const m = sumP(gs, (g) => g.minutes);
            return m > 0 ? round1(sumP(gs, (g) => g.usgEst * g.minutes) / m) : round1(avgP(gs, (g) => g.usgEst));
          },
        };
      case 'adv_astTo':
      case 'astTo':
        return {
          playerGameValue: (g) => Math.round((g.turnovers > 0 ? g.assists / g.turnovers : g.assists) * 100) / 100,
          playerSliceValue: (gs) => {
            const a = sumP(gs, (g) => g.assists);
            const t = sumP(gs, (g) => g.turnovers);
            return Math.round((t > 0 ? a / t : a) * 100) / 100;
          },
        };
      case 'adv_tovPct':
      case 'tovRatioEst':
        return {
          playerGameValue: (g) => {
            const pl = g.fga + 0.44 * g.fta + g.turnovers;
            return pl > 0 ? round1((g.turnovers / pl) * 100) : 0;
          },
          playerSliceValue: (gs) => {
            const t = sumP(gs, (g) => g.turnovers);
            const pl = sumP(gs, (g) => g.fga + 0.44 * g.fta + g.turnovers);
            return pl > 0 ? round1((t / pl) * 100) : 0;
          },
        };
      case 'adv_ftaRate':
      case 'ftr':
        return {
          playerGameValue: (g) => (g.fga > 0 ? round1((g.fta / g.fga) * 100) : 0),
          playerSliceValue: (gs) => {
            const fta = sumP(gs, (g) => g.fta);
            const fga = sumP(gs, (g) => g.fga);
            return fga > 0 ? round1((fta / fga) * 100) : 0;
          },
        };
      case 'adv_gmSc':
      case 'gameScore':
        return { playerGameValue: (g) => round1(g.gameScore), playerSliceValue: (gs) => round1(avgP(gs, (g) => g.gameScore)) };
      case 'adv_ptsPerShot':
      case 'ptsPerShot':
        return {
          playerGameValue: (g) => (g.fga > 0 ? Math.round((g.points / g.fga) * 100) / 100 : 0),
          playerSliceValue: (gs) => {
            const p = sumP(gs, (g) => g.points);
            const a = sumP(gs, (g) => g.fga);
            return a > 0 ? Math.round((p / a) * 100) / 100 : 0;
          },
        };
      case 'adv_ptsPer36':
      case 'ptsPer36':
        return {
          playerGameValue: (g) => (g.minutes > 0 ? round1((g.points / g.minutes) * 36) : 0),
          playerSliceValue: (gs) => {
            const m = sumP(gs, (g) => g.minutes);
            return m > 0 ? round1((sumP(gs, (g) => g.points) / m) * 36) : 0;
          },
        };
      case 'adv_rebPer36':
      case 'rebPer36':
        return {
          playerGameValue: (g) => (g.minutes > 0 ? round1((g.rebounds / g.minutes) * 36) : 0),
          playerSliceValue: (gs) => {
            const m = sumP(gs, (g) => g.minutes);
            return m > 0 ? round1((sumP(gs, (g) => g.rebounds) / m) * 36) : 0;
          },
        };
      case 'adv_astPer36':
      case 'astPer36':
        return {
          playerGameValue: (g) => (g.minutes > 0 ? round1((g.assists / g.minutes) * 36) : 0),
          playerSliceValue: (gs) => {
            const m = sumP(gs, (g) => g.minutes);
            return m > 0 ? round1((sumP(gs, (g) => g.assists) / m) * 36) : 0;
          },
        };
      case 'adv_praPer36':
      case 'praPer36':
        return {
          playerGameValue: (g) => (g.minutes > 0 ? round1((g.pra / g.minutes) * 36) : 0),
          playerSliceValue: (gs) => {
            const m = sumP(gs, (g) => g.minutes);
            return m > 0 ? round1((sumP(gs, (g) => g.pra) / m) * 36) : 0;
          },
        };
      case 'adv_stocksPer36':
      case 'stocksPer36':
        return {
          playerGameValue: (g) => (g.minutes > 0 ? round1((g.stocks / g.minutes) * 36) : 0),
          playerSliceValue: (gs) => {
            const m = sumP(gs, (g) => g.minutes);
            return m > 0 ? round1((sumP(gs, (g) => g.stocks) / m) * 36) : 0;
          },
        };
      case 'sc_pctFga2pt':
        return {
          playerGameValue: (g) => (g.fga > 0 ? round1(((g.fga - g.fg3a) / g.fga) * 100) : 0),
          playerSliceValue: (gs) => {
            const a = sumP(gs, (g) => g.fga);
            return a > 0 ? round1((sumP(gs, (g) => Math.max(0, g.fga - g.fg3a)) / a) * 100) : 0;
          },
        };
      case 'sc_pctFga3pt':
        return {
          playerGameValue: (g) => (g.fga > 0 ? round1((g.fg3a / g.fga) * 100) : 0),
          playerSliceValue: (gs) => {
            const a = sumP(gs, (g) => g.fga);
            return a > 0 ? round1((sumP(gs, (g) => g.fg3a) / a) * 100) : 0;
          },
        };
      case 'sc_pctPts2pt':
        return {
          playerGameValue: (g) => (g.points > 0 ? round1(((Math.max(0, g.fgm - g.fg3m) * 2) / g.points) * 100) : 0),
          playerSliceValue: (gs) => {
            const p = sumP(gs, (g) => g.points);
            return p > 0 ? round1((sumP(gs, (g) => Math.max(0, g.fgm - g.fg3m) * 2) / p) * 100) : 0;
          },
        };
      case 'sc_pctPts3pt':
        return {
          playerGameValue: (g) => (g.points > 0 ? round1(((g.fg3m * 3) / g.points) * 100) : 0),
          playerSliceValue: (gs) => {
            const p = sumP(gs, (g) => g.points);
            return p > 0 ? round1((sumP(gs, (g) => g.fg3m * 3) / p) * 100) : 0;
          },
        };
      case 'sc_pctPtsFt':
        return {
          playerGameValue: (g) => (g.points > 0 ? round1((g.ftm / g.points) * 100) : 0),
          playerSliceValue: (gs) => {
            const p = sumP(gs, (g) => g.points);
            return p > 0 ? round1((sumP(gs, (g) => g.ftm) / p) * 100) : 0;
          },
        };
      case 'vl_pf':
      case 'fouls':
        return { playerGameValue: (g) => g.fouls, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.fouls)) };
      case 'vl_tov':
      case 'turnovers':
        return { playerGameValue: (g) => g.turnovers, playerSliceValue: (gs) => round1(avgP(gs, (g) => g.turnovers)) };
      case 'vl_nbaFantasyPts':
        return {
          playerGameValue: (g) =>
            round1(g.points + 1.2 * g.rebounds + 1.5 * g.assists + 3 * g.steals + 3 * g.blocks - g.turnovers),
          playerSliceValue: (gs) =>
            round1(
              avgP(
                gs,
                (g) => g.points + 1.2 * g.rebounds + 1.5 * g.assists + 3 * g.steals + 3 * g.blocks - g.turnovers
              )
            ),
        };
      default:
        return null;
    }
  }

  // Team game log series
  const sumT = (gs: TeamGameLog[], fn: (g: TeamGameLog) => number) =>
    gs.reduce((s, g) => s + fn(g), 0);
  const avgT = (gs: TeamGameLog[], fn: (g: TeamGameLog) => number) =>
    gs.length ? sumT(gs, fn) / gs.length : 0;

  switch (key) {
    case 'basic_pts':
      return { teamGameValue: (g) => g.pointsFor, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.pointsFor)) };
    case 'basic_opp_pts':
      return { teamGameValue: (g) => g.pointsAgainst, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.pointsAgainst)) };
    case 'basic_diff':
      return { teamGameValue: (g) => g.differential, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.differential)) };
    case 'basic_reb':
      return { teamGameValue: (g) => g.reb, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.reb)) };
    case 'basic_oreb':
      return { teamGameValue: (g) => g.oreb, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.oreb)) };
    case 'basic_dreb':
      return { teamGameValue: (g) => g.dreb, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.dreb)) };
    case 'basic_ast':
      return { teamGameValue: (g) => g.ast, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.ast)) };
    case 'basic_stl':
      return { teamGameValue: (g) => g.stl, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.stl)) };
    case 'basic_blk':
      return { teamGameValue: (g) => g.blk, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.blk)) };
    case 'basic_stocks':
      return { teamGameValue: (g) => (g.stl || 0) + (g.blk || 0), teamSliceValue: (gs) => round1(avgT(gs, (g) => (g.stl || 0) + (g.blk || 0))) };
    case 'basic_fgPct':
      return {
        teamGameValue: (g) => (g.fga > 0 ? round1((g.fgm / g.fga) * 100) : g.fgPct ?? 0),
        teamSliceValue: (gs) => {
          const m = sumT(gs, (g) => g.fgm);
          const a = sumT(gs, (g) => g.fga);
          return a > 0 ? round1((m / a) * 100) : 0;
        },
      };
    case 'basic_fgm':
      return { teamGameValue: (g) => g.fgm, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.fgm)) };
    case 'basic_fga':
      return { teamGameValue: (g) => g.fga, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.fga)) };
    case 'basic_fg2m':
      return { teamGameValue: (g) => Math.max(0, g.fgm - g.fg3m), teamSliceValue: (gs) => round1(avgT(gs, (g) => Math.max(0, g.fgm - g.fg3m))) };
    case 'basic_fg2a':
      return { teamGameValue: (g) => Math.max(0, g.fga - g.fg3a), teamSliceValue: (gs) => round1(avgT(gs, (g) => Math.max(0, g.fga - g.fg3a))) };
    case 'basic_fg2Pct':
      return {
        teamGameValue: (g) => {
          const a2 = Math.max(0, g.fga - g.fg3a);
          return a2 > 0 ? round1((Math.max(0, g.fgm - g.fg3m) / a2) * 100) : 0;
        },
        teamSliceValue: (gs) => {
          const m2 = sumT(gs, (g) => Math.max(0, g.fgm - g.fg3m));
          const a2 = sumT(gs, (g) => Math.max(0, g.fga - g.fg3a));
          return a2 > 0 ? round1((m2 / a2) * 100) : 0;
        },
      };
    case 'basic_fg3m':
      return { teamGameValue: (g) => g.fg3m, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.fg3m)) };
    case 'basic_fg3a':
      return { teamGameValue: (g) => g.fg3a, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.fg3a)) };
    case 'basic_fg3Pct':
      return {
        teamGameValue: (g) => (g.fg3a > 0 ? round1((g.fg3m / g.fg3a) * 100) : g.fg3Pct ?? 0),
        teamSliceValue: (gs) => {
          const m = sumT(gs, (g) => g.fg3m);
          const a = sumT(gs, (g) => g.fg3a);
          return a > 0 ? round1((m / a) * 100) : 0;
        },
      };
    case 'basic_ftm':
      return { teamGameValue: (g) => g.ftm, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.ftm)) };
    case 'basic_fta':
      return { teamGameValue: (g) => g.fta, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.fta)) };
    case 'basic_ftPct':
      return {
        teamGameValue: (g) => (g.fta > 0 ? round1((g.ftm / g.fta) * 100) : g.ftPct ?? 0),
        teamSliceValue: (gs) => {
          const m = sumT(gs, (g) => g.ftm);
          const a = sumT(gs, (g) => g.fta);
          return a > 0 ? round1((m / a) * 100) : 0;
        },
      };
    case 'adv_offRtg':
      return { teamGameValue: (g) => g.offRtg, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.offRtg)) };
    case 'adv_defRtg':
      return { teamGameValue: (g) => g.defRtg, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.defRtg)) };
    case 'adv_netRtg':
      return { teamGameValue: (g) => g.netRtg, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.netRtg)) };
    case 'adv_pace':
      return { teamGameValue: (g) => g.pace, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.pace)) };
    case 'adv_efgPct':
      return { teamGameValue: (g) => g.efgPct, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.efgPct)) };
    case 'adv_tsPct':
      return { teamGameValue: (g) => g.tsPct, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.tsPct)) };
    case 'adv_orebPct':
      return { teamGameValue: (g) => g.orebPct, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.orebPct)) };
    case 'adv_tovPct':
      return { teamGameValue: (g) => g.tovPct, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.tovPct)) };
    case 'adv_astTo':
      return {
        teamGameValue: (g) => Math.round((g.tov > 0 ? g.ast / g.tov : g.ast) * 100) / 100,
        teamSliceValue: (gs) => {
          const a = sumT(gs, (g) => g.ast);
          const t = sumT(gs, (g) => g.tov);
          return Math.round((t > 0 ? a / t : a) * 100) / 100;
        },
      };
    case 'adv_ftaRate':
      return {
        teamGameValue: (g) => (g.fga > 0 ? round1((g.fta / g.fga) * 100) : 0),
        teamSliceValue: (gs) => {
          const ft = sumT(gs, (g) => g.fta);
          const a = sumT(gs, (g) => g.fga);
          return a > 0 ? round1((ft / a) * 100) : 0;
        },
      };
    case 'adv_ptsPerShot':
      return {
        teamGameValue: (g) => (g.fga > 0 ? Math.round((g.pointsFor / g.fga) * 100) / 100 : 0),
        teamSliceValue: (gs) => {
          const p = sumT(gs, (g) => g.pointsFor);
          const a = sumT(gs, (g) => g.fga);
          return a > 0 ? Math.round((p / a) * 100) / 100 : 0;
        },
      };
    case 'sc_pctFga2pt':
      return {
        teamGameValue: (g) => (g.fga > 0 ? round1(((g.fga - g.fg3a) / g.fga) * 100) : 0),
        teamSliceValue: (gs) => {
          const a = sumT(gs, (g) => g.fga);
          return a > 0 ? round1((sumT(gs, (g) => Math.max(0, g.fga - g.fg3a)) / a) * 100) : 0;
        },
      };
    case 'sc_pctFga3pt':
      return {
        teamGameValue: (g) => (g.fga > 0 ? round1((g.fg3a / g.fga) * 100) : 0),
        teamSliceValue: (gs) => {
          const a = sumT(gs, (g) => g.fga);
          return a > 0 ? round1((sumT(gs, (g) => g.fg3a) / a) * 100) : 0;
        },
      };
    case 'sc_pctPts2pt':
      return {
        teamGameValue: (g) => (g.pointsFor > 0 ? round1(((Math.max(0, g.fgm - g.fg3m) * 2) / g.pointsFor) * 100) : 0),
        teamSliceValue: (gs) => {
          const p = sumT(gs, (g) => g.pointsFor);
          return p > 0 ? round1((sumT(gs, (g) => Math.max(0, g.fgm - g.fg3m) * 2) / p) * 100) : 0;
        },
      };
    case 'sc_pctPts3pt':
      return {
        teamGameValue: (g) => (g.pointsFor > 0 ? round1(((g.fg3m * 3) / g.pointsFor) * 100) : 0),
        teamSliceValue: (gs) => {
          const p = sumT(gs, (g) => g.pointsFor);
          return p > 0 ? round1((sumT(gs, (g) => g.fg3m * 3) / p) * 100) : 0;
        },
      };
    case 'sc_pctPtsFt':
      return {
        teamGameValue: (g) => (g.pointsFor > 0 ? round1((g.ftm / g.pointsFor) * 100) : 0),
        teamSliceValue: (gs) => {
          const p = sumT(gs, (g) => g.pointsFor);
          return p > 0 ? round1((sumT(gs, (g) => g.ftm) / p) * 100) : 0;
        },
      };
    case 'vl_tov':
      return { teamGameValue: (g) => g.tov, teamSliceValue: (gs) => round1(avgT(gs, (g) => g.tov)) };
    default:
      return null;
  }
}


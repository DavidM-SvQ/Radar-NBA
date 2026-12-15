import type { ZeroCostAnalyticsPayload } from '../types/nba';
import {
  buildZeroCostAnalyticsPayload,
  type ZeroCostEngineInput,
} from '../utils/zeroCostMetricsEngine.ts';
import { getActiveAdvancedCoreSnapshot } from './nbaAdvancedStatsService.ts';
import { readCareerHistorySnapshotFromDisk } from './nbaCareerHistoryService.ts';

interface CachedZeroCost {
  expiresAt: number;
  payload: ZeroCostAnalyticsPayload;
}

const ZERO_COST_CACHE_TTL_MS = 10 * 60 * 1000;
let memoryZeroCostCache: CachedZeroCost | null = null;
let inflightZeroCost: Promise<ZeroCostAnalyticsPayload> | null = null;

function computeTeamAstPg(t: any): number {
  if (typeof t?.averages?.assists === 'number' && Number.isFinite(t.averages.assists)) {
    return t.averages.assists;
  }
  const games = Array.isArray(t?.games) ? t.games : [];
  if (games.length === 0) return 0;
  let sum = 0;
  let count = 0;
  for (const g of games) {
    const a = Number(g?.ast ?? g?.assists);
    if (Number.isFinite(a) && a >= 0) {
      sum += a;
      count += 1;
    }
  }
  return count > 0 ? sum / count : 0;
}

function computeTeamNetRtg(t: any): number {
  if (typeof t?.averages?.netRtg === 'number' && Number.isFinite(t.averages.netRtg)) {
    return t.averages.netRtg;
  }
  if (typeof t?.netRtg === 'number' && Number.isFinite(t.netRtg)) {
    return t.netRtg;
  }
  const games = Array.isArray(t?.games) ? t.games : [];
  if (games.length > 0) {
    let sum = 0;
    let count = 0;
    for (const g of games) {
      if (typeof g?.netRtg === 'number' && Number.isFinite(g.netRtg)) {
        sum += g.netRtg;
        count += 1;
      }
    }
    if (count > 0) return sum / count;
  }
  return Number(t?.avgPointsFor || 0) - Number(t?.avgPointsAgainst || 0);
}

function computePlayerAverages(p: any): ZeroCostEngineInput['players'][number]['averages'] {
  const games = Array.isArray(p?.games) ? p.games : [];
  if (p?.averages && typeof p.averages.points === 'number') {
    return {
      minutes: Number(p.averages.minutes || 0),
      points: Number(p.averages.points || 0),
      rebounds: Number(p.averages.rebounds || 0),
      assists: Number(p.averages.assists || 0),
      tsPct: Number(p.averages.tsPct || 0),
      usgEst: Number(p.averages.usgEst || 0),
      gameScore: Number(p.averages.gameScore || 0),
    };
  }
  const played = games.filter((g: any) => Number(g?.minutes || 0) > 0);
  if (played.length === 0) {
    return { minutes: 0, points: 0, rebounds: 0, assists: 0, tsPct: 0, usgEst: 0, gameScore: 0 };
  }
  let minSum = 0;
  let ptsSum = 0;
  let rebSum = 0;
  let astSum = 0;
  let gmScSum = 0;
  let usgSum = 0;
  let fgaSum = 0;
  let ftaSum = 0;
  for (const g of played) {
    minSum += Number(g.minutes || 0);
    ptsSum += Number(g.points || 0);
    rebSum += Number(g.rebounds || 0);
    astSum += Number(g.assists || 0);
    gmScSum += Number(g.gameScore || 0);
    usgSum += Number(g.usgEst || 0);
    fgaSum += Number(g.fga || 0);
    ftaSum += Number(g.fta || 0);
  }
  const n = played.length;
  const tsa = fgaSum + 0.44 * ftaSum;
  const tsPct = tsa > 0 ? (ptsSum / (2 * tsa)) * 100 : 0;
  return {
    minutes: minSum / n,
    points: ptsSum / n,
    rebounds: rebSum / n,
    assists: astSum / n,
    tsPct,
    usgEst: usgSum / n,
    gameScore: gmScSum / n,
  };
}

export interface BuildZeroCostServiceParams {
  s27: any;
  getContracts: () => Promise<any>;
  getInjuries: () => Promise<any>;
  forceRefresh?: boolean;
}

export async function getOrBuildZeroCostAnalytics(
  params: BuildZeroCostServiceParams
): Promise<ZeroCostAnalyticsPayload> {
  const now = Date.now();
  if (!params.forceRefresh && memoryZeroCostCache && memoryZeroCostCache.expiresAt > now) {
    return memoryZeroCostCache.payload;
  }
  if (!params.forceRefresh && inflightZeroCost) {
    return inflightZeroCost;
  }

  const task = (async (): Promise<ZeroCostAnalyticsPayload> => {
    const [contracts, injuries] = await Promise.all([
      params.getContracts().catch(() => null),
      params.getInjuries().catch(() => null),
    ]);

    const advancedCore = getActiveAdvancedCoreSnapshot();
    const careerHistory = readCareerHistorySnapshotFromDisk();

    const rawTeams: any[] =
      params.s27?.teamsByAbbr instanceof Map
        ? Array.from(params.s27.teamsByAbbr.values())
        : Array.isArray(params.s27?.teams)
        ? params.s27.teams
        : [];
    const rawPlayers: any[] =
      params.s27?.playersById instanceof Map
        ? Array.from(params.s27.playersById.values())
        : Array.isArray(params.s27?.players)
        ? params.s27.players
        : [];

    const teamsInput: ZeroCostEngineInput['teams'] = rawTeams.map((t) => ({
      id: String(t.id || ''),
      name: String(t.name || t.abbreviation || ''),
      abbreviation: String(t.abbreviation || '').toUpperCase(),
      conference: t.conference,
      wins: Number(t.wins || 0),
      losses: Number(t.losses || 0),
      avgPointsFor: Number(t.avgPointsFor || 0),
      avgPointsAgainst: Number(t.avgPointsAgainst || 0),
      netRtg: computeTeamNetRtg(t),
      astPg: computeTeamAstPg(t),
      games: Array.isArray(t.games) ? t.games : [],
    }));

    const playersInput: ZeroCostEngineInput['players'] = rawPlayers.map((p) => ({
      id: String(p.id || ''),
      name: String(p.name || ''),
      teamId: String(p.teamId || ''),
      teamAbbr: String(p.teamAbbr || '').toUpperCase(),
      teamName: p.teamName,
      conference: p.conference,
      position: p.position,
      experienceYears: p.experienceYears,
      fromYear: p.fromYear,
      gamesPlayed: Array.isArray(p.games)
        ? p.games.filter((g: any) => Number(g?.minutes || 0) > 0).length
        : Number(p.gamesPlayed || 0),
      averages: computePlayerAverages(p),
      games: Array.isArray(p.games) ? p.games : [],
    }));

    const payload = buildZeroCostAnalyticsPayload({
      seasonLabel: '2026-27',
      teams: teamsInput,
      players: playersInput,
      advancedCore,
      careerHistory,
      contracts,
      injuries,
    });

    memoryZeroCostCache = {
      expiresAt: Date.now() + ZERO_COST_CACHE_TTL_MS,
      payload,
    };
    return payload;
  })();

  inflightZeroCost = task;
  try {
    return await task;
  } finally {
    if (inflightZeroCost === task) {
      inflightZeroCost = null;
    }
  }
}

export function invalidateZeroCostAnalyticsCache(): void {
  memoryZeroCostCache = null;
}

import { Info } from 'lucide-react';
import type {
  FantasyExcludedGame,
  FantasyGameCorrection,
  FantasyInjurySeverity,
  FantasyManualLeagueState,
  FantasyPlayerInjuryAlert,
  FantasyRosterContract,
  FantasyTeamGameSlot,
  PlayerSummary,
} from '../../types/nba';
import {
  OFFICIAL_LEAGUE_RULES,
  analyzePlayerAvailabilityContext,
  computeOfficialGameFptsBreakdown,
  computePlayerOfficialFantasyStats,
  computeWeeklyLockProjection,
  getFantasyGameExclusion,
} from '../../utils/fantasyScoring';
import {
  addDaysIso,
  getActiveNbaSeasonLabel,
  getEasternTodayIso,
} from '../../utils/staticSchedule';

export type RosterSortKey =
  | 'slot'
  | 'name'
  | 'severity'
  | 'gamesCount'
  | 'seasonTotalFpts'
  | 'seasonAvgFpts'
  | 'last5AvgFpts'
  | 'rawFormulaFpts'
  | 'lockAdjustedFpts'
  | 'action';

export type WaiverSortKey =
  | 'default'
  | 'name'
  | 'seasonTotalFpts'
  | 'seasonAvgFpts'
  | 'gamesNextWeek'
  | 'fpts7d'
  | 'fpts15d'
  | 'fpts30d'
  | 'netWeekGain';

export type WaiverQuickSortMode =
  | 'netGainWeek'
  | 'streamingRole'
  | 'formDelta'
  | 'seasonAvg';

export interface TeamScheduleSummary {
  gamesCount: number;
  b2bCount: number;
  games: FantasyTeamGameSlot[];
}

export interface EnrichedFantasyItem {
  player: PlayerSummary;
  stats: ReturnType<typeof computePlayerOfficialFantasyStats>;
  teamSched: TeamScheduleSummary;
  injury: FantasyPlayerInjuryAlert | null;
  severity: FantasyInjurySeverity;
  availabilityContext: ReturnType<typeof analyzePlayerAvailabilityContext>;
  weekly: ReturnType<typeof computeWeeklyLockProjection>;
}

export interface MyRosterEnrichedItem extends EnrichedFantasyItem {
  slot: FantasyRosterContract['slot'];
}

export interface WeeklyLineupCoverageDay {
  dateIso: string;
  dayShortLabel: string;
  isRemaining: boolean;
  scheduledStartersCount: number;
  playableStartersEst: number;
  atRiskOrOutCount: number;
  isGapDay: boolean;
}

export interface WeeklyLineupCoverageData {
  days: WeeklyLineupCoverageDay[];
  gapDateSet: Set<string>;
  gapDaysSummaryLabel: string;
}

export interface StreamingRoleBreakoutMeta {
  playerId: string;
  radarVerified: boolean;
  radarZScore: number | null;
  minSeason: number;
  minRecent: number;
  minDelta: number;
  usgSeason: number;
  usgRecent: number;
  usgDelta: number;
  promotedToStarter: boolean;
  sustainabilityLabel: string;
  teammateOutName: string | null;
  gapGamesCount: number;
  gapDayShortLabels: string[];
  streamingPriorityScore: number;
}

export interface StreamingRadarAlert {
  item: EnrichedFantasyItem;
  meta: StreamingRoleBreakoutMeta;
  netWeekGain: number;
  netPerGameGain: number;
}

export interface WaiverPoolEntry extends EnrichedFantasyItem {
  roleBreakout: StreamingRoleBreakoutMeta | null;
  netWeekGain: number;
  netPerGameGain: number;
  recentStats: ReturnType<typeof computePlayerRecentWindowStats>;
  nextWeekSched: TeamScheduleSummary | null;
  nextWeekGamesCount: number;
  nextWeekGamesList: FantasyTeamGameSlot[];
}

export interface TradeEvaluationSum {
  seasonFpts: number;
  weightedFpts: number;
  weekFpts: number;
  weekGames: number;
  rosRemainingGames: number;
  rosTotalFpts: number;
  makePts: number;
  missPenaltyPts: number;
  rebPts: number;
  playDefPts: number;
  negPts: number;
}

export interface TradeEvaluationData {
  sendItems: EnrichedFantasyItem[];
  receiveItems: EnrichedFantasyItem[];
  sendSum: TradeEvaluationSum;
  receiveSum: TradeEvaluationSum;
  forcedDropItem: MyRosterEnrichedItem | null;
  addedStreamItem: EnrichedFantasyItem | null;
  netPerGame: number;
  netWeek: number;
  netRosTotalFpts: number;
}

export interface InjuryRotationCardData {
  injItem: EnrichedFantasyItem;
  isOnMyRoster: boolean;
  beneficiaries: EnrichedFantasyItem[];
}

export const OFFICIAL_SCORING_CATEGORIES_ROWS: Array<{
  action: string;
  code: string;
  fptsVal: number;
  fptsDisplay: string;
  tone: 'positive' | 'negative';
  description: string;
}> = [
  {
    action: 'Tiro de campo anotado',
    code: 'FGM',
    fptsVal: 2.0,
    fptsDisplay: '+2.0',
    tone: 'positive',
    description: 'Suma +2.0 por toda canasta en juego (de 2 o de 3 puntos).',
  },
  {
    action: 'Tiro de campo fallado',
    code: 'FGMI',
    fptsVal: -1.0,
    fptsDisplay: '-1.0',
    tone: 'negative',
    description: 'Calculado como FGA − FGM. Un tiro de 2 fallado resta −1.0 neto.',
  },
  {
    action: 'Tiro libre anotado',
    code: 'FTM',
    fptsVal: 1.0,
    fptsDisplay: '+1.0',
    tone: 'positive',
    description: 'Suma +1.0 por cada tiro libre convertido.',
  },
  {
    action: 'Tiro libre fallado',
    code: 'FTMI',
    fptsVal: -1.0,
    fptsDisplay: '-1.0',
    tone: 'negative',
    description: 'Calculado como FTA − FTM. Penaliza la ineficiencia desde la línea.',
  },
  {
    action: 'Triple anotado (Bonus)',
    code: '3PM',
    fptsVal: 1.0,
    fptsDisplay: '+1.0',
    tone: 'positive',
    description:
      'Acumulativo al FGM: cada triple encestado vale +2.0 (FGM) + 1.0 (3PM) = +3.0 FPTS.',
  },
  {
    action: 'Triple fallado (Compensación)',
    code: '3PMI',
    fptsVal: 0.5,
    fptsDisplay: '+0.5',
    tone: 'positive',
    description:
      'Calculado como 3PA − 3PM: suaviza el fallo exterior (−1.0 FGMI + 0.5 3PMI = −0.5 FPTS neto).',
  },
  {
    action: 'Rebote ofensivo',
    code: 'OREB',
    fptsVal: 1.5,
    fptsDisplay: '+1.5',
    tone: 'positive',
    description: 'Premia las segundas oportunidades generadas en aro rival.',
  },
  {
    action: 'Rebote defensivo',
    code: 'DREB',
    fptsVal: 0.75,
    fptsDisplay: '+0.75',
    tone: 'positive',
    description: 'Suma +0.75 FPTS por cada rebote defensivo cerrado.',
  },
  {
    action: 'Asistencia',
    code: 'AST',
    fptsVal: 1.5,
    fptsDisplay: '+1.5',
    tone: 'positive',
    description: 'Suma +1.5 FPTS por pase directo de canasta.',
  },
  {
    action: 'Robo de balón',
    code: 'STL',
    fptsVal: 2.5,
    fptsDisplay: '+2.5',
    tone: 'positive',
    description: 'Alto impacto defensivo por recuperación limpia.',
  },
  {
    action: 'Tapón',
    code: 'BLK',
    fptsVal: 2.5,
    fptsDisplay: '+2.5',
    tone: 'positive',
    description: 'Alto impacto de protección de aro (+2.5 FPTS por tapón).',
  },
  {
    action: 'Pérdida de balón',
    code: 'TO',
    fptsVal: -2.0,
    fptsDisplay: '-2.0',
    tone: 'negative',
    description: 'Resta −2.0 FPTS por cada balón perdido.',
  },
  {
    action: 'Expulsión del partido',
    code: 'EJ',
    fptsVal: -5.0,
    fptsDisplay: '-5.0',
    tone: 'negative',
    description: 'Penalización disciplinaria por descalificación o doble técnica.',
  },
];

export type FantasyTab =
  | 'lineup'
  | 'teams'
  | 'matchup'
  | 'waivers'
  | 'radar'
  | 'trades'
  | 'injuries_rules'
  | 'rules';

export type ManagerModalTab =
  | 'my_team'
  | 'rivals_manager'
  | 'bulk_moves'
  | 'excluded_games'
  | 'backup';

export const STORAGE_FANTASY_PERMANENT_KEY = 'radarnba_fantasy_manual_league_permanent';
export const LEGACY_STORAGE_KEYS = [
  'radarnba_fantasy_espn_445109163_t11_v3',
  'radarnba_fantasy_espn_445109163_t11_v2',
  'radarnba_fantasy_espn_445109163_t11_v1',
];

export const MY_TEAM_BULK_ID = '__MY_TEAM__';

export type BulkOperation =
  | {
      id: string;
      kind: 'waiver_move';
      teamId: string; // '__MY_TEAM__' | 'team_1' | ...
      action: 'swap' | 'add' | 'drop';
      addPlayerId?: string;
      dropPlayerId?: string;
    }
  | {
      id: string;
      kind: 'team_trade';
      teamAId: string; // '__MY_TEAM__' | 'team_1' | ...
      teamBId: string; // '__MY_TEAM__' | 'team_1' | ...
      fromAPlayerIds: string[];
      fromBPlayerIds: string[];
      extraDropAIds: string[];
      extraDropBIds: string[];
    };

export const DEFAULT_RIVAL_COUNT = 12;

export function stripPlayerFromAllRivals(
  rivalRosters: Record<string, string[]>,
  takenRivalIds: string[],
  playerIdToRemove: string
) {
  const nextRivals: Record<string, string[]> = {};
  for (const [k, arr] of Object.entries(rivalRosters || {})) {
    nextRivals[k] = (arr || []).filter((id) => id !== playerIdToRemove);
  }
  const nextTaken = (takenRivalIds || []).filter((id) => id !== playerIdToRemove);
  return { nextRivals, nextTaken };
}

export function normalizeRosterSlots(contracts: FantasyRosterContract[]): FantasyRosterContract[] {
  const unique: FantasyRosterContract[] = [];
  const seen = new Set<string>();
  for (const c of contracts) {
    if (c.playerId && !seen.has(c.playerId) && unique.length < OFFICIAL_LEAGUE_RULES.maxContracts) {
      seen.add(c.playerId);
      const cleanSlot = c.slot === 'bench' ? 'bench' : c.slot === 'ir' ? 'ir' : 'starter';
      unique.push({ playerId: c.playerId, slot: cleanSlot });
    }
  }
  let starterCount = 0;
  return unique.map((c) => {
    if (c.slot === 'starter') {
      if (starterCount < OFFICIAL_LEAGUE_RULES.activeStarters) {
        starterCount += 1;
        return { playerId: c.playerId, slot: 'starter' };
      }
      return { playerId: c.playerId, slot: 'bench' };
    }
    if (c.slot === 'ir') {
      return { playerId: c.playerId, slot: 'ir' };
    }
    return { playerId: c.playerId, slot: 'bench' };
  });
}

export function cloneFantasyLeagueState(state: FantasyManualLeagueState): FantasyManualLeagueState {
  const clonedRivals: Record<string, string[]> = {};
  for (const [k, list] of Object.entries(state.rivalRosters || {})) {
    if (Array.isArray(list)) clonedRivals[k] = [...list];
  }
  return {
    ...state,
    roster: (state.roster || []).map((c) => ({ ...c })),
    rivalRosters: clonedRivals,
    rivalTeamNames: { ...(state.rivalTeamNames || {}) },
    takenRivalIds: [...(state.takenRivalIds || [])],
    gameCorrections: state.gameCorrections ? { ...state.gameCorrections } : undefined,
  };
}

export function simulateLeagueStateWithOperations(
  base: FantasyManualLeagueState,
  ops: BulkOperation[]
): FantasyManualLeagueState {
  if (ops.length === 0) return base;
  const draft = cloneFantasyLeagueState(base);

  const stripEverywhere = (pid: string) => {
    draft.roster = draft.roster.filter((c) => c.playerId !== pid);
    for (const k of Object.keys(draft.rivalRosters)) {
      draft.rivalRosters[k] = (draft.rivalRosters[k] || []).filter((id) => id !== pid);
    }
    draft.takenRivalIds = draft.takenRivalIds.filter((id) => id !== pid);
  };

  const addToTeam = (
    teamId: string,
    pid: string,
    preferredSlot?: FantasyRosterContract['slot']
  ) => {
    if (!pid) return;
    if (teamId === MY_TEAM_BULK_ID) {
      if (!draft.roster.some((c) => c.playerId === pid)) {
        const starterCount = draft.roster.filter((c) => c.slot === 'starter').length;
        const fallbackSlot: FantasyRosterContract['slot'] =
          starterCount < OFFICIAL_LEAGUE_RULES.activeStarters ? 'starter' : 'bench';
        draft.roster.push({ playerId: pid, slot: preferredSlot || fallbackSlot });
      }
      return;
    }
    const list = draft.rivalRosters[teamId] || [];
    if (!list.includes(pid)) {
      draft.rivalRosters[teamId] = [...list, pid];
    }
  };

  for (const op of ops) {
    if (op.kind === 'waiver_move') {
      let droppedSlot: FantasyRosterContract['slot'] | undefined;
      if (op.dropPlayerId) {
        if (op.teamId === MY_TEAM_BULK_ID) {
          droppedSlot = draft.roster.find((c) => c.playerId === op.dropPlayerId)?.slot;
        }
        stripEverywhere(op.dropPlayerId);
      }
      if (op.addPlayerId && op.action !== 'drop') {
        stripEverywhere(op.addPlayerId);
        addToTeam(op.teamId, op.addPlayerId, droppedSlot);
      }
    } else if (op.kind === 'team_trade') {
      const slotMapForMyTeam = new Map<string, FantasyRosterContract['slot']>();
      for (const c of draft.roster) {
        slotMapForMyTeam.set(c.playerId, c.slot);
      }
      const reusedSlotsFromA: Array<FantasyRosterContract['slot']> = op.fromAPlayerIds
        .map((pid) => slotMapForMyTeam.get(pid))
        .filter((s): s is FantasyRosterContract['slot'] => Boolean(s));
      const reusedSlotsFromB: Array<FantasyRosterContract['slot']> = op.fromBPlayerIds
        .map((pid) => slotMapForMyTeam.get(pid))
        .filter((s): s is FantasyRosterContract['slot'] => Boolean(s));

      for (const dropId of [...op.extraDropAIds, ...op.extraDropBIds]) {
        stripEverywhere(dropId);
      }
      for (const pid of op.fromAPlayerIds) {
        stripEverywhere(pid);
      }
      for (const pid of op.fromBPlayerIds) {
        stripEverywhere(pid);
      }
      op.fromAPlayerIds.forEach((pid, idx) => {
        const pref = op.teamBId === MY_TEAM_BULK_ID ? reusedSlotsFromB[idx] : undefined;
        addToTeam(op.teamBId, pid, pref);
      });
      op.fromBPlayerIds.forEach((pid, idx) => {
        const pref = op.teamAId === MY_TEAM_BULK_ID ? reusedSlotsFromA[idx] : undefined;
        addToTeam(op.teamAId, pid, pref);
      });
    }
  }

  draft.roster = normalizeRosterSlots(draft.roster);
  return draft;
}

export function parseStoredFantasyState(
  rawJson: string | null,
  fallbackUpdatedAt: number
): FantasyManualLeagueState | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const myTeamName =
      typeof parsed.myTeamName === 'string' && parsed.myTeamName.trim()
        ? parsed.myTeamName.trim().slice(0, 80)
        : 'Mi Equipo Fantasy';

    const rawRoster: FantasyRosterContract[] = Array.isArray(parsed.roster)
      ? parsed.roster
          .filter(
            (r): r is FantasyRosterContract =>
              Boolean(r && typeof (r as FantasyRosterContract).playerId === 'string')
          )
          .map((r) => ({
            playerId: String(r.playerId).trim(),
            slot: r.slot === 'bench' ? 'bench' : 'starter',
          }))
      : [];

    const takenRivalIds = Array.isArray(parsed.takenRivalIds)
      ? Array.from(new Set(parsed.takenRivalIds.map((x) => String(x || '').trim()).filter(Boolean)))
      : [];

    const rivalRosters: Record<string, string[]> = {};
    if (parsed.rivalRosters && typeof parsed.rivalRosters === 'object') {
      for (const [k, v] of Object.entries(parsed.rivalRosters as Record<string, unknown>)) {
        if (/^team_\d+$/.test(k) && Array.isArray(v)) {
          rivalRosters[k] = Array.from(
            new Set(v.map((x) => String(x || '').trim()).filter(Boolean))
          );
        } else if (Array.isArray(v) && k.trim()) {
          // Migrate any legacy non-canonical key if present
          const numMatch = k.match(/(\d+)/);
          const normKey = numMatch ? `team_${numMatch[1]}` : 'team_1';
          const prev = rivalRosters[normKey] || [];
          rivalRosters[normKey] = Array.from(
            new Set([...prev, ...v.map((x) => String(x || '').trim()).filter(Boolean)])
          );
        }
      }
    }

    const rivalTeamNames: Record<string, string> = {};
    if (parsed.rivalTeamNames && typeof parsed.rivalTeamNames === 'object') {
      for (const [k, v] of Object.entries(parsed.rivalTeamNames as Record<string, unknown>)) {
        if (typeof v !== 'string') continue;
        if (/^team_\d+$/.test(k)) {
          rivalTeamNames[k] = v.slice(0, 80);
        } else {
          const numMatch = k.match(/(\d+)/);
          if (numMatch) {
            const normKey = `team_${numMatch[1]}`;
            if (!rivalTeamNames[normKey]) rivalTeamNames[normKey] = v.slice(0, 80);
          }
        }
      }
    }

    const gameCorrections: Record<string, FantasyGameCorrection> = {};
    if (parsed.gameCorrections && typeof parsed.gameCorrections === 'object') {
      for (const [k, v] of Object.entries(parsed.gameCorrections as Record<string, unknown>)) {
        if (!k || !v || typeof v !== 'object') continue;
        const delta =
          typeof (v as { fptsDelta?: unknown }).fptsDelta === 'number' &&
          Number.isFinite((v as { fptsDelta: number }).fptsDelta)
            ? (v as { fptsDelta: number }).fptsDelta
            : 0;
        const reason =
          typeof (v as { reason?: unknown }).reason === 'string'
            ? (v as { reason: string }).reason.slice(0, 150)
            : '';
        if (Math.abs(delta) > 0.001 || reason) {
          gameCorrections[k] = {
            fptsDelta: Number(delta.toFixed(2)),
            reason,
            updatedAt:
              typeof (v as { updatedAt?: unknown }).updatedAt === 'number'
                ? (v as { updatedAt: number }).updatedAt
                : Date.now(),
          };
        }
      }
    }

    // Default seed for Ajay Mitchell vs Denver (+2.5 FPTS to match official ESPN 213.25)
    if (!gameCorrections['1642349:0022600007'] && !gameCorrections['1642349:2026-10-22']) {
      gameCorrections['1642349:0022600007'] = {
        fptsDelta: 2.5,
        reason: '6 stocks en ESPN/BBRef vs 5 en NBA.com (+2.5 FPTS)',
        updatedAt: Date.now(),
      };
      gameCorrections['1642349:2026-10-22'] = {
        fptsDelta: 2.5,
        reason: '6 stocks en ESPN/BBRef vs 5 en NBA.com (+2.5 FPTS)',
        updatedAt: Date.now(),
      };
    }

    const excludedGames: Record<string, FantasyExcludedGame> = {};
    if (parsed.excludedGames && typeof parsed.excludedGames === 'object') {
      for (const [k, v] of Object.entries(parsed.excludedGames as Record<string, unknown>)) {
        if (!k || !v || typeof v !== 'object') continue;
        const item = v as Record<string, unknown>;
        const eventId = String(item.eventId || k).trim().slice(0, 48);
        if (!eventId) continue;
        const date = typeof item.date === 'string' ? item.date.trim().slice(0, 20) : '';
        const awayAbbr =
          typeof item.awayAbbr === 'string' && item.awayAbbr.trim()
            ? item.awayAbbr.trim().toUpperCase().slice(0, 10)
            : undefined;
        const homeAbbr =
          typeof item.homeAbbr === 'string' && item.homeAbbr.trim()
            ? item.homeAbbr.trim().toUpperCase().slice(0, 10)
            : undefined;
        const reason =
          typeof item.reason === 'string' && item.reason.trim()
            ? item.reason.trim().slice(0, 140)
            : 'Partido excluido del Fantasy';
        excludedGames[eventId] = {
          eventId,
          date,
          ...(awayAbbr ? { awayAbbr } : {}),
          ...(homeAbbr ? { homeAbbr } : {}),
          reason,
          excludedAt:
            typeof item.excludedAt === 'number' && Number.isFinite(item.excludedAt)
              ? item.excludedAt
              : Date.now(),
        };
      }
    }

    const updatedAt =
      typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
        ? parsed.updatedAt
        : fallbackUpdatedAt;

    return {
      updatedAt,
      myTeamName,
      roster: normalizeRosterSlots(rawRoster),
      takenRivalIds,
      rivalRosters,
      rivalTeamNames,
      gameCorrections,
      excludedGames,
    };
  } catch {
    return null;
  }
}

export function hasAnyUserLeagueData(st: FantasyManualLeagueState | null | undefined): boolean {
  if (!st) return false;
  if (st.roster.length > 0) return true;
  if (st.takenRivalIds.length > 0) return true;
  if (st.myTeamName && st.myTeamName !== 'Mi Equipo Fantasy') return true;
  if (Object.values(st.rivalRosters || {}).some((arr) => Array.isArray(arr) && arr.length > 0)) {
    return true;
  }
  if (Object.values(st.rivalTeamNames || {}).some((n) => Boolean(n && n.trim()))) {
    return true;
  }
  if (st.gameCorrections && Object.keys(st.gameCorrections).length > 0) {
    return true;
  }
  if (st.excludedGames && Object.keys(st.excludedGames).length > 0) {
    return true;
  }
  return false;
}

export function loadInitialFantasyLeagueState(): FantasyManualLeagueState {
  try {
    const permanentRaw = localStorage.getItem(STORAGE_FANTASY_PERMANENT_KEY);
    const permanentParsed = parseStoredFantasyState(permanentRaw, 1);
    if (permanentParsed && (hasAnyUserLeagueData(permanentParsed) || permanentParsed.updatedAt > 0)) {
      return permanentParsed;
    }

    // Migrate seamlessly from any previous versioned key so existing saved data is never lost
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const legacyRaw = localStorage.getItem(legacyKey);
      const migrated = parseStoredFantasyState(legacyRaw, Date.now());
      if (migrated && hasAnyUserLeagueData(migrated)) {
        localStorage.setItem(STORAGE_FANTASY_PERMANENT_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch {
    // Ignore storage errors
  }

  return {
    updatedAt: 0,
    myTeamName: 'Mi Equipo Fantasy',
    roster: [],
    takenRivalIds: [],
    rivalRosters: {},
    rivalTeamNames: {},
    gameCorrections: {
      '1642349:0022600007': {
        fptsDelta: 2.5,
        reason: '6 stocks en ESPN/BBRef vs 5 en NBA.com (+2.5 FPTS)',
        updatedAt: Date.now(),
      },
      '1642349:2026-10-22': {
        fptsDelta: 2.5,
        reason: '6 stocks en ESPN/BBRef vs 5 en NBA.com (+2.5 FPTS)',
        updatedAt: Date.now(),
      },
    },
    excludedGames: {},
  };
}

export function renderScheduleInfoIcon(teamSched: {
  gamesCount: number;
  b2bCount: number;
  games: FantasyTeamGameSlot[];
}) {
  if (!teamSched || !teamSched.games || teamSched.games.length === 0) {
    return <span className="text-[10px] text-slate-500 font-mono">Sin partidos</span>;
  }
  const formatGameLabel = (g: FantasyTeamGameSlot) =>
    g.isPendingCup
      ? `${g.dayShortEs || g.dateIso} Copa (Por def.)`
      : `${g.dayShortEs || g.dateIso} ${g.isHome ? 'vs' : '@'}${g.opponentAbbr}`;

  const summaryTooltip = teamSched.games.map(formatGameLabel).join(' · ');

  return (
    <div className="relative group/sched inline-flex items-center">
      <button
        type="button"
        className="p-0.5 rounded text-slate-400 hover:text-orange-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/75 dark:focus-visible:ring-amber-400/75 transition-colors cursor-help"
        title={summaryTooltip}
        aria-label="Ver detalle de partidos de la semana"
      >
        <Info className="w-3.5 h-3.5" />
      </button>
      <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 hidden group-hover/sched:flex flex-col z-[80] w-56 p-2.5 rounded-lg bg-[#0F172A] border border-[#1E293B] shadow-2xl text-[11px] pointer-events-none">
        <div className="flex items-center justify-between pb-1.5 border-b border-[#1E293B] mb-1.5">
          <span className="font-bold text-orange-400 text-xs">Partidos Semana</span>
          <span className="font-mono text-[10px] text-slate-400">
            {teamSched.gamesCount} PJ{teamSched.b2bCount > 0 ? ` · ${teamSched.b2bCount} B2B` : ''}
          </span>
        </div>
        <div className="space-y-1 text-[11px]">
          {teamSched.games.map((g, idx) => (
            <div
              key={`${g.gameId || idx}-${g.dateIso}-${g.opponentAbbr}`}
              className="flex items-center justify-between font-mono gap-2"
            >
              <span className="text-slate-400 shrink-0">{g.dayShortEs || g.dateIso}</span>
              {g.isPendingCup ? (
                <span
                  className="text-amber-300 font-semibold truncate"
                  title={g.cupLabel || 'Copa NBA por definir'}
                >
                  Copa (Por def.)
                </span>
              ) : (
                <span
                  className={
                    g.isHome ? 'text-emerald-400 font-semibold' : 'text-slate-200 font-medium'
                  }
                >
                  {g.isHome ? 'vs ' : '@ '}
                  {g.opponentAbbr}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export const renderScheduleBadges = renderScheduleInfoIcon;

export const WAIVER_QUICK_FILTERS = [
  {
    id: 'netGainWeek' as const,
    label: 'Ganancia Semanal',
    info: 'Ordena los agentes libres por los puntos netos adicionales (+FPTS) que sumarían a tu alineación en la semana activa en comparación con cortar a tu jugador prescindible.',
  },
  {
    id: 'streamingRole' as const,
    label: 'Streaming Rol/Huecos',
    info: 'Prioriza agentes libres que cubren días con huecos en tu quinteto titular y además se benefician de aumento de minutos/uso por bajas de titulares en su equipo NBA.',
  },
  {
    id: 'formDelta' as const,
    label: 'Explosión Últ. 5 PJ',
    info: 'Ordena por el mejor momento de forma reciente: diferencia positiva entre el promedio de sus últimos 5 partidos y su media global de la temporada.',
  },
  {
    id: 'seasonAvg' as const,
    label: 'Media FPTS/PJ',
    info: 'Ordena por el promedio oficial de puntos Fantasy por partido disputado a lo largo de toda la temporada activa.',
  },
] as const;

export const round2 = (val: number): number => Math.round(val * 100) / 100;

export function computePlayerRecentWindowStats(
  player: PlayerSummary,
  gameCorrections?: Record<string, { fptsDelta: number; reason?: string }>,
  leagueLatestDateIso?: string,
  excludedGames?: Record<string, FantasyExcludedGame>
) {
  const activeSeason = getActiveNbaSeasonLabel();
  const allGames = player.games || [];
  const gActive = allGames.filter((g) => g.seasonLabel === activeSeason);
  const gamesDesc = [...gActive].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const evaluatedGames = gamesDesc.map((g) => {
    const base = computeOfficialGameFptsBreakdown(g, 0);
    const exclusion = getFantasyGameExclusion(g.eventId, excludedGames);
    const corr =
      gameCorrections?.[`${player.id}:${g.eventId}`] ||
      gameCorrections?.[`${player.id}:${g.date}`];
    const totalFpts = exclusion
      ? 0
      : corr && typeof corr.fptsDelta === 'number' && Number.isFinite(corr.fptsDelta)
        ? round2(base.totalFpts + corr.fptsDelta)
        : base.totalFpts;
    return {
      game: g,
      totalFpts,
      rawFpts: base.totalFpts,
      excluded: exclusion,
      breakdown: base,
    };
  });

  const todayEt = getEasternTodayIso();
  // Anchor on today if games for today are already in the feed; otherwise anchor on yesterday (the last completed slate)
  // so 7D/15D/30D always span 7/15/30 full NBA slate days rather than dropping 7-day-old games before tonight's tip-off.
  const refDateIso =
    leagueLatestDateIso && leagueLatestDateIso >= todayEt ? todayEt : addDaysIso(todayEt, -1);
  const d7Iso = addDaysIso(refDateIso, -6);
  const d15Iso = addDaysIso(refDateIso, -14);
  const d30Iso = addDaysIso(refDateIso, -29);

  const countable = evaluatedGames.filter((x) => !x.excluded);
  const games7d = countable.filter((x) => x.game.date >= d7Iso && x.game.date <= refDateIso);
  const games15d = countable.filter((x) => x.game.date >= d15Iso && x.game.date <= refDateIso);
  const games30d = countable.filter((x) => x.game.date >= d30Iso && x.game.date <= refDateIso);

  const sumFpts = (arr: typeof evaluatedGames) =>
    arr.reduce((acc, curr) => acc + curr.totalFpts, 0);

  const total7d = round2(sumFpts(games7d));
  const avg7d = games7d.length > 0 ? round2(total7d / games7d.length) : 0;

  const total15d = round2(sumFpts(games15d));
  const avg15d = games15d.length > 0 ? round2(total15d / games15d.length) : 0;

  const total30d = round2(sumFpts(games30d));
  const avg30d = games30d.length > 0 ? round2(total30d / games30d.length) : 0;

  return {
    gamesDesc: evaluatedGames,
    stats7d: { total: total7d, count: games7d.length, avg: avg7d },
    stats15d: { total: total15d, count: games15d.length, avg: avg15d },
    stats30d: { total: total30d, count: games30d.length, avg: avg30d },
  };
}

/**
 * Fusiona los jugadores con partidos en la temporada activa con el directorio completo
 * de plantillas NBA (incluyendo lesionados o recién incorporados con 0 PJ en 2026-27,
 * como Donte DiVincenzo, Jimmy Butler III o Bradley Beal).
 */
export function mergeFantasyRosterDirectory(
  basePlayers: PlayerSummary[],
  rosterPlayers?: PlayerSummary[] | null
): PlayerSummary[] {
  if (!Array.isArray(rosterPlayers) || rosterPlayers.length === 0) {
    return basePlayers;
  }
  const seenIds = new Set<string>();
  const merged: PlayerSummary[] = [];
  for (const p of basePlayers) {
    if (!p?.id || seenIds.has(p.id)) continue;
    seenIds.add(p.id);
    merged.push(p);
  }
  for (const rp of rosterPlayers) {
    if (!rp?.id || !rp.name || seenIds.has(rp.id)) continue;
    if (!rp.teamAbbr || rp.teamAbbr === 'NBA') continue;
    seenIds.add(rp.id);
    merged.push({
      ...rp,
      games: Array.isArray(rp.games) ? rp.games : [],
    });
  }
  return merged;
}

function boundedLevenshtein(a: string, b: string, maxDist: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

/**
 * Coincidencia flexible para el buscador de agentes libres:
 * acepta coincidencia exacta de subcadena y tolera pequeños errores tipográficos
 * en apellidos largos (p. ej. "DiVicenzo" encuentra "Donte DiVincenzo").
 */
export function matchesFantasySearchQuery(
  haystackNorm: string,
  queryNorm: string
): boolean {
  if (!queryNorm) return true;
  if (haystackNorm.includes(queryNorm)) return true;

  const queryTokens = queryNorm.split(/\s+/).filter(Boolean);
  if (queryTokens.length === 0) return true;
  const hayTokens = haystackNorm.split(/\s+/).filter(Boolean);

  return queryTokens.every((qt) => {
    if (haystackNorm.includes(qt)) return true;
    if (qt.length < 5) return false;
    const maxDist = qt.length >= 8 ? 2 : 1;
    return hayTokens.some((ht) => {
      if (ht.includes(qt)) return true;
      if (ht.length < 4) return false;
      if (boundedLevenshtein(qt, ht, maxDist) <= maxDist) return true;
      // Allow prefix typo match (e.g. user still typing surname)
      if (ht.length > qt.length && qt.length >= 6) {
        const prefix = ht.slice(0, qt.length);
        if (boundedLevenshtein(qt, prefix, 1) <= 1) return true;
      }
      return false;
    });
  });
}


import type {
  PlayerGameLog,
  PlayerSummary,
  TeamGameLog,
  TeamSummary,
} from '../types/nba';

export type ScoutingEntityType = 'player' | 'team';
export type ScoutingRuleScope = 'watchlist' | 'all' | 'specific';
export type ScoutingConditionType = 'streak' | 'windowAvg' | 'roleDelta';
export type ScoutingComparator = 'gte' | 'lte';
export type ScoutingWindowSize = 3 | 5 | 10;

export type ScoutingPlayerMetricKey =
  | 'minutes'
  | 'points'
  | 'rebounds'
  | 'assists'
  | 'fg3m'
  | 'stocks'
  | 'pra'
  | 'tsPct'
  | 'gameScore'
  | 'turnovers';

export type ScoutingTeamMetricKey =
  | 'winStreak'
  | 'lossStreak'
  | 'winPct'
  | 'pointsFor'
  | 'pointsAgainst'
  | 'differential'
  | 'offRtg'
  | 'defRtg'
  | 'netRtg';

export type ScoutingMetricKey = ScoutingPlayerMetricKey | ScoutingTeamMetricKey;

export interface ScoutingRule {
  id: string;
  name: string;
  enabled: boolean;
  entityType: ScoutingEntityType;
  scope: ScoutingRuleScope;
  targetEntityId?: string;
  targetEntityLabel?: string;
  conditionType: ScoutingConditionType;
  metric: ScoutingMetricKey;
  comparator: ScoutingComparator;
  threshold: number;
  windowSize: ScoutingWindowSize;
  streakLength: number; // 2..10
  minSeasonGames?: number;
  createdAt: number;
}

export interface ScoutingRuleMatch {
  id: string;
  ruleId: string;
  ruleName: string;
  entityType: ScoutingEntityType;
  entityId: string;
  entityName: string;
  teamAbbr: string;
  position?: string;
  metric: ScoutingMetricKey;
  metricLabel: string;
  headline: string;
  detail: string;
  value: number;
  baselineValue: number | null;
  deltaValue: number | null;
  severity: 'high' | 'medium';
  lastGameDate: string;
  isInWatchlist: boolean;
}

export interface ScoutingMetricOption {
  key: ScoutingMetricKey;
  entityType: ScoutingEntityType;
  label: string;
  shortLabel: string;
  unit: string;
  decimals: number;
  supportedConditions: ScoutingConditionType[];
  defaultThreshold: Record<ScoutingConditionType, number>;
  step: number;
}

export const SCOUTING_PLAYER_METRICS: ScoutingMetricOption[] = [
  {
    key: 'minutes',
    entityType: 'player',
    label: 'Minutos (MIN)',
    shortLabel: 'MIN',
    unit: 'MIN',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 30, windowAvg: 32, roleDelta: 5 },
    step: 1,
  },
  {
    key: 'points',
    entityType: 'player',
    label: 'Puntos (PTS)',
    shortLabel: 'PTS',
    unit: 'PTS',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 25, windowAvg: 25, roleDelta: 5 },
    step: 1,
  },
  {
    key: 'rebounds',
    entityType: 'player',
    label: 'Rebotes (REB)',
    shortLabel: 'REB',
    unit: 'REB',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 10, windowAvg: 10, roleDelta: 3 },
    step: 0.5,
  },
  {
    key: 'assists',
    entityType: 'player',
    label: 'Asistencias (AST)',
    shortLabel: 'AST',
    unit: 'AST',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 8, windowAvg: 8, roleDelta: 2.5 },
    step: 0.5,
  },
  {
    key: 'fg3m',
    entityType: 'player',
    label: 'Triples anotados (3PM)',
    shortLabel: '3PM',
    unit: '3PM',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 3, windowAvg: 3.5, roleDelta: 1.2 },
    step: 0.5,
  },
  {
    key: 'stocks',
    entityType: 'player',
    label: 'Robos + Tapones (Stocks)',
    shortLabel: 'Stocks',
    unit: 'STK',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 3, windowAvg: 3, roleDelta: 1.2 },
    step: 0.5,
  },
  {
    key: 'pra',
    entityType: 'player',
    label: 'PRA (PTS+REB+AST)',
    shortLabel: 'PRA',
    unit: 'PRA',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 35, windowAvg: 40, roleDelta: 8 },
    step: 1,
  },
  {
    key: 'tsPct',
    entityType: 'player',
    label: 'True Shooting % (TS%)',
    shortLabel: 'TS%',
    unit: '%',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 62, windowAvg: 65, roleDelta: 6 },
    step: 1,
  },
  {
    key: 'gameScore',
    entityType: 'player',
    label: 'Game Score (GmSc)',
    shortLabel: 'GmSc',
    unit: 'GmSc',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 20, windowAvg: 22, roleDelta: 5 },
    step: 1,
  },
  {
    key: 'turnovers',
    entityType: 'player',
    label: 'Pérdidas (PER)',
    shortLabel: 'PER',
    unit: 'PER',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 4, windowAvg: 4, roleDelta: 1.5 },
    step: 0.5,
  },
];

export const SCOUTING_TEAM_METRICS: ScoutingMetricOption[] = [
  {
    key: 'lossStreak',
    entityType: 'team',
    label: 'Racha de derrotas seguidas',
    shortLabel: 'Derrotas seg.',
    unit: 'PJ',
    decimals: 0,
    supportedConditions: ['streak'],
    defaultThreshold: { streak: 2, windowAvg: 2, roleDelta: 0 },
    step: 1,
  },
  {
    key: 'winStreak',
    entityType: 'team',
    label: 'Racha de victorias seguidas',
    shortLabel: 'Victorias seg.',
    unit: 'PJ',
    decimals: 0,
    supportedConditions: ['streak'],
    defaultThreshold: { streak: 4, windowAvg: 4, roleDelta: 0 },
    step: 1,
  },
  {
    key: 'netRtg',
    entityType: 'team',
    label: 'Net Rating (NetRtg)',
    shortLabel: 'NetRtg',
    unit: 'NetRtg',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 6, windowAvg: 8, roleDelta: 6 },
    step: 1,
  },
  {
    key: 'offRtg',
    entityType: 'team',
    label: 'Rating Ofensivo (OffRtg)',
    shortLabel: 'OffRtg',
    unit: 'OffRtg',
    decimals: 1,
    supportedConditions: ['windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 118, windowAvg: 120, roleDelta: 5 },
    step: 1,
  },
  {
    key: 'defRtg',
    entityType: 'team',
    label: 'Rating Defensivo (DefRtg)',
    shortLabel: 'DefRtg',
    unit: 'DefRtg',
    decimals: 1,
    supportedConditions: ['windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 108, windowAvg: 108, roleDelta: -5 },
    step: 1,
  },
  {
    key: 'pointsFor',
    entityType: 'team',
    label: 'Puntos anotados (PF)',
    shortLabel: 'PTS favor',
    unit: 'PTS',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 120, windowAvg: 120, roleDelta: 6 },
    step: 1,
  },
  {
    key: 'pointsAgainst',
    entityType: 'team',
    label: 'Puntos encajados (PA)',
    shortLabel: 'PTS contra',
    unit: 'PTS',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 120, windowAvg: 120, roleDelta: 6 },
    step: 1,
  },
  {
    key: 'differential',
    entityType: 'team',
    label: 'Diferencial de puntos (Dif.)',
    shortLabel: 'Dif.',
    unit: 'PTS',
    decimals: 1,
    supportedConditions: ['streak', 'windowAvg', 'roleDelta'],
    defaultThreshold: { streak: 10, windowAvg: 8, roleDelta: 6 },
    step: 1,
  },
  {
    key: 'winPct',
    entityType: 'team',
    label: '% Victorias en tramo',
    shortLabel: '%V',
    unit: '%',
    decimals: 0,
    supportedConditions: ['windowAvg'],
    defaultThreshold: { streak: 80, windowAvg: 80, roleDelta: 15 },
    step: 5,
  },
];

export const ALL_SCOUTING_METRICS: ScoutingMetricOption[] = [
  ...SCOUTING_PLAYER_METRICS,
  ...SCOUTING_TEAM_METRICS,
];

export function getScoutingMetricOption(
  metric: ScoutingMetricKey
): ScoutingMetricOption {
  return (
    ALL_SCOUTING_METRICS.find((m) => m.key === metric) ??
    SCOUTING_PLAYER_METRICS[0]
  );
}

export function getMetricsForEntityAndCondition(
  entityType: ScoutingEntityType,
  conditionType: ScoutingConditionType
): ScoutingMetricOption[] {
  const pool =
    entityType === 'player' ? SCOUTING_PLAYER_METRICS : SCOUTING_TEAM_METRICS;
  return pool.filter((m) => m.supportedConditions.includes(conditionType));
}

export interface ScoutingRulePreset {
  id: string;
  label: string;
  description: string;
  rule: Omit<ScoutingRule, 'id' | 'createdAt'>;
}

export const SCOUTING_RULE_PRESETS: ScoutingRulePreset[] = [
  {
    id: 'preset-rotation-surge',
    label: 'Despegue en rotación (+5 MIN)',
    description: 'Jugador seguido que sube +5 MIN en L5 frente a su media de temporada.',
    rule: {
      name: 'Despegue en rotación (+5 MIN en L5)',
      enabled: true,
      entityType: 'player',
      scope: 'watchlist',
      conditionType: 'roleDelta',
      metric: 'minutes',
      comparator: 'gte',
      threshold: 5,
      windowSize: 5,
      streakLength: 3,
    },
  },
  {
    id: 'preset-30min-streak',
    label: '≥30 MIN en 3 seguidos',
    description: 'Jugador de Mi NBA consolidado en pista ≥30 minutos en 3 partidos consecutivos.',
    rule: {
      name: 'Consolidado ≥30 MIN (3 PJ seguidos)',
      enabled: true,
      entityType: 'player',
      scope: 'watchlist',
      conditionType: 'streak',
      metric: 'minutes',
      comparator: 'gte',
      threshold: 30,
      windowSize: 5,
      streakLength: 3,
    },
  },
  {
    id: 'preset-hot-hand-ts',
    label: 'Mano caliente (TS% ≥65% L5)',
    description: 'Jugador de Mi NBA con eficiencia real de tiro ≥65% en sus últimos 5 partidos.',
    rule: {
      name: 'Mano caliente (TS% ≥65% en L5)',
      enabled: true,
      entityType: 'player',
      scope: 'watchlist',
      conditionType: 'windowAvg',
      metric: 'tsPct',
      comparator: 'gte',
      threshold: 65,
      windowSize: 5,
      streakLength: 3,
    },
  },
  {
    id: 'preset-three-point-streak',
    label: '≥3 triples en 3 seguidos',
    description: 'Jugador de Mi NBA encadenando al menos 3 partidos seguidos con ≥3 triples.',
    rule: {
      name: 'Volumen exterior (≥3 3PM en 3 seguidos)',
      enabled: true,
      entityType: 'player',
      scope: 'watchlist',
      conditionType: 'streak',
      metric: 'fg3m',
      comparator: 'gte',
      threshold: 3,
      windowSize: 5,
      streakLength: 3,
    },
  },
  {
    id: 'preset-team-slump',
    label: 'Equipo en bache (≥2 derrotas)',
    description: 'Franquicia seguida que acumula 2 o más derrotas consecutivas.',
    rule: {
      name: 'Alerta de bache (≥2 derrotas seguidas)',
      enabled: true,
      entityType: 'team',
      scope: 'watchlist',
      conditionType: 'streak',
      metric: 'lossStreak',
      comparator: 'gte',
      threshold: 2,
      windowSize: 5,
      streakLength: 2,
    },
  },
  {
    id: 'preset-league-breakout',
    label: 'Radar Liga: +6 MIN y rol en alza',
    description: 'Detecta en toda la NBA jugadores que ganan +6 MIN en L5 (ideal Fantasy/Waivers).',
    rule: {
      name: 'Radar Liga: Despegue +6 MIN en L5',
      enabled: true,
      entityType: 'player',
      scope: 'all',
      conditionType: 'roleDelta',
      metric: 'minutes',
      comparator: 'gte',
      threshold: 6,
      windowSize: 5,
      streakLength: 3,
    },
  },
];

export const SCOUTING_RULES_STORAGE_KEY = 'radarnba_scouting_rules_v1';

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function compareValue(
  actual: number,
  comparator: ScoutingComparator,
  threshold: number
): boolean {
  if (!Number.isFinite(actual) || !Number.isFinite(threshold)) return false;
  return comparator === 'gte' ? actual >= threshold - 1e-6 : actual <= threshold + 1e-6;
}

function sortGamesNewestFirst<T extends { date?: string }>(games: T[]): T[] {
  return [...(games || [])].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );
}

function readPlayerGameMetric(
  g: PlayerGameLog,
  metric: ScoutingPlayerMetricKey
): number {
  switch (metric) {
    case 'minutes':
      return Number(g.minutes || 0);
    case 'points':
      return Number(g.points || 0);
    case 'rebounds':
      return Number(g.rebounds || 0);
    case 'assists':
      return Number(g.assists || 0);
    case 'fg3m':
      return Number(g.fg3m || 0);
    case 'stocks':
      return Number(g.stocks ?? Number(g.steals || 0) + Number(g.blocks || 0));
    case 'pra':
      return Number(
        g.pra ??
          Number(g.points || 0) +
            Number(g.rebounds || 0) +
            Number(g.assists || 0)
      );
    case 'tsPct': {
      const fga = Number(g.fga || 0);
      const fta = Number(g.fta || 0);
      const tsa = fga + 0.44 * fta;
      if (tsa > 0) return round1((Number(g.points || 0) / (2 * tsa)) * 100);
      return Number(g.tsPct || 0);
    }
    case 'gameScore':
      return Number(g.gameScore || 0);
    case 'turnovers':
      return Number(g.turnovers || 0);
  }
}

function computePlayerWindowMetric(
  games: PlayerGameLog[],
  metric: ScoutingPlayerMetricKey
): number {
  if (games.length === 0) return 0;
  if (metric === 'tsPct') {
    let pts = 0;
    let tsa = 0;
    for (const g of games) {
      pts += Number(g.points || 0);
      tsa += Number(g.fga || 0) + 0.44 * Number(g.fta || 0);
    }
    return tsa > 0 ? round1((pts / (2 * tsa)) * 100) : 0;
  }
  const sum = games.reduce((acc, g) => acc + readPlayerGameMetric(g, metric), 0);
  return round1(sum / games.length);
}

function readTeamGameMetric(
  g: TeamGameLog,
  metric: ScoutingTeamMetricKey
): number {
  switch (metric) {
    case 'pointsFor':
      return Number(g.pointsFor || 0);
    case 'pointsAgainst':
      return Number(g.pointsAgainst || 0);
    case 'differential':
      return Number(g.pointsFor || 0) - Number(g.pointsAgainst || 0);
    case 'offRtg':
      return Number(g.offRtg || g.pointsFor || 0);
    case 'defRtg':
      return Number(g.defRtg || g.pointsAgainst || 0);
    case 'netRtg': {
      if (typeof g.netRtg === 'number' && Number.isFinite(g.netRtg)) {
        return g.netRtg;
      }
      return Number(g.pointsFor || 0) - Number(g.pointsAgainst || 0);
    }
    case 'winPct':
      return g.result === 'W' ? 100 : 0;
    case 'winStreak':
      return g.result === 'W' ? 1 : 0;
    case 'lossStreak':
      return g.result === 'L' ? 1 : 0;
  }
}

function computeTeamWindowMetric(
  games: TeamGameLog[],
  metric: ScoutingTeamMetricKey
): number {
  if (games.length === 0) return 0;
  if (metric === 'winPct') {
    const wins = games.filter((g) => g.result === 'W').length;
    return Math.round((wins / games.length) * 100);
  }
  if (metric === 'offRtg' || metric === 'defRtg' || metric === 'netRtg') {
    let ptsFor = 0;
    let ptsAgainst = 0;
    let poss = 0;
    for (const g of games) {
      ptsFor += Number(g.pointsFor || 0);
      ptsAgainst += Number(g.pointsAgainst || 0);
      const estPoss =
        typeof g.poss === 'number' && g.poss > 40
          ? g.poss
          : Number(g.fga || 86) -
            Number(g.oreb || 10) +
            Number(g.tov || 13) +
            0.44 * Number(g.fta || 22);
      poss += Math.max(70, estPoss);
    }
    const off = poss > 0 ? (ptsFor / poss) * 100 : 112;
    const def = poss > 0 ? (ptsAgainst / poss) * 100 : 112;
    if (metric === 'offRtg') return round1(off);
    if (metric === 'defRtg') return round1(def);
    return round1(off - def);
  }
  const sum = games.reduce((acc, g) => acc + readTeamGameMetric(g, metric), 0);
  return round1(sum / games.length);
}

function formatMetricVal(metric: ScoutingMetricKey, val: number): string {
  const opt = getScoutingMetricOption(metric);
  if (opt.unit === '%') return `${val.toFixed(opt.decimals)}%`;
  if (opt.decimals === 0) return String(Math.round(val));
  return val.toFixed(opt.decimals);
}

function formatSignedVal(metric: ScoutingMetricKey, val: number): string {
  const opt = getScoutingMetricOption(metric);
  const sign = val > 0 ? '+' : '';
  if (opt.unit === '%') return `${sign}${val.toFixed(opt.decimals)}%`;
  return `${sign}${val.toFixed(opt.decimals)}`;
}

export function formatScoutingRuleFormula(rule: ScoutingRule): string {
  const opt = getScoutingMetricOption(rule.metric);
  const op = rule.comparator === 'gte' ? '≥' : '≤';
  const scopeText =
    rule.scope === 'watchlist'
      ? rule.entityType === 'player'
        ? 'Jugadores de Mi NBA'
        : 'Equipos de Mi NBA'
      : rule.scope === 'specific'
      ? rule.targetEntityLabel || 'Entidad concreta'
      : rule.entityType === 'player'
      ? 'Toda la liga (Jugadores)'
      : 'Toda la liga (Equipos)';

  if (rule.entityType === 'team' && (rule.metric === 'winStreak' || rule.metric === 'lossStreak')) {
    const kind = rule.metric === 'winStreak' ? 'victorias seguidas' : 'derrotas seguidas';
    return `${scopeText} · ≥ ${Math.max(2, Math.round(rule.threshold || rule.streakLength))} ${kind}`;
  }

  if (rule.conditionType === 'streak') {
    return `${scopeText} · ${opt.shortLabel} ${op} ${formatMetricVal(rule.metric, rule.threshold)} en ${rule.streakLength} PJ seguidos`;
  }

  if (rule.conditionType === 'roleDelta') {
    return `${scopeText} · Δ ${opt.shortLabel} ${op} ${formatSignedVal(rule.metric, rule.threshold)} en L${rule.windowSize} vs temp.`;
  }

  return `${scopeText} · ${opt.shortLabel} ${op} ${formatMetricVal(rule.metric, rule.threshold)} en L${rule.windowSize}`;
}

export function evaluateScoutingRules(params: {
  rules: ScoutingRule[];
  players: PlayerSummary[];
  teams: TeamSummary[];
  watchlistIds: Set<string>;
}): ScoutingRuleMatch[] {
  const { rules, players, teams, watchlistIds } = params;
  const activeRules = (rules || []).filter((r) => r && r.enabled);
  if (activeRules.length === 0) return [];

  const matches: ScoutingRuleMatch[] = [];

  for (const rule of activeRules) {
    const opt = getScoutingMetricOption(rule.metric);
    const opSymbol = rule.comparator === 'gte' ? '≥' : '≤';

    if (rule.entityType === 'player') {
      const targetPlayers = players.filter((p) => {
        if (rule.scope === 'specific') return p.id === rule.targetEntityId;
        if (rule.scope === 'watchlist') return watchlistIds.has(`player:${p.id}`);
        return true;
      });

      for (const p of targetPlayers) {
        const games = sortGamesNewestFirst(p.games || []).filter(
          (g) => Number(g.minutes || 0) > 0
        );
        if (games.length === 0) continue;
        const metricKey = rule.metric as ScoutingPlayerMetricKey;
        const lastGameDate = games[0]?.date || '';
        const isInWatchlist = watchlistIds.has(`player:${p.id}`);

        if (rule.conditionType === 'streak') {
          const reqLen = Math.max(2, Math.min(10, Math.round(rule.streakLength || 3)));
          if (games.length < reqLen) continue;

          // Count how many consecutive games from most recent satisfy condition
          let streakCount = 0;
          const recentValues: number[] = [];
          for (const g of games) {
            const v = readPlayerGameMetric(g, metricKey);
            if (compareValue(v, rule.comparator, rule.threshold)) {
              streakCount += 1;
              if (recentValues.length < 5) recentValues.push(v);
            } else {
              break;
            }
          }
          if (streakCount < reqLen) continue;

          const avgStreak = computePlayerWindowMetric(
            games.slice(0, streakCount),
            metricKey
          );
          const seasonAvg = computePlayerWindowMetric(games, metricKey);
          matches.push({
            id: `${rule.id}:player:${p.id}`,
            ruleId: rule.id,
            ruleName: rule.name,
            entityType: 'player',
            entityId: p.id,
            entityName: p.name,
            teamAbbr: p.teamAbbr,
            position: p.position,
            metric: rule.metric,
            metricLabel: opt.shortLabel,
            headline: `${streakCount} PJ seguidos con ${opt.shortLabel} ${opSymbol} ${formatMetricVal(rule.metric, rule.threshold)}`,
            detail: `Últimos ${recentValues.length}: ${recentValues
              .map((v) => formatMetricVal(rule.metric, v))
              .join(' · ')} (media temp. ${formatMetricVal(rule.metric, seasonAvg)})`,
            value: avgStreak,
            baselineValue: seasonAvg,
            deltaValue: round1(avgStreak - seasonAvg),
            severity: streakCount >= reqLen + 2 ? 'high' : 'medium',
            lastGameDate,
            isInWatchlist,
          });
        } else if (rule.conditionType === 'windowAvg') {
          const win = rule.windowSize || 5;
          const minRequired = Math.min(win, 2);
          if (games.length < minRequired) continue;
          const slice = games.slice(0, win);
          // Guard TS% against tiny 1-shot flukes in league-wide scans
          if (metricKey === 'tsPct') {
            const totalFga = slice.reduce((s, g) => s + Number(g.fga || 0), 0);
            if (totalFga < slice.length * 4) continue;
          }
          const winAvg = computePlayerWindowMetric(slice, metricKey);
          if (!compareValue(winAvg, rule.comparator, rule.threshold)) continue;

          const seasonAvg = computePlayerWindowMetric(games, metricKey);
          const delta = round1(winAvg - seasonAvg);
          matches.push({
            id: `${rule.id}:player:${p.id}`,
            ruleId: rule.id,
            ruleName: rule.name,
            entityType: 'player',
            entityId: p.id,
            entityName: p.name,
            teamAbbr: p.teamAbbr,
            position: p.position,
            metric: rule.metric,
            metricLabel: opt.shortLabel,
            headline: `${formatMetricVal(rule.metric, winAvg)} ${opt.shortLabel} en L${slice.length}`,
            detail: `Temp. ${formatMetricVal(rule.metric, seasonAvg)} (${formatSignedVal(rule.metric, delta)} vs media)`,
            value: winAvg,
            baselineValue: seasonAvg,
            deltaValue: delta,
            severity:
              Math.abs(winAvg - rule.threshold) >= Math.max(2, Math.abs(rule.threshold) * 0.1)
                ? 'high'
                : 'medium',
            lastGameDate,
            isInWatchlist,
          });
        } else if (rule.conditionType === 'roleDelta') {
          const win = rule.windowSize || 5;
          const minGames = Math.max(rule.minSeasonGames ?? 0, win + 2);
          if (games.length < minGames) continue;
          const slice = games.slice(0, win);
          const winAvg = computePlayerWindowMetric(slice, metricKey);
          const seasonAvg = computePlayerWindowMetric(games, metricKey);
          const delta = round1(winAvg - seasonAvg);
          if (!compareValue(delta, rule.comparator, rule.threshold)) continue;

          matches.push({
            id: `${rule.id}:player:${p.id}`,
            ruleId: rule.id,
            ruleName: rule.name,
            entityType: 'player',
            entityId: p.id,
            entityName: p.name,
            teamAbbr: p.teamAbbr,
            position: p.position,
            metric: rule.metric,
            metricLabel: opt.shortLabel,
            headline: `${formatSignedVal(rule.metric, delta)} ${opt.shortLabel} en L${slice.length} vs temporada`,
            detail: `L${slice.length}: ${formatMetricVal(rule.metric, winAvg)} · Temp.: ${formatMetricVal(rule.metric, seasonAvg)} (${games.length} PJ)`,
            value: winAvg,
            baselineValue: seasonAvg,
            deltaValue: delta,
            severity: Math.abs(delta) >= Math.abs(rule.threshold) * 1.35 ? 'high' : 'medium',
            lastGameDate,
            isInWatchlist,
          });
        }
      }
    } else {
      // Team scouting rules
      const targetTeams = teams.filter((t) => {
        if (rule.scope === 'specific') {
          return (
            t.id === rule.targetEntityId ||
            t.abbreviation.toUpperCase() === String(rule.targetEntityId || '').toUpperCase()
          );
        }
        if (rule.scope === 'watchlist') return watchlistIds.has(`team:${t.id}`);
        return true;
      });

      for (const t of targetTeams) {
        const games = sortGamesNewestFirst(t.games || []);
        if (games.length === 0) continue;
        const metricKey = rule.metric as ScoutingTeamMetricKey;
        const lastGameDate = games[0]?.date || '';
        const isInWatchlist = watchlistIds.has(`team:${t.id}`);

        if (metricKey === 'winStreak' || metricKey === 'lossStreak') {
          const targetRes = metricKey === 'winStreak' ? 'W' : 'L';
          const reqLen = Math.max(
            2,
            Math.round(rule.threshold || rule.streakLength || 2)
          );
          let count = 0;
          for (const g of games) {
            if (g.result === targetRes) count += 1;
            else break;
          }
          if (count < reqLen) continue;
          const label = targetRes === 'W' ? 'victorias seguidas' : 'derrotas seguidas';
          matches.push({
            id: `${rule.id}:team:${t.id}`,
            ruleId: rule.id,
            ruleName: rule.name,
            entityType: 'team',
            entityId: t.id,
            entityName: t.name,
            teamAbbr: t.abbreviation,
            metric: rule.metric,
            metricLabel: opt.shortLabel,
            headline: `Racha activa de ${count} ${label}`,
            detail: `Balance global ${t.wins}-${t.losses} · Últ. rival: ${games[0].isHome ? 'vs' : '@'}${games[0].opponentAbbr} (${games[0].pointsFor}-${games[0].pointsAgainst})`,
            value: count,
            baselineValue: null,
            deltaValue: targetRes === 'W' ? count : -count,
            severity: count >= reqLen + 2 ? 'high' : 'medium',
            lastGameDate,
            isInWatchlist,
          });
        } else if (rule.conditionType === 'streak') {
          const reqLen = Math.max(2, Math.min(10, Math.round(rule.streakLength || 3)));
          if (games.length < reqLen) continue;
          let count = 0;
          const recentValues: number[] = [];
          for (const g of games) {
            const v = readTeamGameMetric(g, metricKey);
            if (compareValue(v, rule.comparator, rule.threshold)) {
              count += 1;
              if (recentValues.length < 5) recentValues.push(v);
            } else {
              break;
            }
          }
          if (count < reqLen) continue;
          const winAvg = computeTeamWindowMetric(games.slice(0, count), metricKey);
          const seasonAvg = computeTeamWindowMetric(games, metricKey);
          matches.push({
            id: `${rule.id}:team:${t.id}`,
            ruleId: rule.id,
            ruleName: rule.name,
            entityType: 'team',
            entityId: t.id,
            entityName: t.name,
            teamAbbr: t.abbreviation,
            metric: rule.metric,
            metricLabel: opt.shortLabel,
            headline: `${count} PJ seguidos con ${opt.shortLabel} ${opSymbol} ${formatMetricVal(rule.metric, rule.threshold)}`,
            detail: `Últimos ${recentValues.length}: ${recentValues
              .map((v) => formatMetricVal(rule.metric, v))
              .join(' · ')}`,
            value: winAvg,
            baselineValue: seasonAvg,
            deltaValue: round1(winAvg - seasonAvg),
            severity: count >= reqLen + 2 ? 'high' : 'medium',
            lastGameDate,
            isInWatchlist,
          });
        } else if (rule.conditionType === 'windowAvg') {
          const win = rule.windowSize || 5;
          if (games.length < Math.min(win, 2)) continue;
          const slice = games.slice(0, win);
          const winAvg = computeTeamWindowMetric(slice, metricKey);
          if (!compareValue(winAvg, rule.comparator, rule.threshold)) continue;
          const seasonAvg = computeTeamWindowMetric(games, metricKey);
          const delta = round1(winAvg - seasonAvg);
          const winsInSlice = slice.filter((g) => g.result === 'W').length;
          matches.push({
            id: `${rule.id}:team:${t.id}`,
            ruleId: rule.id,
            ruleName: rule.name,
            entityType: 'team',
            entityId: t.id,
            entityName: t.name,
            teamAbbr: t.abbreviation,
            metric: rule.metric,
            metricLabel: opt.shortLabel,
            headline: `${formatMetricVal(rule.metric, winAvg)} ${opt.shortLabel} en L${slice.length} (${winsInSlice}-${slice.length - winsInSlice})`,
            detail: `Temp. ${formatMetricVal(rule.metric, seasonAvg)} (${formatSignedVal(rule.metric, delta)} vs media)`,
            value: winAvg,
            baselineValue: seasonAvg,
            deltaValue: delta,
            severity: Math.abs(delta) >= 4 ? 'high' : 'medium',
            lastGameDate,
            isInWatchlist,
          });
        } else if (rule.conditionType === 'roleDelta') {
          const win = rule.windowSize || 5;
          if (games.length < win + 2) continue;
          const slice = games.slice(0, win);
          const winAvg = computeTeamWindowMetric(slice, metricKey);
          const seasonAvg = computeTeamWindowMetric(games, metricKey);
          const delta = round1(winAvg - seasonAvg);
          if (!compareValue(delta, rule.comparator, rule.threshold)) continue;
          matches.push({
            id: `${rule.id}:team:${t.id}`,
            ruleId: rule.id,
            ruleName: rule.name,
            entityType: 'team',
            entityId: t.id,
            entityName: t.name,
            teamAbbr: t.abbreviation,
            metric: rule.metric,
            metricLabel: opt.shortLabel,
            headline: `${formatSignedVal(rule.metric, delta)} ${opt.shortLabel} en L${slice.length} vs temporada`,
            detail: `L${slice.length}: ${formatMetricVal(rule.metric, winAvg)} · Temp.: ${formatMetricVal(rule.metric, seasonAvg)}`,
            value: winAvg,
            baselineValue: seasonAvg,
            deltaValue: delta,
            severity: Math.abs(delta) >= Math.abs(rule.threshold) * 1.35 ? 'high' : 'medium',
            lastGameDate,
            isInWatchlist,
          });
        }
      }
    }
  }

  // Sort: watchlist items first, then high severity, then largest absolute delta / value
  matches.sort((a, b) => {
    if (a.isInWatchlist !== b.isInWatchlist) return a.isInWatchlist ? -1 : 1;
    if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
    const da = Math.abs(a.deltaValue ?? a.value);
    const db = Math.abs(b.deltaValue ?? b.value);
    if (Math.abs(db - da) > 0.05) return db - da;
    return a.entityName.localeCompare(b.entityName, 'es');
  });

  return matches;
}

const VALID_METRICS = new Set<string>(ALL_SCOUTING_METRICS.map((m) => m.key));

export function normalizeScoutingRule(raw: unknown): ScoutingRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const entityType: ScoutingEntityType =
    obj.entityType === 'team' ? 'team' : 'player';
  const scope: ScoutingRuleScope =
    obj.scope === 'all' || obj.scope === 'specific' ? obj.scope : 'watchlist';
  const conditionType: ScoutingConditionType =
    obj.conditionType === 'streak' || obj.conditionType === 'roleDelta'
      ? obj.conditionType
      : 'windowAvg';
  const metricRaw = String(obj.metric || '');
  const metric: ScoutingMetricKey = VALID_METRICS.has(metricRaw)
    ? (metricRaw as ScoutingMetricKey)
    : entityType === 'team'
    ? 'netRtg'
    : 'minutes';
  const comparator: ScoutingComparator = obj.comparator === 'lte' ? 'lte' : 'gte';
  const threshold = Number(obj.threshold);
  if (!Number.isFinite(threshold)) return null;
  const winRaw = Number(obj.windowSize);
  const windowSize: ScoutingWindowSize =
    winRaw === 3 || winRaw === 10 ? winRaw : 5;
  const streakLength = Math.max(
    2,
    Math.min(10, Math.round(Number(obj.streakLength) || 3))
  );
  const name = String(obj.name || '').trim().slice(0, 80);
  if (!name) return null;

  return {
    id:
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 64)
        : `rule_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    enabled: obj.enabled !== false,
    entityType,
    scope,
    targetEntityId:
      scope === 'specific' && typeof obj.targetEntityId === 'string'
        ? obj.targetEntityId.trim().slice(0, 48)
        : undefined,
    targetEntityLabel:
      scope === 'specific' && typeof obj.targetEntityLabel === 'string'
        ? obj.targetEntityLabel.trim().slice(0, 64)
        : undefined,
    conditionType,
    metric,
    comparator,
    threshold: Math.max(-200, Math.min(200, round1(threshold))),
    windowSize,
    streakLength,
    createdAt: Number(obj.createdAt) || Date.now(),
  };
}

export function loadScoutingRules(): ScoutingRule[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SCOUTING_RULES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeScoutingRule(item))
      .filter((r): r is ScoutingRule => r !== null);
  } catch {
    return [];
  }
}

export function saveScoutingRules(rules: ScoutingRule[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SCOUTING_RULES_STORAGE_KEY,
      JSON.stringify(rules)
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function serializeScoutingRulesJson(rules: ScoutingRule[]): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      rules,
    },
    null,
    2
  );
}

export function parseImportedScoutingRulesJson(raw: string): ScoutingRule[] {
  const parsed = JSON.parse(raw);
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { rules?: unknown }).rules)
    ? (parsed as { rules: unknown[] }).rules
    : null;
  if (!arr) {
    throw new Error('Formato JSON no válido (se esperaba una lista de reglas).');
  }
  const normalized = arr
    .map((item) => normalizeScoutingRule(item))
    .filter((r): r is ScoutingRule => r !== null);
  if (normalized.length === 0) {
    throw new Error('No se encontró ninguna regla de scouting válida en el archivo.');
  }
  return normalized;
}

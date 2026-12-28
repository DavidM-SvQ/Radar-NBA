import type {
  ExperienceMode,
  GameDayChroniclePayload,
  GameDayPlayerLine,
  MilestoneNotificationCategory,
  MilestoneNotificationItem,
} from '../../types/nba';
import { formatSigned } from '../../utils/analytics';

export interface CalendarChipDate {
  weekday: string;
  dayMonth: string;
  fullLabel: string;
}

export function inferGameDayStreakMetricKey(st: any): string {
  const direct = st?.metricKey || st?.ruleMetricId;
  if (typeof direct === 'string' && direct.trim()) return direct;
  const hay = `${st?.id || ''} ${st?.thresholdLabel || ''} ${st?.unit || ''}`.toLowerCase();
  if (hay.includes('ts%') || hay.includes('true shooting')) return 'tsPct';
  if (hay.includes('efg')) return 'efgPct';
  if (hay.includes('gmsc') || hay.includes('game score')) return 'gameScore';
  if (hay.includes('usg') || hay.includes('uso')) return 'usgEst';
  if (hay.includes('pra')) return 'pra';
  if (hay.includes('stocks')) return 'stocks';
  if (hay.includes('ast/to')) return 'astTo';
  if (hay.includes('doble-doble') || hay.includes('dd2')) return 'doubleDouble';
  if (hay.includes('triple-doble') || hay.includes('td3')) return 'tripleDouble';
  if (hay.includes('3p%') || hay.includes('triple%')) return 'fg3Pct';
  if (hay.includes('3pm') || hay.includes('triple')) return 'fg3m';
  if (hay.includes('oreb') || hay.includes('reb. of')) return 'oreb';
  if (hay.includes('reb')) return 'rebounds';
  if (hay.includes('ast') || hay.includes('asist')) return 'assists';
  if (hay.includes('stl') || hay.includes('robo')) return 'steals';
  if (hay.includes('blk') || hay.includes('tap')) return 'blocks';
  if (hay.includes('tov') || hay.includes('pérd')) return 'turnovers';
  if (hay.includes('min')) return 'minutes';
  return 'points';
}

export type AlertsCategoryFilter =
  | 'all'
  | 'records'
  | 'game'
  | 'heroic'
  | 'cumulative_imminent'
  | 'streak_team'
  | 'streak_player';

export type PerformanceTypeFilter = 'all' | 'explosion' | 'slump' | 'role';

export interface UnifiedPerformanceRow {
  rowKey: string;
  kind: 'explosion' | 'slump' | 'role';
  signalRank: number;
  signalLabel: string;
  playerId: string;
  playerName: string;
  teamAbbr: string;
  position: string;
  opponentAbbr: string;
  isHome: boolean;
  result: string;
  driverTag: string;
  nightDisplay: string;
  deltaDisplay: string;
  baselineDisplay: string;
  deltaSortValue: number;
  points: number;
  rebounds: number;
  assists: number;
  minutes: number;
  minutesAvg: number;
  minutesDelta: number;
  fgm?: number;
  fga?: number;
  gameScore: number;
  usgEst?: number;
  usgAvg?: number;
  usgDelta?: number;
  fgaAvg?: number;
  plusMinus?: number;
  overlapsSection03?: boolean;
  roleHeadline?: string;
  visibleSecondary: any[];
  visibleTriggered: any[];
}

function collectAlertCoveredMetricsInto(
  entry: { id?: string; badgeText?: string; detail?: string },
  covered: Set<string>
): void {
  const id = String(entry.id || '');
  const prefix = id.split(':')[0];

  if (prefix === 'pts') covered.add('points');
  else if (prefix === '3pm') covered.add('fg3m');
  else if (prefix === 'ast' || prefix === 'clean') covered.add('assists');
  else if (prefix === 'reb') covered.add('rebounds');
  else if (prefix === 'eff') covered.add('tsPct');
  else if (prefix === 'def') covered.add('stocks');
  else if (prefix === 'shpts' || prefix === 'ch') {
    const text = `${entry.badgeText || ''} ${entry.detail || ''}`;
    if (/\bPTS\b/.test(text)) covered.add('points');
    if (/\bREB\b/.test(text)) covered.add('rebounds');
    if (/\bAST\b/.test(text)) covered.add('assists');
    if (/\b3PM\b/.test(text)) covered.add('fg3m');
    if (/\b(ROB|TAP|STL|BLK)\b/.test(text)) covered.add('stocks');
  }
}

export function extractAlertCoveredMetrics(item: MilestoneNotificationItem): Set<string> {
  const covered = new Set<string>();
  if (!item || item.isImminent || item.entityType !== 'player') return covered;
  collectAlertCoveredMetricsInto(item, covered);
  if (Array.isArray(item.mergedItems)) {
    for (const sub of item.mergedItems) {
      collectAlertCoveredMetricsInto(sub, covered);
    }
  }
  return covered;
}

export function mapAlertCategoryToGroup(
  cat: MilestoneNotificationCategory,
  entityType?: 'player' | 'team'
): Exclude<AlertsCategoryFilter, 'all'> {
  if (cat === 'record') return 'records';
  if (cat === 'heroic') return 'heroic';
  if (cat === 'cumulative' || cat === 'imminent') return 'cumulative_imminent';
  if (cat === 'streak') {
    return entityType === 'team' ? 'streak_team' : 'streak_player';
  }
  return 'game';
}

export function isBrokenStreakAlert(
  item: Pick<MilestoneNotificationItem, 'id' | 'category' | 'badgeText'>
): boolean {
  if (item.category !== 'streak') return false;
  const id = String(item.id || '');
  const badge = String(item.badgeText || '');
  return id.startsWith('stkbrk:') || id.startsWith('tstreakbrk:') || badge.startsWith('Fin ');
}

export function formatAlertCategoryLabelEs(item: MilestoneNotificationItem): string {
  if (item.isImminent || item.category === 'imminent') return 'Hito inminente';
  switch (item.category) {
    case 'record':
      return 'Récord';
    case 'heroic':
      return 'Clutch / Heroica';
    case 'triple_double':
      return 'Exhibición múltiple';
    case 'defense':
      return 'Impacto defensivo';
    case 'team':
      return 'Exhibición colectiva';
    case 'cumulative':
      return 'Barrera acumulada';
    case 'streak':
      if (isBrokenStreakAlert(item)) return 'Racha cortada';
      if (String(item.id || '').startsWith('tlossstreak:')) return 'Racha negativa';
      return 'Racha vigente';
    case 'scoring':
    default:
      return 'Actuación individual';
  }
}

export function getAlertSeverityRank(item: MilestoneNotificationItem): number {
  if (item.severity === 'epic') return 4;
  if (item.severity === 'high') return 3;
  if (item.isImminent || item.category === 'imminent') return 2;
  return 1;
}

function extractStreakRunNumber(
  item: Pick<MilestoneNotificationItem, 'badgeText' | 'title'>
): number {
  const badgeMatch = String(item.badgeText || '').match(/(\d+)/);
  if (badgeMatch) return Number(badgeMatch[1]) || 0;
  const titleMatch = String(item.title || '').match(/(\d+)/);
  return titleMatch ? Number(titleMatch[1]) || 0 : 0;
}

/**
 * Orden editorial dedicado para la pestaña "Rachas":
 * 1) Equipos arriba (son menos y tienen mayor peso narrativo de liga):
 *    - Rachas activas de victorias (tstreak:)
 *    - Rachas cortadas de victorias (tstreakbrk:, p. ej. Fin 5V de Lakers o Suns)
 *    - Rachas activas de derrotas (tlossstreak:)
 *    - Rachas colectivas estadísticas (tstatstk:)
 * 2) Jugadores debajo, ordenados por vigencia (activas > cortadas), severidad
 *    y prestigio baloncestístico (Triple-Doble > Doble-Doble > PTS/AST/3PM > resto).
 */
export function computeStreakTabSortScore(
  item: Pick<
    MilestoneNotificationItem,
    'id' | 'category' | 'entityType' | 'severity' | 'isImminent' | 'badgeText' | 'title' | 'detail'
  >
): number {
  const id = String(item.id || '');
  const run = extractStreakRunNumber(item);
  const sevRank = getAlertSeverityRank(item as MilestoneNotificationItem);

  if (item.entityType === 'team') {
    if (id.startsWith('tstreak:')) return 30000 + run * 20 + sevRank * 5;
    if (id.startsWith('tstreakbrk:')) return 28000 + run * 20 + sevRank * 5;
    if (id.startsWith('tlossstreak:')) return 26000 + run * 20 + sevRank * 5;
    return 24000 + run * 20 + sevRank * 5;
  }

  const broken = isBrokenStreakAlert(item);
  const base = broken ? 5000 : 10000;
  const text = `${item.title || ''} ${item.detail || ''}`;
  const prestigeMult = /triple-doble/i.test(text)
    ? 4.5
    : /doble-doble/i.test(text)
    ? 2.1
    : /\bPTS\b/i.test(text)
    ? 1.25
    : /\b(AST|3PM)\b/i.test(text)
    ? 1.15
    : 1.0;

  return base + sevRank * 300 + Math.round(run * prestigeMult * 10);
}

const SHORT_WEEKDAYS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const SHORT_MONTHS_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

export function formatCalendarChipDate(isoDate: string): {
  weekday: string;
  dayMonth: string;
  fullLabel: string;
} {
  const clean = (isoDate || '').slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { weekday: '', dayMonth: clean, fullLabel: clean };
  }
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const weekday = SHORT_WEEKDAYS_ES[dt.getUTCDay()] || '';
  const month = SHORT_MONTHS_ES[dt.getUTCMonth()] || '';
  return {
    weekday,
    dayMonth: `${d} ${month}`,
    fullLabel: `${weekday} ${d} ${month} ${y}`,
  };
}

export const getPositionSortRank = (rawPos: string): number => {
    const p = String(rawPos || '').trim().toUpperCase();
    if (p === 'PG' || p === 'B' || p === 'BASE') return 1;
    if (p === 'G') return 2;
    if (p === 'SG' || p === 'E' || p === 'ESCOLTA') return 3;
    if (p === 'G-F') return 4;
    if (p === 'F-G') return 5;
    if (p === 'SF' || p === 'A' || p === 'ALERO') return 6;
    if (p === 'F') return 7;
    if (p === 'PF' || p === 'AP' || p === 'ALA-PIVOT' || p === 'ALA-PÍVOT') return 8;
    if (p === 'F-C') return 9;
    if (p === 'C-F') return 10;
    if (p === 'C' || p === 'P' || p === 'PIVOT' || p === 'PÍVOT') return 11;
    return 12;
  };

export const getOrderedProtagonists = (players: GameDayPlayerLine[]): GameDayPlayerLine[] => {
    if (!players || players.length === 0) return [];
    const explicitStarters = players.filter((p) => p.isStarter === true);
    let starters: GameDayPlayerLine[] = [];
    let bench: GameDayPlayerLine[] = [];

    if (explicitStarters.length >= 5) {
      starters = explicitStarters.slice(0, 5);
      const starterIds = new Set(starters.map((s) => s.playerId));
      bench = players.filter((p) => !starterIds.has(p.playerId));
    } else {
      const sortedByMins = [...players].sort(
        (a, b) => b.minutes - a.minutes || b.gameScore - a.gameScore
      );
      starters = sortedByMins.slice(0, 5);
      const starterIds = new Set(starters.map((s) => s.playerId));
      bench = players.filter((p) => !starterIds.has(p.playerId));
    }

    const sortedStarters = [...starters].sort((a, b) => {
      const ra = getPositionSortRank(a.position);
      const rb = getPositionSortRank(b.position);
      if (ra !== rb) return ra - rb;
      return b.gameScore - a.gameScore || b.minutes - a.minutes;
    });

    const sortedBench = [...bench].sort(
      (a, b) => b.gameScore - a.gameScore || b.points - a.points || b.minutes - a.minutes
    );
    const bestSixthMan = sortedBench[0];

    return bestSixthMan ? [...sortedStarters.slice(0, 5), bestSixthMan] : sortedStarters.slice(0, 5);
  };

export function buildDailyChronicleMarkdown(ch: GameDayChroniclePayload): string {
    const radarMd = ch.tacticalRadar
      ? [
          '## Radar Táctico de la Noche',
          ...ch.tacticalRadar.keys.map((k, idx) => `${idx + 1}. **${k.title}**: ${k.summary}`),
          ch.tacticalRadar.extremes.length > 0
            ? `Extremos Four Factors: ${ch.tacticalRadar.extremes.map((e) => `${e.label}: ${e.teamAbbr} (${e.valueDisplay}, ${e.matchupLabel})`).join(' · ')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n')
      : '';
    const dynamicMd = ch.dynamicSections
      .map((sec) => `## ${sec.title}\n${sec.body}`)
      .join('\n\n');
    const vocesMd =
      ch.nightQuotes && ch.nightQuotes.length > 0
        ? [
            '## Voces de la Noche',
            ...ch.nightQuotes.map(
              (q) =>
                `> «${q.quoteEs}» — **${q.speaker}**${q.teamAbbr ? ` (${q.teamAbbr}${q.matchup ? ` · ${q.matchup}` : ''})` : ''}${q.sourceTitle ? ` · Vía ${q.sourceTitle}` : ''}`
            ),
          ].join('\n')
        : '';
    const clavesMd = ch.clavesList
      .map((item, idx) => `${idx + 1}. **${item.title}**: ${item.detail}`)
      .join('\n');

    const pizarrasCollectiveMd =
      ch.tacticalCollective && ch.engineMode !== 'upcoming_not_played'
        ? ch.tacticalCollective.chalkboardLeaders?.length
          ? `Líderes de Pizarra Oficial: ${ch.tacticalCollective.chalkboardLeaders
              .map((c) => `${c.label}: ${c.teamAbbr} ${c.value} PTS (${c.matchupLabel})`)
              .join(' · ')}`
          : ''
        : '';

    const text = [
      `# ${ch.headline}`,
      `_${ch.lead}_`,
      '',
      dynamicMd,
      '',
      '## Pizarras',
      radarMd,
      pizarrasCollectiveMd,
      ch.pizarrasSection,
      '',
      '## Hitos',
      ch.hitosSection,
      '',
      '## Españoles',
      ch.espanolesSection,
      vocesMd ? '' : null,
      vocesMd,
      '',
      '## Claves',
      clavesMd,
    ]
      .filter((line): line is string => line !== null && line !== undefined && (line === '' || Boolean(line)))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n');

  return text;
}

export function buildSection03CoveredMetricsByPlayer(
  dateAlerts: MilestoneNotificationItem[]
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const item of dateAlerts) {
    const covered = extractAlertCoveredMetrics(item);
    if (covered.size === 0 || !item.entityId) continue;
    const pid = String(item.entityId);
    let existing = map.get(pid);
    if (!existing) {
      existing = new Set<string>();
      map.set(pid, existing);
    }
    for (const mk of covered) existing.add(mk);
  }
  return map;
}

export function buildUnifiedPerformanceRows(params: {
  allowedExplosions: any[];
  allowedSlumps: any[];
  allowedRoleShifts: any[];
  section03CoveredMetricsByPlayer: Map<string, Set<string>>;
  showRepeatedFrom03: boolean;
  isMetricAllowed: (key: string) => boolean;
  experienceMode: ExperienceMode;
}): { rows: UnifiedPerformanceRow[]; omittedExplosionsCount: number } {
  const {
    allowedExplosions,
    allowedSlumps,
    allowedRoleShifts,
    section03CoveredMetricsByPlayer,
    showRepeatedFrom03,
    isMetricAllowed,
    experienceMode,
  } = params;

  const rows: UnifiedPerformanceRow[] = [];
  let omittedCount = 0;

    for (const item of allowedExplosions) {
      const rawTriggered = Array.isArray(item.triggeredMetrics)
        ? item.triggeredMetrics
        : [];
      const visibleTriggered = rawTriggered.filter(
        (m: any) =>
          m.id === 'career_high' || !m.metricKey || isMetricAllowed(m.metricKey)
      );
      // Skip pure Career-High-only records that had no relative 25-game spike (already in 03 Récords)
      const hasOnlyCareerHigh =
        (visibleTriggered.length > 0 &&
          visibleTriggered.every((m: any) => m.id === 'career_high')) ||
        (item.triggerCategoryId === 'career_high' && visibleTriggered.length === 0);
      if (hasOnlyCareerHigh) continue;

      const relativeTriggered = visibleTriggered.filter(
        (m: any) => m.id !== 'career_high'
      );
      const rawSecondary = Array.isArray(item.secondaryHighlights)
        ? item.secondaryHighlights
        : [];
      const visibleSecondaryAll = rawSecondary.filter(
        (m: any) =>
          m.id !== 'career_high' && (!m.metricKey || isMetricAllowed(m.metricKey))
      );

      const coveredBy03 = section03CoveredMetricsByPlayer.get(String(item.playerId));
      let hasOverlapWith03 = false;
      let activeTriggered = relativeTriggered;

      if (relativeTriggered.length > 0) {
        const uncovered = coveredBy03
          ? relativeTriggered.filter((m: any) => !coveredBy03.has(String(m.metricKey || '')))
          : relativeTriggered;
        hasOverlapWith03 = uncovered.length < relativeTriggered.length;
        if (uncovered.length === 0) {
          omittedCount += 1;
          if (!showRepeatedFrom03) continue;
        }
        activeTriggered = showRepeatedFrom03 ? relativeTriggered : uncovered;
      } else {
        const fallbackKey = String(item.triggerMetricKey || 'points');
        hasOverlapWith03 = Boolean(coveredBy03?.has(fallbackKey));
        if (hasOverlapWith03) {
          omittedCount += 1;
          if (!showRepeatedFrom03) continue;
        }
      }

      let driverTag = String(item.driverTag || 'Explosión');
      let nightDisplay = String(item.triggerNightDisplay || `${item.points} PTS`);
      const rawItemDelta = String(item.triggerDeltaDisplay || formatSigned(item.ptsDelta, 1));
      let deltaDisplay = rawItemDelta.startsWith('+') ? rawItemDelta : `+${rawItemDelta}`;
      let baselineDisplay = String(
        item.triggerBaselineDisplay || Number(item.ptsAvg ?? 0).toFixed(1)
      );
      let deltaNumeric = Number(item.triggerDeltaNumeric ?? item.ptsDelta ?? 0);
      let secondaryList = visibleSecondaryAll;

      if (activeTriggered.length > 0) {
        const primary = activeTriggered[0];
        const relDelta = String(primary.deltaDisplay || deltaDisplay);
        driverTag = primary.tag || driverTag;
        nightDisplay = primary.nightDisplay || nightDisplay;
        deltaDisplay = relDelta.startsWith('+') ? relDelta : `+${relDelta}`;
        baselineDisplay = primary.baselineDisplay || baselineDisplay;
        deltaNumeric = Number(primary.deltaNumeric ?? deltaNumeric);
        secondaryList = activeTriggered.slice(1);
      }

      const minVal = Number(item.minutes ?? 0);
      const minAvgVal = Number(item.minutesAvg ?? 0);
      const minDeltaVal =
        typeof item.minutesDelta === 'number'
          ? item.minutesDelta
          : minVal - minAvgVal;
      const usgVal = typeof item.usgEst === 'number' ? item.usgEst : undefined;
      const usgAvgVal = typeof item.usgAvg === 'number' ? item.usgAvg : undefined;
      const usgDeltaVal =
        typeof item.usgDelta === 'number'
          ? item.usgDelta
          : usgVal !== undefined && usgAvgVal !== undefined
          ? usgVal - usgAvgVal
          : undefined;

      rows.push({
        rowKey: `exp:${item.playerId}`,
        kind: 'explosion',
        signalRank: 300 + Math.abs(deltaNumeric),
        signalLabel: 'Explosión ▲',
        playerId: item.playerId,
        playerName: item.playerName,
        teamAbbr: item.teamAbbr,
        position: item.position || '',
        opponentAbbr: item.opponentAbbr,
        isHome: Boolean(item.isHome),
        result: item.result || '',
        driverTag,
        nightDisplay,
        deltaDisplay: `▲ ${deltaDisplay}`,
        baselineDisplay,
        deltaSortValue: deltaNumeric,
        points: Number(item.points ?? 0),
        rebounds: Number(item.rebounds ?? 0),
        assists: Number(item.assists ?? 0),
        minutes: minVal,
        minutesAvg: minAvgVal,
        minutesDelta: minDeltaVal,
        fgm: item.fgm,
        fga: item.fga,
        fgaAvg: typeof item.fgaAvg === 'number' ? item.fgaAvg : undefined,
        usgEst: usgVal,
        usgAvg: usgAvgVal,
        usgDelta: usgDeltaVal,
        plusMinus: typeof item.plusMinus === 'number' ? item.plusMinus : undefined,
        overlapsSection03: hasOverlapWith03,
        gameScore: Number(item.gameScore ?? 0),
        visibleSecondary: secondaryList,
        visibleTriggered: activeTriggered,
      });
    }

    for (const item of allowedSlumps) {
      const rawDelta = String(item.triggerDeltaDisplay || formatSigned(item.ptsDelta, 1));
      const cleanDelta = rawDelta.startsWith('-') || rawDelta.startsWith('+')
        ? rawDelta
        : `-${rawDelta}`;
      const minVal = Number(item.minutes ?? 0);
      const minAvgVal = Number(item.minutesAvg ?? 0);
      const minDeltaVal =
        typeof item.minutesDelta === 'number'
          ? item.minutesDelta
          : minVal - minAvgVal;
      const usgVal = typeof item.usgEst === 'number' ? item.usgEst : undefined;
      const usgAvgVal = typeof item.usgAvg === 'number' ? item.usgAvg : undefined;
      const usgDeltaVal =
        typeof item.usgDelta === 'number'
          ? item.usgDelta
          : usgVal !== undefined && usgAvgVal !== undefined
          ? usgVal - usgAvgVal
          : undefined;
      rows.push({
        rowKey: `slump:${item.playerId}`,
        kind: 'slump',
        signalRank: 200 + Math.abs(Number(item.ptsDelta ?? 0)),
        signalLabel: 'Batacazo ▼',
        playerId: item.playerId,
        playerName: item.playerName,
        teamAbbr: item.teamAbbr,
        position: item.position || '',
        opponentAbbr: item.opponentAbbr,
        isHome: Boolean(item.isHome),
        result: item.result || '',
        driverTag: String(item.driverTag || 'Batacazo'),
        nightDisplay: String(item.triggerNightDisplay || `${item.points} PTS`),
        deltaDisplay: `▼ ${cleanDelta}`,
        baselineDisplay: String(
          item.triggerBaselineDisplay || Number(item.ptsAvg ?? 0).toFixed(1)
        ),
        deltaSortValue: -Math.abs(Number(item.triggerDeltaNumeric ?? item.ptsDelta ?? 0)),
        points: Number(item.points ?? 0),
        rebounds: Number(item.rebounds ?? 0),
        assists: Number(item.assists ?? 0),
        minutes: minVal,
        minutesAvg: minAvgVal,
        minutesDelta: minDeltaVal,
        fgm: item.fgm,
        fga: item.fga,
        fgaAvg: typeof item.fgaAvg === 'number' ? item.fgaAvg : undefined,
        usgEst: usgVal,
        usgAvg: usgAvgVal,
        usgDelta: usgDeltaVal,
        plusMinus: typeof item.plusMinus === 'number' ? item.plusMinus : undefined,
        gameScore: Number(item.gameScore ?? 0),
        visibleSecondary: [],
        visibleTriggered: [],
      });
    }

    for (const r of allowedRoleShifts) {
      const driverTag =
        r.shiftType === 'dual_breakout'
          ? 'Minutos + Uso'
          : r.shiftType === 'minutes_spike'
          ? 'Pico de Minutos'
          : 'Pico de Uso (USG%)';
      const minVal = Number(r.minutes ?? 0);
      const minAvgVal = Number(r.minutesAvg ?? 0);
      rows.push({
        rowKey: `role:${r.playerId}`,
        kind: 'role',
        signalRank: 100 + Math.abs(Number(r.minutesDelta ?? 0)),
        signalLabel: 'Minutos y Rol',
        playerId: r.playerId,
        playerName: r.playerName,
        teamAbbr: r.teamAbbr,
        position: r.position || '',
        opponentAbbr: r.opponentAbbr,
        isHome: Boolean(r.isHome),
        result: r.result || '',
        driverTag,
        nightDisplay: `${minVal.toFixed(0)} MIN`,
        deltaDisplay: `▲ ${formatSigned(Number(r.minutesDelta ?? 0), 1)}m`,
        baselineDisplay: `${minAvgVal.toFixed(1)}m base`,
        deltaSortValue: Number(r.minutesDelta ?? 0),
        points: Number(r.points ?? 0),
        rebounds: Number(r.rebounds ?? 0),
        assists: Number(r.assists ?? 0),
        minutes: minVal,
        minutesAvg: minAvgVal,
        minutesDelta: Number(r.minutesDelta ?? 0),
        fga: r.fga,
        gameScore: Number(r.gameScore ?? 0),
        usgEst: Number(r.usgEst ?? 0),
        usgAvg: typeof r.usgAvg === 'number' ? r.usgAvg : undefined,
        usgDelta: Number(r.usgDelta ?? 0),
        fgaAvg: typeof r.fgaAvg === 'number' ? r.fgaAvg : undefined,
        plusMinus: typeof r.plusMinus === 'number' ? r.plusMinus : undefined,
        roleHeadline:
          experienceMode === 'simple' ? r.headlineSimple : r.headlineAdvanced,
        visibleSecondary: [],
        visibleTriggered: [],
      });
    }

  return { rows, omittedExplosionsCount: omittedCount };
}

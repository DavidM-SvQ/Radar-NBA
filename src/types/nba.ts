export type ActiveSection =
  | 'home'
  | 'news'
  | 'gameday'
  | 'standings'
  | 'anomalies'
  | 'streaks'
  | 'duel'
  | 'milestones'
  | 'heroic'
  | 'awards'
  | 'comparator'
  | 'teams'
  | 'players'
  | 'lineups'
  | 'injuries'
  | 'contracts'
  | 'draft'
  | 'scatter'
  | 'fantasy_espn'
  | 'games'
  | 'my_nba'
  | 'glossary';

export type ExperienceMode = 'simple' | 'advanced';

export type SeasonMode =
  | 'continuous'
  | '2027'
  | '2026'
  | '2025'
  | '2024'
  | (string & {});

export type DataSourceKind =
  | 'official_nba'
  | 'nba_cdn_live'
  | 'nba_official_hybrid'
  | 'espn_fallback'
  | 'snapshot_hybrid'
  | string;

export type WindowSize = number;

export const WINDOW_SIZE_PRESETS = [3, 5, 7, 10, 15, 20] as const;

export interface ThresholdSettings {
  windowSize: WindowSize;
  defaultPlayerMatchWindow?: number;
  minZScore: number;
  minPctDelta: number;
  minMinutes: number;
  minStreakGames: number;
}

export interface AdminSecurityConfigValues {
  nbaApiLimit: number;
  nbaApiWindowMinutes: number;
  nbaRefreshLimit: number;
  nbaRefreshWindowMinutes: number;
  adminBruteForceMaxAttempts: number;
  adminBruteForceWindowMinutes: number;
  adminFloodLimit: number;
  adminFloodWindowMinutes: number;
  adminSessionTtlHours: number;
}

export interface AdminSecurityConfig extends AdminSecurityConfigValues {
  updatedAt: number;
}

export type ExplosionCategoryId =
  | 'career_high'
  | 'scoring'
  | 'shooting'
  | 'threes'
  | 'rebounds'
  | 'assists'
  | 'stocks';

export interface ExplosionMetricHighlight {
  id: ExplosionCategoryId;
  tag: string;
  shortLabel: string;
  metricKey: string;
  metricLabel: string;
  nightDisplay: string;
  baselineDisplay: string;
  deltaDisplay: string;
  deltaNumeric: number;
  detailSimple: string;
}

export interface GamedayThresholdsNumericValues {
  // 03A. Noches de Explosión
  explosionShootingTsDiff: number;
  explosion3pMinMade: number;
  explosion3pDelta: number;
  explosionRebMinTotal: number;
  explosionRebDelta: number;
  explosionAstMinTotal: number;
  explosionAstDelta: number;
  explosionStocksMinTotal: number;
  explosionStocksDelta: number;
  explosionScoringPtsDelta: number;
  explosionZScoreThreshold: number;

  // 03B. Batacazos de Titulares
  starterMinMinutesAvg: number;
  starterMinPointsAvg: number;
  slumpScoringDropPts: number;
  slumpShootingMaxTsPct: number;
  slumpShootingTsDrop: number;
  slumpFoulsTroubleCount: number;
  slumpFoulsMinutesCut: number;
  slumpTurnoversCount: number;
  slumpTurnoversDelta: number;
  slump3pSpecialistAvg: number;
  slump3pDropDelta: number;
  slumpAstFacilitatorAvg: number;
  slumpAstDropDelta: number;
  slumpRebInteriorAvg: number;
  slumpRebDropDelta: number;
  slumpMinutesCutDelta: number;
}

export type GamedayThresholdsNumericKey = keyof GamedayThresholdsNumericValues;

export interface GamedayThresholdsConfigValues extends GamedayThresholdsNumericValues {
  /** Jerarquía configurable de prioridad para las categorías de 03A Explosiones */
  explosionCategoryOrder: ExplosionCategoryId[];
  /** @deprecated Conservado solo por retrocompatibilidad; los picos de minutos viven en 04A */
  explosionMinutesDelta?: number;
}

export interface GamedayThresholdsConfig extends GamedayThresholdsConfigValues {
  updatedAt: number;
}

export type WebThemeStyle = 'v3_broadcast' | 'v2_editorial' | 'classic';

export type VisualDensity = 'editorial' | 'compact';

export type ColorMode = 'dark' | 'light';

export type SpecialEventId =
  | 'opening_night'
  | 'global_games'
  | 'nba_cup'
  | 'christmas_day'
  | 'mlk_day'
  | 'rivals_week'
  | 'pioneers_classic'
  | 'trade_deadline'
  | 'presidents_day'
  | 'all_star'
  | 'play_in'
  | 'playoffs'
  | 'draft_lottery'
  | 'conf_finals'
  | 'nba_finals'
  | 'nba_draft';

export type SpecialEventThemeMode = 'auto' | 'off' | SpecialEventId;

export interface SpecialEventOverrideConfig {
  enabled?: boolean;
  startDate?: string | null;
  endDate?: string | null;
}

export type SpecialEventOverridesMap = Partial<
  Record<SpecialEventId, SpecialEventOverrideConfig>
>;

export type SpecialEventWindowSource =
  | 'admin_override'
  | 'nba_live'
  | 'calendar_default';

export interface SpecialEventResolvedWindow {
  eventId: SpecialEventId;
  enabled: boolean;
  startDate: string;
  endDate: string;
  activeDates?: string[];
  source: SpecialEventWindowSource;
  sourceDetail: string;
  isCustomized: boolean;
  defaultStartDate: string;
  defaultEndDate: string;
  defaultActiveDates?: string[];
}

export interface SpecialEventDynamicAnchors {
  seasonLabel: string;
  openingNightDate?: string | null;
  regularSeasonEndDate?: string | null;
  nbaCupFinalDate?: string | null;
  globalGamesDates?: string[];
  playInStartDate?: string | null;
  playInEndDate?: string | null;
  confSemisEndDate?: string | null;
  confFinalsEndDate?: string | null;
  nbaFinalsEndDate?: string | null;
  allStarStartDate?: string | null;
  allStarEndDate?: string | null;
  detectedAt?: number;
  liveSource?: 'nba_schedule_live' | 'nba_snapshot' | 'calendar_default';
}

export interface WebFeatureFlags {
  showHeroicBadges: boolean;
  themeStyle?: WebThemeStyle;
  defaultVisualDensity?: VisualDensity;
  defaultColorMode?: ColorMode;
  specialEventMode?: SpecialEventThemeMode;
  specialEventPixelArt?: boolean;
  specialEventOverrides?: SpecialEventOverridesMap;
  specialEventDynamicAnchors?: SpecialEventDynamicAnchors;
  defaultSeasonMode?: '2027' | '2026' | '2025' | '2024';
  defaultPlayerMatchWindow?: number;
  minZScore?: number;
  minPctDelta?: number;
  minMinutes?: number;
  updatedAt: number;
}

export type ExperienceMetricCategoryId =
  | 'scoring_basic'
  | 'shooting_vol'
  | 'rebounding_playmaking'
  | 'defense_discipline'
  | 'milestones_classic'
  | 'team_basic'
  | 'combos_advanced'
  | 'efficiency_advanced'
  | 'ratings_impact'
  | 'per36_ratios'
  | 'hustle_zones';

export interface ExperienceMetricsConfigValues {
  simpleMetricIds: string[];
}

export interface ExperienceMetricsConfig extends ExperienceMetricsConfigValues {
  updatedAt: number;
}

export interface InspectorDefaultKpisConfig {
  playerDefaultKpiKeys: string[];
  teamDefaultKpiKeys: string[];
  updatedAt: number;
}

export interface TeamGameLog {
  eventId: string;
  date: string;
  seasonLabel: string;
  opponentAbbr: string;
  opponentName: string;
  isHome: boolean;
  result: 'W' | 'L';
  pointsFor: number;
  pointsAgainst: number;
  differential: number;
  totalPoints?: number;
  restDays: number | null;
  isBackToBack: boolean;
  fgm: number;
  fga: number;
  fgPct?: number;
  fg3m: number;
  fg3a: number;
  fg3Pct?: number;
  ftm: number;
  fta: number;
  ftPct?: number;
  oreb: number;
  dreb: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  poss: number;
  offRtg: number;
  defRtg: number;
  netRtg: number;
  pace: number;
  efgPct: number;
  tsPct: number;
  orebPct: number;
  tovPct: number;
}

export interface TeamAdvancedProfile {
  gp?: number;
  offRtg: number;
  defRtg: number;
  netRtg: number;
  pace: number;
  efgPct: number;
  tsPct: number;
  orebPct: number;
  drebPct: number;
  rebPct: number;
  astPct: number;
  astTo?: number;
  astRatio?: number;
  tovPct: number;
  pie: number;
  ptsPaint: number;
  oppPtsPaint: number;
  ptsFastBreak: number;
  oppPtsFb?: number;
  pts2ndChance: number;
  oppPts2ndChance?: number;
  ptsOffTov: number;
  oppPtsOffTov?: number;
  contestedShots: number;
  contestedShots2pt?: number;
  contestedShots3pt?: number;
  deflections: number;
  chargesDrawn?: number;
  boxOuts: number;
  offBoxOuts?: number;
  defBoxOuts?: number;
  boxOutTeamRebs?: number;
  boxOutPlayerRebs?: number;
  looseBalls?: number;
  offLooseBalls?: number;
  defLooseBalls?: number;
  screenAssists: number;
  screenAstPts?: number;
  blka?: number;
  pf?: number;
  pfd?: number;
}

export interface TeamSummary {
  id: string;
  name: string;
  shortName: string;
  abbreviation: string;
  logoUrl?: string;
  conference: 'Este' | 'Oeste' | 'East' | 'West';
  wins: number;
  losses: number;
  winPct: number;
  playoffSeed?: number;
  gamesBehind?: string;
  streakCode: string;
  currentStreak?: string;
  homeRecord: string;
  roadRecord: string;
  awayRecord?: string;
  lastTenRecord: string;
  last10Record?: string;
  b2bRecord?: string;
  avgPointsFor: number;
  avgPointsAgainst: number;
  differential: number;
  ppg?: number;
  oppPpg?: number;
  diffPpg?: number;
  offRtg?: number;
  defRtg?: number;
  netRtg?: number;
  pace?: number;
  efgPct?: number;
  tsPct?: number;
  orebPct?: number;
  tovPct?: number;
  rebPerGame?: number;
  astPerGame?: number;
  fg3Pct?: number;
  ftPct?: number;
  ftRate?: number;
  advanced?: TeamAdvancedProfile;
  games: TeamGameLog[];
}

export interface PlayerGameLog {
  eventId: string;
  date: string;
  seasonLabel: string;
  teamAbbr?: string;
  teamId?: string;
  opponentAbbr: string;
  opponentName: string;
  isHome: boolean;
  result: 'W' | 'L';
  scoreDisplay?: string;
  restDays: number | null;
  isBackToBack: boolean;
  isStarter?: boolean;
  minutes: number;
  points: number;
  rebounds: number;
  oreb: number;
  dreb: number;
  assists: number;
  steals: number;
  blocks: number;
  stocks: number;
  turnovers: number;
  fouls: number;
  plusMinus: number;
  fgm: number;
  fga: number;
  fgPct: number;
  fg3m: number;
  fg3a: number;
  fg3Pct: number;
  ftm: number;
  fta: number;
  ftPct: number;
  tsPct: number;
  efgPct: number;
  usgEst: number;
  gameScore: number;
  pra: number;
}

export interface PlayerAdvancedProfile {
  gp?: number;
  gamesStarted?: number;
  offRtg: number;
  defRtg: number;
  netRtg: number;
  pace?: number;
  pie: number;
  usgPct?: number;
  tsPct?: number;
  efgPct?: number;
  astTo?: number;
  astRatio?: number;
  astPct: number;
  orebPct: number;
  drebPct: number;
  rebPct: number;
  tovPct?: number;
  ptsPaint: number;
  pts2ndChance: number;
  ptsFastBreak: number;
  ptsOffTov: number;
  oppPtsPaint?: number;
  oppPts2ndChance?: number;
  oppPtsFb?: number;
  oppPtsOffTov?: number;
  contestedShots: number;
  contestedShots2pt?: number;
  contestedShots3pt?: number;
  deflections: number;
  chargesDrawn?: number;
  screenAssists: number;
  screenAstPts?: number;
  boxOuts: number;
  offBoxOuts?: number;
  defBoxOuts?: number;
  boxOutTeamRebs?: number;
  boxOutPlayerRebs?: number;
  looseBalls: number;
  offLooseBalls?: number;
  defLooseBalls?: number;
  foulsDrawn: number;
  blka?: number;
  pf?: number;
}

export interface PlayerSummary {
  id: string;
  name: string;
  teamId: string;
  teamAbbr: string;
  teamName: string;
  position: string;
  jersey?: string;
  height?: string;
  country?: string;
  birthYear?: number;
  fromYear?: number;
  draftYear?: number;
  experienceYears?: number;
  headshotUrl?: string;
  gamesPlayed?: number;
  minutesAvg?: number;
  ptsAvg?: number;
  rebAvg?: number;
  astAvg?: number;
  stlAvg?: number;
  blkAvg?: number;
  tovAvg?: number;
  fgPct?: number;
  fg3Pct?: number;
  ftPct?: number;
  tsPct?: number;
  efgPct?: number;
  usgAvg?: number;
  gameScoreAvg?: number;
  plusMinusAvg?: number;
  advanced?: PlayerAdvancedProfile;
  games: PlayerGameLog[];
}

export interface ScoreboardGame {
  id: string;
  date?: string;
  status?: 'scheduled' | 'in_progress' | 'final' | string;
  statusDetail?: string;
  statusText: string;
  isLive: boolean;
  isCompleted: boolean;
  homeAbbr: string;
  homeName?: string;
  homeScore: number;
  awayAbbr: string;
  awayName?: string;
  awayScore: number;
  venue?: string;
  startTimeEs?: string;
}

export interface DataIntegrityStatus {
  status: 'ok' | 'degraded';
  staleThresholdHours: number;
  snapshotGeneratedAt: string | null;
  snapshotAgeHours: number | null;
  isStale: boolean;
  snapshotGamesCount: number;
  snapshotLastGameDate: string | null;
  latestCompletedGameDate: string | null;
  recoveredDeltaGames: number;
  missingGamesCount: number;
  missingDateRange: { from: string; to: string } | null;
  hasGap: boolean;
  runtime: 'vercel-serverless' | 'node-server';
  checkedAt: string;
}

export interface BootstrapPayload {
  seasonMode: SeasonMode;
  dataSource: DataSourceKind;
  totalLeaguePlayersAvailable: number;
  allPlayersLoaded: boolean;
  generatedAt: string;
  scoreboard: ScoreboardGame[];
  teams: TeamSummary[];
  players: PlayerSummary[];
  dataIntegrity?: DataIntegrityStatus;
}

export type TrendBreakoutAxis = 'exterior' | 'minutes_usage' | 'efficiency';

export interface WindowComparisonStrip {
  season: number;
  l3: number;
  l5: number;
  l10: number;
}

export interface TrendBreakoutAlert {
  id: string;
  playerId: string;
  playerName: string;
  teamAbbr: string;
  position: string;
  axis: TrendBreakoutAxis;
  axisLabel: string;
  direction: 'positive' | 'negative';
  severity: 'extreme' | 'high' | 'notable';
  badgeLabel: string;
  metricKey: string;
  metricLabel: string;
  unit: string;
  decimals: number;
  baselineAvg: number;
  windowAvg: number;
  absDelta: number;
  pctDelta: number;
  zScore: number;
  breakoutScore: number;
  sampleGames: number;
  baselineGames: number;
  windows: WindowComparisonStrip;
  secondaryLabel: string;
  headlineSimple: string;
  detailSimple: string;
  headlineAdvanced: string;
  detailAdvanced: string;
  sustainabilityLabel: string;
  sustainabilityTone: 'solid' | 'warning' | 'negative';
  activeStreakLabel: string | null;
  activeStreakCount: number;
}

export type AnomalyCategory =
  | 'surge'
  | 'slump'
  | 'role_shift'
  | 'shooting_variance'
  | 'exterior_shift'
  | 'efficiency_outlier'
  | 'advanced_shift'
  | 'team_shift';

export interface AnomalySignal {
  id: string;
  entityType: 'player' | 'team';
  entityId: string;
  entityName: string;
  subtitle: string;
  teamAbbr: string;
  category: AnomalyCategory;
  categoryLabel: string;
  metricKey: string;
  metricLabel: string;
  unit?: string;
  baselineAvg: number;
  windowAvg: number;
  absDelta: number;
  pctDelta: number;
  zScore: number;
  sampleGames: number;
  baselineGames: number;
  sustainabilityLabel: string;
  sustainabilityTone: 'solid' | 'sustainable' | 'warning' | 'negative' | 'neutral';
  contextNote: string;
  takeaways: string[];
  breakoutAxis?: TrendBreakoutAxis;
  windows?: WindowComparisonStrip;
  activeStreakLabel?: string | null;
  activeStreakCount?: number;
}

export type AutoStreakRuleOperator = 'gte' | 'gt' | 'lte' | 'lt';

export type AutoStreakRuleCategory =
  | 'milestones'
  | 'scoring'
  | 'rebounding'
  | 'playmaking'
  | 'defense'
  | 'shooting'
  | 'combos'
  | 'efficiency'
  | 'slumps'
  | 'team';

export interface AutoStreakRuleConfig {
  id: string;
  entityType: 'player' | 'team';
  metricId: string;
  category: AutoStreakRuleCategory;
  metricLabel: string;
  label: string;
  operator: AutoStreakRuleOperator;
  threshold: number;
  minGamesOverride?: number | null;
  minMinutes?: number | null;
  minAttempts?: number | null;
  groupSingle?: string | null;
  breakoutAxis?: TrendBreakoutAxis | null;
  unit?: string;
  isPositive: boolean;
  enabled: boolean;
  isCustom?: boolean;
}

export interface AutoStreaksConfigValues {
  minStreakGames: number;
  rules: AutoStreakRuleConfig[];
}

export interface AutoStreaksConfig extends AutoStreaksConfigValues {
  updatedAt: number;
}

export interface StreakEntry {
  id: string;
  entityType: 'player' | 'team';
  entityId: string;
  entityName: string;
  subtitle: string;
  teamAbbr: string;
  streakLabel: string;
  metricLabel: string;
  thresholdLabel: string;
  count: number;
  windowAvgDuringStreak: number;
  seasonBaseline: number;
  currentSeasonAvg?: number | null;
  currentSeasonGames?: number;
  prevSeasonAvg?: number | null;
  prevSeasonGames?: number;
  isPositive: boolean;
  lastGameDate: string;
  breakoutAxis?: TrendBreakoutAxis;
  windowAvgRef?: number;
  windowDeltaVsSeason?: number;
  unit?: string;
  ruleId?: string;
  ruleMetricId?: string;
  ruleOperator?: AutoStreakRuleOperator;
  ruleThreshold?: number;
  ruleMinMinutes?: number | null;
  ruleMinAttempts?: number | null;
}

export interface ConsistencyEntry {
  entityId: string;
  entityName: string;
  teamAbbr: string;
  position: string;
  gamesPlayed: number;
  minutesAvg: number;
  ptsAvg: number;
  ptsStdDev: number;
  ptsFloor: number;
  ptsCeiling: number;
  praAvg: number;
  praStdDev: number;
  praFloor: number;
  praCeiling: number;
  gmScAvg: number;
  consistencyScore: number;
  profileLabel: string;
  hitRate20Pts: number;
  windowGames?: number;
  ptsWindowAvg?: number;
  ptsWindowDelta?: number;
  praWindowAvg?: number;
  praWindowDelta?: number;
  tsSeasonAvg?: number;
  tsWindowAvg?: number;
  tsWindowDelta?: number;
}

export type RangePreset =
  | 'last_3'
  | 'last_5'
  | 'last_10'
  | 'prev_5'
  | 'prev_10'
  | 'season_all'
  | 'home_only'
  | 'away_only'
  | 'b2b_only'
  | 'rested_only'
  | 'custom_dates';

export interface RangeSelection {
  preset: RangePreset;
  startDate?: string;
  endDate?: string;
  label?: string;
}

export interface ComparisonMetricRow {
  key: string;
  label: string;
  unit: string;
  group: 'volume' | 'efficiency' | 'advanced' | 'pace_four_factors' | string;
  rangeAValue: number;
  rangeBValue: number;
  absDiff: number;
  pctDiff: number;
  inverseGood?: boolean;
}

export type FilterPresetId = 'broad' | 'balanced' | 'blockbusters' | 'custom';

export interface SearchPlayerResult {
  id: string;
  name: string;
  teamId?: string;
  teamAbbr: string;
  teamName?: string;
  position: string;
  jersey?: string;
  height?: string;
  country?: string;
  birthYear?: number;
  headshotUrl?: string;
  hasActiveLogs?: boolean;
  gamesPlayed?: number;
}

export interface RosterPlayerItem {
  id: string;
  name: string;
  position: string;
  jersey: string;
  height?: string;
  country?: string;
  birthYear?: number;
  headshotUrl?: string;
  ptsAvg?: number;
  rebAvg?: number;
  astAvg?: number;
  minutesAvg?: number;
  gamesPlayed?: number;
}

export interface PlayerInspectorBenchmarkItem {
  key?: string;
  mean: number;
  sd: number;
  lowerIsBetter?: boolean;
  decimals: number;
  suffix: string;
  valuesAsc?: number[];
}

export interface PlayerInspectorDossier {
  player: PlayerSummary;
  player2027: PlayerSummary | null;
  player2026: PlayerSummary | null;
  advanced2027?: PlayerAdvancedProfile | null;
  advanced2026?: PlayerAdvancedProfile | null;
  latestLeagueDate2027: string;
  benchmarksByScope: {
    continuous: Record<string, PlayerInspectorBenchmarkItem>;
    s2027: Record<string, PlayerInspectorBenchmarkItem>;
    s2026: Record<string, PlayerInspectorBenchmarkItem>;
    sameDate2026: Record<string, PlayerInspectorBenchmarkItem>;
  };
}

export type MilestoneComparisonMode =
  | 'full_season'
  | 'same_opening'
  | 'same_stage'
  | 'head_to_head';

export interface SingleGamePerformance {
  entityId: string;
  entityName: string;
  teamAbbr: string;
  value: number;
  context: string;
  date: string;
}

export interface SingleGameRecordEntry {
  metricId: string;
  metricLabel: string;
  category: 'player' | 'team';
  subGroup: 'scoring' | 'playmaking_reb' | 'defense' | 'impact';
  unit: string;
  decimals: number;
  lowerIsBetter?: boolean;
  layer?: 'basic' | 'advanced';
  current2027: SingleGamePerformance | null;
  prev2026Full: SingleGamePerformance | null;
  prev2026Opening: SingleGamePerformance | null;
}

export interface SeasonLeaderHolder {
  entityId: string;
  entityName: string;
  teamAbbr: string;
  value: number;
  secondaryLabel: string;
  gamesPlayed?: number;
}

export interface MilestoneSeasonLeaderEntry {
  metricId: string;
  metricLabel: string;
  group: string;
  entityType: 'player' | 'team';
  unit: string;
  decimals: number;
  isCumulativeTotal?: boolean;
  lowerIsBetter?: boolean;
  layer?: 'basic' | 'advanced';
  current2027: SeasonLeaderHolder | null;
  prev2026Full: SeasonLeaderHolder | null;
  prev2026Opening: SeasonLeaderHolder | null;
}

export interface MilestoneGlobalSnapshot {
  seasonLabel: string;
  gamesCount: number;
  avgTeamPoints: number;
  avgTotalGamePoints: number;
  avgMargin: number;
  homeWinPct: number;
  closeGamesPct: number;
  blowoutGamesPct: number;
  avgTeam3PM: number;
  avgTeam3Pct: number;
  avgTeamORB: number;
  avgTeamREB: number;
  avgTeamAST: number;
  avgTeamSTL?: number;
  avgTeamBLK?: number;
  avgTeamTOV?: number;
  avgPace?: number;
  avgOffRtg?: number;
  avgEfgPct?: number;
  avgTsPct?: number;
  avgPtsPaint?: number;
  avgPts2ndChance?: number;
  avgPtsFastBreak?: number;
  [key: string]: any;
}

export interface MilestonesPayload {
  generatedAt: string;
  dataSource: DataSourceKind;
  totalPlayersScanned: number;
  openingGamesPerTeam: number;
  global2027: MilestoneGlobalSnapshot;
  global2026Full: MilestoneGlobalSnapshot;
  global2026Opening: MilestoneGlobalSnapshot;
  singleGameRecords: SingleGameRecordEntry[];
  seasonLeaders: MilestoneSeasonLeaderEntry[];
}

export interface GameDayPlayerLine {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  opponentAbbr: string;
  isHome: boolean;
  result: 'W' | 'L';
  scoreDisplay?: string;
  eventId: string;
  position: string;
  minutes: number;
  points: number;
  rebounds: number;
  oreb: number;
  dreb: number;
  assists: number;
  steals: number;
  blocks: number;
  stocks: number;
  turnovers: number;
  fgm: number;
  fga: number;
  fgPct?: number;
  fg3m: number;
  fg3a: number;
  fg3Pct?: number;
  ftm: number;
  fta: number;
  ftPct?: number;
  plusMinus: number;
  tsPct: number;
  efgPct?: number;
  usgEst: number;
  gameScore: number;
  pra?: number;
  ptsBaselineAvg: number;
  ptsDelta: number;
  gmScBaselineAvg: number;
  [key: string]: any;
}

export interface GameDayMatchupSide {
  teamId: string;
  abbr: string;
  name: string;
  shortName: string;
  score: number;
  isWinner: boolean;
  isBackToBack: boolean;
  restDays: number | null;
  record?: string;
  offRtg: number;
  defRtg: number;
  netRtg: number;
  efgPct: number;
  tsPct: number;
  fg3m: number;
  fg3a: number;
  fg3Pct: number;
  oreb: number;
  reb: number;
  ast: number;
  tov: number;
  topPlayer?: GameDayPlayerLine | null;
  topPlayers?: GameDayPlayerLine[];
  rotationPlayers: GameDayPlayerLine[];
  [key: string]: any;
}

export interface GameDayHeroicClincher {
  id?: string;
  eventId: string;
  gameId: string;
  shotType: 'buzzer_beater' | 'game_winner';
  playerId: string;
  playerName: string;
  jersey?: string;
  teamId: string;
  teamAbbr: string;
  opponentAbbr: string;
  isHome: boolean;
  period: number;
  periodLabel: string;
  clock: string;
  clockSeconds: number;
  description: string;
  actionEs: string;
  points: number;
  scoreDisplay?: string;
  shotDistance?: number | null;
}

export interface GameDayMatchupCard {
  eventId: string;
  date: string;
  seasonLabel: string;
  contextTag: string;
  contextTone: 'amber' | 'emerald' | 'slate' | string;
  margin: number;
  totalPoints: number;
  pace: number;
  away: GameDayMatchupSide;
  home: GameDayMatchupSide;
  keyTakeawaysSimple: string[];
  keyTakeawaysAdvanced: string[];
  heroicClinchers?: GameDayHeroicClincher[];
  isExhibition?: boolean;
  competitionType?: string;
  competitionLabel?: string;
  [key: string]: any;
}

export interface GameDayTacticalExtreme {
  label: string;
  teamAbbr: string;
  valueDisplay: string;
  matchupLabel: string;
  eventId: string;
  factorKey?: 'efg' | 'tov' | 'oreb' | 'ftr';
  value?: number;
  lowerIsBetter?: boolean;
  slateAvg?: number;
  nbaSeasonAvg?: number;
  teamSeasonAvg?: number;
  deltaVsTeamSeason?: number;
}

export interface GameDayTacticalRadar {
  keys: Array<{
    title: string;
    summary: string;
  }>;
  extremes: GameDayTacticalExtreme[];
  defensiveDuels: string[];
}

export interface GameDayNightQuote {
  speaker: string;
  teamAbbr?: string;
  matchup?: string;
  quoteEs: string;
  sourceTitle?: string;
}

export interface GameDayTacticalWinnerLoserMetric {
  key: string;
  label: string;
  winnersAvg: number;
  losersAvg: number;
  delta: number;
  unit: '%' | 'pts' | 'rtg';
  higherIsBetter: boolean;
}

export interface GameDayTacticalB2BSplit {
  b2bGamesCount: number;
  b2bWins: number;
  b2bLosses: number;
  b2bNetRtg: number;
  restedNetRtg: number;
  b2bFgPct: number;
  restedFgPct: number;
  b2bPtsDeltaVsSeason: number;
}

export interface GameDayChalkboardLeader {
  key: 'paint' | 'fastBreak' | 'ptsOffTov' | 'secondChance' | 'bench';
  label: string;
  teamAbbr: string;
  teamName: string;
  value: number;
  sharePct?: number;
  detailText: string;
  matchupLabel: string;
  eventId: string;
  slateAvg?: number;
  nbaSeasonAvg?: number;
  teamSeasonAvg?: number;
  deltaVsTeamSeason?: number;
}

export interface GameDayTacticalCollective {
  winnersVsLosers: GameDayTacticalWinnerLoserMetric[];
  b2bSplit?: GameDayTacticalB2BSplit | null;
  chalkboardLeaders: GameDayChalkboardLeader[];
  startersVsBenchSummary?: {
    winnersStarterPtsAvg: number;
    winnersBenchPtsAvg: number;
    losersStarterPtsAvg: number;
    losersBenchPtsAvg: number;
  } | null;
}

export interface GameDayChroniclePayload {
  date: string;
  seasonLabel: string;
  gamesCount: number;
  generatedAt: string;
  engineMode: string;
  slateStatus?: 'ready' | 'upcoming' | 'in_progress' | 'cooldown_1h';
  slateFinishedAt?: string;
  chronicleReadyAt?: string;
  expectedGamesCount?: number;
  finishedGamesCount?: number;
  autoGenerated?: boolean;
  chronicleVersion?: 'v1_classic' | 'v2_tactical';
  groundingUsed?: boolean;
  headline: string;
  lead: string;
  tacticalRadar?: GameDayTacticalRadar;
  tacticalCollective?: GameDayTacticalCollective;
  dynamicSections: Array<{
    kicker: string;
    title: string;
    body: string;
  }>;
  pizarrasSection: string;
  hitosSection: string;
  espanolesSection: string;
  nightQuotes?: GameDayNightQuote[];
  clavesList: Array<{
    title: string;
    detail: string;
    body?: string;
  }>;
  heroicClinchers?: GameDayHeroicClincher[];
  spanishPlayersSummary: string;
  sources: Array<{ uri: string; title: string }>;
  archiveMeta?: GameDayArchiveMeta;
  [key: string]: any;
}

export interface GameDayExplosion {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  position?: string;
  opponentAbbr: string;
  isHome: boolean;
  result?: string;
  scoreDisplay?: string;
  kind?: string;
  minutes: number;
  minutesAvg: number;
  minutesDelta?: number;
  points: number;
  ptsAvg: number;
  ptsDelta: number;
  rebounds: number;
  assists: number;
  fgm?: number;
  fga?: number;
  fgaAvg?: number;
  usgEst?: number;
  usgAvg?: number;
  usgDelta?: number;
  plusMinus?: number;
  gameScore: number;
  [key: string]: any;
}

export interface GameDaySlump {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  position?: string;
  opponentAbbr: string;
  isHome: boolean;
  result?: string;
  scoreDisplay?: string;
  kind?: string;
  minutes: number;
  minutesAvg: number;
  minutesDelta?: number;
  points: number;
  ptsAvg: number;
  ptsDelta: number;
  rebounds: number;
  assists: number;
  fgm?: number;
  fga?: number;
  fgaAvg?: number;
  usgEst?: number;
  usgAvg?: number;
  usgDelta?: number;
  plusMinus?: number;
  gameScore: number;
  [key: string]: any;
}

export interface GameDayRoleShift {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  position?: string;
  opponentAbbr: string;
  isHome: boolean;
  result?: string;
  minutes: number;
  minutesAvg: number;
  minutesDelta: number;
  usgEst: number;
  usgAvg: number;
  usgDelta: number;
  points: number;
  rebounds: number;
  assists: number;
  fga?: number;
  fgaAvg?: number;
  plusMinus?: number;
  gameScore: number;
  shiftType: string;
  headlineSimple?: string;
  headlineAdvanced?: string;
  [key: string]: any;
}

export type LinealTitleKind = 'king' | 'potato';

export interface LinealTitleReignGame {
  eventId: string;
  date: string;
  awayAbbr: string;
  homeAbbr: string;
  awayScore: number;
  homeScore: number;
  holderAbbr: string;
  opponentAbbr: string;
  opponentName: string;
  opponentTeamId: string;
  isHome: boolean;
  role: 'captured' | 'defense' | 'inherited' | 'retained';
}

export interface LinealTitleSlateGame {
  eventId: string;
  date: string;
  awayAbbr: string;
  homeAbbr: string;
  awayScore: number;
  homeScore: number;
  outcome: 'captured' | 'defended' | 'passed' | 'retained';
  opponentAbbr: string;
  opponentName: string;
  opponentTeamId: string;
  previousHolderAbbr?: string;
  previousHolderName?: string;
  previousHolderTeamId?: string;
}

export interface LinealTitleTransfer {
  transferNumber: number;
  date: string;
  eventId: string;
  fromAbbr: string;
  fromName: string;
  fromTeamId: string;
  toAbbr: string;
  toName: string;
  toTeamId: string;
  awayAbbr: string;
  homeAbbr: string;
  awayScore: number;
  homeScore: number;
  outgoingReignDays: number;
  outgoingReignGames: number;
}

export interface LinealTitleDaysLeader {
  teamId: string;
  abbr: string;
  name: string;
  totalDays: number;
  reignsCount: number;
  totalReignGames: number;
  longestReignDays: number;
  longestReignGames: number;
  isCurrentHolder: boolean;
  record: string;
}

export interface LinealTitleReignSummary {
  reignNumber: number;
  teamId: string;
  abbr: string;
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  days: number;
  reignGames: number;
  acquiredFromAbbr?: string;
  lostToAbbr?: string;
  games: LinealTitleReignGame[];
  lostGame: LinealTitleReignGame | null;
}

export interface LinealTitleReignRecord {
  reignNumber: number;
  teamId: string;
  abbr: string;
  name: string;
  days: number;
  reignGames: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export interface LinealTitleTrackRecords {
  longestReignByDays: LinealTitleReignRecord | null;
  longestReignByGames: LinealTitleReignRecord | null;
  mostTotalDays: LinealTitleDaysLeader | null;
  mostReigns: LinealTitleDaysLeader | null;
  mostTotalGames: LinealTitleDaysLeader | null;
  uniqueTeamsCount: number;
}

export interface LinealTitleDualHolderEntry {
  teamId: string;
  abbr: string;
  name: string;
  record: string;
  kingDays: number;
  kingReigns: number;
  kingDefenses: number;
  kingLongestDays: number;
  firstKingDate: string;
  isCurrentKing: boolean;
  potatoDays: number;
  potatoReigns: number;
  potatoLosses: number;
  potatoLongestDays: number;
  firstPotatoDate: string;
  isCurrentPotato: boolean;
  netDays: number;
  journey: 'king_to_potato' | 'potato_to_king' | 'both_directions';
}

export interface LinealTitleNextGame {
  gameId: string;
  date: string;
  opponentAbbr: string;
  opponentName: string;
  opponentTeamId: string;
  opponentRecord: string;
  isHome: boolean;
}

export interface LinealTitleTrackState {
  kind: LinealTitleKind;
  titleLabel: string;
  initialSeed: {
    teamId: string;
    abbr: string;
    name: string;
    reason: string;
  };
  currentHolder: {
    teamId: string;
    abbr: string;
    name: string;
    record: string;
    reignStartDate: string;
    reignDays: number;
    reignGames: number;
    reignNumber: number;
    totalDaysSeason: number;
  };
  slateGame: LinealTitleSlateGame | null;
  lastTitleGame: LinealTitleReignGame | null;
  currentReignGames: LinealTitleReignGame[];
  reigns: LinealTitleReignSummary[];
  records: LinealTitleTrackRecords;
  transfers: LinealTitleTransfer[];
  daysLeaderboard: LinealTitleDaysLeader[];
  nextGame: LinealTitleNextGame | null;
  totalTransfers: number;
}

export interface GameDayLinealTitlesPayload {
  seasonLabel: string;
  seasonStartDate: string;
  asOfDate: string;
  totalSeasonDays: number;
  kingOfTheCourt: LinealTitleTrackState;
  hotPotato: LinealTitleTrackState;
  dualTitleTeams: LinealTitleDualHolderEntry[];
}

export interface GameDayPayload {
  selectedDate: string;
  seasonLabel: string;
  availableDates: Array<{
    date: string;
    seasonLabel: string;
    gamesCount: number;
    isExhibition?: boolean;
    specialEventLabel?: string;
  }>;
  isExhibitionSlate?: boolean;
  specialEventLabel?: string;
  pulse: {
    gamesCount: number;
    avgTotalPoints: number;
    leagueAvgTotalPoints: number;
    closeGamesCount: number;
    blowoutsCount: number;
    roadWinsCount: number;
    avgPace: number;
  };
  mvpOfTheNight: GameDayPlayerLine | null;
  topExplosion: any | null;
  statementTeamWin: any | null;
  idealFive: GameDayPlayerLine[];
  matchups: GameDayMatchupCard[];
  explosions: GameDayExplosion[];
  slumps: GameDaySlump[];
  roleShifts: GameDayRoleShift[];
  streakShifts: any[];
  liveOrScheduledToday: ScoreboardGame[];
  linealTitles?: GameDayLinealTitlesPayload | null;
  archiveMeta?: GameDayArchiveMeta;
  [key: string]: any;
}

export interface GameBoxScorePlayerLine {
  playerId: string;
  name: string;
  shortName: string;
  position: string;
  jersey: string;
  isStarter: boolean;
  starter?: boolean;
  minutes: number;
  minutesFormatted: string;
  points: number;
  rebounds: number;
  oreb: number;
  dreb: number;
  assists: number;
  steals: number;
  blocks: number;
  stocks?: number;
  turnovers: number;
  fouls: number;
  plusMinus: number;
  fgm: number;
  fga: number;
  fgPct: number;
  fg3m: number;
  fg3a: number;
  fg3Pct: number;
  ftm: number;
  fta: number;
  ftPct: number;
  tsPct: number;
  efgPct: number;
  usgEst: number;
  gameScore: number;
  doubleDouble?: boolean;
  tripleDouble?: boolean;
  country?: string;
  [key: string]: any;
}

export interface GameInactiveOrDnpItem {
  playerId?: string;
  name: string;
  jersey?: string;
  position?: string;
  statusType: 'injury' | 'dnp_cd' | 'foul_out' | 'inactive' | string;
  statusLabel: string;
  reason: string;
  foulOutPeriod?: string;
  foulOutClock?: string;
  minutesPlayed?: number;
  [key: string]: any;
}

export interface PlayerSeasonHighEntry {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  metricLabel: string;
  value: number;
  previousHigh?: number;
  [key: string]: any;
}

export interface GameReportTeamSide {
  teamId: string;
  abbr: string;
  name: string;
  shortName: string;
  recordAfter: string;
  score: number;
  isWinner: boolean;
  isBackToBack: boolean;
  starters: GameBoxScorePlayerLine[];
  bench: GameBoxScorePlayerLine[];
  totals: Record<string, any>;
  absencesAndDnp: GameInactiveOrDnpItem[];
  podium: GameBoxScorePlayerLine[];
  nextGame: Record<string, any>;
  [key: string]: any;
}

export interface GameTeamTacticalMetrics {
  abbr: string;
  efgPct: number;
  tovPct: number;
  orebPct: number;
  ftRate: number;
  astPct: number;
  paintSharePct: number | null;
  threePointRatePct: number;
  ptsPaint: number | null;
  ptsFastBreak: number | null;
  ptsOffTov: number | null;
  ptsSecondChance: number | null;
}

export interface GameTacticalProfile {
  away: GameTeamTacticalMetrics;
  home: GameTeamTacticalMetrics;
  decisiveFactorLabel: string;
  decisiveFactorSummary: string;
  closingLineupAway: string[];
  closingLineupHome: string[];
  closingLineupVersion?: number;
  defensiveDuels: string[];
}

export interface GameTacticalKey {
  title: string;
  summary: string;
}

export interface GamePostgameQuote {
  speaker: string;
  teamAbbr?: string;
  quoteEs: string;
  sourceTitle?: string;
}

export interface NbaBlueprintDefensiveSpotlight {
  defTeamAbbr: string;
  offTeamAbbr: string;
  defPlayerName: string;
  offPlayerName: string;
  matchupTime: string;
  pointsAllowed: number;
  fgm: number;
  fga: number;
  fgPct: number;
  fg3m: number;
  fg3a: number;
  assists: number;
  totalDefenseTime?: string;
}

export interface NbaBlueprintGravitySpotlight {
  teamAbbr: string;
  playerName: string;
  jersey?: string;
  position?: string;
  overallGravity: number;
  onBallPerimeter: number;
  offBallPerimeter: number;
  onBallInterior: number;
  offBallInterior: number;
}

export interface NbaBlueprintLeverageSpotlight {
  teamAbbr: string;
  playerName: string;
  jersey?: string;
  position?: string;
  overall: number;
  shooting: number;
  creation: number;
  onBallDefense: number;
  rebounding: number;
  turnovers: number;
}

export interface NbaBlueprintDefiningMoment {
  rank: number;
  title: string;
  summary: string;
  category?: string;
}

export interface NbaMatchupPair {
  defTeamAbbr: string;
  offTeamAbbr: string;
  defenderName: string;
  defenderJersey?: string;
  offensiveName: string;
  offensiveJersey?: string;
  matchupMinutes: string;
  matchupSeconds: number;
  partialPossessions: number;
  pointsAllowed: number;
  fgm: number;
  fga: number;
  fgPct: number;
  fg3m: number;
  fg3a: number;
  matchupAssists: number;
  matchupTurnovers: number;
  switchesOn: number;
}

export interface NbaOfficialTrackingData {
  sourceSeason: string;
  blueprintUrl?: string;
  blueprintAvailable: boolean;
  matchupsAvailable: boolean;
  defensiveSpotlights: NbaBlueprintDefensiveSpotlight[];
  gravitySpotlights: NbaBlueprintGravitySpotlight[];
  leverageSpotlights: NbaBlueprintLeverageSpotlight[];
  definingMoments: NbaBlueprintDefiningMoment[];
  topMatchups: NbaMatchupPair[];
}

export interface GameNarrativePayload {
  eventId: string;
  generatedAt: string;
  engineMode: string;
  chronicleVersion?: 'v1_classic' | 'v2_tactical';
  groundingUsed?: boolean;
  pressHeadline: string;
  pressLead: string;
  tacticalKeys?: GameTacticalKey[];
  gameFlowSection: string;
  chalkboardSection: string;
  defensiveMatchupsSection?: string;
  tacticalProfile?: GameTacticalProfile;
  officialTracking?: NbaOfficialTrackingData;
  postgameQuotes?: GamePostgameQuote[];
  dynamicSpotlight: {
    kicker?: string;
    title: string;
    body: string;
  } | null;
  xFactorSection: string;
  spanishSection: string;
  verdictSection: string;
  sources: Array<{ uri: string; title: string }>;
  archiveMeta?: GameDayArchiveMeta;
  [key: string]: any;
}

export interface GameOfficialReportData {
  eventId: string;
  date: string;
  seasonLabel: string;
  pasoBTitle: string;
  arenaName: string;
  arenaCity: string;
  attendance: number | null;
  attendanceFormatted: string;
  durationMinutes: number | null;
  officials: string[];
  isOvertime: boolean;
  overtimeCount: number;
  decisivePeriodLabel: string;
  leadChanges: number | null;
  timesTied: number | null;
  leagueAvgPace: number;
  paceDiffVsLeague: number;
  periods: Array<{
    period: number;
    label: string;
    awayScore: number;
    homeScore: number;
    [key: string]: any;
  }>;
  away: GameReportTeamSide;
  home: GameReportTeamSide;
  spanishPlayersReport: {
    hasSpanishPlayers: boolean;
    summaryLine: string;
    details: any[];
  };
  milestonesList: any[];
  teamComparisonRows: any[];
  leaderComparisonRows: any[];
  heroicClinchers?: GameDayHeroicClincher[];
  archiveMeta?: GameDayArchiveMeta;
  [key: string]: any;
}

export type FantasyInjurySeverity =
  | 'healthy'
  | 'probable'
  | 'questionable'
  | 'doubtful'
  | 'dtd'
  | 'out'
  | 'ir'
  | 'suspended';

export type FantasyAbsenceTier =
  | 'healthy'
  | 'b2b_rest'
  | 'punctual'
  | 'long_term';

export type FantasyProjectionMode = 'smart' | 'conservative';

export interface FantasyPlayerInjuryAlert {
  playerNameNorm: string;
  displayName: string;
  severity: FantasyInjurySeverity;
  absenceTier?: FantasyAbsenceTier;
  statusLabelEs: string;
  detailEs: string;
  [key: string]: any;
}

export interface FantasyTeamGameSlot {
  gameId: string;
  dateIso: string;
  dateTimeUtc?: string;
  dayShortEs?: string;
  opponentAbbr: string;
  isHome: boolean;
  isBackToBack?: boolean;
  isPendingCup?: boolean;
  cupLabel?: string;
  [key: string]: any;
}

export interface FantasyWeekWindow {
  id: string;
  weekNumber?: number;
  label: string;
  rangeLabel: string;
  startIso: string;
  endIso: string;
  lockDeadlineLabel: string;
  isLocked: boolean;
  isCurrent?: boolean;
  hasPendingCupGames?: boolean;
  pendingCupGamesCount?: number;
  teamSchedules: Record<
    string,
    {
      gamesCount: number;
      b2bCount: number;
      homeCount?: number;
      awayCount?: number;
      games: FantasyTeamGameSlot[];
      [key: string]: any;
    }
  >;
  [key: string]: any;
}

export interface FantasyRosterContract {
  playerId: string;
  slot: 'starter' | 'bench' | 'ir' | string;
}

export interface FantasyGameCorrection {
  fptsDelta: number;
  reason?: string;
  updatedAt?: number;
}

export interface FantasyExcludedGame {
  eventId: string;
  date: string;
  awayAbbr?: string;
  homeAbbr?: string;
  reason: string;
  excludedAt?: number;
}

export interface FantasyManualLeagueState {
  updatedAt: number;
  myTeamName: string;
  roster: FantasyRosterContract[];
  takenRivalIds: string[];
  rivalRosters: Record<string, string[]>;
  rivalTeamNames: Record<string, string>;
  gameCorrections?: Record<string, FantasyGameCorrection>;
  excludedGames?: Record<string, FantasyExcludedGame>;
}

export type FantasyStorageMode = 'upstash-redis' | 'local-disk' | 'tmp-ephemeral';

export interface FantasyEspnSyncPayload {
  generatedAt: string;
  injuriesByNormName: Record<string, FantasyPlayerInjuryAlert>;
  injuriesByPlayerId: Record<string, FantasyPlayerInjuryAlert>;
  weeks: FantasyWeekWindow[];
  seasonWeeks?: FantasyWeekWindow[];
  defaultWeekId: string;
  rosterPlayers?: PlayerSummary[];
  savedState: FantasyManualLeagueState | null;
  storageMode?: FantasyStorageMode;
  cloudConfigured?: boolean;
}

export type AwardCategoryId =
  | 'mvp'
  | 'roy'
  | 'mip'
  | 'dpoy'
  | '6moy'
  | 'clutch'
  | 'hustle'
  | 'all_nba';

export type AwardIndividualCategoryId = Exclude<AwardCategoryId, 'all_nba'>;

export type AwardSeasonScope = '2027' | '2026';

export interface AwardCandidateMetricItem {
  key: string;
  label: string;
  valueDisplay: string;
  subDisplay?: string;
  tone?: 'positive' | 'negative' | 'accent' | 'neutral';
}

export interface AwardScoreBreakdown {
  production: number;
  efficiencyImpact: number;
  teamContext: number;
  momentum: number;
}

export interface AwardCandidateEntry {
  playerId: string;
  playerName: string;
  teamId: string;
  teamAbbr: string;
  teamName: string;
  position: string;
  teamWins: number;
  teamLosses: number;
  teamWinPct: number;
  conference: string;
  conferenceSeed: number;
  gamesPlayed: number;
  teamGamesPlayed: number;
  gamesStarted: number;
  benchGames: number;
  projectedGames82: number;
  awardScore: number;
  scoreBreakdown: AwardScoreBreakdown;
  minutesAvg: number;
  ptsAvg: number;
  rebAvg: number;
  astAvg: number;
  stlAvg: number;
  blkAvg: number;
  stocksAvg: number;
  tsPct: number;
  efgPct: number;
  gmScAvg: number;
  plusMinusAvg: number;
  netRtg: number;
  recentWindowGames: number;
  recentPtsAvg: number;
  recentPtsDelta: number;
  recentGmScAvg: number;
  recentGmScDelta: number;
  momentumLabel: string;
  momentumTone: 'positive' | 'negative' | 'neutral';
  activeStreakLabel: string | null;
  activeStreakCount: number;
  yoyPtsDelta?: number;
  yoyPraDelta?: number;
  yoyTsDelta?: number;
  prevPtsAvg?: number;
  clutchGames?: number;
  clutchWins?: number;
  clutchLosses?: number;
  clutchPtsAvg?: number;
  clutchTsPct?: number;
  clutchPlusMinusAvg?: number;
  deflectionsAvg?: number;
  contestedShotsAvg?: number;
  looseBallsAvg?: number;
  screenAssistsAvg?: number;
  boxOutsAvg?: number;
  orebAvg?: number;
  metricsSimple: AwardCandidateMetricItem[];
  metricsAdvanced: AwardCandidateMetricItem[];
  summarySimple: string;
  summaryAdvanced: string;
}

export interface SeasonAwardsPayload {
  generatedAt: string;
  dataSource: DataSourceKind;
  seasonScope: AwardSeasonScope;
  seasonLabel: string;
  avgTeamGamesPlayed: number;
  defaultMinProjectedGames: number;
  categories: Record<AwardIndividualCategoryId, AwardCandidateEntry[]>;
  allNbaPool: AwardCandidateEntry[];
}

export type NbaAdvancedCategory =
  | 'zones'
  | 'clutch'
  | 'defense_hustle'
  | 'tracking'
  | 'playtypes'
  | 'scoring'
  | 'four_factors'
  | 'violations';

export interface ShotZoneMetric {
  fgm: number;
  fga: number;
  fgPct: number;
  fgmTotal?: number;
  fgaTotal?: number;
}

export interface NbaShotZonesEntry {
  entityId: string;
  entityName: string;
  teamId: string;
  teamAbbr: string;
  restrictedArea: ShotZoneMetric;
  paintNonRa: ShotZoneMetric;
  midRange: ShotZoneMetric;
  leftCorner3: ShotZoneMetric;
  rightCorner3: ShotZoneMetric;
  aboveBreak3: ShotZoneMetric;
  corner3: ShotZoneMetric;
  backcourt: ShotZoneMetric;
  totalRimFga: number;
  rimFgPct: number;
  totalThreeFga: number;
  threeFgPct: number;
  totalRimFgaTotal?: number;
  totalThreeFgaTotal?: number;
}

export interface NbaClutchEntry {
  entityId: string;
  entityName: string;
  teamId: string;
  teamAbbr: string;
  gp: number;
  w: number;
  l: number;
  wPct: number;
  min: number;
  pts: number;
  fgm: number;
  fga: number;
  fgPct: number;
  fg3m: number;
  fg3a: number;
  fg3Pct: number;
  ftm: number;
  fta: number;
  ftPct: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  plusMinus: number;
  offRtg: number;
  defRtg: number;
  netRtg: number;
  tsPct: number;
  efgPct: number;
  usgPct: number;
  pie: number;
}

export interface NbaDefenseHustleEntry {
  entityId: string;
  entityName: string;
  teamId: string;
  teamAbbr: string;
  gp: number;
  min: number;
  defRating: number;
  stl: number;
  blk: number;
  dreb: number;
  drebPct: number;
  pctDreb?: number;
  pctStl?: number;
  pctBlk?: number;
  oppPtsOffTov: number;
  oppPts2ndChance: number;
  oppPtsFb: number;
  oppPtsPaint: number;
  ptsPaint?: number;
  pts2ndChance?: number;
  ptsFb?: number;
  ptsOffTov?: number;
  blka?: number;
  pf?: number;
  pfd?: number;
  defWs: number;
  dFgm: number;
  dFga: number;
  dFgPct: number;
  normalFgPct: number;
  pctPlusMinus: number;
  defFreq: number;
  oppFgm?: number;
  oppFga?: number;
  oppFgPct?: number;
  oppFg3m?: number;
  oppFg3a?: number;
  oppFg3Pct?: number;
  oppFtm?: number;
  oppFta?: number;
  oppFtPct?: number;
  oppOreb?: number;
  oppDreb?: number;
  oppReb?: number;
  oppAst?: number;
  oppTov?: number;
  oppStl?: number;
  oppBlk?: number;
  oppBlka?: number;
  oppPf?: number;
  oppPfd?: number;
  oppPts?: number;
  contestedShots: number;
  contestedShots2pt: number;
  contestedShots3pt: number;
  deflections: number;
  chargesDrawn: number;
  screenAssists: number;
  screenAstPts: number;
  offLooseBalls: number;
  defLooseBalls: number;
  looseBalls: number;
  pctLooseBallsOff?: number;
  pctLooseBallsDef?: number;
  offBoxOuts: number;
  defBoxOuts: number;
  boxOuts: number;
  boxOutTeamRebs: number;
  boxOutPlayerRebs: number;
  pctBoxOutsOff: number;
  pctBoxOutsDef: number;
  pctBoxOutsTeamReb?: number;
  pctBoxOutsReb?: number;
}

export interface NbaTrackingEntry {
  entityId: string;
  entityName: string;
  teamId: string;
  teamAbbr: string;
  gp: number;
  min: number;
  drives: number;
  driveFgm?: number;
  driveFga?: number;
  drivePts: number;
  driveFgPct: number;
  driveAstPct: number;
  driveTovPct: number;
  drivePassesPct?: number;
  catchShootFgm: number;
  catchShootFga: number;
  catchShootPts: number;
  catchShootFgPct?: number;
  catchShootFg3Pct: number;
  catchShootEfgPct: number;
  pullUpFgm: number;
  pullUpFga: number;
  pullUpPts: number;
  pullUpFgPct?: number;
  pullUpFg3Pct: number;
  pullUpEfgPct: number;
  passesMade: number;
  passesReceived: number;
  secondaryAst: number;
  potentialAst: number;
  astPtsCreated: number;
  astToPassPctAdj: number;
  orebContestPct: number;
  orebChances?: number;
  orebChancePctAdj?: number;
  avgOrebDist?: number;
  drebContestPct: number;
  drebChances?: number;
  drebChancePctAdj?: number;
  avgDrebDist?: number;
  rebContestPct?: number;
  rebChances: number;
  rebChancePctAdj: number;
  avgRebDist: number;
  distMiles: number;
  distMilesOff: number;
  distMilesDef: number;
  avgSpeed: number;
  avgSpeedOff: number;
  avgSpeedDef: number;
  touches: number;
  frontCtTouches?: number;
  timeOfPoss?: number;
  avgSecPerTouch?: number;
  avgDribPerTouch?: number;
  ptsPerTouch?: number;
  paintTouches: number;
  paintTouchFgPct: number;
  paintTouchPts: number;
  ptsPerPaintTouch?: number;
  postTouches: number;
  postTouchFgPct: number;
  postTouchPts: number;
  ptsPerPostTouch?: number;
  elbowTouches: number;
  ptsPerElbowTouch?: number;
}

export interface NbaScoringSplitsEntry {
  entityId: string;
  entityName: string;
  teamId: string;
  teamAbbr: string;
  gp: number;
  min: number;
  pctFga2pt: number;
  pctFga3pt: number;
  pctPts2pt: number;
  pctPts2ptMr: number;
  pctPts3pt: number;
  pctPtsFb: number;
  pctPtsFt: number;
  pctPtsOffTov: number;
  pctPtsPaint: number;
  pctAst2pm: number;
  pctUast2pm: number;
  pctAst3pm: number;
  pctUast3pm: number;
  pctAstFgm: number;
  pctUastFgm: number;
}

export interface NbaFourFactorsEntry {
  entityId: string;
  entityName: string;
  teamId: string;
  teamAbbr: string;
  gp: number;
  min: number;
  offRtg: number;
  defRtg: number;
  netRtg: number;
  pace: number;
  efgPct: number;
  ftaRate: number;
  tmTovPct: number;
  orebPct: number;
  oppEfgPct: number;
  oppFtaRate: number;
  oppTovPct: number;
  oppOrebPct: number;
  tsPct?: number;
  drebPct?: number;
  rebPct?: number;
  astPct?: number;
  astTo?: number;
  astRatio?: number;
  usgPct?: number;
  pie?: number;
}

export interface NbaViolationsEntry {
  entityId: string;
  entityName: string;
  teamId: string;
  teamAbbr: string;
  gp: number;
  min: number;
  travel: number;
  doubleDribble: number;
  discontinuedDribble: number;
  offThreeSec: number;
  fiveSec: number;
  eightSec: number;
  shotClock: number;
  inbound: number;
  backcourt: number;
  offGoaltending: number;
  palming: number;
  offFoul: number;
  defThreeSec: number;
  charge: number;
  delayOfGame: number;
  defGoaltending: number;
  lane: number;
  jumpBall: number;
  kickedBall: number;
  totalViolations: number;
  pf: number;
  pfd: number;
  blka: number;
  tov: number;
  dd2: number;
  td3: number;
  nbaFantasyPts: number;
  ptsPaint?: number;
  pts2ndChance?: number;
  ptsFb?: number;
  ptsOffTov?: number;
  oppPtsPaint?: number;
  oppPts2ndChance?: number;
  oppPtsFb?: number;
  oppPtsOffTov?: number;
}

export interface NbaPlaytypeRow {
  playType: string;
  playTypeLabelEs: string;
  typeGrouping: 'offensive' | 'defensive';
  percentile: number;
  gp: number;
  possPct: number;
  ppp: number;
  fgPct: number;
  efgPct: number;
  ftPossPct: number;
  tovPossPct: number;
  sfPossPct: number;
  scorePossPct: number;
  poss: number;
  pts: number;
}

export interface NbaPlaytypeEntitySummary {
  entityId: string;
  entityName: string;
  teamId: string;
  teamAbbr: string;
  gp: number;
  totalPossOff: number;
  topPlayTypeOff: NbaPlaytypeRow | null;
  topPlayTypeDef: NbaPlaytypeRow | null;
  offensive: NbaPlaytypeRow[];
  defensive: NbaPlaytypeRow[];
}

export interface NbaOnOffSplitEntry {
  playerId: string;
  playerName: string;
  gp: number;
  minOn: number;
  offRtgOn: number;
  defRtgOn: number;
  netRtgOn: number;
  paceOn: number;
  efgOn: number;
  tsOn: number;
  minOff: number;
  offRtgOff: number;
  defRtgOff: number;
  netRtgOff: number;
  paceOff: number;
  efgOff: number;
  tsOff: number;
  netDiff: number;
  offDiff: number;
  defDiff: number;
}

export type NbaHeroicShotType = 'buzzer_beater' | 'game_winner' | 'ot_tying_buzzer';

export interface NbaHeroicShotEntry {
  id: string;
  seasonLabel: string;
  gameId: string;
  date: string;
  playerId: string;
  playerName: string;
  teamId: string;
  teamAbbr: string;
  opponentAbbr: string;
  isHome: boolean;
  shotType: NbaHeroicShotType;
  period: number;
  periodLabel: string;
  clock: string;
  clockSeconds: number;
  description: string;
  points: number;
  finalScoreTeam: number;
  finalScoreOpp: number;
  wonGame: boolean;
  shotDistance?: number | null;
}

export interface NbaHeroicShotCountSummary {
  buzzerBeaters: number;
  gameWinners: number;
  otTyingBuzzers: number;
}

export interface NbaHeroicShotsResponse {
  season: string;
  generatedAt: string;
  totalEvents: number;
  items: NbaHeroicShotEntry[];
  playerCounts: Record<string, NbaHeroicShotCountSummary>;
  teamCounts: Record<string, NbaHeroicShotCountSummary>;
}

export interface NbaLineupEntry {
  groupId: string;
  groupName: string;
  teamId: string;
  teamAbbr: string;
  groupQuantity: 2 | 3 | 5;
  gp: number;
  w: number;
  l: number;
  wPct: number;
  min: number;
  offRtg: number;
  defRtg: number;
  netRtg: number;
  pace: number;
  efgPct: number;
  tsPct: number;
  orebPct: number;
  drebPct: number;
  rebPct: number;
  astPct: number;
  astTo: number;
  astRatio?: number;
  tovPct: number;
  poss: number;
  pie: number;
  // Capa 1: Básicas & Caja (leaguedashlineups?MeasureType=Base)
  pts?: number;
  reb?: number;
  oreb?: number;
  dreb?: number;
  ast?: number;
  stl?: number;
  blk?: number;
  blka?: number;
  tov?: number;
  pf?: number;
  pfd?: number;
  fgm?: number;
  fga?: number;
  fgPct?: number;
  fg3m?: number;
  fg3a?: number;
  fg3Pct?: number;
  ftm?: number;
  fta?: number;
  ftPct?: number;
  plusMinus?: number;
  // Capa 2: Cuatro Factores oficiales de la alineación (MeasureType=Four Factors)
  ftaRate?: number;
  oppEfgPct?: number;
  oppFtaRate?: number;
  oppTovPct?: number;
  oppOrebPct?: number;
  // Capas 3-10 integradas (Scoring/Misc/Opponent oficial + composición de jugadores del quinteto/dúo/trío)
  advFourFactors?: NbaFourFactorsEntry;
  advScoring?: NbaScoringSplitsEntry;
  advZones?: NbaShotZonesEntry;
  advTracking?: NbaTrackingEntry;
  advDefHustle?: NbaDefenseHustleEntry;
  advClutch?: NbaClutchEntry;
  advPlaytypes?: NbaPlaytypeEntitySummary;
  advViolations?: NbaViolationsEntry;
}

export interface NbaAdvancedLeagueResponse<T = any> {
  season: string;
  seasonLabel: string;
  category: NbaAdvancedCategory;
  scope: 'team' | 'player';
  generatedAt: string;
  unavailable?: boolean;
  items: T[];
}

export interface NbaLineupsResponse {
  season: string;
  seasonLabel: string;
  groupQuantity: 2 | 3 | 5;
  teamId: string;
  generatedAt: string;
  unavailable?: boolean;
  items: NbaLineupEntry[];
}

export interface NbaAdvancedBenchmarkStat {
  mean: number;
  sd: number;
}

export interface NbaTeamDossierAdvancedResponse {
  teamId: string;
  season: string;
  seasonLabel: string;
  generatedAt: string;
  unavailable?: boolean;
  shotZones: NbaShotZonesEntry | null;
  clutch: NbaClutchEntry | null;
  defenseHustle: NbaDefenseHustleEntry | null;
  tracking: NbaTrackingEntry | null;
  scoring?: NbaScoringSplitsEntry | null;
  fourFactors?: NbaFourFactorsEntry | null;
  violations?: NbaViolationsEntry | null;
  playtypesOff: NbaPlaytypeRow[];
  playtypesDef: NbaPlaytypeRow[];
  onOffSplits: NbaOnOffSplitEntry[];
  lineups5: NbaLineupEntry[];
  lineups3?: NbaLineupEntry[];
  lineups2: NbaLineupEntry[];
  heroicShots?: NbaHeroicShotEntry[];
  leagueBenchmarks?: Record<string, NbaAdvancedBenchmarkStat>;
}

export interface NbaPlayerDossierAdvancedResponse {
  playerId: string;
  teamId: string;
  season: string;
  seasonLabel: string;
  generatedAt: string;
  unavailable?: boolean;
  shotZones: NbaShotZonesEntry | null;
  clutch: NbaClutchEntry | null;
  defenseHustle: NbaDefenseHustleEntry | null;
  tracking: NbaTrackingEntry | null;
  scoring?: NbaScoringSplitsEntry | null;
  fourFactors?: NbaFourFactorsEntry | null;
  violations?: NbaViolationsEntry | null;
  playtypesOff: NbaPlaytypeRow[];
  playtypesDef: NbaPlaytypeRow[];
  onOffSplit: NbaOnOffSplitEntry | null;
  heroicShots?: NbaHeroicShotEntry[];
  leagueBenchmarks?: Record<string, NbaAdvancedBenchmarkStat>;
}

export type MilestoneNotificationMinSeverity = 'all' | 'high' | 'epic';

export interface MilestoneNotificationsConfigValues {
  enabled: boolean;
  lookbackDays: number;
  maxNotifications: number;
  minSeverity: MilestoneNotificationMinSeverity;
  dedupePlayerGame: boolean;

  // Grupo 1: Actuaciones de Partido (12)
  scoringMilestoneEnabled: boolean;
  scoringThreshold: number;
  careerHighEnabled: boolean;
  careerHighMinGames: number;
  careerHighMinPts: number;
  careerHighMinReb: number;
  careerHighMinAst: number;
  careerHighMin3pm: number;
  careerHighMinStlBlk: number;
  seasonHighPtsEnabled: boolean;
  /** Porcentaje mínimo de PJ previos respecto a los partidos disputados por los equipos en la temporada actual (5–90%). */
  seasonHighMinGamesPct: number;
  /** @deprecated Reemplazado por seasonHighMinGamesPct. */
  seasonHighMinGames?: number;
  seasonHighMinPts: number;
  seasonHighMinReb: number;
  seasonHighMinAst: number;
  seasonHighMin3pm: number;
  seasonHighMinStlBlk: number;
  threePointExplosionEnabled: boolean;
  threePointThreshold: number;
  assistExplosionEnabled: boolean;
  assistExplosionThreshold: number;
  reboundExplosionEnabled: boolean;
  reboundExplosionThreshold: number;
  orebExplosionEnabled: boolean;
  orebExplosionThreshold: number;
  tripleDoubleEnabled: boolean;
  tripleDoubleMinStat: number;
  twentyTwentyEnabled: boolean;
  twentyTwentyPtsMin: number;
  twentyTwentySecMin: number;
  doubleDoubleEnabled: boolean;
  doubleDoubleMinPts: number;
  efficiencySniperEnabled: boolean;
  efficiencyMinPts: number;
  efficiencyMinFgPct: number;
  cleanPlaymakerEnabled: boolean;
  cleanPlaymakerMinAst: number;
  cleanPlaymakerMinPts: number;

  // Grupo 2: Defensa, Impacto y Colectivo (4)
  defenseMilestoneEnabled: boolean;
  defenseMinBlk: number;
  defenseMinStl: number;
  defenseComboMinEach: number;
  gameScoreMilestoneEnabled: boolean;
  gameScoreThreshold: number;
  plusMinusMilestoneEnabled: boolean;
  plusMinusThreshold: number;
  teamBlowoutEnabled: boolean;
  teamMarginThreshold: number;
  teamPointsThreshold: number;

  // Grupo 3: Clutch & Buzzer Beaters (4)
  heroicBuzzerEnabled: boolean;
  heroicOtTieEnabled: boolean;
  heroicGameWinnerEnabled: boolean;
  heroicGameWinnerMaxSec: number;
  heroicLongRangeEnabled: boolean;
  heroicLongRangeMinFt: number;

  // Grupo 4: Barreras Acumuladas de Temporada (8)
  cumPointsEnabled: boolean;
  seasonPointsStep: number;
  cum3pmEnabled: boolean;
  season3pmStep: number;
  cumRebEnabled: boolean;
  seasonRebStep: number;
  cumOrebEnabled: boolean;
  seasonOrebStep: number;
  cumAstEnabled: boolean;
  seasonAstStep: number;
  cumStlEnabled: boolean;
  seasonStlStep: number;
  cumBlkEnabled: boolean;
  seasonBlkStep: number;
  teamSeasonWinsMilestoneEnabled: boolean;
  teamSeasonWinsStep: number;

  // Grupo 5: Hitos Inminentes & Rachas (3)
  imminentMilestonesEnabled: boolean;
  /** Si true, solo muestra hitos inminentes de jugadores/equipos que hayan disputado partido en esa jornada. */
  imminentOnlyTeamsPlayedThatNight: boolean;
  imminentPtsWithin: number;
  imminentOtherWithin: number;
  streakMilestoneEnabled: boolean;
  /** Si true, también notifica en la campana cuando se rompe una racha activa. */
  streakBrokenEnabled: boolean;
  /** Si true, permite mostrar a la vez la mejor racha activa y la mejor racha rota de un mismo jugador en la misma jornada. */
  streakAllowBothActiveAndBroken: boolean;
  /** Si true, encadena partidos de la temporada anterior al contar rachas activas y rotas (ej. final 25-26 + 26-27). */
  streakCrossSeasonEnabled: boolean;
  /** Filtro opcional de campana: 0 = hereda exacto de Rachas Automáticas; >0 = avisar solo si lleva >= max(regla, N) PJ. */
  streakMinGames: number;
  /** @deprecated Heredado por compatibilidad; los umbrales de puntos y métricas viven exclusivamente en Rachas Automáticas. */
  streakPtsThreshold?: number;
  teamWinStreakEnabled: boolean;
  /** Filtro opcional de campana para equipos: 0 = hereda exacto de Rachas Automáticas; >0 = avisar solo si lleva >= max(regla, N) PJ. */
  teamWinStreakMin: number;
  /** Claves de disparadores que nunca se agrupan/fusionan por jugador y partido. */
  noGroupTriggerKeys: string[];
  /** Claves de disparadores prioritarios: se muestran primero y quedan exentos del corte máximo. */
  priorityTriggerKeys: string[];
  /** Orden de prioridad (de mayor a menor) al consolidar múltiples hitos de un mismo jugador y partido. */
  groupingPriorityOrder: string[];
  /** Si true, las horquillas se recalibran automáticamente con la Media NBA de la temporada actual. */
  nbaAvgAutoEnabled: boolean;
  /** Porcentaje mínimo de PJ exigido a los jugadores en el cálculo automático de Media NBA (10–90%). */
  nbaAvgMinGamesPct: number;
  /** Claves numéricas editadas manualmente que se respetan incluso con Auto Media NBA activo. */
  nbaAvgManualOverrideKeys: string[];
}

export interface MilestoneNotificationsConfig extends MilestoneNotificationsConfigValues {
  updatedAt: number;
}

export type MilestoneNotificationCategory =
  | 'record'
  | 'scoring'
  | 'triple_double'
  | 'heroic'
  | 'streak'
  | 'cumulative'
  | 'imminent'
  | 'defense'
  | 'team';

export interface MilestoneGroupedSubItem {
  id: string;
  category: MilestoneNotificationCategory;
  severity: 'epic' | 'high' | 'info';
  title: string;
  detail: string;
  badgeText: string;
  triggerKey?: string | null;
}

export interface GameDayAlertGroupingPolicy {
  dedupePlayerGame: boolean;
  noGroupTriggerKeys: string[];
  priorityTriggerKeys?: string[];
  groupingPriorityOrder: string[];
}

export interface MilestoneNotificationItem {
  id: string;
  category: MilestoneNotificationCategory;
  severity: 'epic' | 'high' | 'info';
  title: string;
  detail: string;
  badgeText: string;
  date: string;
  entityType: 'player' | 'team';
  entityId: string;
  entityName: string;
  teamAbbr: string;
  eventId?: string;
  opponentAbbr?: string;
  isImminent?: boolean;
  triggerKey?: string | null;
  mergedCount?: number;
  mergedItems?: MilestoneGroupedSubItem[];
}

export interface MilestoneNotificationsPayload {
  enabled: boolean;
  generatedAt: string;
  latestDate: string;
  notifications: MilestoneNotificationItem[];
  summary: {
    total: number;
    epicCount: number;
    imminentCount: number;
    totalBeforeCap?: number;
    consolidatedCount?: number;
  };
}

export interface GameDayAlertsPayload {
  enabled: boolean;
  selectedDate: string;
  latestDate: string;
  seasonLabel: string;
  isLatestDate: boolean;
  generatedAt: string;
  alerts: MilestoneNotificationItem[];
  summary: {
    total: number;
    epicCount: number;
    highCount: number;
    infoCount: number;
    imminentCount: number;
    recordsCount: number;
    streaksCount: number;
  };
  groupingPolicy?: GameDayAlertGroupingPolicy;
  archiveMeta?: GameDayArchiveMeta;
}

export interface GameDayAlertsReadStatePayload {
  ok?: boolean;
  readIds: string[];
  updatedAt: number;
}

export interface MilestoneNbaBenchmarks {
  season: string;
  maxTeamGames: number;
  avgPlayerGames: number;
  avgPlayerGamesPct: number;
  pts: number;
  reb: number;
  oreb: number;
  ast: number;
  fg3m: number;
  stl: number;
  blk: number;
  gmsc: number;
  fgPct: number;
  effMin8FgaPts: number;
  effMin8FgaFgPctP99: number;
  plusMinusPosAvg: number;
  plusMinusP99: number;
  ddAvgPts: number;
  cleanAvgAst: number;
  cleanAvgPts: number;
  p99Pts: number;
  p99Reb: number;
  p99Oreb: number;
  p99Ast: number;
  p99Fg3m: number;
  p99Stl: number;
  p99Blk: number;
  p99GmSc: number;
  avgSeasonHighPts: number;
  avgSeasonHighReb: number;
  avgSeasonHighAst: number;
  avgSeasonHigh3pm: number;
  avgSeasonHighStlBlk: number;
  cumAvgPts: number;
  cumMaxPts: number;
  cumAvg3pm: number;
  cumMax3pm: number;
  cumAvgReb: number;
  cumMaxReb: number;
  cumAvgOreb: number;
  cumMaxOreb: number;
  cumAvgAst: number;
  cumMaxAst: number;
  cumAvgStl: number;
  cumMaxStl: number;
  cumAvgBlk: number;
  cumMaxBlk: number;
  teamAvgPts: number;
  teamAvgWinMargin: number;
  teamAvgWins: number;
  teamMaxWins: number;
  teamAvgWinStreak: number;
  teamMaxWinStreak: number;
  heroicAvgGwSec: number | null;
  heroicAvgDistFt: number | null;
}

export interface MilestoneNotificationCountsPreview {
  seasonCounts: Record<string, number>;
  recentCounts: Record<string, number>;
  seasonRawCounts?: Record<string, number>;
  recentRawCounts?: Record<string, number>;
  bellCounts?: Record<string, number>;
  absorbedCounts?: Record<string, number>;
  totalDates: number;
  totalEnabledRecentAlerts: number;
  estimatedFinalAlerts?: number;
  cappedBellTotal?: number;
  nbaBenchmarks?: MilestoneNbaBenchmarks;
  nbaAvgMeta?: MilestoneNbaAvgCalibrationMeta;
}

export interface MilestoneNbaAvgCalibrationMeta {
  season: string;
  minGamesPct: number;
  minGamesRequired: number;
  maxTeamGames: number;
  qualifiedPlayersCount: number;
  totalPlayersCount: number;
  qualifiedGamesCount: number;
  leagueAverages: {
    pts: number;
    reb: number;
    oreb: number;
    ast: number;
    fg3m: number;
    stl: number;
    blk: number;
    gmsc: number;
    fgPct: number;
    teamPts: number;
    winMargin: number;
  };
}

export interface MilestoneNbaAvgCalibrationPayload {
  thresholds: Partial<MilestoneNotificationsConfigValues>;
  meta: MilestoneNbaAvgCalibrationMeta;
}

// ---------------------------------------------------------------------------
// Fase 6: Histórico Integral NBA, Career Highs y Trayectorias
// ---------------------------------------------------------------------------

export type CareerScope = 'regular' | 'playoffs';

export interface CareerSeasonLine {
  season: string; // e.g. '2025-26'
  teamAbbr: string; // e.g. 'LAL' or 'DAL/LAL'
  gp: number;
  wins: number;
  losses: number;
  min: number; // total minutes
  pts: number; // total points
  reb: number;
  oreb: number;
  dreb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  pf: number;
  fgm: number;
  fga: number;
  fg3m: number;
  fg3a: number;
  ftm: number;
  fta: number;
  plusMinus: number;
  dd2: number;
  td3: number;
  // Derived per-game & shooting splits
  minPg: number;
  ptsPg: number;
  rebPg: number;
  astPg: number;
  stlPg: number;
  blkPg: number;
  tovPg: number;
  fgPct: number;
  fg3Pct: number;
  ftPct: number;
  tsPct: number;
  efgPct: number;
  gmScPg: number;
}

export interface CareerTotals {
  seasonsCount: number;
  gp: number;
  wins: number;
  losses: number;
  min: number;
  pts: number;
  reb: number;
  oreb: number;
  dreb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  fgm: number;
  fga: number;
  fg3m: number;
  fg3a: number;
  ftm: number;
  fta: number;
  dd2: number;
  td3: number;
}

export interface CareerAverages {
  minPg: number;
  ptsPg: number;
  rebPg: number;
  astPg: number;
  stlPg: number;
  blkPg: number;
  tovPg: number;
  fgPct: number;
  fg3Pct: number;
  ftPct: number;
  tsPct: number;
  efgPct: number;
  gmScPg: number;
  winPct: number;
}

export interface CareerHighEntry {
  value: number;
  date: string; // YYYY-MM-DD
  season: string; // e.g. '2023-24'
  teamAbbr: string;
  opponentAbbr: string;
  result?: 'W' | 'L' | '';
  isCurrentSeason?: boolean;
}

export interface PlayerCareerHighs {
  pts: CareerHighEntry | null;
  reb: CareerHighEntry | null;
  ast: CareerHighEntry | null;
  fg3m: CareerHighEntry | null;
  stl: CareerHighEntry | null;
  blk: CareerHighEntry | null;
  min: CareerHighEntry | null;
  fgm: CareerHighEntry | null;
  ftm: CareerHighEntry | null;
  pra: CareerHighEntry | null;
  gameScore: CareerHighEntry | null;
}

export interface PlayerCareerBucket {
  seasons: CareerSeasonLine[];
  totals: CareerTotals;
  averages: CareerAverages;
  peakSeason: CareerSeasonLine | null;
  careerHighs: PlayerCareerHighs;
}

export interface PlayerCareerProfile {
  playerId: string;
  name: string;
  currentTeamAbbr: string;
  position: string;
  headshotUrl?: string;
  rookieSeason: string;
  latestSeason: string;
  seasonsPlayed: number;
  generatedAt: string;
  regular: PlayerCareerBucket;
  playoffs: PlayerCareerBucket;
}

export interface TeamHistoricalSeason {
  season: string;
  gp: number;
  wins: number;
  losses: number;
  winPct: number;
  confRank: number | null;
  divRank: number | null;
  poWins: number;
  poLosses: number;
  finalsAppearance: string; // 'LEAGUE CHAMPION' | 'FINALS APPEARANCE' | 'N/A' | ''
  ptsPg: number;
  rebPg: number;
  astPg: number;
  stlPg: number;
  blkPg: number;
  fgPct: number;
  fg3Pct: number;
  ftPct: number;
  ptsTotal: number;
}

export interface TeamCareerHistory {
  teamId: string;
  teamAbbr: string;
  teamName: string;
  startYear: string;
  endYear: string;
  totalYears: number;
  allTimeGames: number;
  allTimeWins: number;
  allTimeLosses: number;
  allTimeWinPct: number;
  playoffAppearances: number;
  divTitles: number;
  confTitles: number;
  championships: number;
  bestSeason: TeamHistoricalSeason | null;
  regularSeasons: TeamHistoricalSeason[];
  playoffSeasons: TeamHistoricalSeason[];
  generatedAt: string;
}

export interface CareerLeaderEntry {
  playerId: string;
  name: string;
  teamAbbr: string;
  position: string;
  headshotUrl?: string;
  rookieSeason: string;
  seasonsCount: number;
  gp: number;
  // Totals
  pts: number;
  reb: number;
  ast: number;
  fg3m: number;
  stl: number;
  blk: number;
  min: number;
  dd2: number;
  td3: number;
  // Averages
  ptsPg: number;
  rebPg: number;
  astPg: number;
  fg3mPg: number;
  stlPg: number;
  blkPg: number;
  minPg: number;
  fgPct: number;
  fg3Pct: number;
  ftPct: number;
  tsPct: number;
  gmScPg: number;
  // Career highs
  highPts: CareerHighEntry | null;
  highReb: CareerHighEntry | null;
  highAst: CareerHighEntry | null;
  high3pm: CareerHighEntry | null;
  highStl: CareerHighEntry | null;
  highBlk: CareerHighEntry | null;
  highPra: CareerHighEntry | null;
  highGmSc: CareerHighEntry | null;
}

export interface ImminentCareerMilestone {
  playerId: string;
  name: string;
  teamAbbr: string;
  position: string;
  headshotUrl?: string;
  metricKey: 'pts' | 'reb' | 'ast' | 'fg3m' | 'stl' | 'blk' | 'gp';
  metricLabel: string;
  currentValue: number;
  targetValue: number;
  remaining: number;
  progressPct: number;
  estGamesToReach: number | null;
}

export interface CareerLeadersResponse {
  scope: CareerScope;
  generatedAt: string;
  totalPlayers: number;
  leaders: CareerLeaderEntry[];
  imminentMilestones: ImminentCareerMilestone[];
}

// ---------------------------------------------------------------------------
// Phase 12: Lesiones y Bajas con Impacto en Rotaciones
// ---------------------------------------------------------------------------

export type InjuryStatusCode =
  | 'out'
  | 'ir'
  | 'suspended'
  | 'doubtful'
  | 'questionable'
  | 'dtd'
  | 'probable';

export type InjuryAbsenceTier = 'long_term' | 'punctual' | 'b2b_rest';

export interface InjuryPlayerReportItem {
  id: string;
  playerId: string | null;
  name: string;
  nameNorm: string;
  teamId: string | null;
  teamAbbr: string;
  teamName: string;
  conference: 'East' | 'West';
  position: string;
  headshotUrl?: string;
  statusCode: InjuryStatusCode;
  statusRaw: string;
  statusLabelEs: string;
  shortTag: string;
  absenceTier: InjuryAbsenceTier;
  absenceProbability: number;
  detailEs: string;
  returnDate?: string | null;
  gamesPlayed: number;
  minutesPg: number;
  pointsPg: number;
  reboundsPg: number;
  assistsPg: number;
  usgPct: number;
  fantasyPtsPg: number;
  isKeyRotation: boolean;
  isStarter: boolean;
  impactWeight: number;
}

export interface RotationBeneficiaryItem {
  playerId: string;
  name: string;
  teamId: string;
  teamAbbr: string;
  teamName: string;
  position: string;
  headshotUrl?: string;
  baseMinutesPg: number;
  basePointsPg: number;
  baseReboundsPg: number;
  baseAssistsPg: number;
  baseUsgPct: number;
  baseFantasyPtsPg: number;
  projectedMinDelta: number;
  projectedUsgDelta: number;
  projectedPtsDelta: number;
  projectedFptsDelta: number;
  roleShiftLabel: string;
  triggeredBy: Array<{
    playerId: string | null;
    name: string;
    statusCode: InjuryStatusCode;
    shortTag: string;
  }>;
  empiricalGamesWithout: number;
  empiricalMinDelta: number | null;
  empiricalPtsDelta: number | null;
  empiricalFptsDelta: number | null;
}

export interface TeamInjuryRotationImpact {
  teamId: string;
  teamAbbr: string;
  teamName: string;
  conference: 'East' | 'West';
  logoUrl?: string;
  wins: number;
  losses: number;
  totalInjured: number;
  outOrIrCount: number;
  doubtfulCount: number;
  questionableOrDtdCount: number;
  probableCount: number;
  keyStartersAffected: number;
  vacatedMinutes: number;
  vacatedPoints: number;
  vacatedRebounds: number;
  vacatedAssists: number;
  vacatedUsage: number;
  vacatedFantasyPts: number;
  impactScore: number;
  impactTier: 'critico' | 'alto' | 'moderado' | 'leve';
  injuries: InjuryPlayerReportItem[];
  beneficiaries: RotationBeneficiaryItem[];
}

export interface InjuriesRotationPayload {
  generatedAt: string;
  source: 'espn_live' | 'disk_cache' | 'fallback_empty';
  summary: {
    totalReported: number;
    outOrIrCount: number;
    doubtfulCount: number;
    questionableOrDtdCount: number;
    probableCount: number;
    teamsAffected: number;
    totalVacatedMinutes: number;
    mostImpactedTeamAbbr: string | null;
  };
  entries: InjuryPlayerReportItem[];
  teams: TeamInjuryRotationImpact[];
  topBeneficiaries: RotationBeneficiaryItem[];
}

// ---------------------------------------------------------------------------
// Phase 16: Contratos NBA, Límites Salariales / Aprons y Trade Machine
// ---------------------------------------------------------------------------

export type CbaTeamTier =
  | 'under_floor'
  | 'under_cap'
  | 'over_cap'
  | 'luxury_tax'
  | 'first_apron'
  | 'second_apron';

export type ContractOptionCode = 'GTD' | 'PO' | 'TO' | 'TWO_WAY';

export type ContractDataQuality =
  | 'official_espn'
  | 'estimated_minimum'
  | 'estimated_two_way';

export type ContractEfficiencyTier =
  | 'ganga'
  | 'alto_valor'
  | 'acorde'
  | 'sobrecoste'
  | 'muestra_baja';

export interface CbaSeasonThresholds {
  seasonLabel: string;
  salaryFloor: number;
  salaryCap: number;
  luxuryTax: number;
  firstApron: number;
  secondApron: number;
  nonTaxpayerMle: number;
  roomMle: number;
  taxpayerMle: number;
  biAnnualException: number;
  rookieMinimum: number;
  veteranMinimum: number;
  twoWaySalary: number;
}

export interface PlayerContractYearSlot {
  season: '2026-27' | '2027-28' | '2028-29' | '2029-30';
  salary: number | null;
  option: ContractOptionCode | null;
  isProjected: boolean;
}

export interface PlayerContractRecord {
  id: string;
  playerId: string | null;
  espnId: string | null;
  name: string;
  nameNorm: string;
  teamId: string;
  teamAbbr: string;
  teamName: string;
  conference: 'East' | 'West';
  position: string;
  age: number | null;
  experienceYears: number | null;
  country?: string;
  headshotUrl?: string;
  salary: number;
  capPct: number;
  incomingTradeValue: number;
  outgoingTradeValue: number;
  yearsRemaining: number;
  yearlySalaries: PlayerContractYearSlot[];
  optionType: ContractOptionCode;
  isTwoWay: boolean;
  countsAgainstCap: boolean;
  tradeKickerPct: number;
  tradeRestriction: boolean;
  poisonPill: boolean;
  baseYearCompensation: boolean;
  minimumSalaryException: boolean;
  dataQuality: ContractDataQuality;
  // Pure 2026-27 basketball metrics (no Fantasy)
  gamesPlayed: number;
  minutesPg: number;
  pointsPg: number;
  reboundsPg: number;
  assistsPg: number;
  usgPct: number;
  tsPct: number;
  sportingImpactScore: number;
  valuePerMillion: number;
  efficiencyTier: ContractEfficiencyTier;
}

export interface TeamCapExceptionItem {
  code: 'room_mle' | 'non_tax_mle' | 'taxpayer_mle' | 'bae' | 'min_only';
  labelEs: string;
  amount: number;
  noteEs: string;
}

export type TradeExceptionUrgency = 'ok' | 'expiring_30d' | 'expiring_7d' | 'expired';

export type TradeExceptionCbaEligibility =
  | 'usable'
  | 'blocked_first_apron'
  | 'blocked_second_apron';

export interface TradeExceptionRecord {
  id: string;
  teamAbbr: string;
  teamName: string;
  conference: 'East' | 'West';
  amount: number;
  expirationDate: string; // YYYY-MM-DD
  createdDate: string; // YYYY-MM-DD (1 calendar year before expiration)
  daysRemaining: number;
  urgency: TradeExceptionUrgency;
  originPlayerId: string | null;
  originPlayerName: string | null;
  originPlayerHeadshot?: string;
  originFromTeamAbbr: string | null;
  originFromTeamName: string | null;
  originSummaryEs: string;
  originTradeId?: string | null;
  cbaTier: CbaTeamTier;
  cbaEligibility: TradeExceptionCbaEligibility;
  triggersFirstApronHardCap: boolean;
  cbaEligibilityNoteEs: string;
  source: 'fanspo_official';
}

export interface LeagueTradeExceptionsSummary {
  totalActiveCount: number;
  teamsWithExceptionsCount: number;
  totalActiveAmount: number;
  usableCount: number;
  usableAmount: number;
  blockedByApronCount: number;
  expiringSoon30dCount: number;
  expiringCritical7dCount: number;
  alertCandidatesCount: number;
  largestException: {
    id: string;
    teamAbbr: string;
    teamName: string;
    amount: number;
    originPlayerName: string | null;
    expirationDate: string;
    daysRemaining: number;
  } | null;
}

export interface LeagueTradeExceptionsPayload {
  generatedAt: string;
  referenceDateIso: string;
  source: 'espn_live' | 'disk_cache' | 'fallback_estimated';
  summary: LeagueTradeExceptionsSummary;
  exceptions: TradeExceptionRecord[];
}

export interface TeamCapSheet {
  teamId: string;
  teamAbbr: string;
  teamName: string;
  conference: 'East' | 'West';
  division: string;
  logoUrl?: string;
  wins: number;
  losses: number;
  activePayroll: number;
  capPct: number;
  capSpace: number;
  overCapBy: number;
  distanceToFloor: number;
  distanceToTax: number;
  distanceToFirstApron: number;
  distanceToSecondApron: number;
  cbaTier: CbaTeamTier;
  rosterCount: number;
  standardContractsCount: number;
  twoWayCount: number;
  officialContractsCount: number;
  estimatedContractsCount: number;
  expiringCount: number;
  restrictedTradeCount: number;
  topContractPlayerId: string | null;
  topContractPlayerName: string | null;
  topContractSalary: number;
  futurePayroll: {
    '2026-27': number;
    '2027-28': number;
    '2028-29': number;
    '2029-30': number;
  };
  availableExceptions: TeamCapExceptionItem[];
  tradeExceptions?: TradeExceptionRecord[];
  totalTradeExceptionAmount?: number;
  players: PlayerContractRecord[];
}

export interface LeagueContractsPayload {
  generatedAt: string;
  source: 'espn_live' | 'disk_cache' | 'fallback_estimated';
  thresholds: CbaSeasonThresholds;
  summary: {
    totalTeams: number;
    totalPlayers: number;
    officialContractsCount: number;
    estimatedContractsCount: number;
    twoWayCount: number;
    avgTeamPayroll: number;
    highestPayrollTeamAbbr: string | null;
    lowestPayrollTeamAbbr: string | null;
    tierCounts: Record<CbaTeamTier, number>;
  };
  tradeExceptionsSummary?: LeagueTradeExceptionsSummary;
  teams: TeamCapSheet[];
}

export type DraftPickTier = 'lottery' | 'first_round' | 'second_round';

export interface DraftPickRecord {
  id: string;
  year: number;
  round: number;
  roundPick: number;
  overall: number;
  tier: DraftPickTier;
  playerName: string;
  playerId: string | null;
  espnId: string | null;
  headshotUrl?: string;
  position: string;
  height: string;
  weight: string;
  origin: string;
  draftedByTeamAbbr: string;
  draftedByTeamName: string;
  draftedByLogoUrl?: string;
  traded: boolean;
  tradeNote: string;
  // Cross-joined live 2026-27 & career stats
  isActive2027: boolean;
  currentTeamAbbr: string | null;
  season27Gp: number | null;
  season27MinPg: number | null;
  season27PtsPg: number | null;
  season27RebPg: number | null;
  season27AstPg: number | null;
  careerSeasons: number | null;
  careerGp: number | null;
  careerPtsTotal: number | null;
  careerPpg: number | null;
  careerRpg: number | null;
  careerApg: number | null;
  careerStlPg: number | null;
  careerBlkPg: number | null;
  careerGmScPg: number | null;
  careerPeakPpg: number | null;
  careerPeakGmSc: number | null;
  careerPlayoffGp: number | null;
}

export interface DraftClassSummary {
  year: number;
  displayName: string;
  pickCount: number;
  lotteryCount: number;
  firstRoundCount: number;
  secondRoundCount: number;
  activeIn2027Count: number;
  trackedCareerCount: number;
  numberOnePickName: string;
  numberOneTeamAbbr: string;
  numberOnePlayerId: string | null;
  topActiveScorerName: string | null;
  topActiveScorerPpg: number | null;
  picks: DraftPickRecord[];
}

export interface DraftHistoryPayload {
  generatedAt: string;
  source: 'espn_live' | 'disk_cache';
  minYear: number;
  maxYear: number;
  availableYears: number[];
  summary: {
    totalClasses: number;
    totalPicks: number;
    activeIn2027Count: number;
    trackedCareerCount: number;
    lotteryPicksCount: number;
    secondRoundActiveCount: number;
  };
  classes: DraftClassSummary[];
}

export type FutureDraftPickCategory =
  | 'own'
  | 'incoming'
  | 'swap_favorable'
  | 'swap_encumbered'
  | 'outgoing';

export interface FutureDraftPickItem {
  id: string;
  teamAbbr: string;
  year: number;
  round: 1 | 2;
  category: FutureDraftPickCategory;
  isControlled: boolean;
  isSwap: boolean;
  isProtected: boolean;
  protectionLabelEs: string | null;
  fromText: string;
  toText: string;
  summaryEs: string;
  originTeams?: string[];
  originLabelEs?: string;
  explanationEs?: string;
  tradeTrailEs?: string | null;
  clauseEs?: string | null;
  detailsEn: string;
  stepienLocked: boolean;
  tradable: boolean;
  shortTradeLabel: string;
}

export interface TeamFutureDraftInventory {
  teamAbbr: string;
  teamName: string;
  controlledFirsts: number;
  tradableFirsts: number;
  stepienLockedFirsts: number;
  controlledSeconds: number;
  incomingFirsts: number;
  incomingSeconds: number;
  outgoingFirsts: number;
  outgoingSeconds: number;
  favorableSwaps: number;
  encumberedSwaps: number;
  draftCapitalScore: number;
  firstsByYear: Record<number, number>;
  secondsByYear: Record<number, number>;
  stepienLockedYears: number[];
  picks: FutureDraftPickItem[];
}

export interface FutureDraftPicksPayload {
  generatedAt: string;
  source: 'fanspo_live' | 'disk_cache';
  years: number[];
  summary: {
    teamsCount: number;
    totalControlledFirsts: number;
    totalTradableFirsts: number;
    totalControlledSeconds: number;
    totalStepienLocks: number;
    topFirstsTeamAbbr: string;
    topFirstsCount: number;
    topCapitalTeamAbbr: string;
    topCapitalScore: number;
  };
  teams: TeamFutureDraftInventory[];
}

export type GameDayArchiveStatus = 'pending' | 'consolidated' | 'sealed';

export type GameDayArchiveActionMode =
  | 'consolidate'
  | 'seal'
  | 'refresh_stats'
  | 'regenerate_chronicles';

export interface GameDayArchiveMeta {
  status: 'consolidated' | 'sealed';
  consolidatedAt: number;
  statsRefreshedAt: number;
  sealedAt: number | null;
  statsRevision: number;
  daysUntilSeal: number;
  source: 'archive_memory' | 'archive_redis' | 'archive_disk';
}

export interface GameDayArchiveConfigValues {
  enabled: boolean;
  sealAfterDays: number;
  autoGenerateDailyChronicle: boolean;
  autoGenerateGameChronicles: boolean;
  preserveChroniclesOnSeal: boolean;
}

export interface GameDayArchiveConfig extends GameDayArchiveConfigValues {
  updatedAt: number;
}

export interface GameDayArchiveStorageInfo {
  storageMode: 'hybrid-redis-github' | 'github-disk-only';
  redisConfigured: boolean;
  repoArchiveDir: string;
}

export interface GameDayArchiveDateRow {
  date: string;
  seasonLabel: string;
  gamesCount: number;
  status: GameDayArchiveStatus;
  hasGameDay: boolean;
  hasAlerts: boolean;
  hasDailyChronicle: boolean;
  dailyChronicleEngineMode: string | null;
  archivedBoxscoresCount: number;
  archivedGameChroniclesCount: number;
  consolidatedAt: number | null;
  statsRefreshedAt: number | null;
  sealedAt: number | null;
  statsRevision: number;
  daysElapsed: number;
  daysUntilSeal: number;
  isMatureForSeal: boolean;
}

export interface GameDayArchiveRunLogEntry {
  id: string;
  timestamp: string;
  source: 'github_actions' | 'admin_manual' | 'verify_cron';
  status: 'ok' | 'warning' | 'error';
  summary: string;
  datesProcessed: string[];
  errors: string[];
  durationMs: number;
}

export interface GameDayArchiveHealthIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export interface GameDayArchiveHealthReport {
  status: 'healthy' | 'warning' | 'error';
  checkedAt: string;
  todayIso: string;
  archiveEnabled: boolean;
  sealAfterDays: number;
  latestCompletedDate: string | null;
  latestDateArchived: boolean;
  latestDateStatus: GameDayArchiveStatus;
  latestDateComplete: boolean;
  latestDateMissingItems: string[];
  overdueSealDates: string[];
  diskIntegrity: {
    ok: boolean;
    filesChecked: number;
    corruptedFiles: string[];
  };
  redisHealth: {
    configured: boolean;
    reachable: boolean | null;
    latencyMs: number | null;
    indexSynced: boolean | null;
    host?: string | null;
    envSource?: string | null;
    redisDatesCount?: number | null;
    error?: string;
  };
  geminiKeyConfigured: boolean;
  issues: GameDayArchiveHealthIssue[];
  lastRun: GameDayArchiveRunLogEntry | null;
  recentRuns: GameDayArchiveRunLogEntry[];
}

export interface GameDayArchiveOverviewPayload {
  config: GameDayArchiveConfig;
  defaults: GameDayArchiveConfigValues;
  storage: GameDayArchiveStorageInfo;
  todayIso: string;
  summary: {
    totalDates: number;
    sealedCount: number;
    consolidatedCount: number;
    pendingCount: number;
    matureForSealCount: number;
    totalDailyChroniclesSaved: number;
    totalGameChroniclesSaved: number;
    totalBoxscoresSaved: number;
  };
  dates: GameDayArchiveDateRow[];
  health?: GameDayArchiveHealthReport;
}

export interface GameDayArchiveActionResult {
  date: string;
  mode: GameDayArchiveActionMode;
  status: 'consolidated' | 'sealed';
  gamesCount: number;
  boxscoresSaved: number;
  dailyChronicleGenerated: boolean;
  dailyChroniclePreserved: boolean;
  gameChroniclesGenerated: number;
  gameChroniclesPreserved: number;
  errors: string[];
  durationMs: number;
}

// ============================================================================
// FASE 33: CENTRO DE FICHAJES, RENOVACIONES Y DETALLE DE TRASPASOS NBA
// ============================================================================

export type TransactionCategory =
  | 'trade'
  | 'extension'
  | 'signing'
  | 'two_way'
  | 'waiver'
  | 'option'
  | 'conversion';

export type TransactionSourceProvider = 'nba_official' | 'espn' | 'merged';

export type TransactionAssetKind =
  | 'player'
  | 'pick'
  | 'cash'
  | 'tpe'
  | 'draft_rights';

export type TransactionOptionType = ContractOptionCode | 'NGTD';

export interface TransactionPlayerRef {
  name: string;
  playerId: string | null;
  espnId?: string | null;
  position?: string;
  salary2026_27: number | null;
  salarySource?: 'official' | 'contract_terms' | 'cba_estimate' | null;
  capPct?: number | null;
  currentTeamAbbr?: string | null;
  contractYearsRemaining?: number | null;
  contractOptionType?: TransactionOptionType | null;
}

export interface TransactionTeamCapSnapshot {
  teamAbbr: string;
  teamName: string;
  activePayroll: number;
  cbaTier: CbaTeamTier;
  capSpace: number;
  distanceToTax: number;
  distanceToFirstApron: number;
  distanceToSecondApron: number;
  capStatusSummaryEs: string;
  payrollDeltaEstimated?: number | null;
}

export interface TransactionTradeAsset {
  kind: TransactionAssetKind;
  label: string;
  player?: TransactionPlayerRef | null;
  fromTeamAbbr?: string | null;
  toTeamAbbr?: string | null;
  pickYear?: number | null;
  pickRound?: 1 | 2 | null;
  protectionEs?: string | null;
  isSwap?: boolean;
  amountUsd?: number | null;
  pickResolvedSource?: 'espn' | 'future_picks' | 'wikipedia' | 'gemini_search' | 'generic' | null;
}

export interface TransactionTradeSide {
  teamAbbr: string;
  teamName: string;
  conference: 'East' | 'West';
  received: TransactionTradeAsset[];
  sent: TransactionTradeAsset[];
  incomingSalary2026_27: number;
  outgoingSalary2026_27: number;
  netSalaryDelta: number;
  prePayrollEstimated: number | null;
  postPayrollEstimated: number | null;
  preCbaTier: CbaTeamTier | null;
  postCbaTier: CbaTeamTier | null;
  tierChanged: boolean;
  tpeCreatedEstimated: number | null;
  postCapSpace?: number | null;
  postDistanceToTax?: number | null;
  postDistanceToFirstApron?: number | null;
  postDistanceToSecondApron?: number | null;
  postCapStatusSummaryEs?: string | null;
}

export interface TransactionTradeBreakdown {
  tradeGroupId: string;
  teamCount: number;
  sides: TransactionTradeSide[];
  totalPlayersMoved: number;
  totalPicksAssets: number;
  totalSalaryMoved: number;
  hasCash: boolean;
  hasTpe: boolean;
}

export interface TransactionContractTerms {
  years: number | null;
  totalValueUsd: number | null;
  avgAnnualUsd: number | null;
  optionType: TransactionOptionType | null;
  contractSubtypeEs: string | null;
}

export interface NbaTransactionItem {
  id: string;
  date: string;
  season: string;
  category: TransactionCategory;
  categoryLabelEs: string;
  headlineEs: string;
  summaryEs: string;
  summaryOrigin: 'gemini' | 'deterministic';
  rawDescriptions: string[];
  source: TransactionSourceProvider;
  sourceLabel: string;
  primaryTeamAbbr: string;
  teamsInvolved: string[];
  conferences: Array<'East' | 'West'>;
  players: TransactionPlayerRef[];
  contractTerms: TransactionContractTerms | null;
  tradeBreakdown: TransactionTradeBreakdown | null;
  teamCapSnapshots?: TransactionTeamCapSnapshot[];
  picksEnrichedOrigin?: 'espn' | 'future_picks' | 'wikipedia' | 'gemini_search' | 'generic' | null;
  importanceScore: number;
}

export interface LeagueTransactionsSummary {
  totalTransactions: number;
  tradesCount: number;
  extensionsCount: number;
  signingsCount: number;
  twoWayCount: number;
  waiversCount: number;
  optionsCount: number;
  last7DaysCount: number;
  last30DaysCount: number;
  teamsActiveCount: number;
  latestDate: string | null;
  earliestDate: string | null;
}

export interface LeagueTransactionsPayload {
  season: string;
  generatedAt: string;
  source: string;
  archiveStorage: 'redis+disk' | 'disk' | 'memory';
  aiSummariesCount: number;
  summary: LeagueTransactionsSummary;
  transactions: NbaTransactionItem[];
}

// --- Fase 34: Central de Noticias NBA ---
export type NbaNewsCategory =
  | 'breaking_news'
  | 'trade_market'
  | 'rumor'
  | 'injury'
  | 'milestone'
  | 'preview'
  | 'coaching_league';

export type NbaNewsImpactTier = 'breaking' | 'featured' | 'standard';

export type NbaNewsSourceKind =
  | 'espn_news'
  | 'hoops_rumors'
  | 'cbs_sports'
  | 'radarnba_transactions'
  | 'radarnba_injuries'
  | 'radarnba_milestones'
  | 'radarnba_preview';

export interface NbaNewsEntityRef {
  type: 'player' | 'team';
  id: string;
  name: string;
  teamAbbr?: string;
  nbaId?: number;
  role?: string;
}

export interface NbaNewsTransactionContextTeam {
  teamAbbr: string;
  teamName: string;
  deltaSalaryMillions: number;
  capSpaceMillions: number | null;
  capStatusLabel: string;
  incomingLabels: string[];
  outgoingLabels: string[];
}

export interface NbaNewsTransactionContextSalary {
  playerName: string;
  playerId?: string;
  teamAbbr: string;
  salaryMillions: number | null;
  salaryLabel: string;
}

export type NbaNewsContextCard =
  | {
      kind: 'transaction';
      transactionId: string;
      category: TransactionCategory;
      teamImpactLines: NbaNewsTransactionContextTeam[];
      playerSalaries: NbaNewsTransactionContextSalary[];
      canSimulateTrade?: boolean;
      tradeTeams?: string[];
    }
  | {
      kind: 'injury';
      teamAbbr: string;
      teamName: string;
      playerName: string;
      playerId?: string;
      status: string;
      previousStatus?: string;
      injuryEventType?: 'new_injury' | 'dtd_change' | 'status_update' | 'cleared';
      returnNote?: string;
      impactLevel: 'high' | 'medium' | 'low';
      minutesAvg?: number;
      pointsAvg?: number;
      beneficiaries: Array<{
        playerId?: string;
        playerName: string;
        minutesDelta?: number;
        pointsDelta?: number;
        usageDelta?: number;
      }>;
    }
  | {
      kind: 'milestone';
      subType: 'buzzer_beater' | 'game_winner' | 'career_high' | 'milestone' | 'monster_line';
      recordType?:
        | 'heroic'
        | 'career_high'
        | 'triple_double'
        | 'scoring_explosion'
        | 'cumulative'
        | 'twenty_twenty'
        | 'season_high'
        | 'double_double'
        | 'defense'
        | 'streak'
        | 'team_milestone'
        | 'imminent';
      gameId?: string;
      gameDate?: string;
      matchupLabel?: string;
      statLine?: string;
      valueHighlight?: string;
      contextNote?: string;
    }
  | {
      kind: 'preview';
      gameId?: string;
      gameDate: string;
      tipoffLabel?: string;
      awayTeamAbbr: string;
      awayTeamName: string;
      awayRecord?: string;
      homeTeamAbbr: string;
      homeTeamName: string;
      homeRecord?: string;
      favoriteTeamAbbr: string;
      favoriteProbPct: number;
      projectedAwayPts?: number;
      projectedHomePts?: number;
      restAlert?: string;
      keyFactors: string[];
    };

export interface NbaNewsSecondarySource {
  sourceName: string;
  sourceUrl?: string;
}

export interface NbaNewsItem {
  id: string;
  dedupeKey: string;
  publishedAt: string;
  dateIso: string;
  category: NbaNewsCategory;
  impactTier: NbaNewsImpactTier;
  impactScore: number;
  headlineEs: string;
  summaryEs: string;
  detailedSummaryEs?: string;
  whyItMattersEs?: string;
  bulletsEs?: string[];
  listTitleEs?: string;
  listItemsEs?: string[];
  rawHeadlineEn?: string;
  rawDescriptionEn?: string;
  translationSource: 'gemini_ai' | 'native_es' | 'deterministic_es';
  sourceKind: NbaNewsSourceKind;
  sourceName: string;
  sourceUrl?: string;
  imageUrl?: string;
  imageAlt?: string;
  teamAbbrs: string[];
  entities: NbaNewsEntityRef[];
  isGameRecap?: boolean;
  contextCard?: NbaNewsContextCard;
  secondarySources?: NbaNewsSecondarySource[];
}

export interface LeagueNewsSummary {
  totalCount: number;
  last24hCount: number;
  last72hCount: number;
  breakingCount: number;
  featuredCount: number;
  byCategory: Record<NbaNewsCategory, number>;
  activeSourcesCount: number;
  activeSources: string[];
  latestPublishedAt: string | null;
}

export interface LeagueNewsPayload {
  season: string;
  generatedAt: string;
  source: string;
  archiveStorage: 'redis+disk' | 'disk' | 'memory';
  aiTranslatedCount: number;
  summary: LeagueNewsSummary;
  items: NbaNewsItem[];
}

// ============================================================================
// Fase 36: Mapa de Disparos por Zonas (Partido y Jornada)
// ============================================================================
export type ShotZoneId =
  | 'restrictedArea'
  | 'paintNonRa'
  | 'midRange'
  | 'leftCorner3'
  | 'rightCorner3'
  | 'aboveBreak3';

export type ShotDominatorMode = 'absolute' | 'relative';

export type ShotQuarterFilter = 'all' | '1' | '2' | '3' | '4' | 'ot' | 'clutch';

export interface GameShotPoint {
  xFt: number;
  yFt: number;
  zoneId: ShotZoneId;
  made: boolean;
  ptsValue: 2 | 3;
  teamAbbr: string;
  playerId: string;
  playerName: string;
  period: number;
  clock: string;
  distanceFt: number | null;
  shotTypeEs: string;
  isClutch?: boolean;
}

export interface ShotZoneAggregate {
  zoneId: ShotZoneId;
  fgm: number;
  fga: number;
  fgPct: number;
  pts: number;
  freqPct: number;
  efgPct: number;
}

export interface GameShotMapTeamBucket {
  teamAbbr: string;
  totalFgm: number;
  totalFga: number;
  totalFgPct: number;
  totalPts: number;
  totalEfgPct: number;
  zones: Record<ShotZoneId, ShotZoneAggregate>;
}

export interface GameShotMapPlayerBucket {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  totalFgm: number;
  totalFga: number;
  totalFgPct: number;
  totalPts: number;
  zones: Record<ShotZoneId, ShotZoneAggregate>;
}

export interface GameShotMapPayload {
  version: 1;
  eventId: string;
  gameDate: string;
  awayAbbr: string;
  homeAbbr: string;
  awayScore?: number | null;
  homeScore?: number | null;
  source: 'nba_pbp' | 'espn_pbp' | 'none';
  totalShots: number;
  generatedAt: string;
  overall: GameShotMapTeamBucket;
  away: GameShotMapTeamBucket;
  home: GameShotMapTeamBucket;
  players: GameShotMapPlayerBucket[];
  shots: GameShotPoint[];
  archiveMeta?: GameDayArchiveMeta;
}

export interface GameDayShotMapTeamEntry extends GameShotMapTeamBucket {
  eventId: string;
  opponentAbbr: string;
  matchupLabel: string;
  scoreDisplay?: string;
  gamePts?: number;
}

export interface GameDayShotMapPlayerEntry extends GameShotMapPlayerBucket {
  eventId: string;
  opponentAbbr: string;
  matchupLabel: string;
  gamePts?: number;
}

export interface GameDayShotMapPayload {
  version: 1;
  date: string;
  gamesCount: number;
  gamesWithShotMap: number;
  totalShots: number;
  generatedAt: string;
  overall: GameShotMapTeamBucket;
  teams: GameDayShotMapTeamEntry[];
  players: GameDayShotMapPlayerEntry[];
  archiveMeta?: GameDayArchiveMeta;
}

// ============================================================================
// Fase 37A: Central de 10 Nuevas Métricas de Coste Cero (sobre data/)
// ============================================================================
export type ZeroCostMetricId =
  | 'smoe'
  | 'heliocentrism'
  | 'ghost_assists'
  | 'motor_fatigue'
  | 'defense_boxout'
  | 'foul_magnet'
  | 'playoff_riser'
  | 'contract_surplus'
  | 'luck_regression'
  | 'pace_dependency';

export type ZeroCostScope = 'player' | 'team';

export interface ZeroCostPlayerRow {
  playerId: string;
  playerName: string;
  teamId: string;
  teamAbbr: string;
  teamName: string;
  conference: 'East' | 'West';
  position: string;
  gp: number;
  mpg: number;
  totalMin: number;
  ptsPg: number;
  astPg: number;
  tsPct: number;
  usgPct: number;
  gmScPg: number;
  isRookieScale: boolean;
  isTwoWay: boolean;
  // 01. Calidad de Tiro (xFG% / xEFG%) y SMOE
  shotFgaTotal: number;
  realFgPct: number | null;
  expectedFgPct: number | null;
  smoeFg: number | null;
  realEfgPct: number | null;
  expectedEfgPct: number | null;
  smoeEfg: number | null;
  shotQualityDelta: number | null;
  // 02. Heliocentrismo vs Valor Sin Balón (Off-Ball)
  timeOfPossPg: number | null;
  avgDribPerTouch: number | null;
  avgSecPerTouch: number | null;
  pctAstFgm: number | null;
  pctUastFgm: number | null;
  catchShootEfgPct: number | null;
  ptsPerTouch: number | null;
  heliocentrismIndex: number | null;
  offBallIndex: number | null;
  creatorArchetype: 'Heliocéntrico' | 'Creador Híbrido' | 'Conector Off-Ball' | 'Finalizador' | null;
  // 03. Playmaking Real y Asistencias Fantasma
  potentialAstPg: number | null;
  ghostAstPg: number | null;
  teammateConvPct: number | null;
  teammateConvDelta: number | null;
  secondaryAstPg: number | null;
  astPtsCreatedPg: number | null;
  screenAstPtsPg: number | null;
  totalCreationPtsPg: number | null;
  // 04. Motor Físico e Impuesto de Fatiga B2B
  milesPer36: number | null;
  avgSpeed: number | null;
  avgSpeedOff: number | null;
  avgSpeedDef: number | null;
  b2bGames: number;
  restedGames: number;
  b2bPtsPg: number | null;
  restedPtsPg: number | null;
  b2bPtsDelta: number | null;
  b2bTsDelta: number | null;
  // 05. Impacto Defensivo Ajustado y Valor de Box-Out
  dFgaPg: number | null;
  pctPlusMinus: number | null;
  dfgImpactScore: number | null;
  deflectionsPg: number | null;
  chargesDrawnPg: number | null;
  hustleDisruption36: number | null;
  boxOutsPg: number | null;
  boxOutTeamRebsPg: number | null;
  boxOutTeamRebPct: number | null;
  // 06. Imán de Faltas y Disciplina Táctica
  pfdPg: number | null;
  pfPg: number | null;
  foulMagnet36: number | null;
  violationsPer36: number | null;
  avoidableViolationsTotal: number | null;
  // 07. Playoff Riser vs Playoff Dropper
  playoffGames: number;
  regularGamesCareer: number;
  poPtsDelta: number | null;
  poTsDelta: number | null;
  poAstTovDelta: number | null;
  poRebDelta: number | null;
  playoffRiserScore: number | null;
  playoffTier: 'Playoff Riser' | 'Estable' | 'Playoff Dropper' | null;
  // 08. Excedente Contractual
  salaryM: number | null;
  estimatedValueM: number | null;
  contractSurplusM: number | null;
  costPer100GmScM: number | null;
  // 10. Acelerador de Ritmo (Pace Push) & On-Off
  paceOn: number | null;
  paceOff: number | null;
  pacePush: number | null;
  onOffNetDiff: number | null;
  onOffMinOn: number;
}

export interface ZeroCostTeamRow {
  teamId: string;
  teamAbbr: string;
  teamName: string;
  conference: 'East' | 'West';
  wins: number;
  losses: number;
  gp: number;
  winPct: number;
  avgPointsFor: number;
  avgPointsAgainst: number;
  netRtg: number;
  // 01. Calidad de Tiro (xFG% / xEFG%) y SMOE
  shotFgaTotal: number;
  realFgPct: number | null;
  expectedFgPct: number | null;
  smoeFg: number | null;
  realEfgPct: number | null;
  expectedEfgPct: number | null;
  smoeEfg: number | null;
  shotQualityDelta: number | null;
  // 03. Playmaking Real y Asistencias Fantasma
  astPg: number;
  potentialAstPg: number | null;
  ghostAstPg: number | null;
  teammateConvPct: number | null;
  secondaryAstPg: number | null;
  screenAstPtsPg: number | null;
  totalCreationPtsPg: number | null;
  // 04. Motor Físico e Impuesto de Fatiga B2B
  distMilesPg: number | null;
  avgSpeed: number | null;
  b2bGames: number;
  restedGames: number;
  b2bWinPct: number | null;
  restedWinPct: number | null;
  b2bWinPctDelta: number | null;
  b2bNetDelta: number | null;
  // 05. Impacto Defensivo Ajustado y Valor de Box-Out
  defRating: number | null;
  pctPlusMinus: number | null;
  dfgImpactScore: number | null;
  deflectionsPg: number | null;
  chargesDrawnPg: number | null;
  hustleDisruptionPg: number | null;
  boxOutsPg: number | null;
  boxOutTeamRebsPg: number | null;
  boxOutTeamRebPct: number | null;
  // 06. Imán de Faltas y Disciplina Táctica
  pfdPg: number | null;
  pfPg: number | null;
  foulMagnetPg: number | null;
  violationsPg: number | null;
  // 08. Coste de Nómina Lesionada
  activePayrollM: number | null;
  injuredPayrollM: number;
  injuredPayrollPct: number;
  outOrDoubtfulCount: number;
  questionableCount: number;
  healthyPayrollM: number | null;
  topInjuredPlayerName: string | null;
  topInjuredSalaryM: number | null;
  // 09. Radar de Suerte y Regresión a la Media
  pythagoreanWins: number;
  luckWinsDelta: number;
  oppFg3Pct: number | null;
  opp3PtLuckDelta: number | null;
  clutchGp: number;
  clutchWinPct: number | null;
  clutchVsOverallDelta: number | null;
  luckCompositeScore: number;
  luckVerdict: 'Sobrevalorado · Riesgo de regresión' | 'Infravalorado · Potencial rebote' | 'Rendimiento sostenible';
  // 10. Dependencia de Estrellas y Pace Push Colectivo
  pillarPlayerId: string | null;
  pillarPlayerName: string | null;
  pillarOnOffNetDiff: number | null;
  pillarPacePush: number | null;
  gamesWithPillar: number;
  gamesWithoutPillar: number;
  winPctWithPillar: number | null;
  winPctWithoutPillar: number | null;
  starDependencyIndex: number | null;
}

export interface ZeroCostLeagueBenchmarks {
  leagueAvgFgPct: number;
  leagueAvgEfgPct: number;
  leagueAvgOppFg3Pct: number;
  leagueAvgTeammateConvPct: number;
  leagueZoneFgPct: Record<ShotZoneId, number>;
  avgTeamPayrollM: number;
  qualifiedPlayersCount: number;
  totalPlayersCount: number;
  totalTeamsCount: number;
}

export interface ZeroCostAnalyticsPayload {
  version: 1;
  seasonLabel: string;
  generatedAt: string;
  benchmarks: ZeroCostLeagueBenchmarks;
  players: ZeroCostPlayerRow[];
  teams: ZeroCostTeamRow[];
}

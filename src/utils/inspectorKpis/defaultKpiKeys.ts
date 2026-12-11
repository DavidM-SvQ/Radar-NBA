/**
 * Lightweight leaf module exporting default inspector KPI keys so public startup code
 * does not pull the full 80+ KPI catalog (~145 KB) into the initial bundle.
 */
export const DEFAULT_PLAYER_NBA_KPI_KEYS: string[] = [
  'basic_min',
  'basic_pts',
  'basic_reb',
  'basic_ast',
  'basic_stl',
  'basic_blk',
  'basic_stocks',
  'basic_fgPct',
  'basic_fg3Pct',
  'basic_ftPct',
  'basic_plusMinus',
  'basic_pra',
  'adv_tsPct',
  'adv_efgPct',
  'adv_usgPct',
  'adv_netRtg',
  'adv_pie',
  'adv_astTo',
  'tr_drives',
  'cl_pts',
];

export const DEFAULT_TEAM_NBA_KPI_KEYS: string[] = [
  'basic_winPct',
  'adv_offRtg',
  'adv_defRtg',
  'adv_netRtg',
  'adv_pace',
  'basic_pts',
  'basic_opp_pts',
  'basic_diff',
  'adv_efgPct',
  'adv_tsPct',
  'basic_fgPct',
  'basic_fg3Pct',
  'basic_fg3m',
  'basic_reb',
  'basic_ast',
  'adv_astTo',
  'adv_orebPct',
  'adv_tovPct',
  'hu_ptsPaint',
  'cl_netRtg',
];

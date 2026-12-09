import type {
  NbaAdvancedBenchmarkStat,
  PlayerSummary,
  TeamSummary,
} from '../../types/nba';
import { mean } from '../analytics';
import {
  type InspectorKpiContext,
  type InspectorNbaKpiDef,
  type InspectorStatScale,
  getClutch,
  getGp,
  getPlaytypesOff,
} from './kpiTypesAndHelpers';

// ============================================================================
// METADATA & LEAGUE BENCHMARKS FOR ALL 10 LAYERS (Mean + SD Comparison & Charts)
// ============================================================================
export interface KpiComparisonMeta {
  decimals: number;
  suffix: string;
  signed: boolean;
  lowerIsBetter: boolean;
  scalable: boolean;
  scaleSource?: 'gp' | 'clutch_gp';
}

const LOWER_IS_BETTER_KEYS = new Set<string>([
  'basic_opp_pts',
  'adv_defRtg',
  'adv_tovPct',
  'adv_oppEfgPct',
  'adv_oppOrebPct',
  'adv_oppFtaRate',
  'adv_onOffNetOff',
  'tr_driveTovPct',
  'def_dFgPct',
  'def_pctPlusMinus',
  'def_dFgm',
  'def_normalFgPct',
  'def_oppPtsPaint',
  'def_oppPts2ndChance',
  'def_oppPtsFb',
  'def_oppPtsOffTov',
  'def_oppFgPct',
  'def_oppFg3Pct',
  'def_oppFg3m',
  'def_oppFtPct',
  'def_oppReb',
  'def_oppAst',
  'cl_defRtg',
  'pt_def_spotup',
  'pt_def_prbh',
  'pt_def_iso',
  'pt_def_post',
  'pt_def_prr',
  'pt_def_trans',
  'vl_total',
  'vl_pf',
  'vl_blka',
  'vl_tov',
  'vl_travel',
  'vl_doubleDribble',
  'vl_discontinuedDribble',
  'vl_palming',
  'vl_offThreeSec',
  'vl_defThreeSec',
  'vl_shotClock',
  'vl_fiveSec',
  'vl_eightSec',
  'vl_backcourt',
  'vl_offFoul',
  'vl_charge',
  'vl_kickedBall',
  'vl_lane',
  'vl_offGoaltending',
  'vl_defGoaltending',
  'vl_inbound',
  'vl_jumpBall',
  'vl_delayOfGame',
]);

const SIGNED_KEYS = new Set<string>([
  'basic_diff',
  'basic_plusMinus',
  'adv_netRtg',
  'adv_onOffNetDiff',
  'adv_onOffNetOn',
  'adv_onOffNetOff',
  'def_pctPlusMinus',
  'cl_netRtg',
  'cl_plusMinus',
]);

const NON_SCALABLE_KEYS = new Set<string>([
  'basic_gp',
  'basic_winPct',
  'basic_fgPct',
  'basic_fg2Pct',
  'basic_fg3Pct',
  'basic_ftPct',
  'cl_gp',
  'vl_dd2',
  'vl_td3',
  'tr_secPerTouch',
  'tr_dribPerTouch',
  'tr_ptsPerTouch',
  'tr_avgSpeed',
  'tr_avgSpeedOff',
  'tr_avgSpeedDef',
  'tr_avgRebDist',
]);

export function getKpiMeta(
  def: InspectorNbaKpiDef,
  statScale: InspectorStatScale
): KpiComparisonMeta {
  const k = def.key;
  const label = def.label;
  const isPct =
    k.includes('Pct') ||
    k === 'adv_ftaRate' ||
    k === 'adv_oppFtaRate' ||
    k.startsWith('sc_') ||
    k.endsWith('Adj') ||
    k === 'def_freq' ||
    k === 'def_pctPlusMinus' ||
    label.includes('%');
  const isPlaytype = def.layer === 'playtypes';
  const isViolationCount =
    def.layer === 'violations' &&
    !['vl_pf', 'vl_pfd', 'vl_blka', 'vl_tov', 'vl_dd2', 'vl_td3', 'vl_nbaFantasyPts'].includes(k);

  const scalable =
    !NON_SCALABLE_KEYS.has(k) &&
    !isPct &&
    !isPlaytype &&
    def.layer !== 'advanced' &&
    def.layer !== 'scoring' &&
    !['def_ws', 'def_pctPlusMinus'].includes(k);

  const scaleSource: 'gp' | 'clutch_gp' =
    def.layer === 'clutch' ? 'clutch_gp' : 'gp';

  let suffix = '';
  if (isPct) suffix = '%';
  else if (isPlaytype) suffix = ' PPP';
  else if (k.startsWith('tr_distMiles')) suffix = ' mi';
  else if (k.startsWith('tr_avgSpeed')) suffix = ' mph';
  else if (k === 'tr_secPerTouch') suffix = 's';
  else if (k === 'tr_timeOfPoss') suffix = 'm';
  else if (k === 'tr_avgRebDist') suffix = ' ft';

  let decimals = 1;
  if (k === 'basic_gp' || k === 'cl_gp' || k === 'vl_dd2' || k === 'vl_td3') {
    decimals = 0;
  } else if (
    isPlaytype ||
    k === 'adv_astTo' ||
    k === 'adv_ptsPerShot' ||
    k === 'tr_secPerTouch' ||
    k === 'tr_dribPerTouch' ||
    k.startsWith('tr_avgSpeed') ||
    (statScale === 'per_game' && (k.startsWith('tr_distMiles') || k === 'hu_chargesDrawn' || isViolationCount))
  ) {
    decimals = 2;
  } else if (k === 'tr_ptsPerTouch' || k === 'def_ws') {
    decimals = 3;
  } else if (statScale === 'totals' && scalable) {
    decimals = k.startsWith('tr_distMiles') ? 1 : 0;
  }

  return {
    decimals,
    suffix,
    signed: SIGNED_KEYS.has(k),
    lowerIsBetter: LOWER_IS_BETTER_KEYS.has(k),
    scalable,
    scaleSource,
  };
}

export function parseKpiNumericValue(text: string): number | null {
  if (!text || text === '—' || text.includes('PPP') === false && text.includes('/') && !text.startsWith('+') && !text.startsWith('-')) {
    // Handle slash compounds like "0.8 / 0.3" only by extracting first token
  }
  const normalized = text.trim();
  if (!normalized || normalized === '—') return null;
  // Special case for pt_top_off where text is playType name and subtext starts with "1.12 PPP..."
  const match = normalized.replace(',', '.').match(/[+-]?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

export function getKpiNumericValue(
  def: InspectorNbaKpiDef,
  ctx: InspectorKpiContext
): number | null {
  if (def.key === 'pt_top_off') {
    const list = getPlaytypesOff(ctx);
    if (!list.length) return null;
    const top = [...list].sort((a, b) => b.possPct - a.possPct)[0];
    return typeof top?.ppp === 'number' ? top.ppp : null;
  }
  const disp = def.getDisplay(ctx);
  if (!disp.text || disp.text === '—') return null;
  return parseKpiNumericValue(disp.text);
}

export function getEntityScaleGp(
  def: InspectorNbaKpiDef,
  ctx: InspectorKpiContext
): number {
  if (def.layer === 'clutch') {
    const cl = getClutch(ctx);
    return Math.max(1, cl?.gp || 1);
  }
  return getGp(ctx);
}

function calcMeanAndSd(vals: number[], decimals = 1): NbaAdvancedBenchmarkStat | null {
  const valid = vals.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (valid.length < 3) return null;
  const m = valid.reduce((a, b) => a + b, 0) / valid.length;
  const v = valid.reduce((s, x) => s + (x - m) ** 2, 0) / valid.length;
  const sd = Math.sqrt(Math.max(0, v));
  const mult = decimals >= 3 ? 1000 : decimals === 2 ? 100 : 10;
  return {
    mean: Math.round(m * mult) / mult,
    sd: Math.round(sd * mult) / mult,
  };
}

const RESILIENT_PLAYER_ADV_BENCHMARKS: Record<string, NbaAdvancedBenchmarkStat> = {
  adv_offRtg: { mean: 111.8, sd: 7.2 },
  adv_defRtg: { mean: 112.2, sd: 6.5 },
  adv_netRtg: { mean: -0.4, sd: 10.2 },
  adv_pace: { mean: 100.4, sd: 2.8 },
  adv_efgPct: { mean: 53.5, sd: 8.4 },
  adv_tsPct: { mean: 57.0, sd: 8.1 },
  adv_usgPct: { mean: 18.4, sd: 5.6 },
  adv_pie: { mean: 9.4, sd: 3.7 },
  adv_astPct: { mean: 15.6, sd: 9.0 },
  adv_astRatio: { mean: 18.4, sd: 7.5 },
  adv_astTo: { mean: 1.95, sd: 0.95 },
  adv_orebPct: { mean: 4.8, sd: 3.6 },
  adv_drebPct: { mean: 13.8, sd: 6.2 },
  adv_rebPct: { mean: 9.3, sd: 4.4 },
  adv_tovPct: { mean: 12.1, sd: 4.5 },
  adv_ftaRate: { mean: 24.8, sd: 13.5 },
  adv_onOffNetDiff: { mean: 0.1, sd: 5.9 },
  adv_onOffNetOn: { mean: -0.3, sd: 8.4 },
  adv_onOffNetOff: { mean: -0.4, sd: 6.9 },
  sc_pctFga2pt: { mean: 58.5, sd: 18.4 },
  sc_pctFga3pt: { mean: 41.5, sd: 18.4 },
  sc_pctPts2pt: { mean: 50.2, sd: 16.5 },
  sc_pctPts2ptMr: { mean: 6.8, sd: 6.5 },
  sc_pctPts3pt: { mean: 34.4, sd: 16.8 },
  sc_pctPtsFb: { mean: 12.4, sd: 6.8 },
  sc_pctPtsFt: { mean: 15.4, sd: 8.2 },
  sc_pctPtsOffTov: { mean: 14.8, sd: 6.5 },
  sc_pctPtsPaint: { mean: 43.4, sd: 16.8 },
  sc_pctAst2pm: { mean: 58.2, sd: 20.5 },
  sc_pctUast2pm: { mean: 41.8, sd: 20.5 },
  sc_pctAst3pm: { mean: 84.5, sd: 16.2 },
  sc_pctUast3pm: { mean: 15.5, sd: 16.2 },
  sc_pctAstFgm: { mean: 66.8, sd: 18.2 },
  sc_pctUastFgm: { mean: 33.2, sd: 18.2 },
  zn_raFga: { mean: 2.85, sd: 1.95 },
  zn_raFgm: { mean: 1.88, sd: 1.32 },
  zn_raFgPct: { mean: 66.0, sd: 9.8 },
  zn_paintNonRaFga: { mean: 1.45, sd: 1.15 },
  zn_paintNonRaFgm: { mean: 0.62, sd: 0.55 },
  zn_paintNonRaFgPct: { mean: 43.2, sd: 11.4 },
  zn_midFga: { mean: 0.88, sd: 0.92 },
  zn_midFgm: { mean: 0.37, sd: 0.44 },
  zn_midFgPct: { mean: 41.8, sd: 13.5 },
  zn_lc3Fga: { mean: 0.55, sd: 0.42 },
  zn_lc3Fgm: { mean: 0.21, sd: 0.18 },
  zn_lc3FgPct: { mean: 38.6, sd: 11.5 },
  zn_rc3Fga: { mean: 0.52, sd: 0.40 },
  zn_rc3Fgm: { mean: 0.20, sd: 0.17 },
  zn_rc3FgPct: { mean: 38.2, sd: 11.5 },
  zn_corner3Fga: { mean: 1.07, sd: 0.72 },
  zn_corner3Fgm: { mean: 0.41, sd: 0.31 },
  zn_corner3FgPct: { mean: 38.4, sd: 9.6 },
  zn_ab3Fga: { mean: 2.75, sd: 2.05 },
  zn_ab3Fgm: { mean: 0.98, sd: 0.78 },
  zn_ab3FgPct: { mean: 35.6, sd: 7.4 },
  zn_bcFga: { mean: 0.03, sd: 0.05 },
  zn_bcFgm: { mean: 0.004, sd: 0.015 },
  zn_bcFgPct: { mean: 12.5, sd: 18.0 },
  zn_totalRimFga: { mean: 2.85, sd: 1.95 },
  zn_rimFgPct: { mean: 66.0, sd: 9.8 },
  zn_totalThreeFga: { mean: 3.82, sd: 2.25 },
  zn_threeFgPct: { mean: 36.2, sd: 6.8 },
  tr_drives: { mean: 4.5, sd: 4.2 },
  tr_driveFgm: { mean: 1.05, sd: 1.08 },
  tr_driveFga: { mean: 2.15, sd: 2.15 },
  tr_drivePts: { mean: 2.7, sd: 2.8 },
  tr_driveFgPct: { mean: 48.2, sd: 11.5 },
  tr_driveAstPct: { mean: 8.6, sd: 5.5 },
  tr_driveTovPct: { mean: 6.4, sd: 4.8 },
  tr_drivePassesPct: { mean: 38.2, sd: 12.4 },
  tr_csPts: { mean: 2.8, sd: 1.9 },
  tr_csFgm: { mean: 0.96, sd: 0.65 },
  tr_csFga: { mean: 2.55, sd: 1.65 },
  tr_csFgPct: { mean: 37.8, sd: 8.6 },
  tr_csFg3Pct: { mean: 37.5, sd: 8.9 },
  tr_csEfgPct: { mean: 56.2, sd: 12.2 },
  tr_puPts: { mean: 2.1, sd: 2.6 },
  tr_puFgm: { mean: 0.80, sd: 0.95 },
  tr_puFga: { mean: 2.05, sd: 2.35 },
  tr_puFgPct: { mean: 38.8, sd: 10.4 },
  tr_puFg3Pct: { mean: 33.4, sd: 11.8 },
  tr_puEfgPct: { mean: 44.5, sd: 11.6 },
  tr_passesMade: { mean: 25.4, sd: 14.2 },
  tr_passesRec: { mean: 24.8, sd: 15.1 },
  tr_secAst: { mean: 0.42, sd: 0.38 },
  tr_potAst: { mean: 4.4, sd: 3.4 },
  tr_astPtsCreated: { mean: 6.4, sd: 4.9 },
  tr_astToPassAdj: { mean: 10.6, sd: 4.2 },
  tr_touches: { mean: 39.2, sd: 20.4 },
  tr_frontCtTouches: { mean: 22.8, sd: 11.2 },
  tr_timeOfPoss: { mean: 2.05, sd: 1.85 },
  tr_secPerTouch: { mean: 2.75, sd: 1.05 },
  tr_dribPerTouch: { mean: 2.02, sd: 1.15 },
  tr_ptsPerTouch: { mean: 0.275, sd: 0.085 },
  tr_paintTouches: { mean: 2.6, sd: 2.2 },
  tr_paintTouchFgPct: { mean: 57.5, sd: 13.5 },
  tr_postTouches: { mean: 0.72, sd: 1.25 },
  tr_postTouchFgPct: { mean: 49.5, sd: 15.0 },
  tr_elbowTouches: { mean: 1.05, sd: 1.15 },
  tr_distMiles: { mean: 1.78, sd: 0.56 },
  tr_distMilesOff: { mean: 0.96, sd: 0.30 },
  tr_distMilesDef: { mean: 0.82, sd: 0.26 },
  tr_avgSpeed: { mean: 4.28, sd: 0.24 },
  tr_avgSpeedOff: { mean: 4.62, sd: 0.32 },
  tr_avgSpeedDef: { mean: 3.92, sd: 0.24 },
  tr_rebChances: { mean: 7.4, sd: 4.6 },
  tr_rebChanceAdj: { mean: 58.2, sd: 10.5 },
  tr_orebContestPct: { mean: 45.2, sd: 18.0 },
  tr_drebContestPct: { mean: 21.8, sd: 11.2 },
  tr_avgRebDist: { mean: 6.4, sd: 1.8 },
  hu_ptsPaint: { mean: 4.8, sd: 3.4 },
  hu_pts2ndChance: { mean: 1.4, sd: 1.1 },
  hu_ptsFb: { mean: 1.5, sd: 1.1 },
  hu_ptsOffTov: { mean: 1.7, sd: 1.1 },
  hu_contestedShots: { mean: 4.6, sd: 2.6 },
  hu_contestedShots2pt: { mean: 2.9, sd: 2.1 },
  hu_contestedShots3pt: { mean: 1.7, sd: 0.9 },
  hu_deflections: { mean: 1.4, sd: 0.8 },
  hu_chargesDrawn: { mean: 0.05, sd: 0.09 },
  hu_screenAssists: { mean: 0.9, sd: 1.1 },
  hu_screenAstPts: { mean: 2.1, sd: 2.5 },
  hu_looseBalls: { mean: 0.56, sd: 0.30 },
  hu_offLooseBalls: { mean: 0.24, sd: 0.16 },
  hu_defLooseBalls: { mean: 0.32, sd: 0.20 },
  hu_boxOuts: { mean: 0.9, sd: 0.9 },
  hu_offBoxOuts: { mean: 0.16, sd: 0.22 },
  hu_defBoxOuts: { mean: 0.74, sd: 0.75 },
  hu_boxOutRebs: { mean: 0.72, sd: 0.75 },
  def_dFgPct: { mean: 46.8, sd: 5.8 },
  def_pctPlusMinus: { mean: -0.4, sd: 5.2 },
  def_dFgm: { mean: 4.1, sd: 1.9 },
  def_dFga: { mean: 8.8, sd: 3.8 },
  def_normalFgPct: { mean: 47.2, sd: 2.4 },
  def_freq: { mean: 100.0, sd: 0.0 },
  def_ws: { mean: 0.062, sd: 0.038 },
  def_pctStl: { mean: 18.5, sd: 9.5 },
  def_pctBlk: { mean: 17.5, sd: 14.5 },
  def_oppPtsPaint: { mean: 24.8, sd: 8.2 },
  def_oppPts2ndChance: { mean: 6.9, sd: 2.5 },
  def_oppPtsFb: { mean: 7.4, sd: 2.7 },
  def_oppPtsOffTov: { mean: 8.3, sd: 3.1 },
  cl_gp: { mean: 16.5, sd: 8.5 },
  cl_min: { mean: 3.1, sd: 1.1 },
  cl_pts: { mean: 1.3, sd: 1.2 },
  cl_netRtg: { mean: 0.2, sd: 28.5 },
  cl_offRtg: { mean: 109.5, sd: 24.5 },
  cl_defRtg: { mean: 109.3, sd: 23.5 },
  cl_fgPct: { mean: 43.2, sd: 18.5 },
  cl_fg3Pct: { mean: 32.8, sd: 21.5 },
  cl_ftPct: { mean: 77.5, sd: 19.5 },
  cl_tsPct: { mean: 54.8, sd: 20.5 },
  cl_efgPct: { mean: 49.5, sd: 20.8 },
  cl_usgPct: { mean: 18.4, sd: 8.8 },
  cl_pie: { mean: 8.5, sd: 11.2 },
  cl_rebAst: { mean: 0.5, sd: 0.4 },
  cl_ast: { mean: 0.3, sd: 0.3 },
  cl_stl: { mean: 0.12, sd: 0.14 },
  cl_blk: { mean: 0.09, sd: 0.12 },
  cl_tov: { mean: 0.15, sd: 0.16 },
  cl_plusMinus: { mean: 0.1, sd: 1.4 },
  pt_top_off: { mean: 1.03, sd: 0.24 },
  pt_spotup: { mean: 1.03, sd: 0.22 },
  pt_prbh: { mean: 0.88, sd: 0.20 },
  pt_trans: { mean: 1.13, sd: 0.22 },
  pt_iso: { mean: 0.89, sd: 0.25 },
  pt_prr: { mean: 1.12, sd: 0.26 },
  pt_cut: { mean: 1.28, sd: 0.25 },
  pt_post: { mean: 0.90, sd: 0.24 },
  pt_handoff: { mean: 0.93, sd: 0.26 },
  pt_offscr: { mean: 0.99, sd: 0.28 },
  pt_putback: { mean: 1.11, sd: 0.24 },
  pt_misc: { mean: 0.58, sd: 0.29 },
  pt_def_spotup: { mean: 1.04, sd: 0.24 },
  pt_def_prbh: { mean: 0.90, sd: 0.18 },
  pt_def_iso: { mean: 0.91, sd: 0.24 },
  pt_def_post: { mean: 0.92, sd: 0.25 },
  pt_def_prr: { mean: 1.09, sd: 0.24 },
  vl_total: { mean: 0.052, sd: 0.036 },
  vl_travel: { mean: 0.011, sd: 0.013 },
  vl_doubleDribble: { mean: 0.002, sd: 0.005 },
  vl_discontinuedDribble: { mean: 0.003, sd: 0.007 },
  vl_palming: { mean: 0.002, sd: 0.006 },
  vl_offThreeSec: { mean: 0.002, sd: 0.006 },
  vl_defThreeSec: { mean: 0.004, sd: 0.008 },
  vl_shotClock: { mean: 0.004, sd: 0.007 },
  vl_fiveSec: { mean: 0.001, sd: 0.003 },
  vl_eightSec: { mean: 0.001, sd: 0.003 },
  vl_backcourt: { mean: 0.002, sd: 0.005 },
  vl_offFoul: { mean: 0.011, sd: 0.014 },
  vl_charge: { mean: 0.004, sd: 0.007 },
  vl_kickedBall: { mean: 0.005, sd: 0.008 },
  vl_lane: { mean: 0.002, sd: 0.005 },
  vl_offGoaltending: { mean: 0.002, sd: 0.005 },
  vl_defGoaltending: { mean: 0.003, sd: 0.006 },
  vl_inbound: { mean: 0.001, sd: 0.003 },
  vl_jumpBall: { mean: 0.001, sd: 0.004 },
  vl_delayOfGame: { mean: 0.004, sd: 0.007 },
  vl_pf: { mean: 1.8, sd: 0.7 },
  vl_pfd: { mean: 1.8, sd: 1.3 },
  vl_blka: { mean: 0.45, sd: 0.32 },
  vl_tov: { mean: 1.3, sd: 0.8 },
  vl_dd2: { mean: 4.2, sd: 8.5 },
  vl_td3: { mean: 0.4, sd: 2.1 },
  vl_nbaFantasyPts: { mean: 22.8, sd: 10.6 },
};

const RESILIENT_TEAM_ADV_BENCHMARKS: Record<string, NbaAdvancedBenchmarkStat> = {
  basic_winPct: { mean: 50.0, sd: 14.5 },
  adv_offRtg: { mean: 114.6, sd: 4.2 },
  adv_defRtg: { mean: 114.6, sd: 3.9 },
  adv_netRtg: { mean: 0.0, sd: 6.4 },
  adv_pace: { mean: 99.6, sd: 2.1 },
  adv_efgPct: { mean: 54.4, sd: 2.2 },
  adv_tsPct: { mean: 57.9, sd: 2.0 },
  adv_pie: { mean: 50.0, sd: 3.4 },
  adv_astPct: { mean: 63.2, sd: 3.6 },
  adv_astRatio: { mean: 18.6, sd: 1.4 },
  adv_astTo: { mean: 1.92, sd: 0.24 },
  adv_orebPct: { mean: 27.8, sd: 2.8 },
  adv_drebPct: { mean: 72.2, sd: 2.4 },
  adv_rebPct: { mean: 50.0, sd: 1.8 },
  adv_tovPct: { mean: 13.8, sd: 1.1 },
  adv_ftaRate: { mean: 25.2, sd: 3.2 },
  adv_oppEfgPct: { mean: 54.4, sd: 2.1 },
  adv_oppTovPct: { mean: 13.8, sd: 1.3 },
  adv_oppOrebPct: { mean: 27.8, sd: 2.2 },
  adv_oppFtaRate: { mean: 25.2, sd: 2.9 },
  sc_pctFga2pt: { mean: 58.2, sd: 4.6 },
  sc_pctFga3pt: { mean: 41.8, sd: 4.6 },
  sc_pctPts2pt: { mean: 49.4, sd: 4.1 },
  sc_pctPts2ptMr: { mean: 6.9, sd: 2.2 },
  sc_pctPts3pt: { mean: 35.1, sd: 3.8 },
  sc_pctPtsFb: { mean: 12.6, sd: 2.1 },
  sc_pctPtsFt: { mean: 15.5, sd: 1.8 },
  sc_pctPtsOffTov: { mean: 14.8, sd: 1.6 },
  sc_pctPtsPaint: { mean: 42.5, sd: 3.9 },
  sc_pctAst2pm: { mean: 56.8, sd: 4.8 },
  sc_pctUast2pm: { mean: 43.2, sd: 4.8 },
  sc_pctAst3pm: { mean: 84.4, sd: 4.5 },
  sc_pctUast3pm: { mean: 15.6, sd: 4.5 },
  sc_pctAstFgm: { mean: 65.2, sd: 4.2 },
  sc_pctUastFgm: { mean: 34.8, sd: 4.2 },
  zn_raFga: { mean: 27.4, sd: 3.4 },
  zn_raFgm: { mean: 18.1, sd: 2.4 },
  zn_raFgPct: { mean: 66.0, sd: 3.1 },
  zn_paintNonRaFga: { mean: 17.5, sd: 2.6 },
  zn_paintNonRaFgm: { mean: 7.5, sd: 1.2 },
  zn_paintNonRaFgPct: { mean: 43.0, sd: 3.2 },
  zn_midFga: { mean: 10.1, sd: 2.8 },
  zn_midFgm: { mean: 4.2, sd: 1.2 },
  zn_midFgPct: { mean: 41.6, sd: 3.6 },
  zn_lc3Fga: { mean: 4.7, sd: 1.1 },
  zn_lc3Fgm: { mean: 1.8, sd: 0.45 },
  zn_lc3FgPct: { mean: 38.6, sd: 3.4 },
  zn_rc3Fga: { mean: 4.6, sd: 1.1 },
  zn_rc3Fgm: { mean: 1.75, sd: 0.44 },
  zn_rc3FgPct: { mean: 38.2, sd: 3.4 },
  zn_corner3Fga: { mean: 9.3, sd: 1.8 },
  zn_corner3Fgm: { mean: 3.55, sd: 0.72 },
  zn_corner3FgPct: { mean: 38.4, sd: 2.8 },
  zn_ab3Fga: { mean: 27.6, sd: 3.9 },
  zn_ab3Fgm: { mean: 9.9, sd: 1.5 },
  zn_ab3FgPct: { mean: 35.8, sd: 2.1 },
  zn_bcFga: { mean: 0.25, sd: 0.14 },
  zn_bcFgm: { mean: 0.02, sd: 0.03 },
  zn_bcFgPct: { mean: 8.5, sd: 11.0 },
  zn_totalRimFga: { mean: 27.4, sd: 3.4 },
  zn_rimFgPct: { mean: 66.0, sd: 3.1 },
  zn_totalThreeFga: { mean: 36.9, sd: 4.2 },
  zn_threeFgPct: { mean: 36.3, sd: 1.9 },
  tr_drives: { mean: 44.5, sd: 5.4 },
  tr_driveFgm: { mean: 11.2, sd: 1.6 },
  tr_driveFga: { mean: 22.8, sd: 3.1 },
  tr_drivePts: { mean: 28.2, sd: 3.8 },
  tr_driveFgPct: { mean: 49.1, sd: 2.8 },
  tr_driveAstPct: { mean: 8.4, sd: 1.4 },
  tr_driveTovPct: { mean: 6.2, sd: 1.1 },
  tr_drivePassesPct: { mean: 38.4, sd: 3.8 },
  tr_csPts: { mean: 29.8, sd: 4.2 },
  tr_csFgm: { mean: 10.4, sd: 1.5 },
  tr_csFga: { mean: 27.8, sd: 3.8 },
  tr_csFgPct: { mean: 37.4, sd: 2.4 },
  tr_csFg3Pct: { mean: 37.4, sd: 2.5 },
  tr_csEfgPct: { mean: 56.1, sd: 3.5 },
  tr_puPts: { mean: 18.2, sd: 3.8 },
  tr_puFgm: { mean: 7.8, sd: 1.6 },
  tr_puFga: { mean: 19.5, sd: 3.7 },
  tr_puFgPct: { mean: 39.8, sd: 2.8 },
  tr_puFg3Pct: { mean: 34.4, sd: 3.2 },
  tr_puEfgPct: { mean: 45.2, sd: 3.1 },
  tr_passesMade: { mean: 282.4, sd: 22.5 },
  tr_passesRec: { mean: 282.4, sd: 22.5 },
  tr_secAst: { mean: 4.2, sd: 0.9 },
  tr_potAst: { mean: 46.8, sd: 5.2 },
  tr_astPtsCreated: { mean: 66.4, sd: 7.4 },
  tr_astToPassAdj: { mean: 10.8, sd: 1.2 },
  tr_touches: { mean: 404.5, sd: 24.2 },
  tr_frontCtTouches: { mean: 234.0, sd: 14.5 },
  tr_timeOfPoss: { mean: 19.8, sd: 1.2 },
  tr_secPerTouch: { mean: 2.88, sd: 0.18 },
  tr_dribPerTouch: { mean: 2.15, sd: 0.22 },
  tr_ptsPerTouch: { mean: 0.278, sd: 0.018 },
  tr_paintTouches: { mean: 24.6, sd: 3.8 },
  tr_paintTouchFgPct: { mean: 58.2, sd: 3.6 },
  tr_postTouches: { mean: 6.4, sd: 2.6 },
  tr_postTouchFgPct: { mean: 51.2, sd: 4.5 },
  tr_elbowTouches: { mean: 9.8, sd: 2.4 },
  tr_distMiles: { mean: 18.4, sd: 0.65 },
  tr_distMilesOff: { mean: 9.85, sd: 0.35 },
  tr_distMilesDef: { mean: 8.55, sd: 0.32 },
  tr_avgSpeed: { mean: 4.26, sd: 0.12 },
  tr_avgSpeedOff: { mean: 4.58, sd: 0.15 },
  tr_avgSpeedDef: { mean: 3.94, sd: 0.11 },
  tr_rebChances: { mean: 74.2, sd: 5.2 },
  tr_rebChanceAdj: { mean: 58.4, sd: 2.8 },
  tr_orebContestPct: { mean: 45.4, sd: 4.2 },
  tr_drebContestPct: { mean: 22.0, sd: 2.4 },
  tr_avgRebDist: { mean: 6.5, sd: 0.5 },
  hu_ptsPaint: { mean: 49.4, sd: 4.6 },
  hu_pts2ndChance: { mean: 13.6, sd: 1.8 },
  hu_ptsFb: { mean: 14.5, sd: 2.4 },
  hu_ptsOffTov: { mean: 16.4, sd: 2.1 },
  hu_contestedShots: { mean: 47.8, sd: 4.2 },
  hu_contestedShots2pt: { mean: 31.4, sd: 3.6 },
  hu_contestedShots3pt: { mean: 16.4, sd: 2.2 },
  hu_deflections: { mean: 14.6, sd: 2.2 },
  hu_chargesDrawn: { mean: 0.42, sd: 0.24 },
  hu_screenAssists: { mean: 8.8, sd: 1.9 },
  hu_screenAstPts: { mean: 20.4, sd: 4.4 },
  hu_looseBalls: { mean: 6.7, sd: 0.95 },
  hu_offLooseBalls: { mean: 2.8, sd: 0.48 },
  hu_defLooseBalls: { mean: 3.9, sd: 0.62 },
  hu_boxOuts: { mean: 10.3, sd: 2.4 },
  hu_offBoxOuts: { mean: 1.4, sd: 0.48 },
  hu_defBoxOuts: { mean: 8.9, sd: 2.1 },
  hu_boxOutRebs: { mean: 8.4, sd: 1.9 },
  def_dFgPct: { mean: 46.6, sd: 1.9 },
  def_pctPlusMinus: { mean: -0.6, sd: 1.8 },
  def_dFgm: { mean: 41.2, sd: 2.2 },
  def_dFga: { mean: 88.5, sd: 3.4 },
  def_normalFgPct: { mean: 47.2, sd: 0.8 },
  def_freq: { mean: 100.0, sd: 0.0 },
  def_ws: { mean: 18.4, sd: 6.2 },
  def_pctStl: { mean: 50.0, sd: 4.5 },
  def_pctBlk: { mean: 50.0, sd: 6.5 },
  def_oppPtsPaint: { mean: 48.2, sd: 4.4 },
  def_oppPts2ndChance: { mean: 13.2, sd: 1.6 },
  def_oppPtsFb: { mean: 14.1, sd: 2.1 },
  def_oppPtsOffTov: { mean: 15.6, sd: 2.0 },
  def_oppFgPct: { mean: 46.6, sd: 1.8 },
  def_oppFg3Pct: { mean: 36.0, sd: 1.7 },
  def_oppFg3m: { mean: 13.1, sd: 1.4 },
  def_oppFtPct: { mean: 78.1, sd: 2.1 },
  def_oppReb: { mean: 42.7, sd: 2.3 },
  def_oppAst: { mean: 26.2, sd: 1.9 },
  def_oppTov: { mean: 14.1, sd: 1.5 },
  def_oppStl: { mean: 7.6, sd: 1.1 },
  cl_gp: { mean: 24.0, sd: 6.5 },
  cl_min: { mean: 4.2, sd: 0.6 },
  cl_pts: { mean: 9.4, sd: 1.6 },
  cl_netRtg: { mean: 0.0, sd: 16.5 },
  cl_offRtg: { mean: 111.5, sd: 12.2 },
  cl_defRtg: { mean: 111.5, sd: 11.4 },
  cl_fgPct: { mean: 44.8, sd: 5.4 },
  cl_fg3Pct: { mean: 34.2, sd: 6.8 },
  cl_ftPct: { mean: 77.8, sd: 6.2 },
  cl_tsPct: { mean: 57.6, sd: 5.8 },
  cl_efgPct: { mean: 51.2, sd: 6.1 },
  cl_usgPct: { mean: 100.0, sd: 0.0 },
  cl_pie: { mean: 50.0, sd: 12.4 },
  cl_rebAst: { mean: 4.1, sd: 0.8 },
  cl_ast: { mean: 1.8, sd: 0.5 },
  cl_stl: { mean: 0.7, sd: 0.3 },
  cl_blk: { mean: 0.5, sd: 0.25 },
  cl_tov: { mean: 0.9, sd: 0.35 },
  cl_plusMinus: { mean: 0.0, sd: 1.5 },
  pt_top_off: { mean: 1.07, sd: 0.07 },
  pt_spotup: { mean: 1.04, sd: 0.06 },
  pt_prbh: { mean: 0.91, sd: 0.06 },
  pt_trans: { mean: 1.15, sd: 0.06 },
  pt_iso: { mean: 0.90, sd: 0.08 },
  pt_prr: { mean: 1.14, sd: 0.08 },
  pt_cut: { mean: 1.30, sd: 0.07 },
  pt_post: { mean: 0.92, sd: 0.09 },
  pt_handoff: { mean: 0.94, sd: 0.07 },
  pt_offscr: { mean: 0.98, sd: 0.08 },
  pt_putback: { mean: 1.12, sd: 0.08 },
  pt_misc: { mean: 0.62, sd: 0.08 },
  pt_def_spotup: { mean: 1.04, sd: 0.05 },
  pt_def_prbh: { mean: 0.91, sd: 0.05 },
  pt_def_iso: { mean: 0.90, sd: 0.07 },
  pt_def_post: { mean: 0.92, sd: 0.08 },
  pt_def_prr: { mean: 1.14, sd: 0.07 },
  pt_def_trans: { mean: 1.15, sd: 0.06 },
  vl_total: { mean: 2.65, sd: 0.42 },
  vl_travel: { mean: 0.44, sd: 0.14 },
  vl_doubleDribble: { mean: 0.06, sd: 0.04 },
  vl_discontinuedDribble: { mean: 0.09, sd: 0.05 },
  vl_palming: { mean: 0.05, sd: 0.04 },
  vl_offThreeSec: { mean: 0.11, sd: 0.05 },
  vl_defThreeSec: { mean: 0.15, sd: 0.06 },
  vl_shotClock: { mean: 0.26, sd: 0.09 },
  vl_fiveSec: { mean: 0.04, sd: 0.03 },
  vl_eightSec: { mean: 0.02, sd: 0.02 },
  vl_backcourt: { mean: 0.06, sd: 0.04 },
  vl_offFoul: { mean: 0.48, sd: 0.12 },
  vl_charge: { mean: 0.15, sd: 0.06 },
  vl_kickedBall: { mean: 0.22, sd: 0.07 },
  vl_lane: { mean: 0.07, sd: 0.04 },
  vl_offGoaltending: { mean: 0.07, sd: 0.04 },
  vl_defGoaltending: { mean: 0.13, sd: 0.05 },
  vl_inbound: { mean: 0.04, sd: 0.03 },
  vl_jumpBall: { mean: 0.06, sd: 0.04 },
  vl_delayOfGame: { mean: 0.16, sd: 0.06 },
  vl_pf: { mean: 19.2, sd: 1.8 },
  vl_pfd: { mean: 19.2, sd: 1.6 },
  vl_blka: { mean: 4.9, sd: 0.7 },
  vl_tov: { mean: 14.1, sd: 1.2 },
};

export function computeClientLeagueBenchmarks(
  entityType: 'player' | 'team',
  players: PlayerSummary[],
  teams: TeamSummary[],
  dossierBenchmarks?: Record<string, NbaAdvancedBenchmarkStat> | null
): Record<string, NbaAdvancedBenchmarkStat> {
  const fallbackMap =
    entityType === 'player'
      ? RESILIENT_PLAYER_ADV_BENCHMARKS
      : RESILIENT_TEAM_ADV_BENCHMARKS;
  const out: Record<string, NbaAdvancedBenchmarkStat> = {
    ...fallbackMap,
    ...(dossierBenchmarks || {}),
  };

  if (entityType === 'player' && players.length > 0) {
    const rot = players.filter((p) => (p.minutesAvg || 0) >= 12 && p.games.length >= 3);
    const pool = rot.length >= 20 ? rot : players;
    const set = (key: string, arr: number[], dec = 1) => {
      const res = calcMeanAndSd(arr, dec);
      if (res) out[key] = res;
    };
    const setIfMissing = (key: string, arr: number[], dec = 1) => {
      if (dossierBenchmarks?.[key]) return;
      const res = calcMeanAndSd(arr, dec);
      if (res) out[key] = res;
    };
    const gsOf = (p: PlayerSummary) => {
      const s27 = p.games.filter((g) => g.seasonLabel === '2026-27');
      return s27.length > 0 ? s27 : p.games;
    };

    set('basic_gp', pool.map((p) => p.gamesPlayed || gsOf(p).length), 1);
    set('basic_min', pool.map((p) => p.minutesAvg ?? mean(gsOf(p).map((g) => g.minutes))), 1);
    set('basic_pts', pool.map((p) => p.ptsAvg ?? mean(gsOf(p).map((g) => g.points))), 1);
    set('basic_reb', pool.map((p) => p.rebAvg ?? mean(gsOf(p).map((g) => g.rebounds))), 1);
    set('basic_oreb', pool.map((p) => mean(gsOf(p).map((g) => g.oreb))), 1);
    set('basic_dreb', pool.map((p) => mean(gsOf(p).map((g) => g.dreb))), 1);
    set('basic_ast', pool.map((p) => p.astAvg ?? mean(gsOf(p).map((g) => g.assists))), 1);
    set('basic_stl', pool.map((p) => p.stlAvg ?? mean(gsOf(p).map((g) => g.steals))), 1);
    set('basic_blk', pool.map((p) => p.blkAvg ?? mean(gsOf(p).map((g) => g.blocks))), 1);
    set('basic_stocks', pool.map((p) => (p.stlAvg || 0) + (p.blkAvg || 0)), 1);
    set('basic_fgPct', pool.map((p) => p.fgPct ?? NaN).filter((v) => Number.isFinite(v) && v > 0), 1);
    set('basic_fg3m', pool.map((p) => mean(gsOf(p).map((g) => g.fg3m))), 1);
    set('basic_fg3a', pool.map((p) => mean(gsOf(p).map((g) => g.fg3a))), 1);
    set('basic_fg3Pct', pool.map((p) => p.fg3Pct ?? NaN).filter((v) => Number.isFinite(v) && v > 0), 1);
    set('basic_ftPct', pool.map((p) => p.ftPct ?? NaN).filter((v) => Number.isFinite(v) && v > 0), 1);
    set('basic_plusMinus', pool.map((p) => mean(gsOf(p).map((g) => g.plusMinus))), 1);
    set('basic_pra', pool.map((p) => mean(gsOf(p).map((g) => g.pra))), 1);
    set('basic_fgm', pool.map((p) => mean(gsOf(p).map((g) => g.fgm))), 1);
    set('basic_fga', pool.map((p) => mean(gsOf(p).map((g) => g.fga))), 1);
    set('basic_fg2m', pool.map((p) => mean(gsOf(p).map((g) => Math.max(0, g.fgm - g.fg3m)))), 1);
    set('basic_fg2a', pool.map((p) => mean(gsOf(p).map((g) => Math.max(0, g.fga - g.fg3a)))), 1);
    set('basic_fg2Pct', pool.map((p) => {
      const gs = gsOf(p);
      const m2 = gs.reduce((s, g) => s + Math.max(0, g.fgm - g.fg3m), 0);
      const a2 = gs.reduce((s, g) => s + Math.max(0, g.fga - g.fg3a), 0);
      return a2 > 0 ? (m2 / a2) * 100 : NaN;
    }), 1);
    set('basic_ftm', pool.map((p) => mean(gsOf(p).map((g) => g.ftm))), 1);
    set('basic_fta', pool.map((p) => mean(gsOf(p).map((g) => g.fta))), 1);
    set('adv_gmSc', pool.map((p) => mean(gsOf(p).map((g) => g.gameScore))), 1);
    set('adv_ptsPerShot', pool.map((p) => {
      const gs = gsOf(p);
      const pts = gs.reduce((s, g) => s + g.points, 0);
      const fga = gs.reduce((s, g) => s + g.fga, 0);
      return fga > 0 ? pts / fga : NaN;
    }), 2);
    set('adv_ptsPer36', pool.map((p) => {
      const gs = gsOf(p);
      const pts = gs.reduce((s, g) => s + g.points, 0);
      const m = gs.reduce((s, g) => s + g.minutes, 0);
      return m > 0 ? (pts / m) * 36 : NaN;
    }), 1);
    set('adv_rebPer36', pool.map((p) => {
      const gs = gsOf(p);
      const reb = gs.reduce((s, g) => s + g.rebounds, 0);
      const m = gs.reduce((s, g) => s + g.minutes, 0);
      return m > 0 ? (reb / m) * 36 : NaN;
    }), 1);
    set('adv_astPer36', pool.map((p) => {
      const gs = gsOf(p);
      const ast = gs.reduce((s, g) => s + g.assists, 0);
      const m = gs.reduce((s, g) => s + g.minutes, 0);
      return m > 0 ? (ast / m) * 36 : NaN;
    }), 1);
    set('adv_praPer36', pool.map((p) => {
      const gs = gsOf(p);
      const pra = gs.reduce((s, g) => s + g.pra, 0);
      const m = gs.reduce((s, g) => s + g.minutes, 0);
      return m > 0 ? (pra / m) * 36 : NaN;
    }), 1);
    set('adv_stocksPer36', pool.map((p) => {
      const gs = gsOf(p);
      const stk = gs.reduce((s, g) => s + g.stocks, 0);
      const m = gs.reduce((s, g) => s + g.minutes, 0);
      return m > 0 ? (stk / m) * 36 : NaN;
    }), 1);

    // Client boxscore-derivable Layer 2 / Layer 10 benchmarks if live NBA.com dossier is missing or partial
    setIfMissing('adv_efgPct', pool.map((p) => {
      const gs = gsOf(p);
      const fgm = gs.reduce((s, g) => s + g.fgm, 0);
      const fg3m = gs.reduce((s, g) => s + g.fg3m, 0);
      const fga = gs.reduce((s, g) => s + g.fga, 0);
      return fga > 0 ? ((fgm + 0.5 * fg3m) / fga) * 100 : NaN;
    }), 1);
    setIfMissing('adv_tsPct', pool.map((p) => {
      const gs = gsOf(p);
      const pts = gs.reduce((s, g) => s + g.points, 0);
      const fga = gs.reduce((s, g) => s + g.fga, 0);
      const fta = gs.reduce((s, g) => s + g.fta, 0);
      const denom = 2 * (fga + 0.44 * fta);
      return denom > 0 ? (pts / denom) * 100 : NaN;
    }), 1);
    setIfMissing('adv_astTo', pool.map((p) => {
      const gs = gsOf(p);
      const ast = gs.reduce((s, g) => s + g.assists, 0);
      const tov = gs.reduce((s, g) => s + g.turnovers, 0);
      return tov > 0 ? ast / tov : ast > 0 ? ast : NaN;
    }), 2);
    setIfMissing('adv_tovPct', pool.map((p) => {
      const gs = gsOf(p);
      const tov = gs.reduce((s, g) => s + g.turnovers, 0);
      const fga = gs.reduce((s, g) => s + g.fga, 0);
      const fta = gs.reduce((s, g) => s + g.fta, 0);
      const denom = fga + 0.44 * fta + tov;
      return denom > 0 ? (tov / denom) * 100 : NaN;
    }), 1);
    setIfMissing('adv_ftaRate', pool.map((p) => {
      const gs = gsOf(p);
      const fta = gs.reduce((s, g) => s + g.fta, 0);
      const fga = gs.reduce((s, g) => s + g.fga, 0);
      return fga > 0 ? (fta / fga) * 100 : NaN;
    }), 1);
    setIfMissing('vl_pf', pool.map((p) => mean(gsOf(p).map((g) => g.fouls))), 1);
    setIfMissing('vl_tov', pool.map((p) => mean(gsOf(p).map((g) => g.turnovers))), 1);
    setIfMissing('vl_dd2', pool.map((p) => gsOf(p).filter((g) => [g.points, g.rebounds, g.assists, g.steals, g.blocks].filter((v) => v >= 10).length >= 2).length), 1);
    setIfMissing('vl_td3', pool.map((p) => gsOf(p).filter((g) => [g.points, g.rebounds, g.assists, g.steals, g.blocks].filter((v) => v >= 10).length >= 3).length), 1);
    setIfMissing('vl_nbaFantasyPts', pool.map((p) => mean(gsOf(p).map((g) => g.points + 1.2 * g.rebounds + 1.5 * g.assists + 3 * g.steals + 3 * g.blocks - g.turnovers))), 1);
  } else if (entityType === 'team' && teams.length > 0) {
    const set = (key: string, arr: number[], dec = 1) => {
      const res = calcMeanAndSd(arr, dec);
      if (res) out[key] = res;
    };
    const setIfMissing = (key: string, arr: number[], dec = 1) => {
      if (dossierBenchmarks?.[key]) return;
      const res = calcMeanAndSd(arr, dec);
      if (res) out[key] = res;
    };
    set('basic_gp', teams.map((t) => (t.wins + t.losses) || t.games.length), 1);
    set(
      'basic_winPct',
      teams.map((t) =>
        t.wins + t.losses > 0
          ? (t.wins / (t.wins + t.losses)) * 100
          : (t.winPct || 0) * 100
      ),
      1
    );
    set('basic_pts', teams.map((t) => t.avgPointsFor), 1);
    set('basic_opp_pts', teams.map((t) => t.avgPointsAgainst), 1);
    set('basic_diff', teams.map((t) => t.differential), 1);
    set('basic_plusMinus', teams.map((t) => t.differential), 1);
    set('basic_reb', teams.map((t) => mean(t.games.map((g) => g.reb))), 1);
    set('basic_oreb', teams.map((t) => mean(t.games.map((g) => g.oreb))), 1);
    set('basic_dreb', teams.map((t) => mean(t.games.map((g) => g.dreb))), 1);
    set('basic_ast', teams.map((t) => mean(t.games.map((g) => g.ast))), 1);
    set('basic_stl', teams.map((t) => mean(t.games.map((g) => g.stl))), 1);
    set('basic_blk', teams.map((t) => mean(t.games.map((g) => g.blk))), 1);
    set('basic_stocks', teams.map((t) => mean(t.games.map((g) => (g.stl || 0) + (g.blk || 0)))), 1);
    set('basic_fgPct', teams.map((t) => {
      const m = t.games.reduce((s, g) => s + g.fgm, 0);
      const a = t.games.reduce((s, g) => s + g.fga, 0);
      return a > 0 ? (m / a) * 100 : NaN;
    }), 1);
    set('basic_fg3m', teams.map((t) => mean(t.games.map((g) => g.fg3m))), 1);
    set('basic_fg3a', teams.map((t) => mean(t.games.map((g) => g.fg3a))), 1);
    set('basic_fg3Pct', teams.filter((t) => (t.fg3Pct || 0) > 0).map((t) => t.fg3Pct || 0), 1);
    set('basic_ftPct', teams.filter((t) => (t.ftPct || 0) > 0).map((t) => t.ftPct || 0), 1);
    set('basic_fgm', teams.map((t) => mean(t.games.map((g) => g.fgm))), 1);
    set('basic_fga', teams.map((t) => mean(t.games.map((g) => g.fga))), 1);
    set('basic_fg2m', teams.map((t) => mean(t.games.map((g) => Math.max(0, g.fgm - g.fg3m)))), 1);
    set('basic_fg2a', teams.map((t) => mean(t.games.map((g) => Math.max(0, g.fga - g.fg3a)))), 1);
    set('basic_fg2Pct', teams.map((t) => {
      const m2 = t.games.reduce((s, g) => s + Math.max(0, g.fgm - g.fg3m), 0);
      const a2 = t.games.reduce((s, g) => s + Math.max(0, g.fga - g.fg3a), 0);
      return a2 > 0 ? (m2 / a2) * 100 : NaN;
    }), 1);
    set('basic_ftm', teams.map((t) => mean(t.games.map((g) => g.ftm))), 1);
    set('basic_fta', teams.map((t) => mean(t.games.map((g) => g.fta))), 1);
    set('adv_ptsPerShot', teams.map((t) => {
      const pts = t.games.reduce((s, g) => s + g.pointsFor, 0);
      const fga = t.games.reduce((s, g) => s + g.fga, 0);
      return fga > 0 ? pts / fga : NaN;
    }), 2);
    setIfMissing('adv_offRtg', teams.map((t) => t.offRtg ?? t.advanced?.offRtg ?? (t.games.length ? mean(t.games.map((g) => g.offRtg)) : NaN)), 1);
    setIfMissing('adv_defRtg', teams.map((t) => t.defRtg ?? t.advanced?.defRtg ?? (t.games.length ? mean(t.games.map((g) => g.defRtg)) : NaN)), 1);
    setIfMissing('adv_netRtg', teams.map((t) => t.netRtg ?? t.advanced?.netRtg ?? (t.games.length ? mean(t.games.map((g) => g.netRtg)) : NaN)), 1);
    setIfMissing('adv_pace', teams.map((t) => t.pace ?? t.advanced?.pace ?? (t.games.length ? mean(t.games.map((g) => g.pace)) : NaN)), 1);
    setIfMissing('adv_efgPct', teams.map((t) => t.efgPct ?? t.advanced?.efgPct ?? (t.games.length ? mean(t.games.map((g) => g.efgPct)) : NaN)), 1);
    setIfMissing('adv_tsPct', teams.map((t) => t.tsPct ?? t.advanced?.tsPct ?? (t.games.length ? mean(t.games.map((g) => g.tsPct)) : NaN)), 1);
    setIfMissing('adv_tovPct', teams.map((t) => t.tovPct ?? t.advanced?.tovPct ?? (t.games.length ? mean(t.games.map((g) => g.tovPct)) : NaN)), 1);
    setIfMissing('adv_orebPct', teams.map((t) => t.orebPct ?? t.advanced?.orebPct ?? (t.games.length ? mean(t.games.map((g) => g.orebPct)) : NaN)), 1);
    setIfMissing('adv_drebPct', teams.map((t) => t.advanced?.drebPct ?? NaN), 1);
    setIfMissing('adv_astTo', teams.map((t) => {
      const ast = t.games.reduce((s, g) => s + g.ast, 0);
      const tov = t.games.reduce((s, g) => s + g.tov, 0);
      return tov > 0 ? ast / tov : NaN;
    }), 2);
    setIfMissing('adv_ftaRate', teams.map((t) => {
      const fta = t.games.reduce((s, g) => s + g.fta, 0);
      const fga = t.games.reduce((s, g) => s + g.fga, 0);
      return fga > 0 ? (fta / fga) * 100 : NaN;
    }), 1);
    setIfMissing('vl_tov', teams.map((t) => mean(t.games.map((g) => g.tov))), 1);
    if (!out.adv_onOffNetDiff) out.adv_onOffNetDiff = { mean: 0.1, sd: 5.9 };
    if (!out.adv_onOffNetOn) out.adv_onOffNetOn = { mean: -0.3, sd: 8.4 };
    if (!out.adv_onOffNetOff) out.adv_onOffNetOff = { mean: -0.4, sd: 6.9 };
  }

  return out;
}

export function buildInstantPlayerAdvancedDossier(player: any, players: any[] = [], teams: any[] = []): any {
  const pid = player?.id || 'player';
  const tid = player?.teamId || '';
  const leagueBenchmarks = computeClientLeagueBenchmarks('player', players, teams);
  return {
    playerId: pid,
    teamId: tid,
    season: '2026-27',
    seasonLabel: '2026-27',
    generatedAt: new Date().toISOString(),
    shotZones: {
      entityId: pid,
      entityName: player?.name || 'Jugador',
      teamId: tid,
      teamAbbr: player?.teamAbbr || 'NBA',
      restrictedArea: { fgm: 0, fga: 0, fgPct: 0 },
      paintNonRa: { fgm: 0, fga: 0, fgPct: 0 },
      midRange: { fgm: 0, fga: 0, fgPct: 0 },
      leftCorner3: { fgm: 0, fga: 0, fgPct: 0 },
      rightCorner3: { fgm: 0, fga: 0, fgPct: 0 },
      aboveBreak3: { fgm: 0, fga: 0, fgPct: 0 },
      corner3: { fgm: 0, fga: 0, fgPct: 0 },
      backcourt: { fgm: 0, fga: 0, fgPct: 0 },
      totalRimFga: 0,
      rimFgPct: 0,
      totalThreeFga: 0,
      threeFgPct: 0,
    },
    clutch: null,
    defenseHustle: null,
    tracking: null,
    scoring: null,
    fourFactors: null,
    violations: null,
    playtypesOff: [],
    playtypesDef: [],
    onOffSplit: null,
    leagueBenchmarks,
  };
}

export function buildInstantTeamAdvancedDossier(team: any, players: any[] = [], teams: any[] = []): any {
  const tid = team?.id || 'team';
  const leagueBenchmarks = computeClientLeagueBenchmarks('team', players, teams);
  return {
    teamId: tid,
    season: '2026-27',
    seasonLabel: '2026-27',
    generatedAt: new Date().toISOString(),
    shotZones: null,
    clutch: null,
    defenseHustle: null,
    tracking: null,
    scoring: null,
    fourFactors: null,
    violations: null,
    playtypesOff: [],
    playtypesDef: [],
    onOffSplits: [],
    leagueBenchmarks,
  };
}

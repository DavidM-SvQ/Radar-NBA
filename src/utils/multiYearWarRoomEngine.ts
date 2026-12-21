import type {
  CbaSeasonThresholds,
  CbaTeamTier,
  FutureDraftPickItem,
  PlayerContractRecord,
  TeamCapSheet,
  TeamFutureDraftInventory,
} from '../types/nba';
import { formatSalaryCompact } from './contractsClient';
import { classifyPayrollCbaTier, estimateLuxuryTaxBill } from './tradeMachineEngine';

export const WAR_ROOM_SEASONS = ['2026-27', '2027-28', '2028-29', '2029-30'] as const;
export type WarRoomSeason = (typeof WAR_ROOM_SEASONS)[number];

/** Annual NBA CBA 2023 projected cap growth rate (smoothed below the 10% hard ceiling). */
export const PROJECTED_CBA_GROWTH_RATE = 0.07;

export type OptionDecision = 'accepted' | 'declined';
export type WarRoomOptionPresetId = 'realistic' | 'decline_to' | 'decline_all_options' | 'reset';

export type ContractCellOptionKind = 'GTD' | 'PO' | 'TO' | 'NG' | 'UFA' | 'RFA' | 'EMPTY';

export interface MultiYearCbaThresholds extends CbaSeasonThresholds {
  season: WarRoomSeason;
  isProjected: boolean;
}

export interface PlayerYearContractCell {
  season: WarRoomSeason;
  rawSalary: number;
  effectiveSalary: number;
  optionKind: ContractCellOptionKind;
  isInteractive: boolean;
  overrideKey: string;
  decision: OptionDecision;
  isDeclined: boolean;
}

export interface PlayerMultiYearRow {
  playerKey: string;
  nbaPlayerId: string | null;
  name: string;
  position: string;
  age: number | null;
  headshotUrl: string | null;
  isTwoWay: boolean;
  cells: Record<WarRoomSeason, PlayerYearContractCell>;
  totalCommitted4Yr: number;
  expiringSeason: WarRoomSeason | null;
  hasInteractiveOption: boolean;
}

export interface SeasonWarRoomSummary {
  season: WarRoomSeason;
  thresholds: MultiYearCbaThresholds;
  guaranteedPayroll: number;
  playerOptionPayroll: number;
  teamOptionPayroll: number;
  nonGuaranteedPayroll: number;
  activePayroll: number;
  declinedOptionSavings: number;
  capSpace: number;
  distanceToTax: number;
  distanceToFirstApron: number;
  distanceToSecondApron: number;
  cbaTier: CbaTeamTier;
  estimatedTaxBill: number;
  activeContractsCount: number;
  interactiveOptionsCount: number;
  expiringPlayers: Array<{ name: string; salary: number; playerKey: string }>;
}

export interface DraftYearCapitalBucket {
  year: number;
  firstRoundCount: number;
  secondRoundCount: number;
  ownFirstAvailable: boolean;
  externalFirstCount: number;
  swapCount: number;
  picks: FutureDraftPickItem[];
}

export interface MultiYearDraftCapitalSummary {
  hasData: boolean;
  firstRoundTotal: number;
  secondRoundTotal: number;
  ownFirstRoundCount: number;
  externalFirstRoundCount: number;
  swapsTotal: number;
  protectedCount: number;
  tradableFirstsEst: number;
  stepienWarningYears: number[];
  byYear: DraftYearCapitalBucket[];
}

export interface FranchiseWarRoomProjection {
  teamAbbr: string;
  teamName: string;
  teamId: string;
  seasons: SeasonWarRoomSummary[];
  playerRows: PlayerMultiYearRow[];
  draftCapital: MultiYearDraftCapitalSummary;
  peakCapSpaceSeason: SeasonWarRoomSummary;
  totalInteractiveOptions: number;
  activeDeclinedCount: number;
  totalDeclinedSavings: number;
  editorialVerdictEs: string;
}

export function buildProjectedCbaThresholds(
  base2627: CbaSeasonThresholds
): Record<WarRoomSeason, MultiYearCbaThresholds> {
  const scale = (val: number, step: number) =>
    Math.round((val * Math.pow(1 + PROJECTED_CBA_GROWTH_RATE, step)) / 100_000) * 100_000;

  const out = {} as Record<WarRoomSeason, MultiYearCbaThresholds>;
  WAR_ROOM_SEASONS.forEach((season, idx) => {
    if (idx === 0) {
      out[season] = {
        ...base2627,
        season,
        isProjected: false,
      };
    } else {
      out[season] = {
        season,
        seasonLabel: season,
        isProjected: true,
        salaryFloor: scale(base2627.salaryFloor, idx),
        salaryCap: scale(base2627.salaryCap, idx),
        luxuryTax: scale(base2627.luxuryTax, idx),
        firstApron: scale(base2627.firstApron, idx),
        secondApron: scale(base2627.secondApron, idx),
        nonTaxpayerMle: scale(base2627.nonTaxpayerMle, idx),
        taxpayerMle: scale(base2627.taxpayerMle, idx),
        roomMle: scale(base2627.roomMle, idx),
        biAnnualException: scale(base2627.biAnnualException, idx),
        rookieMinimum: scale(base2627.rookieMinimum, idx),
        veteranMinimum: scale(base2627.veteranMinimum, idx),
        twoWaySalary: scale(base2627.twoWaySalary, idx),
      };
    }
  });
  return out;
}

function normalizeOptionKind(rawOpt: string | null | undefined, salary: number): ContractCellOptionKind {
  const opt = String(rawOpt || '').trim().toUpperCase();
  if (opt === 'PO' || opt === 'PLAYER' || opt === 'PLAYER_OPTION' || opt === 'ETO') return 'PO';
  if (opt === 'TO' || opt === 'TEAM' || opt === 'TEAM_OPTION') return 'TO';
  if (opt === 'NG' || opt === 'NON_GTD' || opt === 'PARTIAL') return 'NG';
  if (opt === 'RFA') return salary > 0 ? 'GTD' : 'RFA';
  if (opt === 'UFA') return salary > 0 ? 'GTD' : 'UFA';
  if (salary > 0) return 'GTD';
  return 'EMPTY';
}

export function makePlayerWarRoomKey(p: PlayerContractRecord): string {
  return String(p.playerId || p.id || p.name.toLowerCase().replace(/[^a-z0-9]/g, ''));
}

export function makeOptionOverrideKey(playerKey: string, season: WarRoomSeason): string {
  return `${playerKey}:${season}`;
}

export function buildWarRoomOptionPreset(
  teamSheet: TeamCapSheet,
  preset: WarRoomOptionPresetId
): Record<string, OptionDecision> {
  if (preset === 'reset' || preset === 'realistic') {
    return {};
  }
  const overrides: Record<string, OptionDecision> = {};
  for (const p of teamSheet.players || []) {
    const pKey = makePlayerWarRoomKey(p);
    for (const sEntry of p.yearlySalaries || []) {
      const season = sEntry.season as WarRoomSeason;
      if (!WAR_ROOM_SEASONS.includes(season) || season === '2026-27') continue;
      const salary = Number(sEntry.salary || 0);
      if (salary <= 0) continue;
      const kind = normalizeOptionKind(sEntry.option, salary);
      if (preset === 'decline_to' && kind === 'TO') {
        overrides[makeOptionOverrideKey(pKey, season)] = 'declined';
      } else if (preset === 'decline_all_options' && (kind === 'PO' || kind === 'TO')) {
        overrides[makeOptionOverrideKey(pKey, season)] = 'declined';
      }
    }
  }
  return overrides;
}

function summarizeDraftCapital(
  teamAbbr: string,
  inventory?: TeamFutureDraftInventory | null
): MultiYearDraftCapitalSummary {
  const years = [2027, 2028, 2029, 2030, 2031, 2032, 2033];
  const emptyBuckets: DraftYearCapitalBucket[] = years.map((year) => ({
    year,
    firstRoundCount: 0,
    secondRoundCount: 0,
    ownFirstAvailable: false,
    externalFirstCount: 0,
    swapCount: 0,
    picks: [],
  }));

  if (!inventory || !Array.isArray(inventory.picks)) {
    return {
      hasData: false,
      firstRoundTotal: 0,
      secondRoundTotal: 0,
      ownFirstRoundCount: 0,
      externalFirstRoundCount: 0,
      swapsTotal: 0,
      protectedCount: 0,
      tradableFirstsEst: 0,
      stepienWarningYears: [],
      byYear: emptyBuckets,
    };
  }

  const upper = teamAbbr.toUpperCase();
  const byYearMap = new Map<number, DraftYearCapitalBucket>();
  for (const b of emptyBuckets) byYearMap.set(b.year, b);

  let firstRoundTotal = 0;
  let secondRoundTotal = 0;
  let ownFirstRoundCount = 0;
  let externalFirstRoundCount = 0;
  let swapsTotal = 0;
  let protectedCount = 0;

  for (const pk of inventory.picks) {
    if (!pk.isControlled) continue;
    const bucket = byYearMap.get(pk.year);
    if (!bucket) continue;
    bucket.picks.push(pk);
    const isFirst = pk.round === 1;
    const isOwn =
      pk.category === 'own' ||
      (Array.isArray(pk.originTeams) &&
        pk.originTeams.length === 1 &&
        pk.originTeams[0].toUpperCase() === upper);
    if (isFirst) {
      bucket.firstRoundCount += 1;
      firstRoundTotal += 1;
      if (isOwn) {
        bucket.ownFirstAvailable = true;
        ownFirstRoundCount += 1;
      } else {
        bucket.externalFirstCount += 1;
        externalFirstRoundCount += 1;
      }
    } else {
      bucket.secondRoundCount += 1;
      secondRoundTotal += 1;
    }
    if (pk.isSwap) {
      bucket.swapCount += 1;
      swapsTotal += 1;
    }
    if (pk.isProtected) {
      protectedCount += 1;
    }
  }

  // Stepien check: consecutive years where the team has 0 first-round picks
  const stepienWarningYears: number[] = [];
  let tradableFirstsEst = 0;
  for (let i = 0; i < emptyBuckets.length; i++) {
    const cur = emptyBuckets[i];
    const prev = emptyBuckets[i - 1];
    const next = emptyBuckets[i + 1];
    if (cur.firstRoundCount === 0) {
      stepienWarningYears.push(cur.year);
    } else {
      const prevEmpty = prev && prev.firstRoundCount === 0;
      const nextEmpty = next && next.firstRoundCount === 0;
      if (cur.firstRoundCount >= 2) {
        tradableFirstsEst += cur.firstRoundCount - (prevEmpty || nextEmpty ? 1 : 0);
      } else if (!prevEmpty && !nextEmpty) {
        tradableFirstsEst += 1;
      }
    }
  }

  const effectiveTradableFirsts =
    typeof inventory.tradableFirsts === 'number' && Number.isFinite(inventory.tradableFirsts)
      ? Math.max(0, Math.min(firstRoundTotal, inventory.tradableFirsts))
      : Math.max(0, Math.min(firstRoundTotal, tradableFirstsEst));

  return {
    hasData: true,
    firstRoundTotal,
    secondRoundTotal,
    ownFirstRoundCount,
    externalFirstRoundCount,
    swapsTotal,
    protectedCount,
    tradableFirstsEst: effectiveTradableFirsts,
    stepienWarningYears,
    byYear: emptyBuckets,
  };
}

/**
 * Computes the complete 2026–2030 Franchise Financial & Draft War Room projection
 * with live interactive PO/TO option overrides.
 */
export function buildFranchiseWarRoomProjection(params: {
  teamSheet: TeamCapSheet;
  baseThresholds: CbaSeasonThresholds;
  futurePicksInventory?: TeamFutureDraftInventory | null;
  optionOverrides?: Record<string, OptionDecision>;
}): FranchiseWarRoomProjection {
  const {
    teamSheet,
    baseThresholds,
    futurePicksInventory = null,
    optionOverrides = {},
  } = params;

  const projectedThresholds = buildProjectedCbaThresholds(baseThresholds);
  const playerRows: PlayerMultiYearRow[] = [];

  let totalInteractiveOptions = 0;
  let activeDeclinedCount = 0;
  let totalDeclinedSavings = 0;

  for (const p of teamSheet.players || []) {
    const playerKey = makePlayerWarRoomKey(p);
    const salaryMap = new Map<string, { salary: number; option: string | null }>();
    for (const entry of p.yearlySalaries || []) {
      salaryMap.set(entry.season, {
        salary: Number(entry.salary || 0),
        option: entry.option ?? null,
      });
    }
    // Always ensure 2026-27 matches active salary if yearlySalaries omitted it
    if (!salaryMap.has('2026-27') && Number(p.salary || 0) > 0) {
      salaryMap.set('2026-27', { salary: Number(p.salary || 0), option: p.optionType || 'GTD' });
    }

    const cells = {} as Record<WarRoomSeason, PlayerYearContractCell>;
    let totalCommitted4Yr = 0;
    let lastActiveSeason: WarRoomSeason | null = null;
    let hasInteractiveOption = false;

    for (const season of WAR_ROOM_SEASONS) {
      const found = salaryMap.get(season);
      const rawSalary = found ? Math.max(0, found.salary) : 0;
      const optionKind = normalizeOptionKind(found?.option, rawSalary);
      const isInteractive = season !== '2026-27' && rawSalary > 0 && (optionKind === 'PO' || optionKind === 'TO');
      const overrideKey = makeOptionOverrideKey(playerKey, season);
      const decision: OptionDecision = isInteractive
        ? optionOverrides[overrideKey] || 'accepted'
        : 'accepted';
      const isDeclined = isInteractive && decision === 'declined';
      const effectiveSalary = isDeclined ? 0 : rawSalary;

      if (isInteractive) {
        totalInteractiveOptions += 1;
        hasInteractiveOption = true;
      }
      if (isDeclined) {
        activeDeclinedCount += 1;
        totalDeclinedSavings += rawSalary;
      }

      if (effectiveSalary > 0) {
        totalCommitted4Yr += effectiveSalary;
        lastActiveSeason = season;
      }

      cells[season] = {
        season,
        rawSalary,
        effectiveSalary,
        optionKind,
        isInteractive,
        overrideKey,
        decision,
        isDeclined,
      };
    }

    // Determine if player is expiring in 2026-27, 2027-28, or 2028-29 (last active year before 2029-30)
    const expiringSeason = lastActiveSeason && lastActiveSeason !== '2029-30' ? lastActiveSeason : null;

    if (totalCommitted4Yr > 0 || hasInteractiveOption) {
      playerRows.push({
        playerKey,
        nbaPlayerId: p.playerId ?? null,
        name: p.name,
        position: p.position || '—',
        age: p.age ?? null,
        headshotUrl: p.headshotUrl ?? null,
        isTwoWay: Boolean(p.isTwoWay),
        cells,
        totalCommitted4Yr,
        expiringSeason,
        hasInteractiveOption,
      });
    }
  }

  // Sort roster rows by 2026-27 salary desc, then 4-year total desc
  playerRows.sort(
    (a, b) =>
      b.cells['2026-27'].rawSalary - a.cells['2026-27'].rawSalary ||
      b.totalCommitted4Yr - a.totalCommitted4Yr
  );

  const seasons: SeasonWarRoomSummary[] = WAR_ROOM_SEASONS.map((season) => {
    const th = projectedThresholds[season];
    let guaranteedPayroll = 0;
    let playerOptionPayroll = 0;
    let teamOptionPayroll = 0;
    let nonGuaranteedPayroll = 0;
    let activePayroll = 0;
    let declinedOptionSavings = 0;
    let activeContractsCount = 0;
    let interactiveOptionsCount = 0;
    const expiringPlayers: Array<{ name: string; salary: number; playerKey: string }> = [];

    for (const row of playerRows) {
      const cell = row.cells[season];
      if (cell.isInteractive) interactiveOptionsCount += 1;
      if (cell.isDeclined) {
        declinedOptionSavings += cell.rawSalary;
        continue;
      }
      if (cell.effectiveSalary <= 0) continue;

      activePayroll += cell.effectiveSalary;
      activeContractsCount += 1;

      if (cell.optionKind === 'PO') playerOptionPayroll += cell.effectiveSalary;
      else if (cell.optionKind === 'TO') teamOptionPayroll += cell.effectiveSalary;
      else if (cell.optionKind === 'NG') nonGuaranteedPayroll += cell.effectiveSalary;
      else guaranteedPayroll += cell.effectiveSalary;

      if (row.expiringSeason === season) {
        expiringPlayers.push({
          name: row.name,
          salary: cell.effectiveSalary,
          playerKey: row.playerKey,
        });
      }
    }

    expiringPlayers.sort((a, b) => b.salary - a.salary);

    const capSpace = Math.max(0, th.salaryCap - activePayroll);
    const distanceToTax = th.luxuryTax - activePayroll;
    const distanceToFirstApron = th.firstApron - activePayroll;
    const distanceToSecondApron = th.secondApron - activePayroll;
    const cbaTier = classifyPayrollCbaTier(activePayroll, th);
    const estimatedTaxBill = estimateLuxuryTaxBill(activePayroll, th);

    return {
      season,
      thresholds: th,
      guaranteedPayroll,
      playerOptionPayroll,
      teamOptionPayroll,
      nonGuaranteedPayroll,
      activePayroll,
      declinedOptionSavings,
      capSpace,
      distanceToTax,
      distanceToFirstApron,
      distanceToSecondApron,
      cbaTier,
      estimatedTaxBill,
      activeContractsCount,
      interactiveOptionsCount,
      expiringPlayers,
    };
  });

  const draftCapital = summarizeDraftCapital(teamSheet.teamAbbr, futurePicksInventory);

  const futureSeasons = seasons.slice(1);
  const peakCapSpaceSeason = [...futureSeasons].sort((a, b) => b.capSpace - a.capSpace)[0] || seasons[0];

  const draftPhrase = draftCapital.hasData
    ? ` respaldado por ${draftCapital.firstRoundTotal} primeras rondas y ${draftCapital.secondRoundTotal} segundas entre 2027–2033`
    : '';

  const editorialVerdictEs =
    peakCapSpaceSeason.capSpace >= 20_000_000
      ? `${teamSheet.teamName} proyecta su mayor ventana de liquidez en ${peakCapSpaceSeason.season} con ${formatSalaryCompact(peakCapSpaceSeason.capSpace)} de Cap Space proyectado${activeDeclinedCount > 0 ? ` (simulando ${activeDeclinedCount} opción${activeDeclinedCount > 1 ? 'es' : ''} rechazada${activeDeclinedCount > 1 ? 's' : ''})` : ''}${draftPhrase}.`
      : `${teamSheet.teamName} mantiene una estructura salarial comprometida hasta ${seasons[2]?.season ?? '2028-29'} (${formatSalaryCompact(seasons[1]?.activePayroll ?? 0)} en 2027–28, ${seasons[1]?.expiringPlayers.length ?? 0} expirings clave)${draftPhrase}.`;

  return {
    teamAbbr: teamSheet.teamAbbr,
    teamName: teamSheet.teamName,
    teamId: teamSheet.teamId,
    seasons,
    playerRows,
    draftCapital,
    peakCapSpaceSeason,
    totalInteractiveOptions,
    activeDeclinedCount,
    totalDeclinedSavings,
    editorialVerdictEs,
  };
}

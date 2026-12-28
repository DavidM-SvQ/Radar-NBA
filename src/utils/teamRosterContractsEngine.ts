import type {
  ContractDataQuality,
  ContractOptionCode,
  PlayerContractRecord,
  PlayerSummary,
  RosterPlayerItem,
  TeamCapSheet,
} from '../types/nba';
import { normalizeSearchText } from './analytics';
import { resolveCountryMeta } from './countryFlags';
import {
  resolvePlayerShootingHand,
  type ShootingHandCode,
} from './playerShootingHand';

export const ROSTER_CONTRACT_SEASONS = [
  '2026-27',
  '2027-28',
  '2028-29',
  '2029-30',
] as const;

export type RosterContractSeasonKey = (typeof ROSTER_CONTRACT_SEASONS)[number];

export interface RosterContractYearCell {
  season: RosterContractSeasonKey;
  salary: number | null;
  option: ContractOptionCode | null;
  isProjected: boolean;
}

export interface RosterContractOptionTag {
  season: RosterContractSeasonKey;
  shortSeason: string;
  code: 'PO' | 'TO';
}

export interface MergedRosterContractRow {
  rowKey: string;
  playerId: string | null;
  contractId: string | null;
  name: string;
  jersey: string;
  position: string;
  height: string;
  country: string;
  countryCode: string;
  countryLabelEs: string;
  countryShortLabelEs: string;
  countryFlagEmoji: string;
  isInternational: boolean;
  shootingHand: ShootingHandCode;
  shootingHandLabelEs: string;
  shootingHandShortEs: string;
  age: number | null;
  hasContractData: boolean;
  salary2627: number | null;
  capPct: number | null;
  yearsRemaining: number | null;
  totalRemainingValue: number | null;
  yearly: Record<RosterContractSeasonKey, RosterContractYearCell>;
  hasPlayerOption: boolean;
  hasTeamOption: boolean;
  optionTags: RosterContractOptionTag[];
  isExpiring: boolean;
  isTwoWay: boolean;
  tradeRestriction: boolean;
  tradeKickerPct: number;
  dataQuality: ContractDataQuality | null;
}

export interface TeamRosterContractMatrixSummary {
  totalPlayers: number;
  standardCount: number;
  twoWayCount: number;
  expiringCount: number;
  poPlayersCount: number;
  toPlayersCount: number;
  optionsPlayersCount: number;
  unmatchedRosterCount: number;
  internationalCount: number;
  leftHandedCount: number;
  totalsBySeason: Record<RosterContractSeasonKey, number>;
}

export interface TeamRosterContractMatrix {
  rows: MergedRosterContractRow[];
  summary: TeamRosterContractMatrixSummary;
}

export type RosterContractFilterMode = 'all' | 'options' | 'expiring' | 'two_way';
export type RosterContractSortKey =
  | 'salary2627'
  | 'salary2728'
  | 'salary2829'
  | 'salary2930'
  | 'yearsRemaining'
  | 'totalRemainingValue'
  | 'name'
  | 'country';

function toShortSeason(season: RosterContractSeasonKey): string {
  // '2027-28' -> '27-28'
  return season.slice(2);
}

function buildEmptyYearly(): Record<RosterContractSeasonKey, RosterContractYearCell> {
  return {
    '2026-27': { season: '2026-27', salary: null, option: null, isProjected: false },
    '2027-28': { season: '2027-28', salary: null, option: null, isProjected: false },
    '2028-29': { season: '2028-29', salary: null, option: null, isProjected: false },
    '2029-30': { season: '2029-30', salary: null, option: null, isProjected: false },
  };
}

function buildYearlyFromContract(
  contract: PlayerContractRecord
): {
  yearly: Record<RosterContractSeasonKey, RosterContractYearCell>;
  totalRemaining: number;
  optionTags: RosterContractOptionTag[];
  hasPO: boolean;
  hasTO: boolean;
} {
  const yearly = buildEmptyYearly();
  const bySeason = new Map(contract.yearlySalaries.map((s) => [s.season, s]));
  let totalRemaining = 0;
  const optionTags: RosterContractOptionTag[] = [];
  let hasPO = false;
  let hasTO = false;

  for (const season of ROSTER_CONTRACT_SEASONS) {
    const slot = bySeason.get(season);
    const salary =
      slot && typeof slot.salary === 'number' && Number.isFinite(slot.salary) && slot.salary > 0
        ? slot.salary
        : season === '2026-27' && contract.salary > 0
        ? contract.salary
        : null;
    const option: ContractOptionCode | null = slot?.option ?? (salary !== null && contract.isTwoWay ? 'TWO_WAY' : null);

    yearly[season] = {
      season,
      salary,
      option,
      isProjected: Boolean(slot?.isProjected),
    };

    if (salary !== null) {
      totalRemaining += salary;
    }
    if (option === 'PO') {
      hasPO = true;
      optionTags.push({ season, shortSeason: toShortSeason(season), code: 'PO' });
    } else if (option === 'TO') {
      hasTO = true;
      optionTags.push({ season, shortSeason: toShortSeason(season), code: 'TO' });
    }
  }

  // Fallback if optionType is PO/TO on top-level record but slot didn't carry it
  if (!hasPO && !hasTO && (contract.optionType === 'PO' || contract.optionType === 'TO')) {
    const lastActiveSeason = [...ROSTER_CONTRACT_SEASONS]
      .reverse()
      .find((s) => yearly[s].salary !== null);
    if (lastActiveSeason) {
      yearly[lastActiveSeason] = {
        ...yearly[lastActiveSeason],
        option: contract.optionType,
      };
      if (contract.optionType === 'PO') hasPO = true;
      if (contract.optionType === 'TO') hasTO = true;
      optionTags.push({
        season: lastActiveSeason,
        shortSeason: toShortSeason(lastActiveSeason),
        code: contract.optionType,
      });
    }
  }

  return { yearly, totalRemaining, optionTags, hasPO, hasTO };
}

export function buildTeamRosterContractMatrix(params: {
  roster: RosterPlayerItem[];
  teamCapSheet: TeamCapSheet | null;
  teamPlayers?: PlayerSummary[];
}): TeamRosterContractMatrix {
  const { roster, teamCapSheet, teamPlayers = [] } = params;
  const contractPlayers = teamCapSheet?.players ?? [];

  const contractByPlayerId = new Map<string, PlayerContractRecord>();
  const contractByNameNorm = new Map<string, PlayerContractRecord>();
  for (const c of contractPlayers) {
    if (c.playerId) contractByPlayerId.set(String(c.playerId), c);
    const norm = c.nameNorm || normalizeSearchText(c.name);
    if (norm && !contractByNameNorm.has(norm)) {
      contractByNameNorm.set(norm, c);
    }
  }

  const playerSummaryById = new Map<string, PlayerSummary>();
  const playerSummaryByNameNorm = new Map<string, PlayerSummary>();
  for (const p of teamPlayers) {
    if (p.id) playerSummaryById.set(String(p.id), p);
    const norm = normalizeSearchText(p.name);
    if (norm && !playerSummaryByNameNorm.has(norm)) {
      playerSummaryByNameNorm.set(norm, p);
    }
  }

  const matchedContractIds = new Set<string>();
  const rows: MergedRosterContractRow[] = [];

  // 1. Walk official NBA.com roster first to preserve jersey, height, country
  for (const rp of roster) {
    const idStr = String(rp.id);
    const normName = normalizeSearchText(rp.name);
    const matchedContract =
      contractByPlayerId.get(idStr) ?? contractByNameNorm.get(normName) ?? null;
    const summaryFallback =
      playerSummaryById.get(idStr) ?? playerSummaryByNameNorm.get(normName) ?? null;
    const resolvedName = rp.name || matchedContract?.name || '';
    const resolvedCountry =
      rp.country || matchedContract?.country || summaryFallback?.country || '';
    const countryMeta = resolveCountryMeta(resolvedCountry);
    const handMeta = resolvePlayerShootingHand({ name: resolvedName });

    if (matchedContract) {
      matchedContractIds.add(matchedContract.id);
      const { yearly, totalRemaining, optionTags, hasPO, hasTO } =
        buildYearlyFromContract(matchedContract);
      const isTwoWay = matchedContract.isTwoWay || matchedContract.optionType === 'TWO_WAY';
      const isExpiring = !isTwoWay && matchedContract.yearsRemaining === 1;

      rows.push({
        rowKey: `roster:${idStr}`,
        playerId: idStr,
        contractId: matchedContract.id,
        name: resolvedName,
        jersey: rp.jersey || '',
        position: rp.position || matchedContract.position || '',
        height: rp.height || '',
        country: resolvedCountry,
        countryCode: countryMeta.code,
        countryLabelEs: countryMeta.labelEs,
        countryShortLabelEs: countryMeta.shortLabelEs,
        countryFlagEmoji: countryMeta.flag,
        isInternational: countryMeta.isInternational,
        shootingHand: handMeta.code,
        shootingHandLabelEs: handMeta.labelEs,
        shootingHandShortEs: handMeta.shortEs,
        age: matchedContract.age ?? null,
        hasContractData: true,
        salary2627: matchedContract.salary,
        capPct: matchedContract.capPct,
        yearsRemaining: matchedContract.yearsRemaining,
        totalRemainingValue: totalRemaining,
        yearly,
        hasPlayerOption: hasPO,
        hasTeamOption: hasTO,
        optionTags,
        isExpiring,
        isTwoWay,
        tradeRestriction: matchedContract.tradeRestriction,
        tradeKickerPct: matchedContract.tradeKickerPct,
        dataQuality: matchedContract.dataQuality,
      });
    } else {
      rows.push({
        rowKey: `roster:${idStr}`,
        playerId: idStr,
        contractId: null,
        name: resolvedName,
        jersey: rp.jersey || '',
        position: rp.position || '',
        height: rp.height || '',
        country: resolvedCountry,
        countryCode: countryMeta.code,
        countryLabelEs: countryMeta.labelEs,
        countryShortLabelEs: countryMeta.shortLabelEs,
        countryFlagEmoji: countryMeta.flag,
        isInternational: countryMeta.isInternational,
        shootingHand: handMeta.code,
        shootingHandLabelEs: handMeta.labelEs,
        shootingHandShortEs: handMeta.shortEs,
        age: null,
        hasContractData: false,
        salary2627: null,
        capPct: null,
        yearsRemaining: null,
        totalRemainingValue: null,
        yearly: buildEmptyYearly(),
        hasPlayerOption: false,
        hasTeamOption: false,
        optionTags: [],
        isExpiring: false,
        isTwoWay: false,
        tradeRestriction: false,
        tradeKickerPct: 0,
        dataQuality: null,
      });
    }
  }

  // 2. Append any remaining contract records not present in the NBA.com roster snapshot
  for (const c of contractPlayers) {
    if (matchedContractIds.has(c.id)) continue;
    const { yearly, totalRemaining, optionTags, hasPO, hasTO } = buildYearlyFromContract(c);
    const isTwoWay = c.isTwoWay || c.optionType === 'TWO_WAY';
    const isExpiring = !isTwoWay && c.yearsRemaining === 1;
    const norm = c.nameNorm || normalizeSearchText(c.name);
    const fallbackSummary =
      (c.playerId ? playerSummaryById.get(String(c.playerId)) : undefined) ??
      playerSummaryByNameNorm.get(norm);
    const resolvedCountry = c.country || fallbackSummary?.country || '';
    const countryMeta = resolveCountryMeta(resolvedCountry);
    const handMeta = resolvePlayerShootingHand({ name: c.name });

    rows.push({
      rowKey: `contract:${c.id}`,
      playerId: c.playerId || fallbackSummary?.id || null,
      contractId: c.id,
      name: c.name,
      jersey: fallbackSummary?.jersey || '',
      position: c.position || fallbackSummary?.position || '',
      height: fallbackSummary?.height || '',
      country: resolvedCountry,
      countryCode: countryMeta.code,
      countryLabelEs: countryMeta.labelEs,
      countryShortLabelEs: countryMeta.shortLabelEs,
      countryFlagEmoji: countryMeta.flag,
      isInternational: countryMeta.isInternational,
      shootingHand: handMeta.code,
      shootingHandLabelEs: handMeta.labelEs,
      shootingHandShortEs: handMeta.shortEs,
      age: c.age ?? null,
      hasContractData: true,
      salary2627: c.salary,
      capPct: c.capPct,
      yearsRemaining: c.yearsRemaining,
      totalRemainingValue: totalRemaining,
      yearly,
      hasPlayerOption: hasPO,
      hasTeamOption: hasTO,
      optionTags,
      isExpiring,
      isTwoWay,
      tradeRestriction: c.tradeRestriction,
      tradeKickerPct: c.tradeKickerPct,
      dataQuality: c.dataQuality,
    });
  }

  // Default order: highest 2026-27 salary first, unmatched at bottom alphabetically
  rows.sort((a, b) => {
    const sa = a.salary2627 ?? -1;
    const sb = b.salary2627 ?? -1;
    if (sb !== sa) return sb - sa;
    return a.name.localeCompare(b.name);
  });

  const totalsBySeason: Record<RosterContractSeasonKey, number> = {
    '2026-27': teamCapSheet?.futurePayroll?.['2026-27'] ?? 0,
    '2027-28': teamCapSheet?.futurePayroll?.['2027-28'] ?? 0,
    '2028-29': teamCapSheet?.futurePayroll?.['2028-29'] ?? 0,
    '2029-30': teamCapSheet?.futurePayroll?.['2029-30'] ?? 0,
  };

  if (!teamCapSheet?.futurePayroll) {
    for (const r of rows) {
      for (const season of ROSTER_CONTRACT_SEASONS) {
        const val = r.yearly[season].salary;
        if (val && !r.isTwoWay) {
          totalsBySeason[season] += val;
        }
      }
    }
  }

  let twoWayCount = 0;
  let expiringCount = 0;
  let poPlayersCount = 0;
  let toPlayersCount = 0;
  let optionsPlayersCount = 0;
  let unmatchedRosterCount = 0;
  let internationalCount = 0;
  let leftHandedCount = 0;

  for (const r of rows) {
    if (r.isInternational) internationalCount += 1;
    if (r.shootingHand === 'L') leftHandedCount += 1;
    if (!r.hasContractData) {
      unmatchedRosterCount += 1;
      continue;
    }
    if (r.isTwoWay) twoWayCount += 1;
    if (r.isExpiring) expiringCount += 1;
    if (r.hasPlayerOption) poPlayersCount += 1;
    if (r.hasTeamOption) toPlayersCount += 1;
    if (r.hasPlayerOption || r.hasTeamOption) optionsPlayersCount += 1;
  }

  const standardCount = Math.max(0, rows.length - twoWayCount - unmatchedRosterCount);

  return {
    rows,
    summary: {
      totalPlayers: rows.length,
      standardCount,
      twoWayCount,
      expiringCount,
      poPlayersCount,
      toPlayersCount,
      optionsPlayersCount,
      unmatchedRosterCount,
      internationalCount,
      leftHandedCount,
      totalsBySeason,
    },
  };
}

export function filterAndSortRosterContracts(
  rows: MergedRosterContractRow[],
  options: {
    filterMode: RosterContractFilterMode;
    searchQuery: string;
    sortKey: RosterContractSortKey;
    sortAsc: boolean;
  }
): MergedRosterContractRow[] {
  const { filterMode, searchQuery, sortKey, sortAsc } = options;
  const qNorm = normalizeSearchText(searchQuery.trim());

  const filtered = rows.filter((r) => {
    if (filterMode === 'options' && !(r.hasPlayerOption || r.hasTeamOption)) {
      return false;
    }
    if (filterMode === 'expiring' && !r.isExpiring) {
      return false;
    }
    if (filterMode === 'two_way' && !r.isTwoWay) {
      return false;
    }
    if (qNorm) {
      const hay = normalizeSearchText(
        `${r.name} ${r.position} ${r.jersey} ${r.country} ${r.countryLabelEs} ${r.countryShortLabelEs} ${r.countryCode} ${r.shootingHandLabelEs} ${r.shootingHandShortEs}`
      );
      if (!hay.includes(qNorm)) return false;
    }
    return true;
  });

  const getNum = (r: MergedRosterContractRow): number => {
    switch (sortKey) {
      case 'salary2627':
        return r.salary2627 ?? -1;
      case 'salary2728':
        return r.yearly['2027-28'].salary ?? -1;
      case 'salary2829':
        return r.yearly['2028-29'].salary ?? -1;
      case 'salary2930':
        return r.yearly['2029-30'].salary ?? -1;
      case 'yearsRemaining':
        return r.yearsRemaining ?? -1;
      case 'totalRemainingValue':
        return r.totalRemainingValue ?? -1;
      default:
        return 0;
    }
  };

  return [...filtered].sort((a, b) => {
    if (sortKey === 'name') {
      const cmp = a.name.localeCompare(b.name);
      return sortAsc ? cmp : -cmp;
    }
    if (sortKey === 'country') {
      const cmp = a.countryLabelEs.localeCompare(b.countryLabelEs);
      if (cmp !== 0) return sortAsc ? cmp : -cmp;
      return (b.salary2627 ?? -1) - (a.salary2627 ?? -1) || a.name.localeCompare(b.name);
    }
    const av = getNum(a);
    const bv = getNum(b);
    if (av !== bv) {
      return sortAsc ? av - bv : bv - av;
    }
    return (b.salary2627 ?? -1) - (a.salary2627 ?? -1) || a.name.localeCompare(b.name);
  });
}

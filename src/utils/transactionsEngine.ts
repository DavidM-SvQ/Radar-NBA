import type {
  CbaSeasonThresholds,
  LeagueContractsPayload,
  LeagueTransactionsSummary,
  NbaTransactionItem,
  TeamCapSheet,
  TeamFutureDraftInventory,
  TransactionCategory,
  TransactionContractTerms,
  TransactionOptionType,
  TransactionPlayerRef,
  TransactionTeamCapSnapshot,
  TransactionTradeAsset,
  TransactionTradeBreakdown,
  TransactionTradeSide,
} from '../types/nba';
import {
  NBA_TEAM_CONFERENCE_MAP,
  NBA_TEAMS_MAP,
} from './teamLogos';

export interface RawNbaMovementRow {
  Transaction_Type?: string;
  TRANSACTION_DATE?: string;
  TRANSACTION_DESCRIPTION?: string;
  TEAM_ID?: number | string | null;
  TEAM_SLUG?: string | null;
  PLAYER_ID?: number | string | null;
  PLAYER_SLUG?: string | null;
  Additional_Sort?: number | string | null;
  GroupSort?: string | null;
}

export interface RawEspnTransactionRow {
  date?: string;
  description?: string;
  team?: {
    id?: string | number;
    abbreviation?: string;
    displayName?: string;
    location?: string;
    name?: string;
  } | null;
}

export interface PlayerCatalogLookupEntry {
  playerId: string | null;
  espnId?: string | null;
  name: string;
  nameNorm: string;
  position?: string;
  salary2026_27: number | null;
  isOfficialSalary?: boolean;
  capPct?: number | null;
  currentTeamAbbr?: string | null;
  contractYearsRemaining?: number | null;
  contractOptionType?: TransactionOptionType | null;
}

export interface TransactionsCatalogContext {
  playersById: Map<string, PlayerCatalogLookupEntry>;
  playersByNormName: Map<string, PlayerCatalogLookupEntry>;
  teamsByAbbr: Map<string, TeamCapSheet>;
  thresholds: CbaSeasonThresholds;
}

export const DEFAULT_TRANSACTIONS_CBA_THRESHOLDS: CbaSeasonThresholds = {
  seasonLabel: '2026-27',
  salaryFloor: 148_465_000,
  salaryCap: 164_961_000,
  luxuryTax: 200_428_000,
  firstApron: 209_015_000,
  secondApron: 221_686_000,
  nonTaxpayerMle: 15_044_000,
  roomMle: 9_366_000,
  taxpayerMle: 6_064_000,
  biAnnualException: 5_477_000,
  rookieMinimum: 1_272_870,
  veteranMinimum: 2_296_274,
  twoWaySalary: 636_435,
};

const ESPN_ABBR_ALIASES: Record<string, string> = {
  NO: 'NOP',
  NOR: 'NOP',
  UTAH: 'UTA',
  GS: 'GSW',
  SA: 'SAS',
  NY: 'NYK',
  WSH: 'WAS',
  PHO: 'PHX',
  BRK: 'BKN',
  CHO: 'CHA',
};

const TEAM_SLUG_ALIASES: Record<string, string> = {
  hawks: 'ATL',
  celtics: 'BOS',
  nets: 'BKN',
  hornets: 'CHA',
  bulls: 'CHI',
  cavaliers: 'CLE',
  cavs: 'CLE',
  mavericks: 'DAL',
  mavs: 'DAL',
  nuggets: 'DEN',
  pistons: 'DET',
  warriors: 'GSW',
  rockets: 'HOU',
  pacers: 'IND',
  clippers: 'LAC',
  lakers: 'LAL',
  grizzlies: 'MEM',
  heat: 'MIA',
  bucks: 'MIL',
  timberwolves: 'MIN',
  wolves: 'MIN',
  pelicans: 'NOP',
  knicks: 'NYK',
  thunder: 'OKC',
  magic: 'ORL',
  sixers: 'PHI',
  '76ers': 'PHI',
  suns: 'PHX',
  blazers: 'POR',
  'trail-blazers': 'POR',
  trailblazers: 'POR',
  kings: 'SAC',
  spurs: 'SAS',
  raptors: 'TOR',
  jazz: 'UTA',
  wizards: 'WAS',
};

const TEAM_TEXT_PATTERNS: Array<{ abbr: string; patterns: string[] }> = [
  { abbr: 'ATL', patterns: ['atlanta hawks', 'atlanta', 'hawks'] },
  { abbr: 'BOS', patterns: ['boston celtics', 'boston', 'celtics'] },
  { abbr: 'BKN', patterns: ['brooklyn nets', 'brooklyn', 'nets'] },
  { abbr: 'CHA', patterns: ['charlotte hornets', 'charlotte', 'hornets'] },
  { abbr: 'CHI', patterns: ['chicago bulls', 'chicago', 'bulls'] },
  { abbr: 'CLE', patterns: ['cleveland cavaliers', 'cleveland', 'cavaliers'] },
  { abbr: 'DAL', patterns: ['dallas mavericks', 'dallas', 'mavericks'] },
  { abbr: 'DEN', patterns: ['denver nuggets', 'denver', 'nuggets'] },
  { abbr: 'DET', patterns: ['detroit pistons', 'detroit', 'pistons'] },
  { abbr: 'GSW', patterns: ['golden state warriors', 'golden state', 'warriors'] },
  { abbr: 'HOU', patterns: ['houston rockets', 'houston', 'rockets'] },
  { abbr: 'IND', patterns: ['indiana pacers', 'indiana', 'pacers'] },
  { abbr: 'LAC', patterns: ['los angeles clippers', 'la clippers', 'l.a. clippers', 'clippers'] },
  { abbr: 'LAL', patterns: ['los angeles lakers', 'la lakers', 'l.a. lakers', 'lakers'] },
  { abbr: 'MEM', patterns: ['memphis grizzlies', 'memphis', 'grizzlies'] },
  { abbr: 'MIA', patterns: ['miami heat', 'miami', 'heat'] },
  { abbr: 'MIL', patterns: ['milwaukee bucks', 'milwaukee', 'bucks'] },
  { abbr: 'MIN', patterns: ['minnesota timberwolves', 'minnesota', 'timberwolves'] },
  { abbr: 'NOP', patterns: ['new orleans pelicans', 'new orleans', 'pelicans'] },
  { abbr: 'NYK', patterns: ['new york knicks', 'new york', 'knicks'] },
  { abbr: 'OKC', patterns: ['oklahoma city thunder', 'oklahoma city', 'thunder'] },
  { abbr: 'ORL', patterns: ['orlando magic', 'orlando', 'magic'] },
  { abbr: 'PHI', patterns: ['philadelphia 76ers', 'philadelphia', '76ers', 'sixers'] },
  { abbr: 'PHX', patterns: ['phoenix suns', 'phoenix', 'suns'] },
  { abbr: 'POR', patterns: ['portland trail blazers', 'portland', 'trail blazers', 'blazers'] },
  { abbr: 'SAC', patterns: ['sacramento kings', 'sacramento', 'kings'] },
  { abbr: 'SAS', patterns: ['san antonio spurs', 'san antonio', 'spurs'] },
  { abbr: 'TOR', patterns: ['toronto raptors', 'toronto', 'raptors'] },
  { abbr: 'UTA', patterns: ['utah jazz', 'utah', 'jazz'] },
  { abbr: 'WAS', patterns: ['washington wizards', 'washington', 'wizards'] },
];

const TEAM_BY_NBA_ID = new Map<number, string>();
const TEAM_BY_ESPN_ID = new Map<string, string>();
for (const [abbr, meta] of Object.entries(NBA_TEAMS_MAP)) {
  TEAM_BY_NBA_ID.set(meta.nbaId, abbr);
  TEAM_BY_ESPN_ID.set(String(meta.espnId), abbr);
}

export function normalizeTransactionTextKey(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(?:jr|sr|ii|iii|iv|v)\.?\b/gi, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function resolveTeamAbbr(input: {
  nbaTeamId?: number | string | null;
  espnTeamId?: number | string | null;
  abbr?: string | null;
  slug?: string | null;
  text?: string | null;
}): string | null {
  if (input.nbaTeamId !== undefined && input.nbaTeamId !== null) {
    const numId = Math.round(Number(input.nbaTeamId));
    if (Number.isFinite(numId) && TEAM_BY_NBA_ID.has(numId)) {
      return TEAM_BY_NBA_ID.get(numId) || null;
    }
  }
  if (input.espnTeamId !== undefined && input.espnTeamId !== null) {
    const key = String(input.espnTeamId).trim();
    if (TEAM_BY_ESPN_ID.has(key)) {
      return TEAM_BY_ESPN_ID.get(key) || null;
    }
  }
  if (input.abbr) {
    const upper = String(input.abbr).trim().toUpperCase();
    if (NBA_TEAMS_MAP[upper]) return upper;
    if (ESPN_ABBR_ALIASES[upper]) return ESPN_ABBR_ALIASES[upper];
  }
  if (input.slug) {
    const slugClean = String(input.slug).trim().toLowerCase();
    if (TEAM_SLUG_ALIASES[slugClean]) return TEAM_SLUG_ALIASES[slugClean];
    const upper = slugClean.toUpperCase();
    if (NBA_TEAMS_MAP[upper]) return upper;
    if (ESPN_ABBR_ALIASES[upper]) return ESPN_ABBR_ALIASES[upper];
  }
  if (input.text) {
    const low = String(input.text).toLowerCase();
    for (const entry of TEAM_TEXT_PATTERNS) {
      for (const pat of entry.patterns) {
        const rx = new RegExp(`\\b${pat.replace(/\./g, '\\.')}\\b`, 'i');
        if (rx.test(low)) return entry.abbr;
      }
    }
  }
  return null;
}

export function getTeamConferenceEn(abbr: string): 'East' | 'West' {
  const confEs = NBA_TEAM_CONFERENCE_MAP[abbr.toUpperCase()];
  return confEs === 'Este' ? 'East' : 'West';
}

export function classifyPayrollTierForTx(
  payroll: number,
  th: CbaSeasonThresholds
) {
  if (payroll >= th.secondApron) return 'second_apron' as const;
  if (payroll >= th.firstApron) return 'first_apron' as const;
  if (payroll >= th.luxuryTax) return 'luxury_tax' as const;
  if (payroll >= th.salaryCap) return 'over_cap' as const;
  if (payroll >= th.salaryFloor) return 'under_cap' as const;
  return 'under_floor' as const;
}

export function buildTeamCapStatusSummaryEs(
  payroll: number,
  th: CbaSeasonThresholds
): string {
  const fmtM = (usd: number) => `$${(Math.abs(usd) / 1_000_000).toFixed(1)}M`;
  if (payroll < th.salaryCap) {
    const space = th.salaryCap - payroll;
    const floorNote =
      payroll < th.salaryFloor
        ? ` · A ${fmtM(th.salaryFloor - payroll)} del Suelo`
        : '';
    return `Margen salarial (Cap Space): ${fmtM(space)}${floorNote}`;
  }
  if (payroll < th.luxuryTax) {
    const overCap = payroll - th.salaryCap;
    const toTax = th.luxuryTax - payroll;
    return `Sobre Cap (+${fmtM(overCap)}) · A ${fmtM(toTax)} del Impuesto`;
  }
  if (payroll < th.firstApron) {
    const overTax = payroll - th.luxuryTax;
    const toFirst = th.firstApron - payroll;
    return `En Impuesto (+${fmtM(overTax)}) · A ${fmtM(toFirst)} del 1er Apron`;
  }
  if (payroll < th.secondApron) {
    const overFirst = payroll - th.firstApron;
    const toSecond = th.secondApron - payroll;
    return `Sobre 1er Apron (+${fmtM(overFirst)}) · A ${fmtM(toSecond)} del 2º Apron`;
  }
  const overSecond = payroll - th.secondApron;
  return `Sobre 2º Apron (+${fmtM(overSecond)} · Restricción máxima)`;
}

export function buildTeamCapSnapshot(
  teamAbbr: string,
  catalog: TransactionsCatalogContext,
  overridePayroll?: number | null,
  payrollDeltaEstimated?: number | null
): TransactionTeamCapSnapshot | null {
  const abbr = teamAbbr.toUpperCase();
  const teamSheet = catalog.teamsByAbbr.get(abbr);
  const payroll =
    overridePayroll !== undefined && overridePayroll !== null && Number.isFinite(overridePayroll)
      ? overridePayroll
      : teamSheet && Number.isFinite(teamSheet.activePayroll)
      ? teamSheet.activePayroll
      : null;
  if (payroll === null) return null;

  const th = catalog.thresholds;
  return {
    teamAbbr: abbr,
    teamName: teamSheet?.teamName || NBA_TEAMS_MAP[abbr]?.name || abbr,
    activePayroll: Math.round(payroll),
    cbaTier: classifyPayrollTierForTx(payroll, th),
    capSpace: Math.max(0, Math.round(th.salaryCap - payroll)),
    distanceToTax: Math.round(th.luxuryTax - payroll),
    distanceToFirstApron: Math.round(th.firstApron - payroll),
    distanceToSecondApron: Math.round(th.secondApron - payroll),
    capStatusSummaryEs: buildTeamCapStatusSummaryEs(payroll, th),
    payrollDeltaEstimated:
      payrollDeltaEstimated !== undefined && payrollDeltaEstimated !== null
        ? Math.round(payrollDeltaEstimated)
        : null,
  };
}

export function buildTransactionsCatalogContext(params: {
  contractsData?: LeagueContractsPayload | null;
  rawContractsTeamsByAbbr?: Record<
    string,
    Array<{
      nbaPlayerId?: string | number | null;
      name?: string;
      salary?: number;
      hasOfficialContract?: boolean;
      espnId?: string;
      position?: string;
      yearsRemaining?: number;
    }>
  > | null;
  biosMap?: Record<string, { id?: string; name?: string; position?: string; teamAbbr?: string }> | null;
}): TransactionsCatalogContext {
  const playersById = new Map<string, PlayerCatalogLookupEntry>();
  const playersByNormName = new Map<string, PlayerCatalogLookupEntry>();
  const teamsByAbbr = new Map<string, TeamCapSheet>();
  const thresholds = params.contractsData?.thresholds || DEFAULT_TRANSACTIONS_CBA_THRESHOLDS;

  const upsertCatalogEntry = (candidate: PlayerCatalogLookupEntry) => {
    const existingById = candidate.playerId ? playersById.get(candidate.playerId) : undefined;
    const existingByName = candidate.nameNorm ? playersByNormName.get(candidate.nameNorm) : undefined;
    const existing = existingById || existingByName;

    if (!existing) {
      if (candidate.playerId) playersById.set(candidate.playerId, candidate);
      if (candidate.nameNorm) playersByNormName.set(candidate.nameNorm, candidate);
      return;
    }

    // Always prefer an official contract salary over an estimated minimum / missing salary
    const shouldUpgradeSalary =
      candidate.salary2026_27 !== null &&
      candidate.salary2026_27 > 0 &&
      (!existing.salary2026_27 ||
        (candidate.isOfficialSalary && !existing.isOfficialSalary) ||
        (candidate.isOfficialSalary === existing.isOfficialSalary &&
          candidate.salary2026_27 > existing.salary2026_27));

    if (shouldUpgradeSalary) {
      existing.salary2026_27 = candidate.salary2026_27;
      existing.capPct = candidate.capPct ?? existing.capPct;
      existing.isOfficialSalary = Boolean(candidate.isOfficialSalary);
      if (candidate.contractYearsRemaining !== null && candidate.contractYearsRemaining !== undefined) {
        existing.contractYearsRemaining = candidate.contractYearsRemaining;
      }
      if (candidate.contractOptionType) {
        existing.contractOptionType = candidate.contractOptionType;
      }
    }
    if (!existing.playerId && candidate.playerId) {
      existing.playerId = candidate.playerId;
    }
    if (!existing.espnId && candidate.espnId) {
      existing.espnId = candidate.espnId;
    }
    if (!existing.position && candidate.position) {
      existing.position = candidate.position;
    }
    if (existing.playerId) playersById.set(existing.playerId, existing);
    if (existing.nameNorm) playersByNormName.set(existing.nameNorm, existing);
  };

  if (params.contractsData?.teams) {
    for (const team of params.contractsData.teams) {
      teamsByAbbr.set(team.teamAbbr.toUpperCase(), team);
      for (const p of team.players || []) {
        const isOfficial = p.dataQuality ? p.dataQuality === 'official_espn' : true;
        upsertCatalogEntry({
          playerId: p.playerId ? String(p.playerId) : null,
          espnId: p.espnId ? String(p.espnId) : null,
          name: p.name,
          nameNorm: normalizeTransactionTextKey(p.name),
          position: p.position || undefined,
          salary2026_27: Number.isFinite(p.salary) && p.salary > 0 ? Math.round(p.salary) : null,
          isOfficialSalary: isOfficial,
          capPct: Number.isFinite(p.capPct) ? p.capPct : null,
          currentTeamAbbr: team.teamAbbr.toUpperCase(),
          contractYearsRemaining: Number.isFinite(p.yearsRemaining) ? p.yearsRemaining : null,
          contractOptionType: p.optionType || null,
        });
      }
    }
  }

  // Secondary salary lookup from raw official contracts snapshot (covers recently traded/waived players)
  if (params.rawContractsTeamsByAbbr) {
    for (const [abbrKey, list] of Object.entries(params.rawContractsTeamsByAbbr)) {
      if (!Array.isArray(list)) continue;
      for (const rawP of list) {
        const name = String(rawP?.name || '').trim();
        const sal = Number(rawP?.salary);
        if (!name || !Number.isFinite(sal) || sal <= 0) continue;
        const rawPid =
          rawP?.nbaPlayerId !== undefined &&
          rawP?.nbaPlayerId !== null &&
          Number(rawP.nbaPlayerId) > 0
            ? String(Math.round(Number(rawP.nbaPlayerId)))
            : null;
        const rawIsOfficial = rawP?.hasOfficialContract !== false;
        upsertCatalogEntry({
          playerId: rawPid,
          espnId: rawP?.espnId ? String(rawP.espnId) : null,
          name,
          nameNorm: normalizeTransactionTextKey(name),
          position: rawP?.position || undefined,
          salary2026_27: Math.round(sal),
          isOfficialSalary: rawIsOfficial,
          capPct: Number(((sal / thresholds.salaryCap) * 100).toFixed(1)),
          currentTeamAbbr: abbrKey.toUpperCase(),
          contractYearsRemaining: Number.isFinite(rawP?.yearsRemaining)
            ? Number(rawP.yearsRemaining)
            : null,
        });
      }
    }
  }

  if (params.biosMap) {
    for (const [idKey, bio] of Object.entries(params.biosMap)) {
      const pid = String(bio?.id || idKey || '').trim();
      const name = String(bio?.name || '').trim();
      if (!name) continue;
      const nameNorm = normalizeTransactionTextKey(name);
      const existing = (pid ? playersById.get(pid) : null) || playersByNormName.get(nameNorm);
      if (existing) {
        if (!existing.playerId && pid) {
          existing.playerId = pid;
          playersById.set(pid, existing);
        }
        if (!existing.position && bio?.position) {
          existing.position = bio.position;
        }
      } else {
        const entry: PlayerCatalogLookupEntry = {
          playerId: pid || null,
          name,
          nameNorm,
          position: bio?.position || undefined,
          salary2026_27: null,
          currentTeamAbbr: bio?.teamAbbr ? bio.teamAbbr.toUpperCase() : null,
        };
        if (pid) playersById.set(pid, entry);
        if (nameNorm && !playersByNormName.has(nameNorm)) {
          playersByNormName.set(nameNorm, entry);
        }
      }
    }
  }

  return {
    playersById,
    playersByNormName,
    teamsByAbbr,
    thresholds,
  };
}

function resolvePlayerRef(
  name: string,
  catalog: TransactionsCatalogContext,
  explicitPlayerId?: number | string | null,
  explicitPos?: string | null
): TransactionPlayerRef {
  const cleanName = cleanPlayerDisplayName(name);
  const pidStr =
    explicitPlayerId !== undefined &&
    explicitPlayerId !== null &&
    Number(explicitPlayerId) > 0
      ? String(Math.round(Number(explicitPlayerId)))
      : null;
  const norm = normalizeTransactionTextKey(cleanName);
  const matched =
    (pidStr ? catalog.playersById.get(pidStr) : undefined) ||
    (norm ? catalog.playersByNormName.get(norm) : undefined);

  const officialSal = matched?.salary2026_27 ?? null;
  return {
    name: matched?.name || cleanName,
    playerId: pidStr || matched?.playerId || null,
    espnId: matched?.espnId || null,
    position: explicitPos || matched?.position || undefined,
    salary2026_27: officialSal,
    salarySource:
      officialSal && officialSal > 0
        ? matched?.isOfficialSalary === false
          ? 'cba_estimate'
          : 'official'
        : null,
    capPct: matched?.capPct ?? null,
    currentTeamAbbr: matched?.currentTeamAbbr ?? null,
    contractYearsRemaining: matched?.contractYearsRemaining ?? null,
    contractOptionType: matched?.contractOptionType ?? null,
  };
}

function applySalaryFallbackToPlayers(
  players: TransactionPlayerRef[],
  category: TransactionCategory,
  contractTerms: TransactionContractTerms | null,
  rawDescriptions: string[],
  th: CbaSeasonThresholds
): TransactionPlayerRef[] {
  const joinedRaw = rawDescriptions.join(' ').toLowerCase();
  return players.map((p) => {
    if (p.salary2026_27 && p.salary2026_27 > 0) {
      return {
        ...p,
        salarySource: p.salarySource || 'official',
      };
    }
    if (contractTerms?.avgAnnualUsd && contractTerms.avgAnnualUsd > 0) {
      return {
        ...p,
        salary2026_27: contractTerms.avgAnnualUsd,
        salarySource: 'contract_terms',
        capPct: Number(((contractTerms.avgAnnualUsd / th.salaryCap) * 100).toFixed(1)),
      };
    }
    if (category === 'two_way' || /\btwo-way\b|\b2-way\b/.test(joinedRaw)) {
      return {
        ...p,
        salary2026_27: th.twoWaySalary,
        salarySource: 'cba_estimate',
        capPct: Number(((th.twoWaySalary / th.salaryCap) * 100).toFixed(1)),
      };
    }
    if (/\b10-day\b/.test(joinedRaw)) {
      const tenDayEst = Math.round((th.veteranMinimum * 10) / 170);
      return {
        ...p,
        salary2026_27: tenDayEst,
        salarySource: 'cba_estimate',
        capPct: Number(((tenDayEst / th.salaryCap) * 100).toFixed(1)),
      };
    }
    if (/\bexhibit 10\b|\brookie\b/.test(joinedRaw)) {
      return {
        ...p,
        salary2026_27: th.rookieMinimum,
        salarySource: 'cba_estimate',
        capPct: Number(((th.rookieMinimum / th.salaryCap) * 100).toFixed(1)),
      };
    }
    // Standard NBA minimum fallback so no player shows a mysterious blank salary
    return {
      ...p,
      salary2026_27: th.veteranMinimum,
      salarySource: 'cba_estimate',
      capPct: Number(((th.veteranMinimum / th.salaryCap) * 100).toFixed(1)),
    };
  });
}

function cleanPlayerDisplayName(raw: string): string {
  return String(raw || '')
    .replace(/^(?:PG|SG|SF|PF|C|G|F|G-F|F-G|F-C|C-F|Gs|Fs|Cs|guard|forward|center|forward-center|guard-forward|center-forward)\s+/i, '')
    .replace(/['’]s$/i, '')
    .replace(/\s+/g, ' ')
    .replace(/[.,;]+$/, '')
    .trim();
}

export function splitEspnTransactionDescription(rawDescription: string): string[] {
  const cleaned = String(rawDescription || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  // Protect common basketball name/title/position abbreviations before sentence split
  const protectedText = cleaned
    .replace(/\b(Jr|Sr|St|Dr|Mr|Ms|No)\./g, '$1__DOT__')
    .replace(/\b(Gs|Fs|Cs|PG|SG|SF|PF|G|F|C)\.\s+(?=[A-Z])/g, '$1 ')
    .replace(/\b([A-Z])\.([A-Z])\./g, '$1__DOT__$2__DOT__')
    .replace(/\b(L\.A|N\.Y|O\.K\.C)\./g, (m) => m.replace(/\./g, '__DOT__'));

  const parts = protectedText
    .split(/\.\s+(?=[A-Z])/)
    .map((s) => s.replace(/__DOT__/g, '.').trim())
    .filter((s) => s.length >= 6)
    .map((s) => (s.endsWith('.') ? s : `${s}.`));

  return parts.length > 0 ? parts : [cleaned];
}

export function isNonPlayerStaffTransaction(description: string): boolean {
  const low = String(description || '').toLowerCase();
  if (!low) return false;
  const hasStaffRole =
    /\b(head coach|assistant coach|associate head coach|coaching staff|general manager|president of basketball operations|vice president|director of scouting|team president|chief executive|basketball operations|front office)\b/i.test(
      low
    );
  if (!hasStaffRole) return false;
  // Make sure it's not mentioning a player alongside a coach quote
  return /\b(fired|hired|named|promoted|dismissed|relieved|stepped down|parted ways|resigned|agreed to|signed .* (?:coach|general manager|president)|extended .* (?:coach|general manager|president))\b/i.test(
    low
  );
}

export function getCategoryLabelEs(category: TransactionCategory): string {
  switch (category) {
    case 'trade':
      return 'Traspaso';
    case 'extension':
      return 'Renovación / Extensión';
    case 'signing':
      return 'Fichaje';
    case 'two_way':
      return 'Contrato Two-Way';
    case 'waiver':
      return 'Corte / Buyout';
    case 'option':
      return 'Opción contractual';
    case 'conversion':
      return 'Conversión de contrato';
  }
}

export function classifyTransactionCategory(
  description: string,
  nbaType?: string | null
): TransactionCategory {
  const low = String(description || '').toLowerCase();
  const typeLow = String(nbaType || '').toLowerCase();

  if (
    typeLow === 'trade' ||
    /\b(?:acquired|traded|received)\b/.test(low) &&
      (/\bin exchange for\b|\bfrom\b|\bto\b/.test(low) && !/\boff waivers\b/.test(low))
  ) {
    return 'trade';
  }

  if (
    /\b(?:extension|re-signed|re-sign|extended|supermax|designated rookie)\b/.test(low)
  ) {
    return 'extension';
  }

  if (
    /\b(?:exercised|declined|picked up|opted in|opted out|qualifying offer)\b/.test(low) ||
    /\b(?:team option|player option|third-year|fourth-year)\b/.test(low)
  ) {
    return 'option';
  }

  if (
    typeLow === 'contractconverted' ||
    /\bconverted\b/.test(low)
  ) {
    if (/\btwo-way\b|\b2-way\b/.test(low)) return 'two_way';
    return 'conversion';
  }

  if (/\btwo-way\b|\b2-way\b/.test(low)) {
    return 'two_way';
  }

  if (
    typeLow === 'waive' ||
    typeLow === 'awardonwaivers' ||
    /\b(?:waived|waive|buyout|bought out|released|claimed .* off waivers|stretched)\b/.test(low)
  ) {
    return 'waiver';
  }

  return 'signing';
}

export function extractContractTerms(
  description: string,
  category: TransactionCategory
): TransactionContractTerms | null {
  const text = String(description || '');
  const low = text.toLowerCase();

  let years: number | null = null;
  const numYearMatch = low.match(/\b(\d+)-year\b|\b(\d+)\s+years?\b/);
  if (numYearMatch) {
    const parsed = Number(numYearMatch[1] || numYearMatch[2]);
    if (parsed >= 1 && parsed <= 6) years = parsed;
  } else if (/\bone-year\b/.test(low)) years = 1;
  else if (/\btwo-year\b/.test(low)) years = 2;
  else if (/\bthree-year\b/.test(low)) years = 3;
  else if (/\bfour-year\b/.test(low)) years = 4;
  else if (/\bfive-year\b/.test(low)) years = 5;

  let totalValueUsd: number | null = null;
  const millionMatch = text.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:M|million)\b/i);
  if (millionMatch) {
    totalValueUsd = Math.round(Number(millionMatch[1]) * 1_000_000);
  } else {
    const thousandMatch = text.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:K|thousand)\b/i);
    if (thousandMatch) {
      totalValueUsd = Math.round(Number(thousandMatch[1]) * 1_000);
    }
  }

  const avgAnnualUsd =
    totalValueUsd && years && years > 0 ? Math.round(totalValueUsd / years) : null;

  let optionType: TransactionOptionType | null = null;
  if (/\btwo-way\b|\b2-way\b/.test(low) || category === 'two_way') {
    optionType = 'TWO_WAY';
  } else if (/\bplayer option\b/.test(low)) {
    optionType = 'PO';
  } else if (/\bteam option\b/.test(low)) {
    optionType = 'TO';
  } else if (/\bnon-guaranteed\b|\bpartially guaranteed\b|\bexhibit 10\b/.test(low)) {
    optionType = 'NGTD';
  }

  let contractSubtypeEs: string | null = null;
  if (/\brookie[- ]scale\b/.test(low)) contractSubtypeEs = 'Extensión rookie';
  else if (/\bveteran(?: contract)? extension\b/.test(low)) contractSubtypeEs = 'Extensión veterana';
  else if (/\bsupermax\b/.test(low)) contractSubtypeEs = 'Extensión Supermax';
  else if (/\bmultiyear(?: contract)? extension\b/.test(low)) contractSubtypeEs = 'Extensión plurianual';
  else if (category === 'extension' && /\bre-sign/.test(low)) contractSubtypeEs = 'Renovación';
  else if (category === 'extension') contractSubtypeEs = 'Extensión contractual';
  else if (/\b10-day\b/.test(low)) contractSubtypeEs = 'Contrato de 10 días';
  else if (/\brest-of-season\b/.test(low)) contractSubtypeEs = 'Resto de temporada';
  else if (/\bexhibit 10\b/.test(low)) contractSubtypeEs = 'Contrato Exhibit 10';
  else if (/\btwo-way\b|\b2-way\b/.test(low)) {
    contractSubtypeEs = /\bconverted\b/.test(low)
      ? 'Conversión a Two-Way'
      : 'Contrato Two-Way';
  } else if (category === 'conversion') contractSubtypeEs = 'Conversión a estándar';
  else if (/\bbuyout\b|\bbought out\b/.test(low)) contractSubtypeEs = 'Buyout / Rescisión';
  else if (/\bclaimed .* off waivers\b/.test(low)) contractSubtypeEs = 'Reclamado de waivers';
  else if (category === 'waiver') contractSubtypeEs = 'Corte (Waivers)';
  else if (/\bexercised\b.*\bteam option\b/.test(low)) contractSubtypeEs = 'Opción de equipo ejercida';
  else if (/\bdeclined\b.*\bteam option\b/.test(low)) contractSubtypeEs = 'Opción de equipo declinada';
  else if (/\bplayer option\b/.test(low)) contractSubtypeEs = 'Opción de jugador';
  else if (/\bqualifying offer\b/.test(low)) contractSubtypeEs = 'Oferta cualificada (QO)';
  else if (/\bmultiyear\b/.test(low)) contractSubtypeEs = 'Contrato plurianual';
  else if (category === 'signing') contractSubtypeEs = 'Agencia libre';

  if (!years && !totalValueUsd && !optionType && !contractSubtypeEs) {
    return null;
  }

  return {
    years,
    totalValueUsd,
    avgAnnualUsd,
    optionType,
    contractSubtypeEs,
  };
}

function parseSinglePickOrNonPlayerAsset(
  rawChunk: string,
  fromTeamAbbr: string | null,
  toTeamAbbr: string | null
): TransactionTradeAsset | null {
  const clean = rawChunk.trim().replace(/^and\s+/i, '').replace(/[.,;]+$/, '').trim();
  const low = clean.toLowerCase();
  if (!clean) return null;

  if (/\bcash\b/.test(low)) {
    const amtMatch = clean.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:M|million|K)?/i);
    let amountUsd: number | null = null;
    if (amtMatch) {
      const val = Number(amtMatch[1]);
      amountUsd = /m/i.test(amtMatch[0]) ? Math.round(val * 1_000_000) : Math.round(val * 1_000);
    }
    return {
      kind: 'cash',
      label: amountUsd ? `Efectivo ($${(amountUsd / 1_000_000).toFixed(1)}M)` : 'Compensación económica (Cash)',
      fromTeamAbbr,
      toTeamAbbr,
      amountUsd,
    };
  }

  if (/\btrade exception\b|\btpe\b/.test(low)) {
    return {
      kind: 'tpe',
      label: 'Trade Exception (TPE)',
      fromTeamAbbr,
      toTeamAbbr,
    };
  }

  if (/\bdraft rights\b/.test(low)) {
    const rightsMatch = clean.match(/draft rights to\s+(.+)$/i);
    const playerName = rightsMatch ? cleanPlayerDisplayName(rightsMatch[1]) : clean;
    return {
      kind: 'draft_rights',
      label: `Derechos de Draft de ${playerName}`,
      fromTeamAbbr,
      toTeamAbbr,
    };
  }

  if (/\bpick\b|\bround\b|\bdraft consideration\b|\bswap\b/.test(low)) {
    const yearMatch = clean.match(/\b(202[6-9]|203[0-5])\b/);
    const pickYear = yearMatch ? Number(yearMatch[1]) : null;
    const isFirst = /\b(?:1st|first)[- ]round\b|\b1st\b/i.test(low);
    const isSecond = /\b(?:2nd|second)[- ]round\b|\b2nd\b/i.test(low);
    const pickRound: 1 | 2 | null = isFirst ? 1 : isSecond ? 2 : null;
    const isSwap = /\bswap\b/.test(low);

    let protectionEs: string | null = null;
    const protMatch = clean.match(/\b(top[- ]?\d+\s+protected|lottery[- ]protected|unprotected)\b/i);
    if (protMatch) {
      const pLow = protMatch[1].toLowerCase();
      if (pLow.includes('unprotected')) protectionEs = 'Sin protección';
      else if (pLow.includes('lottery')) protectionEs = 'Protegida de Lotería';
      else {
        const num = pLow.match(/\d+/)?.[0];
        protectionEs = num ? `Protegida Top-${num}` : 'Protegida';
      }
    }

    let label = 'Consideración de Draft';
    if (pickRound === 1) {
      label = `${isSwap ? 'Swap de ' : ''}1ª Ronda${pickYear ? ` ${pickYear}` : ' futura'}`;
    } else if (pickRound === 2) {
      label = `${isSwap ? 'Swap de ' : ''}2ª Ronda${pickYear ? ` ${pickYear}` : ' futura'}`;
    } else if (isSwap) {
      label = `Swap de Draft${pickYear ? ` ${pickYear}` : ' futuro'}`;
    } else if (pickYear) {
      label = `Ronda de Draft ${pickYear}`;
    }

    if (protectionEs) {
      label = `${label} (${protectionEs})`;
    }

    return {
      kind: 'pick',
      label,
      fromTeamAbbr,
      toTeamAbbr,
      pickYear,
      pickRound,
      protectionEs,
      isSwap,
    };
  }

  return null;
}

function splitAssetListText(listText: string): string[] {
  return String(listText || '')
    .replace(/\s+and\s+/gi, ', ')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 1);
}

function extractPlayersFromSentence(
  description: string,
  catalog: TransactionsCatalogContext,
  explicitPlayerId?: number | string | null
): TransactionPlayerRef[] {
  const found: TransactionPlayerRef[] = [];
  const seen = new Set<string>();

  const pushName = (rawName: string, pos?: string | null, pid?: number | string | null) => {
    const clean = cleanPlayerDisplayName(rawName);
    if (!clean || clean.length < 3) return;
    if (/^(?:a |the |draft|cash|future|first|second|multiyear|two-way|10-day|rest-of|contract|option|third-year|fourth-year|waivers)/i.test(clean)) {
      return;
    }
    const key = normalizeTransactionTextKey(clean);
    if (!key || seen.has(key)) return;
    seen.add(key);
    found.push(resolvePlayerRef(clean, catalog, pid, pos));
  };

  // Pattern 1: NBA.com phrasing ("signed forward Drew Peterson to...", "waived guard Reece Beekman.", "received guard Terance Mann from...")
  const nbaRoleMatch = description.match(
    /\b(?:signed|re-signed|waived|received|claimed|converted|extended)\s+(guard-forward|forward-center|center-forward|guard|forward|center)\s+([A-Z][A-Za-zÀ-ÿ'’.-]+(?:\s+[A-Z][A-Za-zÀ-ÿ'’.-]+){1,3})(?='s|\s+(?:to|from|off|in|and|for)\b|\.)/i
  );
  if (nbaRoleMatch) {
    const roleMap: Record<string, string> = {
      guard: 'G',
      forward: 'F',
      center: 'C',
      'guard-forward': 'G-F',
      'forward-center': 'F-C',
      'center-forward': 'C-F',
    };
    pushName(nbaRoleMatch[2], roleMap[nbaRoleMatch[1].toLowerCase()] || null, explicitPlayerId);
  }

  // Pattern 2: ESPN plural position prefixes ("Fs Kon Knueppel and Liam McNeeley", "Gs Buddy Hield, Ryan Nembhard")
  const pluralRx = /\b(PGs|SGs|SFs|PFs|Gs|Fs|Cs)\s+([A-Z][A-Za-zÀ-ÿ'’.-]+(?:\s+[A-Z][A-Za-zÀ-ÿ'’.-]+){1,3}(?:(?:,\s*|\s+and\s+)[A-Z][A-Za-zÀ-ÿ'’.-]+(?:\s+[A-Z][A-Za-zÀ-ÿ'’.-]+){1,3})+)/g;
  let pluralMatch: RegExpExecArray | null;
  while ((pluralMatch = pluralRx.exec(description)) !== null) {
    const pos = pluralMatch[1].replace(/s$/i, '').toUpperCase();
    const names = splitAssetListText(pluralMatch[2]);
    for (const nm of names) {
      pushName(nm, pos, null);
    }
  }

  // Pattern 3: ESPN singular position prefixes ("G Terance Mann", "F Michael Porter Jr.", "C Jalen Duren", "SG Josh Green")
  const singleRx = /\b(PG|SG|SF|PF|G-F|F-G|F-C|C-F|G|F|C)\s+([A-Z][A-Za-zÀ-ÿ'’.-]+(?:\s+(?:Jr\.?|Sr\.?|II|III|IV|V|[A-Z][A-Za-zÀ-ÿ'’.-]+)){1,3})(?='s|\b)/g;
  let singleMatch: RegExpExecArray | null;
  while ((singleMatch = singleRx.exec(description)) !== null) {
    pushName(singleMatch[2], singleMatch[1].toUpperCase(), found.length === 0 ? explicitPlayerId : null);
  }

  // Fallback if NBA.com gave explicit PLAYER_ID & PLAYER_SLUG
  if (found.length === 0 && explicitPlayerId && Number(explicitPlayerId) > 0) {
    const byId = catalog.playersById.get(String(Math.round(Number(explicitPlayerId))));
    if (byId) {
      pushName(byId.name, byId.position, explicitPlayerId);
    }
  }

  return found;
}

function formatMoneyEsShort(usd: number | null | undefined): string {
  if (!usd || !Number.isFinite(usd)) return '';
  const abs = Math.abs(usd);
  const sign = usd < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}K`;
  return `${sign}$${Math.round(abs)}`;
}

function buildDeterministicHeadlineAndSummary(item: {
  category: TransactionCategory;
  primaryTeamAbbr: string;
  teamsInvolved: string[];
  players: TransactionPlayerRef[];
  contractTerms: TransactionContractTerms | null;
  tradeBreakdown: TransactionTradeBreakdown | null;
  rawDescriptions: string[];
}): { headlineEs: string; summaryEs: string } {
  const primaryTeamName =
    NBA_TEAMS_MAP[item.primaryTeamAbbr]?.name || item.primaryTeamAbbr;
  const playerNames = item.players.map((p) => p.name);
  const leadPlayer = playerNames[0] || 'jugador NBA';

  if (item.category === 'trade' && item.tradeBreakdown) {
    const tb = item.tradeBreakdown;
    const abbrList = tb.sides.map((s) => s.teamAbbr).join(' ↔ ');
    const topPlayers = item.players
      .slice()
      .sort((a, b) => (b.salary2026_27 || 0) - (a.salary2026_27 || 0))
      .slice(0, 3)
      .map((p) => p.name);

    const headlineEs =
      topPlayers.length >= 2
        ? `Traspaso ${abbrList}: ${topPlayers.slice(0, 2).join(' y ')}${topPlayers.length > 2 ? ` (+${Math.max(1, tb.totalPlayersMoved - 2)})` : ''}`
        : `Traspaso entre ${abbrList} (${tb.totalPlayersMoved} jugador${tb.totalPlayersMoved === 1 ? '' : 'es'})`;

    const sideSummaries = tb.sides.map((s) => {
      const assetsText = s.received
        .slice(0, 3)
        .map((a) => a.label)
        .join(', ');
      const extraCount = s.received.length > 3 ? ` (+${s.received.length - 3})` : '';
      return `${s.teamAbbr} recibe a ${assetsText || 'activos de mercado'}${extraCount}`;
    });

    const salaryNote =
      tb.totalSalaryMoved > 0
        ? ` Volumen salarial combinado: ${formatMoneyEsShort(tb.totalSalaryMoved)} en 2026-27.`
        : '';

    return {
      headlineEs,
      summaryEs: `Operación a ${tb.teamCount} bandas: ${sideSummaries.join('; ')}.${salaryNote}`,
    };
  }

  if (item.category === 'extension') {
    const subtype = item.contractTerms?.contractSubtypeEs || 'extensión contractual';
    const termsParts: string[] = [];
    if (item.contractTerms?.years) termsParts.push(`${item.contractTerms.years} años`);
    if (item.contractTerms?.totalValueUsd) {
      termsParts.push(formatMoneyEsShort(item.contractTerms.totalValueUsd));
    }
    const termsSuffix = termsParts.length > 0 ? ` (${termsParts.join(' · ')})` : '';
    const salaryCtx =
      item.players[0]?.salary2026_27
        ? ` Su salario actual en 2026-27 figura en ${formatMoneyEsShort(item.players[0].salary2026_27)}.`
        : '';
    return {
      headlineEs: `${primaryTeamName} renueva a ${leadPlayer}${termsSuffix}`,
      summaryEs: `${primaryTeamName} asegura la continuidad de ${playerNames.join(' y ')} mediante ${subtype.toLowerCase()}${termsSuffix}.${salaryCtx}`,
    };
  }

  if (item.category === 'two_way') {
    const isConv = item.contractTerms?.contractSubtypeEs === 'Conversión a Two-Way';
    return {
      headlineEs: `${primaryTeamName} ${isConv ? 'convierte a Two-Way a' : 'firma contrato Two-Way con'} ${leadPlayer}`,
      summaryEs: `${primaryTeamName} ${isConv ? 'convierte el contrato de' : 'incorpora a'} ${playerNames.join(' y ')} bajo un acuerdo Two-Way para alternar NBA y G League.`,
    };
  }

  if (item.category === 'conversion') {
    return {
      headlineEs: `${primaryTeamName} convierte a contrato estándar a ${leadPlayer}`,
      summaryEs: `${primaryTeamName} promueve a ${playerNames.join(' y ')} a una plaza estándar del roster principal para el curso 2026-27.`,
    };
  }

  if (item.category === 'waiver') {
    const lowRaw = (item.rawDescriptions[0] || '').toLowerCase();
    const isClaimed = /\bclaimed\b/.test(lowRaw);
    const isBuyout = /\bbuyout\b|\bbought out\b/.test(lowRaw);
    if (isClaimed) {
      return {
        headlineEs: `${primaryTeamName} reclama de waivers a ${leadPlayer}`,
        summaryEs: `${primaryTeamName} adquiere los derechos contractuales de ${playerNames.join(' y ')} directamente desde la lista de waivers.`,
      };
    }
    if (isBuyout) {
      return {
        headlineEs: `${primaryTeamName} acuerda el buyout de ${leadPlayer}`,
        summaryEs: `${primaryTeamName} rescinde el vínculo con ${playerNames.join(' y ')} mediante acuerdo de buyout para liberar hueco en la plantilla.`,
      };
    }
    return {
      headlineEs: `${primaryTeamName} corta a ${playerNames.join(' y ')}`,
      summaryEs: `${primaryTeamName} libera a ${playerNames.join(' y ')} (waivers), abriendo margen de plantilla en el roster de 2026-27.`,
    };
  }

  if (item.category === 'option') {
    const lowRaw = (item.rawDescriptions[0] || '').toLowerCase();
    const declined = /\bdeclined\b|\bopted out\b/.test(lowRaw);
    const verb = declined ? 'declina la opción sobre' : 'ejerce la opción sobre';
    return {
      headlineEs: `${primaryTeamName} ${verb} ${playerNames.join(' y ')}`,
      summaryEs: `${primaryTeamName} ${verb} ${playerNames.join(' y ')} (${item.contractTerms?.contractSubtypeEs || 'cláusula contractual'}) de cara a su planificación salarial.`,
    };
  }

  // Signing
  const subtype = item.contractTerms?.contractSubtypeEs || 'agencia libre';
  const termsParts: string[] = [];
  if (item.contractTerms?.years) termsParts.push(`${item.contractTerms.years}a`);
  if (item.contractTerms?.totalValueUsd) {
    termsParts.push(formatMoneyEsShort(item.contractTerms.totalValueUsd));
  }
  const termsSuffix = termsParts.length > 0 ? ` (${termsParts.join(' · ')})` : '';
  return {
    headlineEs: `${primaryTeamName} ficha a ${playerNames.join(' y ')}${termsSuffix}`,
    summaryEs: `${primaryTeamName} incorpora a ${playerNames.join(' y ')} (${subtype.toLowerCase()}) para reforzar su rotación en la temporada 2026-27.`,
  };
}

function finalizeTradeBreakdown(
  tradeGroupId: string,
  sidesMap: Map<string, { received: TransactionTradeAsset[]; sent: TransactionTradeAsset[] }>,
  catalog: TransactionsCatalogContext
): TransactionTradeBreakdown {
  const abbrs = Array.from(sidesMap.keys()).sort();
  let totalPlayersMoved = 0;
  let totalPicksAssets = 0;
  let totalSalaryMoved = 0;
  let hasCash = false;
  let hasTpe = false;

  const sides: TransactionTradeSide[] = abbrs.map((teamAbbr) => {
    const bucket = sidesMap.get(teamAbbr)!;
    const teamMeta = NBA_TEAMS_MAP[teamAbbr];
    const teamSheet = catalog.teamsByAbbr.get(teamAbbr) || null;

    let incomingSalary = 0;
    let outgoingSalary = 0;

    for (const asset of bucket.received) {
      if (asset.kind === 'player') {
        totalPlayersMoved += 1;
        const sal = asset.player?.salary2026_27 || 0;
        incomingSalary += sal;
        totalSalaryMoved += sal;
      } else if (asset.kind === 'pick' || asset.kind === 'draft_rights') {
        totalPicksAssets += 1;
      } else if (asset.kind === 'cash') {
        hasCash = true;
      } else if (asset.kind === 'tpe') {
        hasTpe = true;
      }
    }

    for (const asset of bucket.sent) {
      if (asset.kind === 'player') {
        outgoingSalary += asset.player?.salary2026_27 || 0;
      }
    }

    const netSalaryDelta = incomingSalary - outgoingSalary;

    // Reconcile Pre -> Post payroll cleanly across all 3 snapshot states:
    // (1) snapshot pre-trade, (2) snapshot fully post-trade, (3) half-updated snapshot where both incoming est. min & outgoing official sit on teamSheet
    let prePayrollEstimated: number | null = null;
    let postPayrollEstimated: number | null = null;
    if (teamSheet && Number.isFinite(teamSheet.activePayroll)) {
      const sheetSalaryById = new Map<string, number>();
      const sheetSalaryByNorm = new Map<string, number>();
      for (const sp of teamSheet.players || []) {
        const spSal = Number.isFinite(sp.salary) ? sp.salary : 0;
        if (sp.playerId) sheetSalaryById.set(String(sp.playerId), spSal);
        const spNorm = normalizeTransactionTextKey(sp.name);
        if (spNorm) sheetSalaryByNorm.set(spNorm, spSal);
      }

      const findOnSheet = (p?: TransactionPlayerRef | null): number | null => {
        if (!p) return null;
        if (p.playerId && sheetSalaryById.has(String(p.playerId))) {
          return sheetSalaryById.get(String(p.playerId))!;
        }
        const norm = normalizeTransactionTextKey(p.name);
        if (norm && sheetSalaryByNorm.has(norm)) {
          return sheetSalaryByNorm.get(norm)!;
        }
        return null;
      };

      let preCalc = teamSheet.activePayroll;
      for (const asset of bucket.received) {
        if (asset.kind !== 'player' || !asset.player) continue;
        const onSheetSal = findOnSheet(asset.player);
        if (onSheetSal !== null) {
          preCalc -= onSheetSal;
        }
      }
      for (const asset of bucket.sent) {
        if (asset.kind !== 'player' || !asset.player) continue;
        const onSheetSal = findOnSheet(asset.player);
        if (onSheetSal === null) {
          preCalc += asset.player.salary2026_27 || 0;
        }
      }

      prePayrollEstimated = Math.max(0, Math.round(preCalc));
      postPayrollEstimated = Math.max(0, Math.round(prePayrollEstimated + netSalaryDelta));
    }

    const preCbaTier =
      prePayrollEstimated !== null
        ? classifyPayrollTierForTx(prePayrollEstimated, catalog.thresholds)
        : null;
    const postCbaTier =
      postPayrollEstimated !== null
        ? classifyPayrollTierForTx(postPayrollEstimated, catalog.thresholds)
        : null;
    const tierChanged = Boolean(preCbaTier && postCbaTier && preCbaTier !== postCbaTier);

    const tpeDiff = outgoingSalary - incomingSalary;
    const tpeCreatedEstimated =
      tpeDiff >= 1_000_000 &&
      (prePayrollEstimated === null || prePayrollEstimated >= catalog.thresholds.salaryCap)
        ? tpeDiff
        : null;
    if (tpeCreatedEstimated) hasTpe = true;

    const th = catalog.thresholds;
    const postCapSpace =
      postPayrollEstimated !== null ? Math.max(0, Math.round(th.salaryCap - postPayrollEstimated)) : null;
    const postDistanceToTax =
      postPayrollEstimated !== null ? Math.round(th.luxuryTax - postPayrollEstimated) : null;
    const postDistanceToFirstApron =
      postPayrollEstimated !== null ? Math.round(th.firstApron - postPayrollEstimated) : null;
    const postDistanceToSecondApron =
      postPayrollEstimated !== null ? Math.round(th.secondApron - postPayrollEstimated) : null;
    const postCapStatusSummaryEs =
      postPayrollEstimated !== null ? buildTeamCapStatusSummaryEs(postPayrollEstimated, th) : null;

    return {
      teamAbbr,
      teamName: teamMeta?.name || teamAbbr,
      conference: getTeamConferenceEn(teamAbbr),
      received: bucket.received,
      sent: bucket.sent,
      incomingSalary2026_27: incomingSalary,
      outgoingSalary2026_27: outgoingSalary,
      netSalaryDelta,
      prePayrollEstimated,
      postPayrollEstimated,
      preCbaTier,
      postCbaTier,
      tierChanged,
      tpeCreatedEstimated,
      postCapSpace,
      postDistanceToTax,
      postDistanceToFirstApron,
      postDistanceToSecondApron,
      postCapStatusSummaryEs,
    };
  });

  return {
    tradeGroupId,
    teamCount: sides.length,
    sides,
    totalPlayersMoved,
    totalPicksAssets,
    totalSalaryMoved,
    hasCash,
    hasTpe,
  };
}

export function recomputeTradeBreakdownTotals(
  breakdown: TransactionTradeBreakdown
): TransactionTradeBreakdown {
  let totalPlayersMoved = 0;
  let totalPicksAssets = 0;
  let totalSalaryMoved = 0;
  let hasCash = false;
  let hasTpe = false;

  for (const side of breakdown.sides) {
    if (side.tpeCreatedEstimated) hasTpe = true;
    for (const asset of side.received) {
      if (asset.kind === 'player') {
        totalPlayersMoved += 1;
        totalSalaryMoved += asset.player?.salary2026_27 || 0;
      } else if (asset.kind === 'pick' || asset.kind === 'draft_rights') {
        totalPicksAssets += 1;
      } else if (asset.kind === 'cash') {
        hasCash = true;
      } else if (asset.kind === 'tpe') {
        hasTpe = true;
      }
    }
  }

  return {
    ...breakdown,
    teamCount: breakdown.sides.length,
    totalPlayersMoved,
    totalPicksAssets,
    totalSalaryMoved,
    hasCash,
    hasTpe,
  };
}

function parseEspnTradeSentenceAssets(
  sentence: string,
  primaryTeamAbbr: string,
  catalog: TransactionsCatalogContext
): {
  counterpartyAbbr: string | null;
  receivedAssets: TransactionTradeAsset[];
  sentAssets: TransactionTradeAsset[];
} | null {
  // ESPN pattern: "Acquired <receivedList> from <TeamB> [in exchange] for <sentList>."
  const acqMatch = sentence.match(
    /^Acquired\s+(.+?)\s+from\s+(?:the\s+)?(.+?)(?:\s+(?:in exchange for|for)\s+(.+))?\.?$/i
  );
  if (!acqMatch) return null;

  const receivedRaw = acqMatch[1];
  const fromTeamRaw = acqMatch[2];
  const sentRaw = acqMatch[3] || '';
  const counterpartyAbbr = resolveTeamAbbr({ text: fromTeamRaw });
  if (!counterpartyAbbr || counterpartyAbbr === primaryTeamAbbr) return null;

  const parseAssetChunkList = (
    rawList: string,
    fromAbbr: string,
    toAbbr: string
  ): TransactionTradeAsset[] => {
    const assets: TransactionTradeAsset[] = [];
    // Extract players first from this slice
    const playersInSlice = extractPlayersFromSentence(rawList, catalog);
    const usedPlayerNorms = new Set<string>();
    for (const p of playersInSlice) {
      usedPlayerNorms.add(normalizeTransactionTextKey(p.name));
      assets.push({
        kind: 'player',
        label: p.name,
        player: p,
        fromTeamAbbr: fromAbbr,
        toTeamAbbr: toAbbr,
      });
    }

    // Parse remaining pick/cash/tpe/draft-rights chunks
    const chunks = splitAssetListText(rawList);
    for (const ch of chunks) {
      const nonPlayer = parseSinglePickOrNonPlayerAsset(ch, fromAbbr, toAbbr);
      if (nonPlayer) {
        assets.push(nonPlayer);
      }
    }
    return assets;
  };

  return {
    counterpartyAbbr,
    receivedAssets: parseAssetChunkList(receivedRaw, counterpartyAbbr, primaryTeamAbbr),
    sentAssets: sentRaw ? parseAssetChunkList(sentRaw, primaryTeamAbbr, counterpartyAbbr) : [],
  };
}

function dateDiffDays(isoA: string, isoB: string): number {
  const a = Date.parse(`${isoA.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${isoB.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.abs(Math.round((a - b) / 86_400_000));
}

function computeImportanceScore(item: {
  category: TransactionCategory;
  players: TransactionPlayerRef[];
  tradeBreakdown: TransactionTradeBreakdown | null;
  contractTerms: TransactionContractTerms | null;
}): number {
  const maxPlayerSal = item.players.reduce(
    (mx, p) => Math.max(mx, p.salary2026_27 || 0),
    0
  );
  const salaryBoost = Math.min(45, Math.round(maxPlayerSal / 1_000_000));

  if (item.category === 'trade') {
    const teamsBonus = (item.tradeBreakdown?.teamCount || 2) * 8;
    const playersBonus = (item.tradeBreakdown?.totalPlayersMoved || 1) * 5;
    return 65 + teamsBonus + playersBonus + salaryBoost;
  }
  if (item.category === 'extension') {
    const valBoost = item.contractTerms?.totalValueUsd
      ? Math.min(30, Math.round(item.contractTerms.totalValueUsd / 5_000_000))
      : 10;
    return 55 + valBoost + salaryBoost;
  }
  if (item.category === 'signing') return 35 + salaryBoost;
  if (item.category === 'option') return 30 + Math.round(salaryBoost * 0.6);
  if (item.category === 'conversion') return 28 + Math.round(salaryBoost * 0.5);
  if (item.category === 'waiver') return 22 + Math.round(salaryBoost * 0.5);
  return 18 + Math.round(salaryBoost * 0.3);
}

interface IndexedFuturePickTrail {
  ownerTeamAbbr: string;
  year: number;
  round: 1 | 2;
  shortTradeLabel: string;
  isSwap: boolean;
  protectionEs: string | null;
  tradeDateIso: string;
  teamsInTrail: string[];
}

function parseFuturePicksTradeIndex(
  teams?: TeamFutureDraftInventory[] | null
): IndexedFuturePickTrail[] {
  if (!Array.isArray(teams) || teams.length === 0) return [];
  const indexed: IndexedFuturePickTrail[] = [];
  const bracketRx = /\[([^\]]+)\]/g;
  const entryRx = /([A-Z]{2,3}(?:-[A-Z]{2,3})+),\s*(\d{1,2})\/(\d{1,2})\/(202[5-9])/g;

  for (const team of teams) {
    const ownerAbbr = String(team.teamAbbr || '').toUpperCase();
    for (const pick of team.picks || []) {
      if (pick.category === 'outgoing') continue;
      const detailText = `${pick.detailsEn || ''} ${pick.tradeTrailEs || ''}`;
      let bMatch: RegExpExecArray | null;
      bracketRx.lastIndex = 0;
      while ((bMatch = bracketRx.exec(detailText)) !== null) {
        const inside = bMatch[1];
        let eMatch: RegExpExecArray | null;
        entryRx.lastIndex = 0;
        while ((eMatch = entryRx.exec(inside)) !== null) {
          const teamsInTrail = eMatch[1]
            .split('-')
            .map((t) => resolveTeamAbbr({ abbr: t }) || t.toUpperCase())
            .filter(Boolean);
          const month = String(Number(eMatch[2])).padStart(2, '0');
          const day = String(Number(eMatch[3])).padStart(2, '0');
          const yr = eMatch[4];
          const tradeDateIso = `${yr}-${month}-${day}`;
          const isSwap =
            pick.category === 'swap_favorable' ||
            pick.category === 'swap_encumbered' ||
            /swap/i.test(pick.shortTradeLabel || '') ||
            /swap/i.test(pick.detailsEn || '');
          let protectionEs: string | null = null;
          const protMatch = String(pick.detailsEn || '').match(
            /protected for selections?\s*(\d+-\d+)|top[- ]?(\d+)\s+protected/i
          );
          if (protMatch) {
            protectionEs = protMatch[1]
              ? `Protegida ${protMatch[1]}`
              : `Protegida Top-${protMatch[2]}`;
          }
          indexed.push({
            ownerTeamAbbr: ownerAbbr,
            year: pick.year,
            round: pick.round === 2 ? 2 : 1,
            shortTradeLabel: pick.shortTradeLabel || `${pick.year} ${pick.round === 1 ? '1ª' : '2ª'}R`,
            isSwap,
            protectionEs,
            tradeDateIso,
            teamsInTrail,
          });
        }
      }
    }
  }
  return indexed;
}

export interface WikiTradePickEntry {
  dateIso: string;
  teamsInvolved: string[];
  picksByReceiver: Map<string, TransactionTradeAsset[]>;
}

const WIKI_MONTH_MAP: Record<string, { num: string; nextYear: boolean }> = {
  june: { num: '06', nextYear: false },
  july: { num: '07', nextYear: false },
  august: { num: '08', nextYear: false },
  september: { num: '09', nextYear: false },
  october: { num: '10', nextYear: false },
  november: { num: '11', nextYear: false },
  december: { num: '12', nextYear: false },
  january: { num: '01', nextYear: true },
  february: { num: '02', nextYear: true },
  march: { num: '03', nextYear: true },
  april: { num: '04', nextYear: true },
  may: { num: '05', nextYear: true },
};

function translateWikiPickNoteToEs(noteRaw: string): string | null {
  const clean = noteRaw
    .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, '$1')
    .replace(/\{\{[^}]+\}\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return null;

  // "New Orleans will receive the pick if falls No. 17–30." -> Prot. Top-16
  const fallsRange = clean.match(/falls?\s+(?:No\.?\s*)?(\d+)\s*[–-]\s*30/i);
  if (fallsRange) {
    const startNum = Number(fallsRange[1]);
    if (startNum > 1 && startNum <= 30) {
      return `Prot. Top-${startNum - 1}`;
    }
  }

  const protRange = clean.match(/protected\s+(?:for\s+selections?\s*)?(?:No\.?\s*)?(?:1\s*[–-]\s*|top[- ]?)(\d+)/i);
  if (protRange) {
    return `Prot. Top-${protRange[1]}`;
  }

  const favMatch = clean.match(/\b(least|most)\s+favorable\b/i);
  if (favMatch) {
    const prefix = favMatch[1].toLowerCase() === 'least' ? 'Menos fav.' : 'Más fav.';
    const mentionedTeams: string[] = [];
    const low = clean.toLowerCase();
    for (const entry of TEAM_TEXT_PATTERNS) {
      if (entry.patterns.some((pat) => new RegExp(`\\b${pat.replace(/\./g, '\\.')}\\b`, 'i').test(low))) {
        if (!mentionedTeams.includes(entry.abbr)) {
          mentionedTeams.push(entry.abbr);
        }
      }
    }
    return mentionedTeams.length >= 2
      ? `${prefix} ${mentionedTeams.join('/')}`
      : prefix;
  }

  if (/\bunprotected\b/i.test(clean)) return 'Sin protección';
  if (/\blottery\b/i.test(clean)) return 'Prot. Lotería';
  return null;
}

export function parseWikipediaSeasonTrades(
  wikitext: string,
  seasonStartYear = 2026
): WikiTradePickEntry[] {
  if (!wikitext || typeof wikitext !== 'string') return [];
  const startMatch = wikitext.match(/==\s*Trades\s*==/i);
  const tradesStart = startMatch?.index ?? 0;
  const endMatch = wikitext.slice(tradesStart + 10).match(/===\s*Free agents\s*===|==\s*Free agents\s*==/i);
  const section =
    endMatch && endMatch.index !== undefined
      ? wikitext.slice(tradesStart, tradesStart + 10 + endMatch.index)
      : wikitext.slice(tradesStart);

  const rows = section.split(/\r?\n\|-/);
  const entries: WikiTradePickEntry[] = [];
  let currentDateIso: string | null = null;

  for (const rawRow of rows) {
    const dateMatch = rawRow.match(
      /\|\s*(?:rowspan\s*=\s*"?\d+"?\s*\|\s*)?(June|July|August|September|October|November|December|January|February|March|April|May)\s+(\d{1,2})\b/i
    );
    if (dateMatch) {
      const mInfo = WIKI_MONTH_MAP[dateMatch[1].toLowerCase()];
      if (mInfo) {
        const yr = mInfo.nextYear ? seasonStartYear + 1 : seasonStartYear;
        const dd = String(Number(dateMatch[2])).padStart(2, '0');
        currentDateIso = `${yr}-${mInfo.num}-${dd}`;
      }
    }
    if (!currentDateIso) continue;
    if (!/To\s+\[\[/i.test(rawRow)) continue;

    // Extract every "To [[Team Name]]" block inside this trade row
    const teamHeaderRx = /To\s+\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/gi;
    const matches: Array<{ teamName: string; startIdx: number; bodyStart: number }> = [];
    let m: RegExpExecArray | null;
    while ((m = teamHeaderRx.exec(rawRow)) !== null) {
      matches.push({
        teamName: m[1].trim(),
        startIdx: m.index,
        bodyStart: m.index + m[0].length,
      });
    }
    if (matches.length < 2) continue;

    const teamsInvolved: string[] = [];
    const picksByReceiver = new Map<string, TransactionTradeAsset[]>();

    for (let i = 0; i < matches.length; i += 1) {
      const toAbbr = resolveTeamAbbr({ text: matches[i].teamName });
      if (!toAbbr) continue;
      if (!teamsInvolved.includes(toAbbr)) teamsInvolved.push(toAbbr);

      const nextBoundary = i + 1 < matches.length ? matches[i + 1].startIdx : rawRow.length;
      const chunk = rawRow.slice(matches[i].bodyStart, nextBoundary);
      const lines = chunk.split(/\r?\n/);

      for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed.startsWith('*')) continue;

        // Extract lower-alpha footnote before stripping refs
        const noteMatch = trimmed.match(/<ref\s+group\s*=\s*"?lower-alpha"?[^>]*>([\s\S]*?)<\/ref>/i);
        const noteEs = noteMatch ? translateWikiPickNoteToEs(noteMatch[1]) : null;

        const cleaned = trimmed
          .replace(/^\*+\s*/, '')
          .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
          .replace(/<ref[^>]*\/>/gi, '')
          .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, '$1')
          .replace(/\s+/g, ' ')
          .trim();

        const low = cleaned.toLowerCase();
        if (!/\b(first|second|1st|2nd)[- ]round\b|\bpick\b|\bswap\b|\bdraft rights\b/i.test(low)) {
          continue;
        }

        // Parse optional "(from Team Name)" suffix used in multi-team Wikipedia trades
        const fromSuffixMatch = cleaned.match(/\(from\s+([^)]+)\)\s*$/i);
        const explicitFromAbbr = fromSuffixMatch
          ? resolveTeamAbbr({ text: fromSuffixMatch[1] })
          : null;
        const cleanedNoFrom = fromSuffixMatch
          ? cleaned.slice(0, fromSuffixMatch.index).trim()
          : cleaned;

        if (/\bdraft rights\b/i.test(low)) {
          const drMatch = cleanedNoFrom.match(/draft rights to\s+([^(]+?)(?:\s*\((?:20\d\d\s+)?No\.?\s*(\d+)\))?$/i);
          const playerName = drMatch ? cleanPlayerDisplayName(drMatch[1]) : cleanedNoFrom;
          const pickNo = drMatch?.[2] ? ` (#${drMatch[2]})` : '';
          const recList = picksByReceiver.get(toAbbr) || [];
          recList.push({
            kind: 'draft_rights',
            label: `Derechos de Draft de ${playerName}${pickNo}`,
            fromTeamAbbr: explicitFromAbbr,
            toTeamAbbr: toAbbr,
            pickResolvedSource: 'wikipedia',
          });
          picksByReceiver.set(toAbbr, recList);
          continue;
        }

        const yearMatch = cleanedNoFrom.match(/\b(202[6-9]|203[0-5])\b/);
        const pickYear = yearMatch ? Number(yearMatch[1]) : null;
        const isFirst = /\b(?:first|1st)[- ]round\b/i.test(low);
        const isSecond = /\b(?:second|2nd)[- ]round\b/i.test(low);
        const pickRound: 1 | 2 | null = isFirst ? 1 : isSecond ? 2 : null;
        if (!pickYear || !pickRound) continue;

        const isSwap = /\bswap\b/i.test(low);
        const originCodeMatch = cleanedNoFrom.match(/\b20[23]\d\s+([A-Z]{2,3})\b/);
        const originAbbr = originCodeMatch ? resolveTeamAbbr({ abbr: originCodeMatch[1] }) : null;
        const pickNoMatch = cleanedNoFrom.match(/\(No\.?\s*(\d+)\)/i);
        const pickNoStr = pickNoMatch ? ` (#${pickNoMatch[1]})` : '';

        let protectionEs = noteEs;
        if (!protectionEs && /\bprotected\b/i.test(low) && !/\bunprotected\b/i.test(low)) {
          protectionEs = 'Protegida';
        } else if (!protectionEs && /\bunprotected\b/i.test(low)) {
          protectionEs = 'Sin protección';
        }

        const roundLabel = pickRound === 1 ? '1ª Ronda' : '2ª Ronda';
        const label = `${isSwap ? 'Swap de ' : ''}${roundLabel} ${pickYear}${
          originAbbr ? ` (vía ${originAbbr})` : ''
        }${pickNoStr}${protectionEs ? ` · ${protectionEs}` : ''}`;

        const recList = picksByReceiver.get(toAbbr) || [];
        if (!recList.some((a) => a.label.toLowerCase() === label.toLowerCase())) {
          recList.push({
            kind: 'pick',
            label,
            fromTeamAbbr: explicitFromAbbr,
            toTeamAbbr: toAbbr,
            pickYear,
            pickRound,
            protectionEs,
            isSwap,
            pickResolvedSource: 'wikipedia',
          });
          picksByReceiver.set(toAbbr, recList);
        }
      }
    }

    if (teamsInvolved.length >= 1 && picksByReceiver.size > 0) {
      // Fill fromTeamAbbr cleanly on 2-team trades
      if (teamsInvolved.length === 2) {
        const [tA, tB] = teamsInvolved;
        for (const [toAbbr, list] of picksByReceiver.entries()) {
          const other = toAbbr === tA ? tB : tA;
          for (const asset of list) {
            if (!asset.fromTeamAbbr) asset.fromTeamAbbr = other;
          }
        }
      }
      entries.push({
        dateIso: currentDateIso,
        teamsInvolved: [...teamsInvolved].sort(),
        picksByReceiver,
      });
    }
  }

  return entries;
}

function applySalaryFallbackToTradeSides(
  sidesMap: Map<string, { received: TransactionTradeAsset[]; sent: TransactionTradeAsset[] }>,
  playersMap: Map<string, TransactionPlayerRef>,
  rawDescriptions: string[],
  thresholds: CbaSeasonThresholds
) {
  for (const bucket of sidesMap.values()) {
    for (const asset of bucket.received) {
      if (asset.kind === 'player' && asset.player) {
        const updated = applySalaryFallbackToPlayers(
          [asset.player],
          'trade',
          null,
          rawDescriptions,
          thresholds
        )[0];
        asset.player = updated;
        playersMap.set(updated.playerId || normalizeTransactionTextKey(updated.name), updated);
      }
    }
    for (const asset of bucket.sent) {
      if (asset.kind === 'player' && asset.player) {
        const updated = applySalaryFallbackToPlayers(
          [asset.player],
          'trade',
          null,
          rawDescriptions,
          thresholds
        )[0];
        asset.player = updated;
      }
    }
  }
}

export function buildTransactionsFromFeeds(params: {
  nbaRows: RawNbaMovementRow[];
  espnRows: RawEspnTransactionRow[];
  catalog: TransactionsCatalogContext;
  futurePicksTeams?: TeamFutureDraftInventory[] | null;
  wikiTrades?: WikiTradePickEntry[] | null;
  minDateIso?: string;
  seasonLabel?: string;
}): NbaTransactionItem[] {
  const minDate = params.minDateIso || '2026-06-20';
  const seasonLabel = params.seasonLabel || '2026-27';
  const catalog = params.catalog;
  const futurePicksIndex = parseFuturePicksTradeIndex(params.futurePicksTeams);
  const wikiTradesList = Array.isArray(params.wikiTrades) ? params.wikiTrades : [];

  // Step 1: Parse ESPN rows into individual clean sentences first (useful for both trade enrichment and non-trade moves)
  interface ParsedEspnSentence {
    date: string;
    teamAbbr: string;
    sentence: string;
    category: TransactionCategory;
    usedInTradeEnrichment: boolean;
  }

  const espnSentences: ParsedEspnSentence[] = [];
  for (const row of params.espnRows || []) {
    const isoDate = String(row?.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || isoDate < minDate) continue;
    const teamAbbr = resolveTeamAbbr({
      espnTeamId: row?.team?.id,
      abbr: row?.team?.abbreviation,
      text: row?.team?.displayName || row?.description,
    });
    if (!teamAbbr) continue;
    const parts = splitEspnTransactionDescription(String(row?.description || ''));
    for (const sentence of parts) {
      if (isNonPlayerStaffTransaction(sentence)) continue;
      espnSentences.push({
        date: isoDate,
        teamAbbr,
        sentence,
        category: classifyTransactionCategory(sentence, null),
        usedInTradeEnrichment: false,
      });
    }
  }

  // Step 2: Group NBA.com official rows by GroupSort (trades) and parse non-trade NBA rows
  const nbaTradeGroups = new Map<string, RawNbaMovementRow[]>();
  const nonTradeNbaRows: RawNbaMovementRow[] = [];

  for (const row of params.nbaRows || []) {
    const isoDate = String(row?.TRANSACTION_DATE || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || isoDate < minDate) continue;
    const typeStr = String(row?.Transaction_Type || '').trim();
    if (typeStr.toLowerCase() === 'trade') {
      const groupKey = String(row?.GroupSort || `trade-${isoDate}-${row?.TEAM_ID || ''}`).trim();
      const list = nbaTradeGroups.get(groupKey) || [];
      list.push(row);
      nbaTradeGroups.set(groupKey, list);
    } else {
      nonTradeNbaRows.push(row);
    }
  }

  const results: NbaTransactionItem[] = [];
  const dedupeKeySet = new Set<string>();

  // Step 3: Build consolidated multi-team Trade objects from NBA.com GroupSort + enrich picks/cash from ESPN
  for (const [groupKey, groupRows] of nbaTradeGroups.entries()) {
    const tradeDate = String(groupRows[0]?.TRANSACTION_DATE || '').slice(0, 10);
    const sidesMap = new Map<
      string,
      { received: TransactionTradeAsset[]; sent: TransactionTradeAsset[] }
    >();
    const rawDescriptions: string[] = [];
    const playersMap = new Map<string, TransactionPlayerRef>();

    const ensureSide = (abbr: string) => {
      if (!sidesMap.has(abbr)) {
        sidesMap.set(abbr, { received: [], sent: [] });
      }
      return sidesMap.get(abbr)!;
    };

    for (const r of groupRows) {
      const desc = String(r.TRANSACTION_DESCRIPTION || '').trim();
      if (desc) rawDescriptions.push(desc);
      const toAbbr = resolveTeamAbbr({
        nbaTeamId: r.TEAM_ID,
        slug: r.TEAM_SLUG,
        text: desc.split(' from ')[0],
      });
      const fromAbbr = resolveTeamAbbr({
        nbaTeamId: r.Additional_Sort,
        text: desc.includes(' from ') ? desc.split(' from ')[1] : null,
      });
      if (!toAbbr) continue;

      const toSide = ensureSide(toAbbr);
      const fromSide = fromAbbr && fromAbbr !== toAbbr ? ensureSide(fromAbbr) : null;

      let asset: TransactionTradeAsset | null = null;
      const pidNum = Number(r.PLAYER_ID) || 0;
      if (pidNum > 0) {
        const extracted = extractPlayersFromSentence(desc, catalog, pidNum);
        const fallbackName = String(r.PLAYER_SLUG || '')
          .split('-')
          .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
          .join(' ');
        const playerRef =
          extracted[0] || resolvePlayerRef(fallbackName || `Jugador #${pidNum}`, catalog, pidNum);
        playersMap.set(playerRef.playerId || normalizeTransactionTextKey(playerRef.name), playerRef);
        asset = {
          kind: 'player',
          label: playerRef.name,
          player: playerRef,
          fromTeamAbbr: fromAbbr,
          toTeamAbbr: toAbbr,
        };
      } else {
        // Non-player asset (draft consideration, cash, draft rights, TPE)
        const nonPlayerText = desc.replace(/^.*?\breceived\s+/i, '').replace(/\s+from\s+.*$/i, '');
        asset =
          parseSinglePickOrNonPlayerAsset(nonPlayerText, fromAbbr, toAbbr) || {
            kind: 'pick',
            label: 'Consideración de Draft',
            fromTeamAbbr: fromAbbr,
            toTeamAbbr: toAbbr,
          };
      }

      if (asset) {
        toSide.received.push(asset);
        if (fromSide) {
          fromSide.sent.push(asset);
        }
      }
    }

    if (sidesMap.size < 2) continue;

    // Cross-enrich with matching ESPN trade sentences (gives exact 1st/2nd round picks, swaps, cash, protections)
    const teamAbbrs = Array.from(sidesMap.keys()).sort();
    let mergedWithEspn = false;
    for (const espnItem of espnSentences) {
      if (espnItem.category !== 'trade') continue;
      if (dateDiffDays(espnItem.date, tradeDate) > 2) continue;
      if (!teamAbbrs.includes(espnItem.teamAbbr)) continue;

      const parsedEspn = parseEspnTradeSentenceAssets(
        espnItem.sentence,
        espnItem.teamAbbr,
        catalog
      );
      if (!parsedEspn || !parsedEspn.counterpartyAbbr) continue;
      if (!teamAbbrs.includes(parsedEspn.counterpartyAbbr)) continue;

      espnItem.usedInTradeEnrichment = true;
      mergedWithEspn = true;
      if (!rawDescriptions.includes(espnItem.sentence)) {
        rawDescriptions.push(espnItem.sentence);
      }

      // Enrich with rich ESPN pick/cash/swap/TPE details (both received and sent),
      // replacing generic NBA.com "Consideración de Draft" rows and avoiding duplicates
      const targetSide = sidesMap.get(espnItem.teamAbbr);
      const senderSide = sidesMap.get(parsedEspn.counterpartyAbbr);

      const mergeNonPlayerAssets = (
        list: TransactionTradeAsset[],
        incoming: TransactionTradeAsset[]
      ): TransactionTradeAsset[] => {
        if (incoming.length === 0) return list;
        const hasSpecificPick = incoming.some((a) => a.kind === 'pick');
        const base = hasSpecificPick
          ? list.filter((a) => !(a.kind === 'pick' && a.label === 'Consideración de Draft'))
          : [...list];
        const existingKeys = new Set(base.map((a) => `${a.kind}:${a.label.toLowerCase()}`));
        for (const asset of incoming) {
          const key = `${asset.kind}:${asset.label.toLowerCase()}`;
          if (!existingKeys.has(key)) {
            existingKeys.add(key);
            base.push(asset);
          }
        }
        return base;
      };

      const richReceivedNonPlayer = parsedEspn.receivedAssets.filter((a) => a.kind !== 'player');
      if (targetSide && richReceivedNonPlayer.length > 0) {
        targetSide.received = mergeNonPlayerAssets(targetSide.received, richReceivedNonPlayer);
        if (senderSide) {
          senderSide.sent = mergeNonPlayerAssets(senderSide.sent, richReceivedNonPlayer);
        }
      }

      const richSentNonPlayer = parsedEspn.sentAssets.filter((a) => a.kind !== 'player');
      if (targetSide && richSentNonPlayer.length > 0) {
        targetSide.sent = mergeNonPlayerAssets(targetSide.sent, richSentNonPlayer);
        if (senderSide) {
          senderSide.received = mergeNonPlayerAssets(senderSide.received, richSentNonPlayer);
        }
      }
    }

    // Enrich any remaining generic "Consideración de Draft" with verified futurePicks inventory trails
    let picksEnrichedOrigin: NbaTransactionItem['picksEnrichedOrigin'] = null;
    if (futurePicksIndex.length > 0) {
      for (const [toAbbr, sideBucket] of sidesMap.entries()) {
        const genericPick = sideBucket.received.find(
          (a) => a.kind === 'pick' && a.label === 'Consideración de Draft'
        );
        if (!genericPick) continue;
        const fromAbbr = genericPick.fromTeamAbbr || null;
        const matchingPicks = futurePicksIndex.filter((fp) => {
          if (fp.ownerTeamAbbr !== toAbbr) return false;
          if (dateDiffDays(fp.tradeDateIso, tradeDate) > 3) return false;
          if (!fp.teamsInTrail.includes(toAbbr)) return false;
          if (fromAbbr && !fp.teamsInTrail.includes(fromAbbr)) return false;
          return true;
        });
        if (matchingPicks.length > 0) {
          const deduped = new Map<string, TransactionTradeAsset>();
          for (const fp of matchingPicks) {
            const roundLabel = fp.round === 1 ? '1ª Ronda' : '2ª Ronda';
            const cleanLabel = fp.shortTradeLabel
              ? fp.shortTradeLabel
                  .replace(/1ªR/g, '1ª Ronda')
                  .replace(/2ªR/g, '2ª Ronda')
              : `${fp.isSwap ? 'Swap de ' : ''}${roundLabel} ${fp.year}${fp.protectionEs ? ` (${fp.protectionEs})` : ''}`;
            const key = `${fp.year}-${fp.round}-${cleanLabel.toLowerCase()}`;
            if (!deduped.has(key)) {
              deduped.set(key, {
                kind: 'pick',
                label: cleanLabel,
                fromTeamAbbr: fromAbbr,
                toTeamAbbr: toAbbr,
                pickYear: fp.year,
                pickRound: fp.round,
                protectionEs: fp.protectionEs,
                isSwap: fp.isSwap,
                pickResolvedSource: 'future_picks',
              });
            }
          }
          const richAssets = Array.from(deduped.values());
          sideBucket.received = [
            ...sideBucket.received.filter(
              (a) => !(a.kind === 'pick' && a.label === 'Consideración de Draft')
            ),
            ...richAssets,
          ];
          if (fromAbbr && sidesMap.has(fromAbbr)) {
            const senderBucket = sidesMap.get(fromAbbr)!;
            senderBucket.sent = [
              ...senderBucket.sent.filter(
                (a) => !(a.kind === 'pick' && a.label === 'Consideración de Draft')
              ),
              ...richAssets,
            ];
          }
          picksEnrichedOrigin = 'future_picks';
        }
      }
    }

    // Enrich generic or yearless draft picks with Wikipedia verified 2026-27 NBA season trades table
    // Supports both 2-team rows and multi-row 3–6 team mega-trades on the same date window
    if (wikiTradesList.length > 0) {
      const matchedWikiRows = wikiTradesList.filter(
        (wt) =>
          dateDiffDays(wt.dateIso, tradeDate) <= 3 &&
          wt.teamsInvolved.every((t) => teamAbbrs.includes(t)) &&
          (teamAbbrs.length === 2
            ? wt.teamsInvolved.length === 2
            : wt.teamsInvolved.length >= 1)
      );
      if (matchedWikiRows.length > 0) {
        const combinedPicksByReceiver = new Map<string, TransactionTradeAsset[]>();
        for (const wt of matchedWikiRows) {
          for (const [toAbbr, assets] of wt.picksByReceiver.entries()) {
            const list = combinedPicksByReceiver.get(toAbbr) || [];
            for (const a of assets) {
              if (!list.some((ex) => ex.kind === a.kind && ex.label.toLowerCase() === a.label.toLowerCase())) {
                list.push(a);
              }
            }
            combinedPicksByReceiver.set(toAbbr, list);
          }
        }

        const isYearlessOrGenericPick = (a: TransactionTradeAsset) =>
          a.kind === 'pick' && (a.label === 'Consideración de Draft' || !a.pickYear);

        for (const [toAbbr, wikiAssets] of combinedPicksByReceiver.entries()) {
          const targetBucket = sidesMap.get(toAbbr);
          if (!targetBucket || wikiAssets.length === 0) continue;
          const hasGenericOrYearless = targetBucket.received.some(isYearlessOrGenericPick);
          const hasSpecificAlready = targetBucket.received.some(
            (a) => a.kind === 'pick' && Boolean(a.pickYear) && Boolean(a.pickRound)
          );
          if (hasGenericOrYearless || !hasSpecificAlready) {
            const existingGeneric = targetBucket.received.find(isYearlessOrGenericPick);
            const fallbackSender =
              existingGeneric?.fromTeamAbbr ||
              (teamAbbrs.length === 2 ? teamAbbrs.find((t) => t !== toAbbr) || null : null);
            const enrichedAssets = wikiAssets.map((a) => ({
              ...a,
              fromTeamAbbr: a.fromTeamAbbr || fallbackSender,
              toTeamAbbr: toAbbr,
            }));
            const filteredRec = targetBucket.received.filter((a) => !isYearlessOrGenericPick(a));
            targetBucket.received = [
              ...filteredRec,
              ...enrichedAssets.filter(
                (wa) =>
                  !filteredRec.some(
                    (ex) => ex.kind === wa.kind && ex.label.toLowerCase() === wa.label.toLowerCase()
                  )
              ),
            ];
            for (const wa of enrichedAssets) {
              if (wa.fromTeamAbbr && sidesMap.has(wa.fromTeamAbbr)) {
                const senderBucket = sidesMap.get(wa.fromTeamAbbr)!;
                const filteredSent = senderBucket.sent.filter((a) => !isYearlessOrGenericPick(a));
                senderBucket.sent = [
                  ...filteredSent,
                  ...(filteredSent.some(
                    (ex) => ex.kind === wa.kind && ex.label.toLowerCase() === wa.label.toLowerCase()
                  )
                    ? []
                    : [wa]),
                ];
              }
            }
            picksEnrichedOrigin = 'wikipedia';
          }
        }
      }
    }

    // Ensure every player inside trade sides has a resolved salary (official or CBA estimate) BEFORE computing totals
    applySalaryFallbackToTradeSides(sidesMap, playersMap, rawDescriptions, catalog.thresholds);

    const tradeBreakdown = finalizeTradeBreakdown(groupKey, sidesMap, catalog);
    const hasGenericStill = tradeBreakdown.sides.some((s) =>
      s.received.some((a) => a.kind === 'pick' && a.label === 'Consideración de Draft')
    );
    if (!picksEnrichedOrigin) {
      picksEnrichedOrigin = hasGenericStill
        ? 'generic'
        : tradeBreakdown.totalPicksAssets > 0
        ? 'espn'
        : null;
    }

    const players = applySalaryFallbackToPlayers(
      Array.from(playersMap.values()),
      'trade',
      null,
      rawDescriptions,
      catalog.thresholds
    ).sort((a, b) => (b.salary2026_27 || 0) - (a.salary2026_27 || 0));

    const primaryTeamAbbr = teamAbbrs[0];
    const conferences = Array.from(
      new Set(teamAbbrs.map((abbr) => getTeamConferenceEn(abbr)))
    );

    const teamCapSnapshots = tradeBreakdown.sides
      .map((s) =>
        buildTeamCapSnapshot(s.teamAbbr, catalog, s.postPayrollEstimated, s.netSalaryDelta)
      )
      .filter((snap): snap is TransactionTeamCapSnapshot => snap !== null);

    const { headlineEs, summaryEs } = buildDeterministicHeadlineAndSummary({
      category: 'trade',
      primaryTeamAbbr,
      teamsInvolved: teamAbbrs,
      players,
      contractTerms: null,
      tradeBreakdown,
      rawDescriptions,
    });

    const stableId = `trade:${tradeDate}:${groupKey.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    dedupeKeySet.add(`trade:${tradeDate}:${teamAbbrs.join('-')}`);

    results.push({
      id: stableId,
      date: tradeDate,
      season: seasonLabel,
      category: 'trade',
      categoryLabelEs: getCategoryLabelEs('trade'),
      headlineEs,
      summaryEs,
      summaryOrigin: 'deterministic',
      rawDescriptions,
      source: mergedWithEspn ? 'merged' : 'nba_official',
      sourceLabel: mergedWithEspn ? 'NBA.com + ESPN' : 'NBA.com Oficial',
      primaryTeamAbbr,
      teamsInvolved: teamAbbrs,
      conferences,
      players,
      contractTerms: null,
      tradeBreakdown,
      teamCapSnapshots,
      picksEnrichedOrigin,
      importanceScore: computeImportanceScore({
        category: 'trade',
        players,
        tradeBreakdown,
        contractTerms: null,
      }),
    });
  }

  // Step 4: Parse non-trade NBA.com rows (Signings, Waivers, Two-Way, Conversions, AwardOnWaivers)
  for (const r of nonTradeNbaRows) {
    const isoDate = String(r.TRANSACTION_DATE || '').slice(0, 10);
    const desc = String(r.TRANSACTION_DESCRIPTION || '').trim();
    if (!desc) continue;
    const teamAbbr = resolveTeamAbbr({
      nbaTeamId: r.TEAM_ID,
      slug: r.TEAM_SLUG,
      text: desc,
    });
    if (!teamAbbr) continue;

    const category = classifyTransactionCategory(desc, r.Transaction_Type);
    const contractTerms = extractContractTerms(desc, category);
    const players = applySalaryFallbackToPlayers(
      extractPlayersFromSentence(desc, catalog, r.PLAYER_ID),
      category,
      contractTerms,
      [desc],
      catalog.thresholds
    );
    const playerKey =
      players[0]?.playerId ||
      normalizeTransactionTextKey(players[0]?.name || desc.slice(0, 40));

    const dedupeKey = `${category}:${isoDate}:${teamAbbr}:${playerKey}`;
    if (dedupeKeySet.has(dedupeKey)) continue;
    dedupeKeySet.add(dedupeKey);

    const { headlineEs, summaryEs } = buildDeterministicHeadlineAndSummary({
      category,
      primaryTeamAbbr: teamAbbr,
      teamsInvolved: [teamAbbr],
      players,
      contractTerms,
      tradeBreakdown: null,
      rawDescriptions: [desc],
    });

    const groupSlug = String(r.GroupSort || `${category}-${playerKey}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');

    const capSnap = buildTeamCapSnapshot(teamAbbr, catalog);

    results.push({
      id: `nba:${isoDate}:${teamAbbr.toLowerCase()}:${groupSlug}`,
      date: isoDate,
      season: seasonLabel,
      category,
      categoryLabelEs: getCategoryLabelEs(category),
      headlineEs,
      summaryEs,
      summaryOrigin: 'deterministic',
      rawDescriptions: [desc],
      source: 'nba_official',
      sourceLabel: 'NBA.com Oficial',
      primaryTeamAbbr: teamAbbr,
      teamsInvolved: [teamAbbr],
      conferences: [getTeamConferenceEn(teamAbbr)],
      players,
      contractTerms,
      tradeBreakdown: null,
      teamCapSnapshots: capSnap ? [capSnap] : [],
      importanceScore: computeImportanceScore({
        category,
        players,
        tradeBreakdown: null,
        contractTerms,
      }),
    });
  }

  // Step 5: Add ESPN-only transactions (especially Extensions, Re-signings, Options, Buyouts, and any Trades not yet in NBA.com)
  const espnTradeBuckets = new Map<
    string,
    {
      date: string;
      sidesMap: Map<string, { received: TransactionTradeAsset[]; sent: TransactionTradeAsset[] }>;
      rawDescriptions: string[];
      playersMap: Map<string, TransactionPlayerRef>;
    }
  >();

  for (const espnItem of espnSentences) {
    if (espnItem.usedInTradeEnrichment) continue;

    if (espnItem.category === 'trade') {
      const parsed = parseEspnTradeSentenceAssets(
        espnItem.sentence,
        espnItem.teamAbbr,
        catalog
      );
      if (!parsed || !parsed.counterpartyAbbr) continue;
      const pairSorted = [espnItem.teamAbbr, parsed.counterpartyAbbr].sort();
      const pairKey = `trade:${espnItem.date}:${pairSorted.join('-')}`;
      // Skip if NBA.com already created this trade within ±2 days for the same pair
      const alreadyExists = results.some(
        (existing) =>
          existing.category === 'trade' &&
          dateDiffDays(existing.date, espnItem.date) <= 2 &&
          pairSorted.every((t) => existing.teamsInvolved.includes(t))
      );
      if (alreadyExists) continue;

      let bucket = espnTradeBuckets.get(pairKey);
      if (!bucket) {
        bucket = {
          date: espnItem.date,
          sidesMap: new Map(),
          rawDescriptions: [],
          playersMap: new Map(),
        };
        espnTradeBuckets.set(pairKey, bucket);
      }
      if (!bucket.rawDescriptions.includes(espnItem.sentence)) {
        bucket.rawDescriptions.push(espnItem.sentence);
      }
      const ensureSide = (abbr: string) => {
        if (!bucket!.sidesMap.has(abbr)) {
          bucket!.sidesMap.set(abbr, { received: [], sent: [] });
        }
        return bucket!.sidesMap.get(abbr)!;
      };
      const mySide = ensureSide(espnItem.teamAbbr);
      const otherSide = ensureSide(parsed.counterpartyAbbr);

      const addUniqueAssets = (target: TransactionTradeAsset[], incoming: TransactionTradeAsset[]) => {
        for (const a of incoming) {
          const dup = target.some(
            (ex) => ex.kind === a.kind && normalizeTransactionTextKey(ex.label) === normalizeTransactionTextKey(a.label)
          );
          if (!dup) target.push(a);
          if (a.kind === 'player' && a.player) {
            bucket!.playersMap.set(
              a.player.playerId || normalizeTransactionTextKey(a.player.name),
              a.player
            );
          }
        }
      };

      addUniqueAssets(mySide.received, parsed.receivedAssets);
      addUniqueAssets(otherSide.sent, parsed.receivedAssets);
      addUniqueAssets(otherSide.received, parsed.sentAssets);
      addUniqueAssets(mySide.sent, parsed.sentAssets);
      continue;
    }

    // Non-trade ESPN item (extensions, options, signings, waivers)
    if (isNonPlayerStaffTransaction(espnItem.sentence)) continue;

    const contractTerms = extractContractTerms(espnItem.sentence, espnItem.category);
    const extractedPlayers = applySalaryFallbackToPlayers(
      extractPlayersFromSentence(espnItem.sentence, catalog),
      espnItem.category,
      contractTerms,
      [espnItem.sentence],
      catalog.thresholds
    );
    // Drop broken/non-player ESPN rows where no player could be resolved
    if (extractedPlayers.length === 0) continue;

    // Check each player against existing NBA.com/merged rows (±3 days, same team, compatible category)
    // Matches by BOTH playerId AND normalized canonical player name so missing catalog IDs on ESPN never duplicate NBA.com rows.
    const uncoveredPlayers: TransactionPlayerRef[] = [];
    for (const player of extractedPlayers) {
      const matchedExisting = results.find((ex) => {
        if (ex.primaryTeamAbbr !== espnItem.teamAbbr) return false;
        if (ex.category === 'trade') return false;
        if (dateDiffDays(ex.date, espnItem.date) > 3) return false;
        if (!areNonTradeCategoriesCompatible(ex.category, espnItem.category)) return false;
        return ex.players.some((exP) => transactionPlayersMatch(exP, player));
      });

      if (matchedExisting) {
        // Confirm cross-source verification (NBA.com + ESPN)
        if (matchedExisting.source === 'nba_official') {
          matchedExisting.source = 'merged';
          matchedExisting.sourceLabel = 'NBA.com + ESPN';
        }
        if (!matchedExisting.rawDescriptions.includes(espnItem.sentence)) {
          matchedExisting.rawDescriptions.push(espnItem.sentence);
        }

        // Upgrade generic NBA "signing" to ESPN "extension" (or enrich contract terms) when ESPN adds richer detail
        const shouldUpgradeToExtension =
          matchedExisting.category === 'signing' && espnItem.category === 'extension';
        const shouldEnrichTerms =
          contractTerms !== null &&
          (!matchedExisting.contractTerms ||
            (!matchedExisting.contractTerms.totalValueUsd && Boolean(contractTerms.totalValueUsd)) ||
            (!matchedExisting.contractTerms.years && Boolean(contractTerms.years)) ||
            (!matchedExisting.contractTerms.optionType && Boolean(contractTerms.optionType)));

        if (shouldUpgradeToExtension || shouldEnrichTerms) {
          if (shouldUpgradeToExtension) {
            matchedExisting.category = 'extension';
            matchedExisting.categoryLabelEs = getCategoryLabelEs('extension');
          }
          if (contractTerms) {
            matchedExisting.contractTerms = matchedExisting.contractTerms
              ? {
                  years: matchedExisting.contractTerms.years ?? contractTerms.years,
                  totalValueUsd:
                    matchedExisting.contractTerms.totalValueUsd ?? contractTerms.totalValueUsd,
                  avgAnnualUsd:
                    matchedExisting.contractTerms.avgAnnualUsd ?? contractTerms.avgAnnualUsd,
                  optionType: matchedExisting.contractTerms.optionType ?? contractTerms.optionType,
                  contractSubtypeEs:
                    contractTerms.contractSubtypeEs ||
                    matchedExisting.contractTerms.contractSubtypeEs,
                }
              : contractTerms;
          }
          matchedExisting.players = applySalaryFallbackToPlayers(
            matchedExisting.players,
            matchedExisting.category,
            matchedExisting.contractTerms,
            matchedExisting.rawDescriptions,
            catalog.thresholds
          );
          const rebuilt = buildDeterministicHeadlineAndSummary({
            category: matchedExisting.category,
            primaryTeamAbbr: matchedExisting.primaryTeamAbbr,
            teamsInvolved: matchedExisting.teamsInvolved,
            players: matchedExisting.players,
            contractTerms: matchedExisting.contractTerms,
            tradeBreakdown: null,
            rawDescriptions: matchedExisting.rawDescriptions,
          });
          matchedExisting.headlineEs = rebuilt.headlineEs;
          matchedExisting.summaryEs = rebuilt.summaryEs;
          matchedExisting.importanceScore = computeImportanceScore(matchedExisting);
        }
      } else {
        uncoveredPlayers.push(player);
      }
    }

    if (uncoveredPlayers.length === 0) continue;

    const primaryPlayerKey =
      uncoveredPlayers[0]?.playerId ||
      canonicalPlayerNameKey(uncoveredPlayers[0]?.name || espnItem.sentence.slice(0, 48));

    const dedupeKey = `espn:${espnItem.category}:${espnItem.date}:${espnItem.teamAbbr}:${primaryPlayerKey}`;
    if (dedupeKeySet.has(dedupeKey)) continue;
    dedupeKeySet.add(dedupeKey);

    const { headlineEs, summaryEs } = buildDeterministicHeadlineAndSummary({
      category: espnItem.category,
      primaryTeamAbbr: espnItem.teamAbbr,
      teamsInvolved: [espnItem.teamAbbr],
      players: uncoveredPlayers,
      contractTerms,
      tradeBreakdown: null,
      rawDescriptions: [espnItem.sentence],
    });

    const capSnap = buildTeamCapSnapshot(espnItem.teamAbbr, catalog);

    results.push({
      id: `espn:${espnItem.date}:${espnItem.teamAbbr.toLowerCase()}:${espnItem.category}:${primaryPlayerKey.replace(/[^a-z0-9]+/g, '-')}`,
      date: espnItem.date,
      season: seasonLabel,
      category: espnItem.category,
      categoryLabelEs: getCategoryLabelEs(espnItem.category),
      headlineEs,
      summaryEs,
      summaryOrigin: 'deterministic',
      rawDescriptions: [espnItem.sentence],
      source: 'espn',
      sourceLabel: 'ESPN NBA',
      primaryTeamAbbr: espnItem.teamAbbr,
      teamsInvolved: [espnItem.teamAbbr],
      conferences: [getTeamConferenceEn(espnItem.teamAbbr)],
      players: uncoveredPlayers,
      contractTerms,
      tradeBreakdown: null,
      teamCapSnapshots: capSnap ? [capSnap] : [],
      importanceScore: computeImportanceScore({
        category: espnItem.category,
        players: uncoveredPlayers,
        tradeBreakdown: null,
        contractTerms,
      }),
    });
  }

  // Finalize ESPN-only trades
  for (const [bucketKey, bucket] of espnTradeBuckets.entries()) {
    if (bucket.sidesMap.size < 2) continue;
    const teamAbbrs = Array.from(bucket.sidesMap.keys()).sort();
    applySalaryFallbackToTradeSides(
      bucket.sidesMap,
      bucket.playersMap,
      bucket.rawDescriptions,
      catalog.thresholds
    );
    const tradeBreakdown = finalizeTradeBreakdown(bucketKey, bucket.sidesMap, catalog);
    const players = applySalaryFallbackToPlayers(
      Array.from(bucket.playersMap.values()),
      'trade',
      null,
      bucket.rawDescriptions,
      catalog.thresholds
    ).sort((a, b) => (b.salary2026_27 || 0) - (a.salary2026_27 || 0));
    const primaryTeamAbbr = teamAbbrs[0];
    const conferences = Array.from(
      new Set(teamAbbrs.map((abbr) => getTeamConferenceEn(abbr)))
    );

    const teamCapSnapshots = tradeBreakdown.sides
      .map((s) =>
        buildTeamCapSnapshot(s.teamAbbr, catalog, s.postPayrollEstimated, s.netSalaryDelta)
      )
      .filter((snap): snap is TransactionTeamCapSnapshot => snap !== null);

    const { headlineEs, summaryEs } = buildDeterministicHeadlineAndSummary({
      category: 'trade',
      primaryTeamAbbr,
      teamsInvolved: teamAbbrs,
      players,
      contractTerms: null,
      tradeBreakdown,
      rawDescriptions: bucket.rawDescriptions,
    });

    results.push({
      id: `espn-trade:${bucket.date}:${teamAbbrs.join('-').toLowerCase()}`,
      date: bucket.date,
      season: seasonLabel,
      category: 'trade',
      categoryLabelEs: getCategoryLabelEs('trade'),
      headlineEs,
      summaryEs,
      summaryOrigin: 'deterministic',
      rawDescriptions: bucket.rawDescriptions,
      source: 'espn',
      sourceLabel: 'ESPN NBA',
      primaryTeamAbbr,
      teamsInvolved: teamAbbrs,
      conferences,
      players,
      contractTerms: null,
      tradeBreakdown,
      teamCapSnapshots,
      picksEnrichedOrigin: tradeBreakdown.sides.some((s) =>
        s.received.some((a) => a.kind === 'pick' && a.label === 'Consideración de Draft')
      )
        ? 'generic'
        : tradeBreakdown.totalPicksAssets > 0
        ? 'espn'
        : null,
      importanceScore: computeImportanceScore({
        category: 'trade',
        players,
        tradeBreakdown,
        contractTerms: null,
      }),
    });
  }

  return deduplicateTransactionsList(results);
}

export function sortTransactionsDesc(items: NbaTransactionItem[]): NbaTransactionItem[] {
  return [...items].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.importanceScore !== b.importanceScore) {
      return b.importanceScore - a.importanceScore;
    }
    return a.id.localeCompare(b.id);
  });
}

function canonicalPlayerNameKey(name: string): string {
  return normalizeTransactionTextKey(name)
    .replace(/\b(?:jr|sr|ii|iii|iv|v)\b$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function transactionPlayersMatch(
  a: TransactionPlayerRef | null | undefined,
  b: TransactionPlayerRef | null | undefined
): boolean {
  if (!a || !b) return false;
  if (a.playerId && b.playerId && String(a.playerId) === String(b.playerId)) {
    return true;
  }
  const nameA = canonicalPlayerNameKey(a.name || '');
  const nameB = canonicalPlayerNameKey(b.name || '');
  return Boolean(nameA && nameB && nameA === nameB);
}

function areNonTradeCategoriesCompatible(
  catA: TransactionCategory,
  catB: TransactionCategory
): boolean {
  if (catA === 'trade' || catB === 'trade') return false;
  if (catA === catB) return true;
  if (catA === 'waiver' || catB === 'waiver') return false;
  if (catA === 'option' || catB === 'option') return false;
  // signing, extension, two_way, conversion frequently differ across NBA.com vs ESPN for the same contract move
  return true;
}

const NON_TRADE_CATEGORY_PRIORITY: Record<TransactionCategory, number> = {
  trade: 10,
  extension: 6,
  conversion: 5,
  two_way: 4,
  option: 4,
  waiver: 3,
  signing: 2,
};

function getSourcePriority(source: NbaTransactionItem['source']): number {
  if (source === 'merged') return 3;
  if (source === 'nba_official') return 2;
  return 1;
}

function getPicksOriginPriority(
  origin: NbaTransactionItem['picksEnrichedOrigin']
): number {
  if (origin === 'wikipedia') return 4;
  if (origin === 'gemini_search') return 3;
  if (origin === 'future_picks') return 3;
  if (origin === 'espn') return 2;
  if (origin === 'generic') return 1;
  return 0;
}

function isBrokenLegacyGarbageTransaction(tx: NbaTransactionItem): boolean {
  if (tx.category === 'trade') return false;
  const rawJoined = (tx.rawDescriptions || []).join(' ').trim();
  if (rawJoined && isNonPlayerStaffTransaction(rawJoined)) return true;
  if (/^waived\s+(?:g|f|c|gs|fs|cs)\.?\s*$/i.test(rawJoined)) return true;
  const cleanHead = String(tx.headlineEs || '').trim();
  if (/(?:ficha a|corta a|renueva a)\s*$/i.test(cleanHead)) return true;
  if ((tx.players || []).length === 0 && /\bcon jugador nba$/i.test(cleanHead)) return true;
  return false;
}

function mergeDuplicatePair(
  prev: NbaTransactionItem,
  incoming: NbaTransactionItem
): NbaTransactionItem {
  // Determine which item serves as the stronger primary base
  const scoreItem = (it: NbaTransactionItem): number => {
    let s = getSourcePriority(it.source) * 100;
    s += (NON_TRADE_CATEGORY_PRIORITY[it.category] || 0) * 15;
    s += getPicksOriginPriority(it.picksEnrichedOrigin) * 20;
    if (it.tradeBreakdown) {
      s += (it.tradeBreakdown.totalPlayersMoved || 0) * 4 + (it.tradeBreakdown.teamCount || 0) * 6;
    }
    if (it.contractTerms) s += 12;
    if (it.players.some((p) => Boolean(p.playerId))) s += 15;
    if (it.players.some((p) => p.salarySource === 'official')) s += 8;
    // Slight preference for single-player official row over multi-player ESPN lump row
    if (it.category !== 'trade' && it.players.length === 1) s += 10;
    return s;
  };

  const prevScore = scoreItem(prev);
  const incScore = scoreItem(incoming);
  // On tie (e.g., same NBA trade updated from Dec 16 to Dec 17), prefer the newer record (incoming / later date)
  const incomingWins =
    incScore > prevScore ||
    (incScore === prevScore && incoming.date >= prev.date);

  let primary: NbaTransactionItem = incomingWins ? { ...incoming } : { ...prev };
  const secondary: NbaTransactionItem = incomingWins ? prev : incoming;

  // Preserve verified Wikipedia / Gemini-Search exact draft picks when raw NBA/ESPN feeds still only say generic "Consideración de Draft"
  if (
    (secondary.picksEnrichedOrigin === 'gemini_search' ||
      secondary.picksEnrichedOrigin === 'wikipedia' ||
      secondary.picksEnrichedOrigin === 'future_picks') &&
    (primary.picksEnrichedOrigin === 'generic' || !primary.picksEnrichedOrigin) &&
    secondary.tradeBreakdown &&
    primary.tradeBreakdown
  ) {
    const secSidesByAbbr = new Map(secondary.tradeBreakdown.sides.map((s) => [s.teamAbbr, s]));
    const updatedSides = primary.tradeBreakdown.sides.map((primSide) => {
      const secSide = secSidesByAbbr.get(primSide.teamAbbr);
      if (!secSide) return primSide;
      const secResolvedRec = secSide.received.filter(
        (a) =>
          (a.kind === 'pick' || a.kind === 'draft_rights') &&
          (a.pickResolvedSource === 'gemini_search' ||
            a.pickResolvedSource === 'wikipedia' ||
            a.pickResolvedSource === 'future_picks')
      );
      const secResolvedSent = secSide.sent.filter(
        (a) =>
          (a.kind === 'pick' || a.kind === 'draft_rights') &&
          (a.pickResolvedSource === 'gemini_search' ||
            a.pickResolvedSource === 'wikipedia' ||
            a.pickResolvedSource === 'future_picks')
      );
      const received =
        secResolvedRec.length > 0
          ? [
              ...primSide.received.filter(
                (a) => !(a.kind === 'pick' && a.label === 'Consideración de Draft')
              ),
              ...secResolvedRec,
            ]
          : primSide.received;
      const sent =
        secResolvedSent.length > 0
          ? [
              ...primSide.sent.filter(
                (a) => !(a.kind === 'pick' && a.label === 'Consideración de Draft')
              ),
              ...secResolvedSent,
            ]
          : primSide.sent;
      return { ...primSide, received, sent };
    });
    primary = {
      ...primary,
      tradeBreakdown: recomputeTradeBreakdownTotals({
        ...primary.tradeBreakdown,
        sides: updatedSides,
      }),
      picksEnrichedOrigin: secondary.picksEnrichedOrigin,
    };
  }

  // Merge non-trade richer metadata (playerId, official salary, contractTerms, rawDescriptions, source='merged')
  if (primary.category !== 'trade') {
    const mergedPlayers = primary.players.map((p) => {
      const matchSec = secondary.players.find((sp) => transactionPlayersMatch(p, sp));
      if (!matchSec) return p;
      const useSecSalary =
        matchSec.salary2026_27 &&
        matchSec.salary2026_27 > 0 &&
        (!p.salary2026_27 ||
          (matchSec.salarySource === 'official' && p.salarySource !== 'official'));
      return {
        ...p,
        playerId: p.playerId || matchSec.playerId || null,
        espnId: p.espnId || matchSec.espnId || null,
        position: p.position || matchSec.position,
        salary2026_27: useSecSalary ? matchSec.salary2026_27 : p.salary2026_27,
        salarySource: useSecSalary ? matchSec.salarySource : p.salarySource,
        capPct: useSecSalary ? matchSec.capPct : p.capPct,
      };
    });
    primary.players = mergedPlayers;
    if (!primary.contractTerms && secondary.contractTerms) {
      primary.contractTerms = secondary.contractTerms;
    }
    if (
      (primary.source === 'nba_official' && secondary.source === 'espn') ||
      (primary.source === 'espn' && secondary.source === 'nba_official')
    ) {
      primary.source = 'merged';
      primary.sourceLabel = 'NBA.com + ESPN';
    }
  }

  // Combine rawDescriptions without duplicates
  const rawSet = new Set<string>(primary.rawDescriptions || []);
  for (const desc of secondary.rawDescriptions || []) {
    if (desc) rawSet.add(desc);
  }
  primary.rawDescriptions = Array.from(rawSet);

  // Preserve cached Gemini Spanish editorial synthesis across refreshes UNLESS picks were just upgraded or old summary still had generic wording
  const staleGenericPickSummary =
    /compensaci[oó]n de draft|consideraci[oó]n de draft/i.test(secondary.summaryEs || '') &&
    (primary.picksEnrichedOrigin === 'wikipedia' ||
      primary.picksEnrichedOrigin === 'future_picks' ||
      primary.picksEnrichedOrigin === 'gemini_search');
  const justUpgradedPicks =
    staleGenericPickSummary ||
    ((secondary.picksEnrichedOrigin === 'generic' || !secondary.picksEnrichedOrigin) &&
      (primary.picksEnrichedOrigin === 'future_picks' ||
        primary.picksEnrichedOrigin === 'wikipedia' ||
        primary.picksEnrichedOrigin === 'gemini_search'));

  if (
    !justUpgradedPicks &&
    secondary.summaryOrigin === 'gemini' &&
    primary.summaryOrigin !== 'gemini' &&
    secondary.category === primary.category
  ) {
    primary = {
      ...primary,
      headlineEs: secondary.headlineEs || primary.headlineEs,
      summaryEs: secondary.summaryEs || primary.summaryEs,
      summaryOrigin: 'gemini',
    };
  }

  return primary;
}

function extractTradeGroupKey(tx: NbaTransactionItem): string | null {
  const fromBreakdown = String(tx.tradeBreakdown?.tradeGroupId || '').trim().toLowerCase();
  if (fromBreakdown) return fromBreakdown.replace(/[^a-z0-9]+/g, '-');
  const idMatch = /^trade:\d{4}-\d{2}-\d{2}:(.+)$/i.exec(String(tx.id || ''));
  if (idMatch && idMatch[1]) return idMatch[1].toLowerCase().trim();
  return null;
}

function areTradesSemanticDuplicates(
  a: NbaTransactionItem,
  b: NbaTransactionItem
): boolean {
  if (a.category !== 'trade' || b.category !== 'trade') return false;
  if (a.id === b.id) return true;

  // Same official NBA.com GroupSort (even if NBA.com shifted TRANSACTION_DATE by 1–3 days)
  const gA = extractTradeGroupKey(a);
  const gB = extractTradeGroupKey(b);
  if (gA && gB && gA === gB) return true;

  const daysApart = dateDiffDays(a.date, b.date);
  if (daysApart > 4) return false;

  const teamsA = [...(a.teamsInvolved || [])].sort();
  const teamsB = [...(b.teamsInvolved || [])].sort();
  const overlapTeams = teamsA.filter((t) => teamsB.includes(t));
  if (overlapTeams.length < 2) return false;

  // Exact same team set within 3 days
  if (daysApart <= 3 && teamsA.length === teamsB.length && overlapTeams.length === teamsA.length) {
    return true;
  }

  // Multi-team overlap with at least one shared player moved
  const sharedPlayer = (a.players || []).some((pA) =>
    (b.players || []).some((pB) => transactionPlayersMatch(pA, pB))
  );
  return sharedPlayer;
}

/**
 * Eliminates exact AND semantic duplicates across NBA.com, ESPN, multi-player rows,
 * shifted trade dates, and legacy archived records while preserving the richest metadata & Gemini summaries.
 */
export function deduplicateTransactionsList(
  items: NbaTransactionItem[]
): NbaTransactionItem[] {
  const cleaned = (items || []).filter(
    (it) => Boolean(it && it.id) && !isBrokenLegacyGarbageTransaction(it)
  );

  // Separate trades vs non-trades for deterministic, order-independent semantic deduplication
  const tradeItems = cleaned.filter((it) => it.category === 'trade');
  const nonTradeItems = cleaned.filter((it) => it.category !== 'trade');

  // 1. Deduplicate trades
  const dedupedTrades: NbaTransactionItem[] = [];
  for (const tx of tradeItems) {
    const matchIdx = dedupedTrades.findIndex((ex) => areTradesSemanticDuplicates(ex, tx));
    if (matchIdx === -1) {
      dedupedTrades.push(tx);
    } else {
      dedupedTrades[matchIdx] = mergeDuplicatePair(dedupedTrades[matchIdx], tx);
    }
  }

  // 2. Deduplicate non-trade moves: process single-player official/merged rows BEFORE multi-player ESPN rows
  const orderedNonTrades = [...nonTradeItems].sort((a, b) => {
    const multiA = a.players.length > 1 ? 1 : 0;
    const multiB = b.players.length > 1 ? 1 : 0;
    if (multiA !== multiB) return multiA - multiB;
    const srcDiff = getSourcePriority(b.source) - getSourcePriority(a.source);
    if (srcDiff !== 0) return srcDiff;
    return b.date.localeCompare(a.date);
  });

  const dedupedNonTrades: NbaTransactionItem[] = [];
  for (const tx of orderedNonTrades) {
    // Exact ID match first
    const exactIdx = dedupedNonTrades.findIndex((ex) => ex.id === tx.id);
    if (exactIdx !== -1) {
      dedupedNonTrades[exactIdx] = mergeDuplicatePair(dedupedNonTrades[exactIdx], tx);
      continue;
    }

    // Multi-player row (e.g., ESPN "Waived A, B, C and D" or "Signed A and B to two-way contracts")
    if (tx.players.length > 1) {
      const coveredFlags = tx.players.map((p) => {
        const matchIdx = dedupedNonTrades.findIndex(
          (ex) =>
            ex.primaryTeamAbbr === tx.primaryTeamAbbr &&
            dateDiffDays(ex.date, tx.date) <= 3 &&
            areNonTradeCategoriesCompatible(ex.category, tx.category) &&
            ex.players.some((exP) => transactionPlayersMatch(exP, p))
        );
        if (matchIdx !== -1) {
          // Enrich the individual row with any missing info from the multi-player row
          if (
            dedupedNonTrades[matchIdx].source === 'nba_official' &&
            tx.source === 'espn'
          ) {
            dedupedNonTrades[matchIdx] = {
              ...dedupedNonTrades[matchIdx],
              source: 'merged',
              sourceLabel: 'NBA.com + ESPN',
              rawDescriptions: Array.from(
                new Set([
                  ...(dedupedNonTrades[matchIdx].rawDescriptions || []),
                  ...(tx.rawDescriptions || []),
                ])
              ),
            };
          }
          return true;
        }
        return false;
      });

      // If EVERY player in this multi-player ESPN row is already covered by individual rows, drop it!
      if (coveredFlags.every(Boolean)) {
        continue;
      }
      // If SOME players are already covered, trim the remaining list cleanly
      if (coveredFlags.some(Boolean)) {
        const remainingPlayers = tx.players.filter((_, idx) => !coveredFlags[idx]);
        if (remainingPlayers.length === 0) continue;
        dedupedNonTrades.push({
          ...tx,
          players: remainingPlayers,
        });
        continue;
      }
      dedupedNonTrades.push(tx);
      continue;
    }

    // Single-player (or 0-player mock fixture) semantic match
    const semIdx = dedupedNonTrades.findIndex((ex) => {
      if (ex.primaryTeamAbbr !== tx.primaryTeamAbbr) return false;
      if (dateDiffDays(ex.date, tx.date) > 3) return false;
      if (!areNonTradeCategoriesCompatible(ex.category, tx.category)) return false;
      if (tx.players.length > 0 && ex.players.length > 0) {
        return tx.players.some((p) =>
          ex.players.some((exP) => transactionPlayersMatch(exP, p))
        );
      }
      return (
        normalizeTransactionTextKey(ex.headlineEs) ===
        normalizeTransactionTextKey(tx.headlineEs)
      );
    });

    if (semIdx === -1) {
      dedupedNonTrades.push(tx);
    } else {
      dedupedNonTrades[semIdx] = mergeDuplicatePair(dedupedNonTrades[semIdx], tx);
    }
  }

  return sortTransactionsDesc([...dedupedTrades, ...dedupedNonTrades]);
}

export function mergeTransactionsArchive(
  archived: NbaTransactionItem[],
  fresh: NbaTransactionItem[]
): NbaTransactionItem[] {
  const byId = new Map<string, NbaTransactionItem>();
  for (const item of archived || []) {
    if (item && item.id) {
      byId.set(item.id, item);
    }
  }
  for (const item of fresh || []) {
    if (!item || !item.id) continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
      continue;
    }
    byId.set(item.id, mergeDuplicatePair(prev, item));
  }
  return deduplicateTransactionsList(Array.from(byId.values()));
}

export function computeTransactionsSummary(
  transactions: NbaTransactionItem[],
  referenceDateIso?: string
): LeagueTransactionsSummary {
  const todayIso =
    referenceDateIso || new Date().toISOString().slice(0, 10);
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);

  let tradesCount = 0;
  let extensionsCount = 0;
  let signingsCount = 0;
  let twoWayCount = 0;
  let waiversCount = 0;
  let optionsCount = 0;
  let last7DaysCount = 0;
  let last30DaysCount = 0;
  const activeTeams = new Set<string>();
  let latestDate: string | null = null;
  let earliestDate: string | null = null;

  for (const tx of transactions) {
    if (tx.category === 'trade') tradesCount += 1;
    else if (tx.category === 'extension') extensionsCount += 1;
    else if (tx.category === 'signing' || tx.category === 'conversion') signingsCount += 1;
    else if (tx.category === 'two_way') twoWayCount += 1;
    else if (tx.category === 'waiver') waiversCount += 1;
    else if (tx.category === 'option') optionsCount += 1;

    for (const abbr of tx.teamsInvolved || []) {
      activeTeams.add(abbr);
    }

    if (!latestDate || tx.date > latestDate) latestDate = tx.date;
    if (!earliestDate || tx.date < earliestDate) earliestDate = tx.date;

    const txMs = Date.parse(`${tx.date.slice(0, 10)}T00:00:00Z`);
    if (Number.isFinite(txMs) && Number.isFinite(todayMs)) {
      const diff = (todayMs - txMs) / 86_400_000;
      if (diff >= -1 && diff <= 7) last7DaysCount += 1;
      if (diff >= -1 && diff <= 30) last30DaysCount += 1;
    }
  }

  return {
    totalTransactions: transactions.length,
    tradesCount,
    extensionsCount,
    signingsCount,
    twoWayCount,
    waiversCount,
    optionsCount,
    last7DaysCount,
    last30DaysCount,
    teamsActiveCount: activeTeams.size,
    latestDate,
    earliestDate,
  };
}

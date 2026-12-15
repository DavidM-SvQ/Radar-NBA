import type {
  CbaTeamTier,
  LeagueContractsPayload,
  LeagueTradeExceptionsSummary,
  NbaTransactionItem,
  TradeExceptionCbaEligibility,
  TradeExceptionRecord,
  TradeExceptionUrgency,
} from '../types/nba';
import { NBA_TEAMS_MAP } from './teamLogos';

export const TPE_CBA_ALLOWANCE = 250_000;
export const TPE_ALERT_MIN_AMOUNT = 5_000_000;
export const TPE_ALERT_MAX_DAYS = 30;
export const TPE_CRITICAL_MAX_DAYS = 7;

export interface RawFanspoTradeException {
  id: string;
  amount: number;
  expiration: string;
  isActive?: boolean;
  exceptionType?: string;
  playerId?: string | null;
  playerName?: string | null;
  playerHeadshot?: string | null;
  fromTeamAbbr?: string | null;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const MONTHS_ES_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

function parseIsoUtcMs(isoDate: string): number | null {
  const clean = String(isoDate || '').slice(0, 10);
  if (!ISO_DATE_RE.test(clean)) return null;
  const [y, m, d] = clean.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d);
  return Number.isFinite(ms) ? ms : null;
}

export function extractIsoDateOnly(raw: string | null | undefined): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const head = s.slice(0, 10);
  if (ISO_DATE_RE.test(head)) return head;
  const parsed = Date.parse(s);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 10);
}

/**
 * Under NBA CBA Article VII, Section 6, standard Traded Player Exceptions expire
 * exactly one calendar year after creation. Handles leap-year Feb 29 -> Feb 28 safely.
 */
export function subtractOneYearIso(expirationIso: string): string {
  const clean = extractIsoDateOnly(expirationIso);
  if (!clean) return '';
  const [y, m, d] = clean.split('-').map(Number);
  const targetYear = y - 1;
  const isLeap =
    (targetYear % 4 === 0 && targetYear % 100 !== 0) || targetYear % 400 === 0;
  const safeDay = m === 2 && d === 29 && !isLeap ? 28 : d;
  return `${String(targetYear).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(
    safeDay
  ).padStart(2, '0')}`;
}

export function diffCalendarDaysIso(fromIso: string, toIso: string): number {
  const fromMs = parseIsoUtcMs(fromIso);
  const toMs = parseIsoUtcMs(toIso);
  if (fromMs === null || toMs === null) return 0;
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function formatTpeDateEs(isoDate: string): string {
  const clean = extractIsoDateOnly(isoDate);
  if (!clean) return '—';
  const [y, m, d] = clean.split('-').map(Number);
  const mon = MONTHS_ES_SHORT[(m || 1) - 1] || '';
  return `${String(d).padStart(2, '0')} ${mon} ${y}`;
}

export function computeTpeLifeRemainingPct(
  createdDate: string,
  expirationDate: string,
  referenceDateIso: string
): number {
  const totalDays = Math.max(1, diffCalendarDaysIso(createdDate, expirationDate));
  const remaining = diffCalendarDaysIso(referenceDateIso, expirationDate);
  if (remaining <= 0) return 0;
  if (remaining >= totalDays) return 100;
  return Math.round((remaining / totalDays) * 100);
}

export function classifyTradeExceptionUrgency(
  daysRemaining: number
): TradeExceptionUrgency {
  if (daysRemaining < 0) return 'expired';
  if (daysRemaining <= TPE_CRITICAL_MAX_DAYS) return 'expiring_7d';
  if (daysRemaining <= TPE_ALERT_MAX_DAYS) return 'expiring_30d';
  return 'ok';
}

export function classifyTradeExceptionEligibility(cbaTier: CbaTeamTier): {
  eligibility: TradeExceptionCbaEligibility;
  triggersFirstApronHardCap: boolean;
  noteEs: string;
} {
  if (cbaTier === 'second_apron') {
    return {
      eligibility: 'blocked_second_apron',
      triggersFirstApronHardCap: true,
      noteEs:
        'Bloqueada en 2º Apron: el CBA 2023 prohíbe usar excepciones de traspaso (TPE) previas.',
    };
  }
  if (cbaTier === 'first_apron') {
    return {
      eligibility: 'blocked_first_apron',
      triggersFirstApronHardCap: true,
      noteEs:
        'Bloqueada en 1er Apron: el CBA 2023 impide usar TPEs preexistentes al superar el 1er Apron.',
    };
  }
  if (cbaTier === 'under_cap' || cbaTier === 'under_floor') {
    return {
      eligibility: 'usable',
      triggersFirstApronHardCap: true,
      noteEs:
        'Utilizable operando sobre el Cap (hasta importe + $250K sin agregar). Usar una TPE previa activa Hard Cap al 1er Apron.',
    };
  }
  return {
    eligibility: 'usable',
    triggersFirstApronHardCap: true,
    noteEs:
      'Utilizable hasta importe + $250K sin agregar salarios. Usar una TPE previa activa Hard Cap al 1er Apron.',
  };
}

export function buildTradeExceptionOriginSummaryEs(params: {
  teamAbbr: string;
  originPlayerName: string | null;
  originFromTeamAbbr: string | null;
  originFromTeamName: string | null;
}): string {
  const teamUpper = String(params.teamAbbr || '').toUpperCase();
  const fromUpper = String(params.originFromTeamAbbr || '').toUpperCase();
  const hasDistinctPartner = Boolean(
    fromUpper && fromUpper !== teamUpper && params.originFromTeamName
  );
  const cleanPlayer = String(params.originPlayerName || '').trim();

  if (cleanPlayer && hasDistinctPartner) {
    return `Traspaso de ${cleanPlayer} con ${params.originFromTeamName}`;
  }
  if (cleanPlayer) {
    return `Traspaso de ${cleanPlayer}`;
  }
  if (hasDistinctPartner) {
    return `Traspaso con ${params.originFromTeamName}`;
  }
  return 'Traspaso oficial NBA';
}

function normalizeLookupName(s: string | null | undefined): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchArchivedTradeForTpe(
  teamAbbr: string,
  createdDate: string,
  originPlayerName: string | null,
  originFromTeamAbbr: string | null,
  transactionsArchive?: NbaTransactionItem[]
): { tradeId: string; recoveredPlayerName: string | null } | null {
  if (!Array.isArray(transactionsArchive) || transactionsArchive.length === 0) {
    return null;
  }
  const teamUpper = teamAbbr.toUpperCase();
  const partnerUpper = originFromTeamAbbr ? originFromTeamAbbr.toUpperCase() : null;
  const targetNormName = normalizeLookupName(originPlayerName);

  let best: { tradeId: string; recoveredPlayerName: string | null; score: number } | null =
    null;

  for (const tx of transactionsArchive) {
    if (!tx || tx.category !== 'trade') continue;
    const teamsInvolved = Array.isArray(tx.teamsInvolved)
      ? tx.teamsInvolved.map((t) => String(t).toUpperCase())
      : [];
    if (!teamsInvolved.includes(teamUpper)) continue;

    const txDate = extractIsoDateOnly(tx.date);
    if (!txDate) continue;
    const dayGap = Math.abs(diffCalendarDaysIso(createdDate, txDate));
    if (dayGap > 5) continue;

    let score = 10 - dayGap;
    if (partnerUpper && partnerUpper !== teamUpper && teamsInvolved.includes(partnerUpper)) {
      score += 12;
    }

    let recoveredPlayerName: string | null = null;
    const sides = Array.isArray(tx.tradeBreakdown?.sides) ? tx.tradeBreakdown.sides : [];
    const ownSide = sides.find((s) => String(s.teamAbbr || '').toUpperCase() === teamUpper);

    if (targetNormName) {
      const txNames = [
        ...(ownSide?.sent || [])
          .filter((a) => a.kind === 'player')
          .map((a) => a.player?.name || a.label),
        ...(tx.players || []).map((p) => p.name),
      ];
      const exactHit = txNames.some((n) => normalizeLookupName(n) === targetNormName);
      if (exactHit) score += 25;
    } else if (ownSide) {
      const sentPlayers = (ownSide.sent || []).filter((a) => a.kind === 'player');
      if (sentPlayers.length === 1) {
        recoveredPlayerName = sentPlayers[0].player?.name || sentPlayers[0].label;
      }
    }

    if (score >= 18 && (!best || score > best.score)) {
      best = { tradeId: tx.id, recoveredPlayerName, score };
    }
  }

  return best
    ? { tradeId: best.tradeId, recoveredPlayerName: best.recoveredPlayerName }
    : null;
}

export function normalizeTeamTradeExceptions(params: {
  rawExceptions: RawFanspoTradeException[] | null | undefined;
  teamAbbr: string;
  teamName: string;
  conference: 'East' | 'West';
  cbaTier: CbaTeamTier;
  referenceDateIso: string;
  transactionsArchive?: NbaTransactionItem[];
}): TradeExceptionRecord[] {
  const {
    rawExceptions,
    teamAbbr,
    teamName,
    conference,
    cbaTier,
    referenceDateIso,
    transactionsArchive,
  } = params;
  if (!Array.isArray(rawExceptions) || rawExceptions.length === 0) return [];

  const teamUpper = String(teamAbbr || '').toUpperCase();
  const eligibilityInfo = classifyTradeExceptionEligibility(cbaTier);
  const seenIds = new Set<string>();
  const out: TradeExceptionRecord[] = [];

  for (const raw of rawExceptions) {
    if (!raw || typeof raw !== 'object') continue;
    const exType = String(raw.exceptionType || 'trade').trim().toLowerCase();
    // Strictly keep Traded Player Exceptions ("trade"), excluding MLE, Bi-Annual, Room, etc.
    if (exType !== 'trade') continue;
    if (raw.isActive === false) continue;

    const amount = Math.round(Number(raw.amount) || 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const expirationDate = extractIsoDateOnly(raw.expiration);
    if (!expirationDate) continue;

    const daysRemaining = diffCalendarDaysIso(referenceDateIso, expirationDate);
    if (daysRemaining < 0) continue;

    const createdDate = subtractOneYearIso(expirationDate);
    const urgency = classifyTradeExceptionUrgency(daysRemaining);

    const rawPid = String(raw.playerId || '').trim();
    const validPlayerId = rawPid && rawPid !== '0' ? rawPid : null;
    let originPlayerName =
      validPlayerId && raw.playerName ? String(raw.playerName).trim() : null;
    if (originPlayerName && /^unknown$/i.test(originPlayerName)) {
      originPlayerName = null;
    }

    const fromAbbrRaw = String(raw.fromTeamAbbr || '').trim().toUpperCase();
    const validFromAbbr =
      fromAbbrRaw && NBA_TEAMS_MAP[fromAbbrRaw] ? fromAbbrRaw : null;
    const originFromTeamName =
      validFromAbbr && NBA_TEAMS_MAP[validFromAbbr]
        ? NBA_TEAMS_MAP[validFromAbbr].name
        : null;

    const txMatch = matchArchivedTradeForTpe(
      teamUpper,
      createdDate,
      originPlayerName,
      validFromAbbr,
      transactionsArchive
    );
    if (!originPlayerName && txMatch?.recoveredPlayerName) {
      originPlayerName = txMatch.recoveredPlayerName;
    }

    const safeId =
      String(raw.id || '').trim() ||
      `tpe:${teamUpper}:${validPlayerId || '0'}:${expirationDate}:${amount}`;
    if (seenIds.has(safeId)) continue;
    seenIds.add(safeId);

    const safeHeadshot =
      validPlayerId &&
      raw.playerHeadshot &&
      /^https:\/\/(?:cdn\.nba\.com|ak-static\.cms\.nba\.com|a\.espncdn\.com)\//i.test(
        String(raw.playerHeadshot)
      )
        ? String(raw.playerHeadshot)
        : undefined;

    out.push({
      id: safeId,
      teamAbbr: teamUpper,
      teamName,
      conference,
      amount,
      expirationDate,
      createdDate,
      daysRemaining,
      urgency,
      originPlayerId: validPlayerId,
      originPlayerName,
      originPlayerHeadshot: safeHeadshot,
      originFromTeamAbbr: validFromAbbr && validFromAbbr !== teamUpper ? validFromAbbr : null,
      originFromTeamName:
        validFromAbbr && validFromAbbr !== teamUpper ? originFromTeamName : null,
      originSummaryEs: buildTradeExceptionOriginSummaryEs({
        teamAbbr: teamUpper,
        originPlayerName,
        originFromTeamAbbr: validFromAbbr,
        originFromTeamName,
      }),
      originTradeId: txMatch?.tradeId || null,
      cbaTier,
      cbaEligibility: eligibilityInfo.eligibility,
      triggersFirstApronHardCap: eligibilityInfo.triggersFirstApronHardCap,
      cbaEligibilityNoteEs: eligibilityInfo.noteEs,
      source: 'fanspo_official',
    });
  }

  out.sort((a, b) => {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return a.daysRemaining - b.daysRemaining;
  });

  return out;
}

export function flattenLeagueTradeExceptions(
  contractsPayload: LeagueContractsPayload | null | undefined
): TradeExceptionRecord[] {
  if (!contractsPayload || !Array.isArray(contractsPayload.teams)) return [];
  const all: TradeExceptionRecord[] = [];
  for (const team of contractsPayload.teams) {
    if (Array.isArray(team.tradeExceptions)) {
      for (const tpe of team.tradeExceptions) {
        if (tpe && tpe.amount > 0 && tpe.urgency !== 'expired') {
          all.push(tpe);
        }
      }
    }
  }
  all.sort((a, b) => {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return a.daysRemaining - b.daysRemaining;
  });
  return all;
}

export function summarizeLeagueTradeExceptions(
  allExceptions: TradeExceptionRecord[]
): LeagueTradeExceptionsSummary {
  const active = allExceptions.filter((e) => e.amount > 0 && e.urgency !== 'expired');
  const teamSet = new Set<string>();
  let totalActiveAmount = 0;
  let usableCount = 0;
  let usableAmount = 0;
  let blockedByApronCount = 0;
  let expiringSoon30dCount = 0;
  let expiringCritical7dCount = 0;
  let alertCandidatesCount = 0;
  let largest: TradeExceptionRecord | null = null;

  for (const ex of active) {
    teamSet.add(ex.teamAbbr);
    totalActiveAmount += ex.amount;
    if (ex.cbaEligibility === 'usable') {
      usableCount += 1;
      usableAmount += ex.amount;
    } else {
      blockedByApronCount += 1;
    }
    if (ex.daysRemaining >= 0 && ex.daysRemaining <= TPE_ALERT_MAX_DAYS) {
      expiringSoon30dCount += 1;
      if (ex.daysRemaining <= TPE_CRITICAL_MAX_DAYS) {
        expiringCritical7dCount += 1;
      }
      if (ex.amount >= TPE_ALERT_MIN_AMOUNT) {
        alertCandidatesCount += 1;
      }
    }
    if (!largest || ex.amount > largest.amount) {
      largest = ex;
    }
  }

  return {
    totalActiveCount: active.length,
    teamsWithExceptionsCount: teamSet.size,
    totalActiveAmount,
    usableCount,
    usableAmount,
    blockedByApronCount,
    expiringSoon30dCount,
    expiringCritical7dCount,
    alertCandidatesCount,
    largestException: largest
      ? {
          id: largest.id,
          teamAbbr: largest.teamAbbr,
          teamName: largest.teamName,
          amount: largest.amount,
          originPlayerName: largest.originPlayerName,
          expirationDate: largest.expirationDate,
          daysRemaining: largest.daysRemaining,
        }
      : null,
  };
}

export function getExpiringTradeExceptionAlerts(
  allExceptions: TradeExceptionRecord[],
  minAmount: number = TPE_ALERT_MIN_AMOUNT,
  maxDays: number = TPE_ALERT_MAX_DAYS
): TradeExceptionRecord[] {
  return allExceptions
    .filter(
      (ex) =>
        ex.amount >= minAmount &&
        ex.daysRemaining >= 0 &&
        ex.daysRemaining <= maxDays &&
        ex.urgency !== 'expired'
    )
    .sort((a, b) => {
      if (a.daysRemaining !== b.daysRemaining) return a.daysRemaining - b.daysRemaining;
      return b.amount - a.amount;
    });
}

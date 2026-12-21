import type {
  CbaSeasonThresholds,
  CbaTeamTier,
  FutureDraftPickItem,
  NbaTransactionItem,
  PlayerContractRecord,
  TeamCapSheet,
  TeamFutureDraftInventory,
  TradeExceptionRecord,
  TransactionPlayerRef,
} from '../types/nba';
import { formatSalaryCompact, formatSalaryShort, formatSignedSalaryShort } from './contractsClient';
import { TPE_CBA_ALLOWANCE } from './tradeExceptionsEngine';

export interface TradeIncomingItem {
  player: PlayerContractRecord;
  fromTeamIdx: number;
  fromAbbr: string;
  effectiveIncomingSalary: number;
  kickerBonus: number;
  assignedTpeId?: string;
  assignedTpeLabel?: string;
}

export interface TradeTpeUsageItem {
  tpe: TradeExceptionRecord;
  absorbedPlayers: TradeIncomingItem[];
  totalAbsorbedSalary: number;
  maxAllowedByTpe: number;
  remainingTpeAfterUse: number;
  isValid: boolean;
  errorEs?: string;
}

export interface TradeIncomingPickItem {
  pick: FutureDraftPickItem;
  fromTeamIdx: number;
  fromAbbr: string;
}

export interface TradeTeamEvaluation {
  teamIdx: number;
  teamAbbr: string;
  teamName: string;
  teamSheet: TeamCapSheet | null;
  outgoingPlayers: PlayerContractRecord[];
  incomingItems: TradeIncomingItem[];
  outgoingPicks: FutureDraftPickItem[];
  incomingPicks: TradeIncomingPickItem[];
  usedTradeExceptions: TradeTpeUsageItem[];
  tpeAbsorbedSalary: number;
  hardCappedAtFirstApron: boolean;
  netFirstRoundDelta: number;
  netSecondRoundDelta: number;
  totalOutgoingSalary: number;
  totalIncomingSalary: number;
  totalEffectiveIncomingSalary: number;
  maxAllowedIncomingSalary: number;
  salaryDelta: number;
  prePayroll: number;
  postPayroll: number;
  preTier: CbaTeamTier;
  postTier: CbaTeamTier;
  preTaxBill: number;
  postTaxBill: number;
  taxBillDelta: number;
  payrollDelta2728: number;
  rosterDelta: number;
  postStandardRosterCount: number;
  isCbaValid: boolean;
  appliedRuleEs: string;
  violationsEs: string[];
  warningsEs: string[];
  // Sporting deltas
  ptsDelta: number;
  rebDelta: number;
  astDelta: number;
  minDelta: number;
  impactDelta: number;
}

export interface MultiTeamTradeEvaluation {
  teamCount: number;
  strictMode: boolean;
  hasAnyPlayers: boolean;
  isOverallValid: boolean;
  totalPlayersMoved: number;
  totalPicksMoved: number;
  totalSalaryMoved: number;
  totalViolations: number;
  teamResults: TradeTeamEvaluation[];
  editorialVerdictEs: string;
}

export interface DidacticTradePreset {
  id: string;
  label: string;
  description: string;
  teamCount: 2 | 3 | 4;
  strictMode: boolean;
  teams: [string, string, string, string];
  outgoingByIdx: Record<number, string[]>;
  destinations: Record<string, number>;
}

export function classifyPayrollCbaTier(
  payroll: number,
  th: CbaSeasonThresholds
): CbaTeamTier {
  if (payroll >= th.secondApron) return 'second_apron';
  if (payroll >= th.firstApron) return 'first_apron';
  if (payroll >= th.luxuryTax) return 'luxury_tax';
  if (payroll >= th.salaryCap) return 'over_cap';
  if (payroll >= th.salaryFloor) return 'under_cap';
  return 'under_floor';
}

/**
 * Progressive NBA CBA 2023 Luxury Tax estimator (indexed ~$5.7M brackets for 2026-27).
 * Uses standard non-repeater schedule as baseline reference.
 */
export function estimateLuxuryTaxBill(
  payroll: number,
  th: CbaSeasonThresholds
): number {
  const excess = payroll - th.luxuryTax;
  if (excess <= 0) return 0;

  const bracketSize = 5_700_000;
  const rates = [1.5, 1.75, 2.5, 3.25, 3.75, 4.25, 4.75, 5.25];
  let remaining = excess;
  let totalTax = 0;
  let idx = 0;

  while (remaining > 0) {
    const chunk = Math.min(remaining, bracketSize);
    const rate = idx < rates.length ? rates[idx] : rates[rates.length - 1] + (idx - rates.length + 1) * 0.5;
    totalTax += chunk * rate;
    remaining -= chunk;
    idx += 1;
  }

  return Math.round(totalTax);
}

function getEffectiveIncomingSalary(player: PlayerContractRecord): {
  effective: number;
  kickerBonus: number;
} {
  const base = player.incomingTradeValue || player.salary || 0;
  if (player.tradeKickerPct > 0 && base > 0) {
    const bonus = Math.round(base * (player.tradeKickerPct / 100));
    return { effective: base + bonus, kickerBonus: bonus };
  }
  return { effective: base, kickerBonus: 0 };
}

function getSeasonSalary(
  player: PlayerContractRecord,
  season: '2026-27' | '2027-28' | '2028-29' | '2029-30'
): number {
  const slot = player.yearlySalaries?.find((y) => y.season === season);
  if (slot && typeof slot.salary === 'number' && Number.isFinite(slot.salary)) {
    return slot.salary;
  }
  return season === '2026-27' ? player.salary || 0 : 0;
}

/**
 * Evaluates a 2-, 3-, or 4-team NBA trade against CBA 2023 (2026-27 season) rules:
 * - Cap Space absorption (postPayroll <= salaryCap)
 * - Manual Traded Player Exception (TPE) absorption (<= TPE + $250K, non-aggregable, blocked in 1st/2nd Apron, Hard Cap at 1st Apron)
 * - Standard Over-Cap / Tax matching tiers (200% + $250K / +$8.5M cushion / 125% + $250K)
 * - Minimum Salary Exception (minimum contracts exempt from matching)
 * - 1st Apron strict 100% matching + Hard Wall (cannot cross 1st Apron by taking back more salary)
 * - 2nd Apron strict 100% matching + Anti-Aggregation rule (cannot combine 2+ outgoing salaries for 1 larger incoming contract)
 * - Trade Kicker adjustment, Two-Way contract warning, Trade Restriction notice, and 14-15 standard roster advisory
 */
export function evaluateMultiTeamTrade(params: {
  teamCount: 2 | 3 | 4;
  strictMode: boolean;
  tradeTeams: [string, string, string, string];
  outgoingPlayerIds: Record<number, Set<string>>;
  playerDestinations: Record<string, number>;
  outgoingPickIds?: Record<number, Set<string>>;
  pickDestinations?: Record<string, number>;
  tpeAssignmentsByTeam?: Record<number, Record<string, string>>;
  futurePicksTeams?: TeamFutureDraftInventory[];
  teamsList: TeamCapSheet[];
  thresholds: CbaSeasonThresholds;
}): MultiTeamTradeEvaluation {
  const {
    teamCount,
    strictMode,
    tradeTeams,
    outgoingPlayerIds,
    playerDestinations,
    outgoingPickIds = {},
    pickDestinations = {},
    tpeAssignmentsByTeam = {},
    futurePicksTeams = [],
    teamsList,
    thresholds,
  } = params;

  const byAbbr = new Map<string, TeamCapSheet>();
  for (const t of teamsList) {
    byAbbr.set(t.teamAbbr.toUpperCase(), t);
  }

  const picksInventoryByAbbr = new Map<string, TeamFutureDraftInventory>();
  for (const inv of futurePicksTeams) {
    picksInventoryByAbbr.set(inv.teamAbbr.toUpperCase(), inv);
  }

  // First pass: resolve outgoing players and picks per active team slot
  const outgoingByTeam: Record<number, PlayerContractRecord[]> = {};
  const outgoingPicksByTeam: Record<number, FutureDraftPickItem[]> = {};
  for (let i = 0; i < teamCount; i++) {
    const abbr = tradeTeams[i];
    const sheet = byAbbr.get(abbr?.toUpperCase() || '') || null;
    const selectedIds = outgoingPlayerIds[i] || new Set<string>();
    outgoingByTeam[i] = sheet
      ? sheet.players.filter((p) => selectedIds.has(p.id))
      : [];

    const inv = picksInventoryByAbbr.get(abbr?.toUpperCase() || '') || null;
    const selectedPicks = outgoingPickIds[i] || new Set<string>();
    outgoingPicksByTeam[i] = inv
      ? inv.picks.filter((pk) => pk.isControlled && selectedPicks.has(pk.id))
      : [];
  }

  // Second pass: resolve incoming players and picks per active team slot
  const incomingByTeam: Record<number, TradeIncomingItem[]> = {};
  const incomingPicksByTeam: Record<number, TradeIncomingPickItem[]> = {};
  for (let i = 0; i < teamCount; i++) {
    incomingByTeam[i] = [];
    incomingPicksByTeam[i] = [];
  }

  for (let srcIdx = 0; srcIdx < teamCount; srcIdx++) {
    const srcAbbr = tradeTeams[srcIdx];
    const outList = outgoingByTeam[srcIdx] || [];
    for (const player of outList) {
      let destIdx: number;
      if (teamCount === 2) {
        destIdx = srcIdx === 0 ? 1 : 0;
      } else {
        const assigned = playerDestinations[player.id];
        if (
          typeof assigned === 'number' &&
          assigned >= 0 &&
          assigned < teamCount &&
          assigned !== srcIdx
        ) {
          destIdx = assigned;
        } else {
          destIdx = (srcIdx + 1) % teamCount;
        }
      }
      const { effective, kickerBonus } = getEffectiveIncomingSalary(player);
      incomingByTeam[destIdx].push({
        player,
        fromTeamIdx: srcIdx,
        fromAbbr: srcAbbr,
        effectiveIncomingSalary: effective,
        kickerBonus,
      });
    }

    const outPickList = outgoingPicksByTeam[srcIdx] || [];
    for (const pick of outPickList) {
      let destIdx: number;
      if (teamCount === 2) {
        destIdx = srcIdx === 0 ? 1 : 0;
      } else {
        const assigned = pickDestinations[pick.id];
        if (
          typeof assigned === 'number' &&
          assigned >= 0 &&
          assigned < teamCount &&
          assigned !== srcIdx
        ) {
          destIdx = assigned;
        } else {
          destIdx = (srcIdx + 1) % teamCount;
        }
      }
      incomingPicksByTeam[destIdx].push({
        pick,
        fromTeamIdx: srcIdx,
        fromAbbr: srcAbbr,
      });
    }
  }

  const teamResults: TradeTeamEvaluation[] = [];
  let totalPlayersMoved = 0;
  let totalPicksMoved = 0;
  let totalSalaryMoved = 0;
  let totalViolations = 0;

  for (let teamIdx = 0; teamIdx < teamCount; teamIdx++) {
    const abbr = tradeTeams[teamIdx];
    const sheet = byAbbr.get(abbr?.toUpperCase() || '') || null;
    const inv = picksInventoryByAbbr.get(abbr?.toUpperCase() || '') || null;
    const outgoingPlayers = outgoingByTeam[teamIdx] || [];
    const incomingItems = incomingByTeam[teamIdx] || [];
    const outgoingPicks = outgoingPicksByTeam[teamIdx] || [];
    const incomingPicks = incomingPicksByTeam[teamIdx] || [];

    totalPlayersMoved += outgoingPlayers.length;
    totalPicksMoved += outgoingPicks.length;

    const netFirstRoundDelta =
      incomingPicks.filter((ip) => ip.pick.round === 1).length -
      outgoingPicks.filter((op) => op.round === 1).length;
    const netSecondRoundDelta =
      incomingPicks.filter((ip) => ip.pick.round === 2).length -
      outgoingPicks.filter((op) => op.round === 2).length;

    const totalOutgoingSalary = outgoingPlayers.reduce(
      (sum, p) => sum + (p.outgoingTradeValue || p.salary || 0),
      0
    );
    const totalIncomingSalary = incomingItems.reduce(
      (sum, item) => sum + (item.player.salary || 0),
      0
    );
    const totalEffectiveIncomingSalary = incomingItems.reduce(
      (sum, item) => sum + item.effectiveIncomingSalary,
      0
    );

    totalSalaryMoved += totalOutgoingSalary;

    const prePayroll = sheet?.activePayroll || 0;
    const salaryDelta = totalEffectiveIncomingSalary - totalOutgoingSalary;
    const postPayroll = Math.max(0, prePayroll + salaryDelta);
    const preTier = sheet?.cbaTier || classifyPayrollCbaTier(prePayroll, thresholds);
    const postTier = classifyPayrollCbaTier(postPayroll, thresholds);

    // Resolve manual Trade Exception (TPE) assignments for this team's incoming players
    const availableTpes = Array.isArray(sheet?.tradeExceptions)
      ? sheet.tradeExceptions.filter((ex) => ex.amount > 0 && ex.urgency !== 'expired')
      : [];
    const tpeById = new Map<string, TradeExceptionRecord>(
      availableTpes.map((ex) => [ex.id, ex])
    );
    const teamTpeMap = tpeAssignmentsByTeam[teamIdx] || {};
    const playersByTpeId = new Map<string, TradeIncomingItem[]>();
    const tpeAssignedPlayerIds = new Set<string>();

    for (const item of incomingItems) {
      const assignedId = teamTpeMap[item.player.id];
      if (!assignedId) continue;
      const tpe = tpeById.get(assignedId);
      if (!tpe) continue;
      item.assignedTpeId = tpe.id;
      item.assignedTpeLabel = tpe.originPlayerName
        ? `TPE ${tpe.originPlayerName} (${formatSalaryCompact(tpe.amount)})`
        : `TPE ${formatSalaryCompact(tpe.amount)}`;
      tpeAssignedPlayerIds.add(item.player.id);
      const bucket = playersByTpeId.get(tpe.id) || [];
      bucket.push(item);
      playersByTpeId.set(tpe.id, bucket);
    }

    const usedTradeExceptions: TradeTpeUsageItem[] = [];
    let tpeAbsorbedSalary = 0;

    // Exclude Minimum Salary Exception players AND TPE-assigned players from standard salary matching
    const nonMinIncomingSalary = incomingItems.reduce((sum, item) => {
      if (tpeAssignedPlayerIds.has(item.player.id)) return sum;
      const isMinExempt =
        item.player.minimumSalaryException ||
        item.player.isTwoWay ||
        item.effectiveIncomingSalary <= thresholds.veteranMinimum;
      return isMinExempt ? sum : sum + item.effectiveIncomingSalary;
    }, 0);

    const preTaxBill = estimateLuxuryTaxBill(prePayroll, thresholds);
    const postTaxBill = estimateLuxuryTaxBill(postPayroll, thresholds);
    const taxBillDelta = postTaxBill - preTaxBill;

    const out2728 = outgoingPlayers.reduce((s, p) => s + getSeasonSalary(p, '2027-28'), 0);
    const in2728 = incomingItems.reduce((s, i) => s + getSeasonSalary(i.player, '2027-28'), 0);
    const payrollDelta2728 = in2728 - out2728;

    const outStdCount = outgoingPlayers.filter((p) => !p.isTwoWay).length;
    const inStdCount = incomingItems.filter((i) => !i.player.isTwoWay).length;
    const rosterDelta = inStdCount - outStdCount;
    const postStandardRosterCount = (sheet?.standardContractsCount || 0) + rosterDelta;

    // Sporting deltas
    const ptsDelta =
      incomingItems.reduce((s, i) => s + i.player.pointsPg, 0) -
      outgoingPlayers.reduce((s, p) => s + p.pointsPg, 0);
    const rebDelta =
      incomingItems.reduce((s, i) => s + i.player.reboundsPg, 0) -
      outgoingPlayers.reduce((s, p) => s + p.reboundsPg, 0);
    const astDelta =
      incomingItems.reduce((s, i) => s + i.player.assistsPg, 0) -
      outgoingPlayers.reduce((s, p) => s + p.assistsPg, 0);
    const minDelta =
      incomingItems.reduce((s, i) => s + i.player.minutesPg, 0) -
      outgoingPlayers.reduce((s, p) => s + p.minutesPg, 0);
    const impactDelta =
      incomingItems.reduce((s, i) => s + i.player.sportingImpactScore, 0) -
      outgoingPlayers.reduce((s, p) => s + p.sportingImpactScore, 0);

    // CBA Validation Rules
    const violationsEs: string[] = [];
    const warningsEs: string[] = [];
    let appliedRuleEs = 'Sin jugadores seleccionados para esta franquicia.';
    let maxAllowedIncomingSalary = totalOutgoingSalary;
    let hardCappedAtFirstApron = false;

    const hasSalaryActivity = outgoingPlayers.length > 0 || incomingItems.length > 0;
    const hasPickActivity = outgoingPicks.length > 0 || incomingPicks.length > 0;

    if (hasPickActivity && !hasSalaryActivity) {
      appliedRuleEs =
        'Intercambio exclusivo de rondas del Draft ($0 de salario computable en CBA; sujeto a Regla Ted Stepien).';
    }

    if (hasSalaryActivity && sheet) {
      // 0) Validate manual TPE assignments first (CBA 2023 Article VII, Section 6)
      if (playersByTpeId.size > 0) {
        hardCappedAtFirstApron = true;
        const isApronBlocked =
          preTier === 'first_apron' || preTier === 'second_apron';

        for (const [tpeId, absorbedPlayers] of playersByTpeId.entries()) {
          const tpe = tpeById.get(tpeId)!;
          const totalAbsorbed = absorbedPlayers.reduce(
            (s, i) => s + i.effectiveIncomingSalary,
            0
          );
          const maxAllowedByTpe = tpe.amount + TPE_CBA_ALLOWANCE;
          const remainingTpeAfterUse = Math.max(0, tpe.amount - totalAbsorbed);
          tpeAbsorbedSalary += totalAbsorbed;

          if (isApronBlocked) {
            const tierLabel = preTier === 'second_apron' ? '2º Apron' : '1er Apron';
            const errorEs = `Bloqueada en ${tierLabel}: el CBA 2023 prohíbe usar TPEs preexistentes.`;
            usedTradeExceptions.push({
              tpe,
              absorbedPlayers,
              totalAbsorbedSalary: totalAbsorbed,
              maxAllowedByTpe,
              remainingTpeAfterUse,
              isValid: false,
              errorEs,
            });
            violationsEs.push(
              `Equipo sobre el ${tierLabel}: el CBA 2023 prohíbe utilizar la TPE de ${formatSalaryShort(tpe.amount)} (${tpe.originSummaryEs}).`
            );
          } else if (totalAbsorbed > maxAllowedByTpe) {
            const excess = totalAbsorbed - maxAllowedByTpe;
            const names = absorbedPlayers.map((p) => p.player.name).join(', ');
            const errorEs = `Excede la TPE (${formatSalaryShort(maxAllowedByTpe)}) por ${formatSalaryShort(excess)}.`;
            usedTradeExceptions.push({
              tpe,
              absorbedPlayers,
              totalAbsorbedSalary: totalAbsorbed,
              maxAllowedByTpe,
              remainingTpeAfterUse: 0,
              isValid: false,
              errorEs,
            });
            violationsEs.push(
              `TPE insuficiente (${formatSalaryShort(tpe.amount)} + $250K = ${formatSalaryShort(maxAllowedByTpe)}): ${names} suma ${formatSalaryShort(totalAbsorbed)} (sobran ${formatSalaryShort(excess)}). Una TPE no puede combinarse con salarios salientes ni con otra TPE.`
            );
          } else {
            usedTradeExceptions.push({
              tpe,
              absorbedPlayers,
              totalAbsorbedSalary: totalAbsorbed,
              maxAllowedByTpe,
              remainingTpeAfterUse,
              isValid: true,
            });
          }
        }

        warningsEs.push(
          `Hard Cap activado al 1er Apron (${formatSalaryShort(thresholds.firstApron)}): al usar una TPE previa, ${abbr} no puede superar el 1er Apron durante toda la temporada.`
        );

        if (preTier === 'under_cap' || preTier === 'under_floor') {
          warningsEs.push(
            `Nota CBA: ${abbr} parte bajo el Salary Cap; mantener una TPE activa requiere operar sobre el Cap (o absorber directamente con Cap Space).`
          );
        }

        if (!isApronBlocked && postPayroll > thresholds.firstApron) {
          const overFirstApron = postPayroll - thresholds.firstApron;
          violationsEs.push(
            `Incumple el Hard Cap del 1er Apron: usar una TPE fija el techo absoluto en ${formatSalaryShort(thresholds.firstApron)}, pero la nómina resultante sube a ${formatSalaryShort(postPayroll)} (+${formatSalaryShort(overFirstApron)}).`
          );
        }
      }

      // 1) Check Two-Way contracts included
      const twoWayOut = outgoingPlayers.filter((p) => p.isTwoWay);
      const twoWayIn = incomingItems.filter((i) => i.player.isTwoWay);
      if (twoWayOut.length > 0 || twoWayIn.length > 0) {
        warningsEs.push(
          'Incluye contratos Two-Way: no cuentan para el emparejamiento salarial oficial y rara vez se traspasan directamente.'
        );
      }

      // 2) Check trade restrictions & trade kickers
      const restrictedPlayers = [
        ...outgoingPlayers.filter((p) => p.tradeRestriction),
        ...incomingItems.filter((i) => i.player.tradeRestriction).map((i) => i.player),
      ];
      if (restrictedPlayers.length > 0) {
        const names = restrictedPlayers.map((p) => p.name).join(', ');
        warningsEs.push(
          `Cláusula o restricción temporal de traspaso activa en: ${names} (requiere consentimiento o ventana abierta).`
        );
      }

      const kickerItems = incomingItems.filter((i) => i.kickerBonus > 0);
      if (kickerItems.length > 0) {
        const summaryKicker = kickerItems
          .map((k) => `${k.player.name} (+${formatSalaryCompact(k.kickerBonus)})`)
          .join(', ');
        warningsEs.push(
          `Trade Kicker aplicado al salario entrante: ${summaryKicker}.`
        );
      }

      // 3) Standard roster bounds advisory
      if (postStandardRosterCount > 15) {
        warningsEs.push(
          `La plantilla estándar subiría a ${postStandardRosterCount} contratos (máximo NBA: 15); obligaría a cortar a ${postStandardRosterCount - 15} jugador(es).`
        );
      } else if (postStandardRosterCount < 12 && sheet.standardContractsCount >= 12) {
        warningsEs.push(
          `La plantilla estándar bajaría a ${postStandardRosterCount} jugadores (mínimo NBA: 14); habría que completar huecos con mínimos.`
        );
      }

      // 4) Determine exact CBA salary matching ceiling for non-TPE incoming salary
      const validTpeCapacityTotal = usedTradeExceptions
        .filter((u) => u.isValid)
        .reduce((sum, u) => sum + u.maxAllowedByTpe, 0);

      if (postPayroll <= thresholds.salaryCap) {
        // Absorbing via Cap Space
        const capRoomBeforeTrade = Math.max(0, thresholds.salaryCap - prePayroll);
        maxAllowedIncomingSalary = totalOutgoingSalary + capRoomBeforeTrade;
        appliedRuleEs =
          usedTradeExceptions.length > 0
            ? `Absorción con TPE (${formatSalaryShort(tpeAbsorbedSalary)}) y margen bajo Salary Cap (${formatSalaryShort(thresholds.salaryCap)}).`
            : `Absorción con Cap Space: la nómina resultante (${formatSalaryShort(postPayroll)}) queda bajo el Salary Cap (${formatSalaryShort(thresholds.salaryCap)}).`;
      } else if (preTier === 'second_apron' || postTier === 'second_apron') {
        // Second Apron strict wall
        const startsBelowSecond = preTier !== 'second_apron';
        const roomToSecondApron = Math.max(0, thresholds.secondApron - prePayroll);
        maxAllowedIncomingSalary = startsBelowSecond
          ? Math.max(totalOutgoingSalary, totalOutgoingSalary + roomToSecondApron)
          : totalOutgoingSalary;

        if (preTier === 'second_apron') {
          appliedRuleEs =
            'Regla del 2º Apron: emparejamiento 100% estricto (entrante ≤ saliente), prohibición de agregar contratos y sin uso de TPE previas.';

          if (nonMinIncomingSalary > totalOutgoingSalary) {
            const excess = nonMinIncomingSalary - totalOutgoingSalary;
            violationsEs.push(
              `Excede el límite del 2º Apron por ${formatSalaryShort(excess)}: no puede recibir más salario (${formatSalaryShort(nonMinIncomingSalary)}) del que envía (${formatSalaryShort(totalOutgoingSalary)}).`
            );
          }

          // Anti-aggregation rule: cannot combine 2+ outgoing salaries to acquire 1 incoming player paid more than every individual outgoing player
          if (outgoingPlayers.length >= 2 && incomingItems.length >= 1) {
            const maxSingleOutgoing = Math.max(
              ...outgoingPlayers.map((p) => p.outgoingTradeValue || p.salary || 0)
            );
            const violatingIncoming = incomingItems.find(
              (item) =>
                !tpeAssignedPlayerIds.has(item.player.id) &&
                !item.player.minimumSalaryException &&
                item.effectiveIncomingSalary > thresholds.veteranMinimum &&
                item.effectiveIncomingSalary > maxSingleOutgoing
            );
            if (violatingIncoming) {
              violationsEs.push(
                `Prohibición de agregación (2º Apron): no puede sumar ${outgoingPlayers.length} salarios para absorber a ${violatingIncoming.player.name} (${formatSalaryShort(violatingIncoming.effectiveIncomingSalary)}), cuyo salario supera al mayor contrato individual saliente (${formatSalaryShort(maxSingleOutgoing)}).`
              );
            }
          }
        } else {
          // Crossed into 2nd Apron via trade
          appliedRuleEs =
            'Cruce al 2º Apron: el traspaso dispara la nómina sobre el 2º Apron; aplica emparejamiento 100% estricto.';
          if (nonMinIncomingSalary > totalOutgoingSalary) {
            const excess = nonMinIncomingSalary - totalOutgoingSalary;
            violationsEs.push(
              `Al cruzar el 2º Apron (${formatSalaryShort(thresholds.secondApron)}), el CBA prohíbe recibir más salario del enviado (exceso de ${formatSalaryShort(excess)}).`
            );
          }
        }
      } else if (preTier === 'first_apron' || postTier === 'first_apron') {
        // First Apron 100% matching wall
        maxAllowedIncomingSalary = totalOutgoingSalary;
        if (preTier === 'first_apron') {
          appliedRuleEs =
            'Regla del 1er Apron: emparejamiento 100% estricto (entrante ≤ saliente); sin uso de TPE previas.';
          if (nonMinIncomingSalary > totalOutgoingSalary) {
            const excess = nonMinIncomingSalary - totalOutgoingSalary;
            violationsEs.push(
              `Equipo sobre el 1er Apron: incumple la regla del 100% por ${formatSalaryShort(excess)} (recibe ${formatSalaryShort(nonMinIncomingSalary)} enviando ${formatSalaryShort(totalOutgoingSalary)}).`
            );
          }
        } else {
          // Started under 1st Apron, taking more salary crosses 1st Apron
          const allowedBeforeWall = Math.max(
            totalOutgoingSalary,
            thresholds.firstApron - (prePayroll - totalOutgoingSalary + tpeAbsorbedSalary)
          );
          maxAllowedIncomingSalary = allowedBeforeWall + validTpeCapacityTotal;
          appliedRuleEs =
            usedTradeExceptions.length > 0
              ? `Hard Cap del 1er Apron (${formatSalaryShort(thresholds.firstApron)}): al utilizar TPE, la nómina resultante no puede superar el 1er Apron.`
              : 'Muro del 1er Apron: un equipo por debajo del 1er Apron no puede superarlo absorbiendo más salario del que envía.';
          if (nonMinIncomingSalary > allowedBeforeWall) {
            const excess = nonMinIncomingSalary - allowedBeforeWall;
            violationsEs.push(
              `Este traspaso empuja la nómina sobre el 1er Apron (${formatSalaryShort(thresholds.firstApron)}) recibiendo más salario del saliente. Sobran ${formatSalaryShort(excess)}.`
            );
          }
        }
      } else {
        // Over Cap or Luxury Tax (staying below 1st Apron): Standard CBA 2023 Simultaneous Trade Exception + optional TPE leg
        let bracketLimit = 0;
        let bracketLabel = '';
        if (totalOutgoingSalary <= 0) {
          bracketLimit = 0;
          bracketLabel =
            usedTradeExceptions.length > 0
              ? 'Absorción directa vía Trade Exception (TPE)'
              : 'Sin salario saliente (solo absorbe mínimos, TPE o Cap Space)';
        } else if (totalOutgoingSalary <= 7_500_000) {
          bracketLimit = Math.round(totalOutgoingSalary * 2 + 250_000);
          bracketLabel = 'Tramo bajo CBA (200% + $250K)';
        } else if (totalOutgoingSalary <= 33_000_000) {
          bracketLimit = totalOutgoingSalary + 8_500_000;
          bracketLabel = 'Tramo medio CBA (+$8.5M de margen)';
        } else {
          bracketLimit = Math.round(totalOutgoingSalary * 1.25 + 250_000);
          bracketLabel = 'Tramo alto CBA (125% + $250K)';
        }

        // Also cannot cross 1st Apron if taking extra money (account for TPE absorbed salary in room to 1st Apron)
        const roomToFirstApronForStandard = Math.max(
          totalOutgoingSalary,
          thresholds.firstApron - (prePayroll - totalOutgoingSalary + tpeAbsorbedSalary)
        );
        const standardAllowed = Math.min(bracketLimit, roomToFirstApronForStandard);
        const capBeforeFirstApronTotal = Math.max(
          totalOutgoingSalary,
          thresholds.firstApron - (prePayroll - totalOutgoingSalary)
        );
        maxAllowedIncomingSalary = Math.min(
          standardAllowed + validTpeCapacityTotal,
          capBeforeFirstApronTotal
        );

        if (usedTradeExceptions.length > 0 && nonMinIncomingSalary === 0) {
          appliedRuleEs = `Absorción con Trade Exception (${formatSalaryShort(tpeAbsorbedSalary)} vía TPE; activa Hard Cap al 1er Apron de ${formatSalaryShort(thresholds.firstApron)}).`;
        } else if (usedTradeExceptions.length > 0) {
          appliedRuleEs = `${bracketLabel} + absorción TPE (${formatSalaryShort(tpeAbsorbedSalary)}): tope combinado ${formatSalaryShort(maxAllowedIncomingSalary)} (Hard Cap al 1er Apron).`;
        } else {
          appliedRuleEs = `${bracketLabel}: permite recibir hasta ${formatSalaryShort(maxAllowedIncomingSalary)} (sin cruzar el 1er Apron).`;
        }

        if (nonMinIncomingSalary > standardAllowed) {
          const excess = nonMinIncomingSalary - standardAllowed;
          violationsEs.push(
            `Supera el tope de emparejamiento salarial en ${formatSalaryShort(excess)} (recibe ${formatSalaryShort(nonMinIncomingSalary)} fuera de TPE frente al máximo legal de ${formatSalaryShort(standardAllowed)}).`
          );
        }
      }
    }

    // 5) NBA Ted Stepien Rule & 2nd Apron Frozen Pick check for outgoing future 1st-round picks
    if (outgoingPicks.length > 0 && inv) {
      const postFirstsByYear: Record<number, number> = { ...inv.firstsByYear };
      const touchedYears = new Set<number>();

      for (const op of outgoingPicks) {
        if (op.round === 1 && op.category !== 'swap_favorable') {
          postFirstsByYear[op.year] = Math.max(0, (postFirstsByYear[op.year] || 0) - 1);
          touchedYears.add(op.year);
        }
        if (preTier === 'second_apron' && op.round === 1 && op.year >= 2033 && op.category === 'own') {
          warningsEs.push(
            `Regla del 2º Apron (pick congelado): la propia 1ª ronda de ${op.year} de ${abbr} está sujeta a congelación CBA mientras permanezca sobre el 2º Apron.`
          );
        }
      }

      for (const ip of incomingPicks) {
        if (ip.pick.round === 1 && ip.pick.category !== 'swap_favorable') {
          postFirstsByYear[ip.pick.year] = (postFirstsByYear[ip.pick.year] || 0) + 1;
        }
      }

      const stepienPairs: string[] = [];
      const yearsSorted = [2027, 2028, 2029, 2030, 2031, 2032, 2033];
      for (let idx = 0; idx < yearsSorted.length - 1; idx++) {
        const y1 = yearsSorted[idx];
        const y2 = yearsSorted[idx + 1];
        if (!touchedYears.has(y1) && !touchedYears.has(y2)) continue;
        if ((postFirstsByYear[y1] || 0) <= 0 && (postFirstsByYear[y2] || 0) <= 0) {
          stepienPairs.push(`${y1} y ${y2}`);
        }
      }
      if (stepienPairs.length > 0) {
        violationsEs.push(
          `Incumple la Regla Ted Stepien: ${abbr} quedaría sin elecciones de 1ª ronda en Drafts consecutivos (${stepienPairs.join(', ')}).`
        );
      }
    }

    const isCbaValid = strictMode ? violationsEs.length === 0 : true;
    if (strictMode) {
      totalViolations += violationsEs.length;
    }

    teamResults.push({
      teamIdx,
      teamAbbr: abbr,
      teamName: sheet?.teamName || abbr,
      teamSheet: sheet,
      outgoingPlayers,
      incomingItems,
      outgoingPicks,
      incomingPicks,
      usedTradeExceptions,
      tpeAbsorbedSalary,
      hardCappedAtFirstApron,
      netFirstRoundDelta,
      netSecondRoundDelta,
      totalOutgoingSalary,
      totalIncomingSalary,
      totalEffectiveIncomingSalary,
      maxAllowedIncomingSalary,
      salaryDelta,
      prePayroll,
      postPayroll,
      preTier,
      postTier,
      preTaxBill,
      postTaxBill,
      taxBillDelta,
      payrollDelta2728,
      rosterDelta,
      postStandardRosterCount,
      isCbaValid,
      appliedRuleEs,
      violationsEs,
      warningsEs,
      ptsDelta,
      rebDelta,
      astDelta,
      minDelta,
      impactDelta,
    });
  }

  const hasAnyPlayers = totalPlayersMoved > 0 || totalPicksMoved > 0;
  const isOverallValid = hasAnyPlayers
    ? strictMode
      ? totalViolations === 0
      : true
    : true;

  // Build concise editorial verdict
  let editorialVerdictEs =
    'Selecciona jugadores o rondas del Draft (2027–2033) en al menos dos franquicias para validar el encaje CBA y medir el impacto deportivo.';
  if (hasAnyPlayers) {
    const teamAbbrs = teamResults.map((r) => r.teamAbbr).join(' ↔ ');
    const biggestPtsGainer = [...teamResults].sort((a, b) => b.ptsDelta - a.ptsDelta)[0];
    const biggestSaver = [...teamResults].sort((a, b) => a.salaryDelta - b.salaryDelta)[0];
    const picksSuffix =
      totalPicksMoved > 0
        ? ` y ${totalPicksMoved} ronda${totalPicksMoved > 1 ? 's' : ''} del Draft`
        : '';
    const totalTpesUsed = teamResults.reduce(
      (sum, r) => sum + r.usedTradeExceptions.length,
      0
    );
    const tpeSuffix =
      totalTpesUsed > 0
        ? ` con ${totalTpesUsed} TPE activa${totalTpesUsed > 1 ? 's' : ''}`
        : '';

    if (!strictMode) {
      editorialVerdictEs = `Simulación Sandbox (${teamAbbrs}): ${totalPlayersMoved} jugadores${picksSuffix}${tpeSuffix} y ${formatSalaryCompact(totalSalaryMoved)} en movimiento. ${biggestPtsGainer.teamAbbr} gana ${biggestPtsGainer.ptsDelta >= 0 ? '+' : ''}${biggestPtsGainer.ptsDelta.toFixed(1)} PTS/P y ${biggestSaver.teamAbbr} ajusta su nómina en ${formatSignedSalaryShort(biggestSaver.salaryDelta)}.`;
    } else if (isOverallValid) {
      const saverText =
        biggestSaver.salaryDelta < -500_000
          ? ` con ahorro de ${formatSalaryCompact(Math.abs(biggestSaver.salaryDelta))} para ${biggestSaver.teamAbbr}`
          : '';
      editorialVerdictEs = `Traspaso VÁLIDO bajo el CBA 2026–27 (${teamAbbrs}): mueve ${totalPlayersMoved} contratos${picksSuffix}${tpeSuffix} (${formatSalaryCompact(totalSalaryMoved)})${saverText}; mayor impulso anotador para ${biggestPtsGainer.teamAbbr} (${biggestPtsGainer.ptsDelta >= 0 ? '+' : ''}${biggestPtsGainer.ptsDelta.toFixed(1)} PTS/P).`;
    } else {
      const offending = teamResults
        .filter((r) => !r.isCbaValid)
        .map((r) => r.teamAbbr)
        .join(', ');
      editorialVerdictEs = `Traspaso INVÁLIDO en modo estricto CBA (${totalViolations} infracción${totalViolations > 1 ? 'es' : ''} en ${offending}): revisa los márgenes salariales, TPEs, Aprons y la Regla Ted Stepien.`;
    }
  }

  return {
    teamCount,
    strictMode,
    hasAnyPlayers,
    isOverallValid,
    totalPlayersMoved,
    totalPicksMoved,
    totalSalaryMoved,
    totalViolations,
    teamResults,
    editorialVerdictEs,
  };
}

/**
 * Generates 3 real-data didactic trade presets using the loaded 2026-27 NBA rosters
 * so users can immediately test valid matching, 2nd Apron aggregation blocks, and 3-team swaps.
 */
export function buildDidacticTradePresets(
  teamsList: TeamCapSheet[]
): DidacticTradePreset[] {
  if (!teamsList || teamsList.length < 3) return [];

  const presets: DidacticTradePreset[] = [];

  const byAbbr = new Map(teamsList.map((t) => [t.teamAbbr, t]));
  const pickPlayerInRange = (
    team: TeamCapSheet | undefined,
    minSal: number,
    maxSal: number,
    excludeIds = new Set<string>()
  ) =>
    team?.players.find(
      (p) =>
        !p.isTwoWay &&
        !excludeIds.has(p.id) &&
        p.salary >= minSal &&
        p.salary <= maxSal
    );

  // Preset 1: Valid balanced 2-team trade
  const teamA =
    byAbbr.get('LAL') ||
    teamsList.find((t) => t.cbaTier === 'over_cap' || t.cbaTier === 'luxury_tax') ||
    teamsList[0];
  const teamB =
    byAbbr.get('MIA') ||
    teamsList.find((t) => t.teamAbbr !== teamA.teamAbbr && t.cbaTier !== 'second_apron') ||
    teamsList[1];

  const pA =
    pickPlayerInRange(teamA, 8_000_000, 22_000_000) ||
    teamA.players.find((p) => !p.isTwoWay && p.salary >= 4_000_000);
  const pB =
    pA
      ? teamB.players.find(
          (p) =>
            !p.isTwoWay &&
            Math.abs(p.salary - pA.salary) <= 4_500_000 &&
            p.salary >= 4_000_000
        ) || pickPlayerInRange(teamB, 8_000_000, 22_000_000)
      : undefined;

  if (teamA && teamB && pA && pB) {
    presets.push({
      id: 'valid_balanced',
      label: `Encaje legal (${teamA.teamAbbr} ↔ ${teamB.teamAbbr})`,
      description: 'Dos contratos de rotación que cuadran bajo los tramos estándar CBA.',
      teamCount: 2,
      strictMode: true,
      teams: [teamA.teamAbbr, teamB.teamAbbr, 'GSW', 'DEN'],
      outgoingByIdx: {
        0: [pA.id],
        1: [pB.id],
      },
      destinations: {},
    });
  }

  // Preset 2: Second Apron anti-aggregation demonstration
  const secondApronTeam =
    teamsList.find((t) => t.cbaTier === 'second_apron') ||
    [...teamsList].sort((a, b) => b.activePayroll - a.activePayroll)[0];
  const partnerTeam =
    teamsList.find(
      (t) =>
        t.teamAbbr !== secondApronTeam.teamAbbr &&
        t.players.some((p) => !p.isTwoWay && p.salary >= 25_000_000 && p.salary <= 45_000_000)
    ) || teamsList.find((t) => t.teamAbbr !== secondApronTeam.teamAbbr);

  if (secondApronTeam && partnerTeam) {
    const midPlayers = secondApronTeam.players
      .filter((p) => !p.isTwoWay && p.salary >= 5_000_000 && p.salary <= 22_000_000)
      .slice(0, 2);
    if (midPlayers.length === 2) {
      const combined = midPlayers[0].salary + midPlayers[1].salary;
      const maxSingle = Math.max(midPlayers[0].salary, midPlayers[1].salary);
      const starTarget =
        partnerTeam.players.find(
          (p) => !p.isTwoWay && p.salary > maxSingle + 1_000_000 && p.salary <= combined + 2_000_000
        ) ||
        partnerTeam.players.find((p) => !p.isTwoWay && p.salary > maxSingle);

      if (starTarget) {
        presets.push({
          id: 'second_apron_block',
          label: `Bloqueo 2º Apron (${secondApronTeam.teamAbbr})`,
          description: 'Demuestra la prohibición de agregar 2 contratos en el 2º Apron.',
          teamCount: 2,
          strictMode: true,
          teams: [secondApronTeam.teamAbbr, partnerTeam.teamAbbr, 'BOS', 'DAL'],
          outgoingByIdx: {
            0: [midPlayers[0].id, midPlayers[1].id],
            1: [starTarget.id],
          },
          destinations: {},
        });
      }
    }
  }

  // Preset 3: 3-Team Circular Swap
  const t0 = byAbbr.get('BOS') || teamsList[0];
  const t1 = byAbbr.get('GSW') || teamsList.find((t) => t.teamAbbr !== t0.teamAbbr) || teamsList[1];
  const t2 =
    byAbbr.get('OKC') ||
    teamsList.find((t) => t.teamAbbr !== t0.teamAbbr && t.teamAbbr !== t1.teamAbbr) ||
    teamsList[2];

  const c0 = pickPlayerInRange(t0, 6_000_000, 20_000_000) || t0.players[2];
  const c1 = pickPlayerInRange(t1, 6_000_000, 20_000_000) || t1.players[2];
  const c2 = pickPlayerInRange(t2, 6_000_000, 20_000_000) || t2.players[2];

  if (t0 && t1 && t2 && c0 && c1 && c2) {
    presets.push({
      id: 'three_team_ring',
      label: `Traspaso a 3 bandas (${t0.teamAbbr}/${t1.teamAbbr}/${t2.teamAbbr})`,
      description: 'Intercambio triangular con destinos configurables por jugador.',
      teamCount: 3,
      strictMode: true,
      teams: [t0.teamAbbr, t1.teamAbbr, t2.teamAbbr, 'NYK'],
      outgoingByIdx: {
        0: [c0.id],
        1: [c1.id],
        2: [c2.id],
      },
      destinations: {
        [c0.id]: 1,
        [c1.id]: 2,
        [c2.id]: 0,
      },
    });
  }

  return presets;
}

export interface HistoricalTradeReplayState {
  transaction: NbaTransactionItem;
  teamCount: 2 | 3 | 4;
  teams: [string, string, string, string];
  replayTeamsList: TeamCapSheet[];
  outgoingPlayerIds: Record<number, Set<string>>;
  playerDestinations: Record<string, number>;
  isPreTradeSnapshot: boolean;
}

function normalizeReplayPlayerName(name: string): string {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function recomputeCapSheetTotals(
  sheet: TeamCapSheet,
  players: PlayerContractRecord[],
  th: CbaSeasonThresholds
): TeamCapSheet {
  const sortedPlayers = [...players].sort((a, b) => {
    if (b.salary !== a.salary) return b.salary - a.salary;
    return (b.minutesPg || 0) - (a.minutesPg || 0);
  });
  const capCounting = sortedPlayers.filter((p) => p.countsAgainstCap !== false && !p.isTwoWay);
  const activePayroll = capCounting.reduce((sum, p) => sum + (p.salary || 0), 0);
  const cbaTier = classifyPayrollCbaTier(activePayroll, th);
  const futurePayroll: Record<'2026-27' | '2027-28' | '2028-29' | '2029-30', number> = {
    '2026-27': activePayroll,
    '2027-28': 0,
    '2028-29': 0,
    '2029-30': 0,
  };
  for (const p of capCounting) {
    for (const slot of p.yearlySalaries || []) {
      if (slot.season !== '2026-27' && slot.salary && slot.salary > 0) {
        futurePayroll[slot.season] = (futurePayroll[slot.season] || 0) + slot.salary;
      }
    }
  }
  const topPlayer = sortedPlayers[0] || null;
  const officialCount = sortedPlayers.filter((p) => p.dataQuality === 'official_espn').length;
  const twoWayCount = sortedPlayers.filter((p) => p.isTwoWay).length;

  return {
    ...sheet,
    activePayroll,
    capPct: Number(((activePayroll / th.salaryCap) * 100).toFixed(1)),
    capSpace: Math.max(0, th.salaryCap - activePayroll),
    overCapBy: Math.max(0, activePayroll - th.salaryCap),
    distanceToFloor: th.salaryFloor - activePayroll,
    distanceToTax: th.luxuryTax - activePayroll,
    distanceToFirstApron: th.firstApron - activePayroll,
    distanceToSecondApron: th.secondApron - activePayroll,
    cbaTier,
    rosterCount: sortedPlayers.length,
    standardContractsCount: capCounting.length,
    twoWayCount,
    officialContractsCount: officialCount,
    estimatedContractsCount: sortedPlayers.length - officialCount,
    topContractPlayerId: topPlayer?.playerId || null,
    topContractPlayerName: topPlayer?.name || null,
    topContractSalary: topPlayer?.salary || 0,
    futurePayroll,
    players: sortedPlayers,
  };
}

/**
 * Reconstructs a faithful pre-trade Trade Machine replay state for an official executed NBA trade:
 * - Restores involved teams to their pre-trade rosters (removing received players and restoring sent players
 *   with their true official contract and 2026-27 season stats).
 * - Selects each team's `sent` players as outgoing toward their actual `toTeamAbbr` destination so
 *   direction, CBA Pre -> Post tiers, payroll deltas, and PTS/REB/AST/IMPACTO match the real trade.
 */
export function buildHistoricalTradeReplayState(params: {
  transaction: NbaTransactionItem;
  teamsList: TeamCapSheet[];
  thresholds: CbaSeasonThresholds;
}): HistoricalTradeReplayState | null {
  const { transaction, teamsList, thresholds } = params;
  const tb = transaction.tradeBreakdown;
  if (transaction.category !== 'trade' || !tb || tb.sides.length < 2) {
    return null;
  }

  const sides = tb.sides.slice(0, 4);
  const involvedAbbrs = sides.map((s) => s.teamAbbr.toUpperCase());
  const fallbackPool = ['LAL', 'BOS', 'GSW', 'MIA'];
  const filledTeams = [...involvedAbbrs];
  for (const abbr of fallbackPool) {
    if (filledTeams.length >= 4) break;
    if (!filledTeams.includes(abbr)) filledTeams.push(abbr);
  }

  const teamCount = Math.min(4, Math.max(2, involvedAbbrs.length)) as 2 | 3 | 4;
  const teams = [
    filledTeams[0] || 'LAL',
    filledTeams[1] || 'BOS',
    filledTeams[2] || 'GSW',
    filledTeams[3] || 'MIA',
  ] as [string, string, string, string];

  // Build global player contract catalog across all teams, preferring official salaries over estimates
  const globalByPlayerId = new Map<string, PlayerContractRecord>();
  const globalByNameNorm = new Map<string, PlayerContractRecord>();
  const isPreferredRecord = (
    candidate: PlayerContractRecord,
    existing: PlayerContractRecord | undefined
  ): boolean => {
    if (!existing) return true;
    const candOfficial = candidate.dataQuality === 'official_espn' ? 1 : 0;
    const exOfficial = existing.dataQuality === 'official_espn' ? 1 : 0;
    if (candOfficial !== exOfficial) return candOfficial > exOfficial;
    if ((candidate.salary || 0) !== (existing.salary || 0)) {
      return (candidate.salary || 0) > (existing.salary || 0);
    }
    return (candidate.gamesPlayed || 0) > (existing.gamesPlayed || 0);
  };

  for (const sheet of teamsList) {
    for (const cp of sheet.players || []) {
      if (cp.playerId && isPreferredRecord(cp, globalByPlayerId.get(String(cp.playerId)))) {
        globalByPlayerId.set(String(cp.playerId), cp);
      }
      if (cp.espnId && isPreferredRecord(cp, globalByPlayerId.get(String(cp.espnId)))) {
        globalByPlayerId.set(String(cp.espnId), cp);
      }
      const norm = normalizeReplayPlayerName(cp.nameNorm || cp.name);
      if (norm && isPreferredRecord(cp, globalByNameNorm.get(norm))) {
        globalByNameNorm.set(norm, cp);
      }
    }
  }

  const matchesTxPlayer = (cp: PlayerContractRecord, txP: TransactionPlayerRef): boolean => {
    if (txP.playerId && (cp.playerId === txP.playerId || cp.espnId === txP.playerId)) {
      return true;
    }
    const txNorm = normalizeReplayPlayerName(txP.name);
    const cpNorm = normalizeReplayPlayerName(cp.nameNorm || cp.name);
    return Boolean(txNorm && cpNorm && txNorm === cpNorm);
  };

  const findGlobalContract = (txP: TransactionPlayerRef): PlayerContractRecord | null => {
    if (txP.playerId && globalByPlayerId.has(String(txP.playerId))) {
      return globalByPlayerId.get(String(txP.playerId))!;
    }
    const txNorm = normalizeReplayPlayerName(txP.name);
    if (txNorm && globalByNameNorm.has(txNorm)) {
      return globalByNameNorm.get(txNorm)!;
    }
    return null;
  };

  const sideByAbbr = new Map(sides.map((s) => [s.teamAbbr.toUpperCase(), s]));
  let isPreTradeSnapshot = false;

  const replayTeamsList: TeamCapSheet[] = teamsList.map((sheet) => {
    const abbr = sheet.teamAbbr.toUpperCase();
    const side = sideByAbbr.get(abbr);
    if (!side) return sheet;

    const receivedPlayers = side.received
      .filter((a) => a.kind === 'player' && Boolean(a.player))
      .map((a) => a.player!);
    const sentPlayers = side.sent
      .filter((a) => a.kind === 'player' && Boolean(a.player))
      .map((a) => a.player!);

    // 1. Remove any players already received by this team in the post-trade roster
    let preRoster = sheet.players.filter((cp) => {
      const wasReceived = receivedPlayers.some((rp) => matchesTxPlayer(cp, rp));
      if (wasReceived) isPreTradeSnapshot = true;
      return !wasReceived;
    });

    // 2. Ensure every player sent by this team is present on its pre-trade roster with official salary + real stats
    for (const sp of sentPlayers) {
      const existingIdx = preRoster.findIndex((cp) => matchesTxPlayer(cp, sp));
      const bestGlobal = findGlobalContract(sp);
      const txOfficialSalary =
        sp.salarySource === 'official' && sp.salary2026_27 && sp.salary2026_27 > 0
          ? Math.round(sp.salary2026_27)
          : null;

      if (existingIdx >= 0) {
        const cur = preRoster[existingIdx];
        // Upgrade estimated salary to official if global or transaction record has official salary
        const upgradedSal =
          cur.dataQuality !== 'official_espn'
            ? bestGlobal?.dataQuality === 'official_espn'
              ? bestGlobal.salary
              : txOfficialSalary || cur.salary
            : cur.salary;
        if (upgradedSal !== cur.salary) {
          preRoster[existingIdx] = {
            ...(bestGlobal?.dataQuality === 'official_espn' ? bestGlobal : cur),
            id: cur.id,
            teamId: sheet.teamId,
            teamAbbr: sheet.teamAbbr,
            teamName: sheet.teamName,
            conference: sheet.conference,
            salary: upgradedSal,
            incomingTradeValue: upgradedSal,
            outgoingTradeValue: upgradedSal,
            capPct: Number(((upgradedSal / thresholds.salaryCap) * 100).toFixed(2)),
            isTwoWay: upgradedSal < 950_000 ? cur.isTwoWay : false,
            countsAgainstCap: upgradedSal < 950_000 ? cur.countsAgainstCap : true,
            dataQuality: 'official_espn',
          };
        }
        continue;
      }

      isPreTradeSnapshot = true;
      if (bestGlobal) {
        const resolvedSalary =
          bestGlobal.dataQuality === 'official_espn'
            ? bestGlobal.salary
            : txOfficialSalary || bestGlobal.salary;
        const isTwoWayResolved = resolvedSalary >= 950_000 ? false : bestGlobal.isTwoWay;
        preRoster.push({
          ...bestGlobal,
          teamId: sheet.teamId,
          teamAbbr: sheet.teamAbbr,
          teamName: sheet.teamName,
          conference: sheet.conference,
          salary: resolvedSalary,
          incomingTradeValue:
            bestGlobal.dataQuality === 'official_espn'
              ? bestGlobal.incomingTradeValue || resolvedSalary
              : resolvedSalary,
          outgoingTradeValue:
            bestGlobal.dataQuality === 'official_espn'
              ? bestGlobal.outgoingTradeValue || resolvedSalary
              : resolvedSalary,
          capPct: Number(((resolvedSalary / thresholds.salaryCap) * 100).toFixed(2)),
          isTwoWay: isTwoWayResolved,
          countsAgainstCap: !isTwoWayResolved,
          dataQuality:
            bestGlobal.dataQuality === 'official_espn' || txOfficialSalary
              ? 'official_espn'
              : bestGlobal.dataQuality,
        });
      } else {
        const fallbackSal = Math.round(sp.salary2026_27 || thresholds.veteranMinimum);
        const isTwoWayFallback = fallbackSal > 0 && fallbackSal < 950_000;
        const normName = normalizeReplayPlayerName(sp.name);
        const fallbackOption: 'GTD' | 'PO' | 'TO' | 'TWO_WAY' =
          sp.contractOptionType === 'PO' ||
          sp.contractOptionType === 'TO' ||
          sp.contractOptionType === 'TWO_WAY'
            ? sp.contractOptionType
            : isTwoWayFallback
            ? 'TWO_WAY'
            : 'GTD';
        preRoster.push({
          id: sp.playerId ? `p:${sp.playerId}` : `replay:${normName}:${sheet.teamAbbr}`,
          playerId: sp.playerId || null,
          espnId: sp.espnId || null,
          name: sp.name,
          nameNorm: normName,
          teamId: sheet.teamId,
          teamAbbr: sheet.teamAbbr,
          teamName: sheet.teamName,
          conference: sheet.conference,
          position: sp.position || 'G-F',
          age: null,
          experienceYears: null,
          salary: fallbackSal,
          capPct: Number(((fallbackSal / thresholds.salaryCap) * 100).toFixed(2)),
          incomingTradeValue: fallbackSal,
          outgoingTradeValue: fallbackSal,
          yearsRemaining: sp.contractYearsRemaining || 1,
          yearlySalaries: [
            { season: '2026-27', salary: fallbackSal, option: fallbackOption, isProjected: false },
            { season: '2027-28', salary: null, option: null, isProjected: false },
            { season: '2028-29', salary: null, option: null, isProjected: false },
            { season: '2029-30', salary: null, option: null, isProjected: false },
          ],
          optionType: fallbackOption,
          isTwoWay: isTwoWayFallback,
          countsAgainstCap: !isTwoWayFallback,
          tradeKickerPct: 0,
          tradeRestriction: false,
          poisonPill: false,
          baseYearCompensation: false,
          minimumSalaryException: fallbackSal <= thresholds.veteranMinimum,
          dataQuality: sp.salarySource === 'official' ? 'official_espn' : 'estimated_minimum',
          gamesPlayed: 0,
          minutesPg: 0,
          pointsPg: 0,
          reboundsPg: 0,
          assistsPg: 0,
          usgPct: 0,
          tsPct: 0,
          sportingImpactScore: 0,
          valuePerMillion: 0,
          efficiencyTier: 'muestra_baja',
        });
      }
    }

    return recomputeCapSheetTotals(sheet, preRoster, thresholds);
  });

  // 3. Mark each team's SENT players as outgoing toward their actual receiver (TRUE trade direction)
  const outgoingPlayerIds: Record<number, Set<string>> = {
    0: new Set(),
    1: new Set(),
    2: new Set(),
    3: new Set(),
  };
  const playerDestinations: Record<string, number> = {};

  sides.forEach((side, sideIdx) => {
    const preSheet = replayTeamsList.find(
      (t) => t.teamAbbr.toUpperCase() === side.teamAbbr.toUpperCase()
    );
    if (!preSheet) return;

    for (const asset of side.sent) {
      if (asset.kind !== 'player' || !asset.player) continue;
      const matched = preSheet.players.find((cp) => matchesTxPlayer(cp, asset.player!));
      if (!matched) continue;

      let destIdx = asset.toTeamAbbr
        ? teams.indexOf(asset.toTeamAbbr.toUpperCase())
        : -1;
      if (destIdx < 0 || destIdx >= teamCount || destIdx === sideIdx) {
        // Fallback: find which other side listed this player in `received`
        const receiverSideIdx = sides.findIndex(
          (otherSide, otherIdx) =>
            otherIdx !== sideIdx &&
            otherSide.received.some(
              (ra) => ra.kind === 'player' && ra.player && matchesTxPlayer(matched, ra.player)
            )
        );
        destIdx = receiverSideIdx >= 0 ? receiverSideIdx : (sideIdx + 1) % teamCount;
      }

      outgoingPlayerIds[sideIdx].add(matched.id);
      playerDestinations[matched.id] = destIdx;
    }
  });

  return {
    transaction,
    teamCount,
    teams,
    replayTeamsList,
    outgoingPlayerIds,
    playerDestinations,
    isPreTradeSnapshot,
  };
}


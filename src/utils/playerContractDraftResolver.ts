import type {
  CbaSeasonThresholds,
  ContractOptionCode,
  DraftHistoryPayload,
  LeagueContractsPayload,
  PlayerContractRecord,
  PlayerSummary,
  TeamCapSheet,
} from '../types/nba';
import { normalizeSearchText, round1 } from './analytics';
import { formatDraftTradeNoteEs } from './draftClient';
import {
  evaluateDraftClass,
  type EvaluatedDraftClass,
  type EvaluatedDraftPick,
  type PickVerdict,
} from './draftEvaluator';

export interface PlayerContractClauseItem {
  code: string;
  labelEs: string;
  detailEs: string;
  tone: 'warning' | 'info' | 'accent' | 'danger' | 'neutral';
}

export interface ResolvedPlayerContractInfo {
  record: PlayerContractRecord;
  teamCapSheet: TeamCapSheet | null;
  thresholds: CbaSeasonThresholds;
  salaryRankInTeam: number | null;
  teamRosterCount: number | null;
  teamPayrollPct: number | null;
  totalCommitted: number;
  maxSlotSalary: number;
  lastContractSeason: string;
  isExpiring: boolean;
  primaryHorizonLabel: string;
  clauses: PlayerContractClauseItem[];
}

export interface ResolvedPlayerDraftInfo {
  pick: EvaluatedDraftPick;
  evaluatedClass: EvaluatedDraftClass;
  classPercentile: number;
  top5Peers: EvaluatedDraftPick[];
  isInTop5: boolean;
  tradedNoteEs: string;
  verdictMeta: {
    labelEs: string;
    shortLabel: string;
    textClass: string;
    summaryEs: string;
  };
  classAvgSeason27Pts: number | null;
  classAvgCareerPpg: number | null;
}

export interface ResolvedPlayerContractDraftProfile {
  contract: ResolvedPlayerContractInfo | null;
  teamCapSheetFallback: TeamCapSheet | null;
  draft: ResolvedPlayerDraftInfo | null;
  isUndrafted: boolean;
  undraftedBenchmark: {
    activeSecondRoundAvgPts27: number | null;
    activeUndraftedContextEs: string;
  } | null;
}

const OPTION_LABELS: Record<
  ContractOptionCode,
  { short: string; labelEs: string; tone: PlayerContractClauseItem['tone'] }
> = {
  GTD: { short: 'GTD', labelEs: 'Garantizado', tone: 'neutral' },
  PO: { short: 'PO', labelEs: 'Opción de Jugador (PO)', tone: 'warning' },
  TO: { short: 'TO', labelEs: 'Opción de Equipo (TO)', tone: 'info' },
  TWO_WAY: { short: 'Two-Way', labelEs: 'Contrato Two-Way', tone: 'accent' },
};

export function getContractOptionMeta(code: ContractOptionCode | null | undefined): {
  short: string;
  labelEs: string;
  tone: PlayerContractClauseItem['tone'];
} {
  if (!code) return { short: 'FA', labelEs: 'Agente Libre', tone: 'neutral' };
  return OPTION_LABELS[code] || OPTION_LABELS.GTD;
}

export function getDraftVerdictMeta(
  verdict: PickVerdict,
  overall: number,
  redraftRank: number
): ResolvedPlayerDraftInfo['verdictMeta'] {
  const delta = overall - redraftRank;
  switch (verdict) {
    case 'steal':
      return {
        labelEs: 'Robo del Draft',
        shortLabel: 'Robo',
        textClass: 'text-emerald-400',
        summaryEs: `Supera en +${Math.max(1, delta)} puestos su elección #${overall} en el Re-Draft de su camada.`,
      };
    case 'value':
      return {
        labelEs: 'Alto valor por pick',
        shortLabel: 'Gran valor',
        textClass: 'text-sky-300',
        summaryEs:
          delta > 0
            ? `Rinde por encima de la expectativa del #${overall} (+${delta} puestos en Re-Draft).`
            : `Cumple en la élite esperada para un pick #${overall} de lotería alta.`,
      };
    case 'underperform':
      return {
        labelEs: 'Por debajo del pick',
        shortLabel: 'Por debajo',
        textClass: 'text-rose-400',
        summaryEs: `Cede ${Math.abs(delta)} puestos frente a la expectativa histórica del pick #${overall}.`,
      };
    case 'untracked':
      return {
        labelEs: 'Muestra temprana',
        shortLabel: 'En evaluación',
        textClass: 'text-slate-400',
        summaryEs: 'Aún acumula recorrido inicial para una valoración histórica consolidada.',
      };
    case 'par':
    default:
      return {
        labelEs: 'Acorde a su pick',
        shortLabel: 'Acorde',
        textClass: 'text-slate-200',
        summaryEs: `Rendimiento alineado con la curva histórica esperada para el pick #${overall}.`,
      };
  }
}

function matchPlayerContract(
  player: PlayerSummary,
  contractsData: LeagueContractsPayload
): { record: PlayerContractRecord | null; teamCapSheet: TeamCapSheet | null } {
  const teamAbbrUpper = (player.teamAbbr || '').toUpperCase();
  const teamCapSheetFallback =
    contractsData.teams.find((t) => t.teamAbbr.toUpperCase() === teamAbbrUpper) ||
    null;

  const targetId = String(player.id || '').trim();
  const targetNorm = normalizeSearchText(player.name || '');

  // Pass 1: exact playerId or espnId match
  for (const team of contractsData.teams) {
    for (const rec of team.players) {
      if (
        (rec.playerId && String(rec.playerId) === targetId) ||
        (rec.espnId && String(rec.espnId) === targetId)
      ) {
        return { record: rec, teamCapSheet: team };
      }
    }
  }

  // Pass 2: normalized name match (prefer current franchise)
  let nameMatch: { record: PlayerContractRecord; teamCapSheet: TeamCapSheet } | null = null;
  if (targetNorm) {
    for (const team of contractsData.teams) {
      for (const rec of team.players) {
        const recNorm = rec.nameNorm || normalizeSearchText(rec.name || '');
        if (recNorm === targetNorm) {
          if (team.teamAbbr.toUpperCase() === teamAbbrUpper) {
            return { record: rec, teamCapSheet: team };
          }
          if (!nameMatch) {
            nameMatch = { record: rec, teamCapSheet: team };
          }
        }
      }
    }
  }

  if (nameMatch) return nameMatch;
  return { record: null, teamCapSheet: teamCapSheetFallback };
}

function buildClausesList(record: PlayerContractRecord): PlayerContractClauseItem[] {
  const clauses: PlayerContractClauseItem[] = [];

  if (record.isTwoWay || record.optionType === 'TWO_WAY') {
    clauses.push({
      code: 'TWO_WAY',
      labelEs: 'Contrato Two-Way',
      detailEs: 'No computa contra el Salary Cap y combina partidos NBA con filial G League.',
      tone: 'accent',
    });
  }

  // Scan future years for explicit options (PO / TO)
  const seenOptionSeasons = new Set<string>();
  for (const slot of record.yearlySalaries || []) {
    if (!slot.salary || !slot.option || slot.option === 'GTD' || slot.option === 'TWO_WAY') {
      continue;
    }
    const key = `${slot.option}:${slot.season}`;
    if (seenOptionSeasons.has(key)) continue;
    seenOptionSeasons.add(key);
    const meta = getContractOptionMeta(slot.option);
    clauses.push({
      code: slot.option,
      labelEs: `${meta.labelEs} (${slot.season})`,
      detailEs:
        slot.option === 'PO'
          ? 'El jugador puede ejercerla o salir a la agencia libre en ese curso.'
          : slot.option === 'TO'
          ? 'La franquicia decide si garantiza o declina ese último tramo.'
          : 'Cláusula contractual especial vigente para esa temporada.',
      tone: meta.tone,
    });
  }

  if (
    clauses.length === 0 &&
    record.optionType &&
    record.optionType !== 'GTD' &&
    record.optionType !== 'TWO_WAY'
  ) {
    const meta = getContractOptionMeta(record.optionType);
    clauses.push({
      code: record.optionType,
      labelEs: meta.labelEs,
      detailEs: 'Cláusula activa en la estructura contractual registrada.',
      tone: meta.tone,
    });
  }

  if (record.tradeKickerPct > 0) {
    clauses.push({
      code: 'KICKER',
      labelEs: `Trade Kicker (+${record.tradeKickerPct}%)`,
      detailEs: 'Incrementa el salario restante si es traspasado (salvo renuncia del jugador).',
      tone: 'warning',
    });
  }

  if (record.tradeRestriction) {
    clauses.push({
      code: 'RESTR',
      labelEs: 'Restricción de traspaso activa',
      detailEs: 'Firma o extensión reciente sujeta a ventana de bloqueo CBA antes de poder traspasarlo.',
      tone: 'danger',
    });
  }

  if (record.poisonPill) {
    clauses.push({
      code: 'POISON',
      labelEs: 'Cláusula Poison Pill',
      detailEs: 'Extensión de novato con valor saliente y entrante distinto al cuadrar traspasos.',
      tone: 'warning',
    });
  }

  if (record.baseYearCompensation) {
    clauses.push({
      code: 'BYC',
      labelEs: 'Base Year Compensation (BYC)',
      detailEs: 'En Sign-and-Trade, el valor saliente se ajusta al 50% o salario previo.',
      tone: 'info',
    });
  }

  if (record.minimumSalaryException && !record.isTwoWay) {
    clauses.push({
      code: 'MIN',
      labelEs: 'Excepción de Mínimo NBA',
      detailEs: 'Absorbible en traspasos sin necesidad de igualar salario saliente.',
      tone: 'info',
    });
  }

  return clauses;
}

export function resolvePlayerContractDraftProfile(
  player: PlayerSummary | null,
  contractsData: LeagueContractsPayload | null,
  draftData: DraftHistoryPayload | null
): ResolvedPlayerContractDraftProfile {
  if (!player) {
    return {
      contract: null,
      teamCapSheetFallback: null,
      draft: null,
      isUndrafted: false,
      undraftedBenchmark: null,
    };
  }

  // 1. Contract resolution
  let contract: ResolvedPlayerContractInfo | null = null;
  let teamCapSheetFallback: TeamCapSheet | null = null;

  if (contractsData) {
    const { record, teamCapSheet } = matchPlayerContract(player, contractsData);
    teamCapSheetFallback = teamCapSheet;

    if (record) {
      const slots = record.yearlySalaries || [];
      const activeSlots = slots.filter(
        (s) => typeof s.salary === 'number' && s.salary > 0
      );
      const totalCommitted = activeSlots.reduce(
        (acc, s) => acc + Number(s.salary || 0),
        0
      );
      const maxSlotSalary = Math.max(
        record.salary || 0,
        ...activeSlots.map((s) => Number(s.salary || 0))
      );
      const lastContractSeason =
        activeSlots[activeSlots.length - 1]?.season || '2026-27';
      const isExpiring = record.yearsRemaining <= 1 && activeSlots.length <= 1;

      let salaryRankInTeam: number | null = null;
      let teamRosterCount: number | null = null;
      let teamPayrollPct: number | null = null;

      if (teamCapSheet && teamCapSheet.players.length > 0) {
        const sortedBySalary = [...teamCapSheet.players].sort(
          (a, b) => b.salary - a.salary
        );
        const idx = sortedBySalary.findIndex((p) => p.id === record.id);
        salaryRankInTeam = idx >= 0 ? idx + 1 : null;
        teamRosterCount = sortedBySalary.length;
        teamPayrollPct =
          teamCapSheet.activePayroll > 0
            ? round1((record.salary / teamCapSheet.activePayroll) * 100)
            : null;
      }

      const clauses = buildClausesList(record);
      const optionSlot = activeSlots.find(
        (s) => s.option === 'PO' || s.option === 'TO'
      );

      let primaryHorizonLabel = '';
      if (record.isTwoWay || record.optionType === 'TWO_WAY') {
        primaryHorizonLabel = 'Contrato Two-Way · 2026-27';
      } else if (isExpiring) {
        primaryHorizonLabel = 'Expiring · Agente libre en 2027';
      } else if (optionSlot && optionSlot.option) {
        primaryHorizonLabel = `${record.yearsRemaining} años · ${optionSlot.option} en ${optionSlot.season}`;
      } else {
        primaryHorizonLabel = `${record.yearsRemaining} años · Hasta ${lastContractSeason}`;
      }

      contract = {
        record,
        teamCapSheet,
        thresholds: contractsData.thresholds,
        salaryRankInTeam,
        teamRosterCount,
        teamPayrollPct,
        totalCommitted: totalCommitted > 0 ? totalCommitted : record.salary,
        maxSlotSalary: maxSlotSalary > 0 ? maxSlotSalary : record.salary,
        lastContractSeason,
        isExpiring,
        primaryHorizonLabel,
        clauses,
      };
    }
  }

  // 2. Draft resolution + Re-Draft class evaluation
  let draft: ResolvedPlayerDraftInfo | null = null;
  let isUndrafted = false;
  let undraftedBenchmark: ResolvedPlayerContractDraftProfile['undraftedBenchmark'] = null;

  if (draftData && draftData.classes.length > 0) {
    const targetId = String(player.id || '').trim();
    const targetNorm = normalizeSearchText(player.name || '');
    const teamAbbrUpper = (player.teamAbbr || '').toUpperCase();

    let matchedClassIdx = -1;
    let matchedPickId: string | null = null;

    // Pass 1: exact playerId or espnId
    for (let i = 0; i < draftData.classes.length; i++) {
      const cls = draftData.classes[i];
      const found = cls.picks.find(
        (p) =>
          (p.playerId && String(p.playerId) === targetId) ||
          (p.espnId && String(p.espnId) === targetId)
      );
      if (found) {
        matchedClassIdx = i;
        matchedPickId = found.id;
        break;
      }
    }

    // Pass 2: normalized name match (prefer active 2027 + current team)
    if (matchedClassIdx === -1 && targetNorm) {
      let fallbackCandidate: { classIdx: number; pickId: string; priority: number } | null = null;
      for (let i = 0; i < draftData.classes.length; i++) {
        const cls = draftData.classes[i];
        for (const p of cls.picks) {
          if (normalizeSearchText(p.playerName) === targetNorm) {
            const priority =
              (p.isActive2027 ? 4 : 0) +
              (p.currentTeamAbbr && p.currentTeamAbbr.toUpperCase() === teamAbbrUpper ? 2 : 0) +
              (cls.year >= 2015 ? 1 : 0);
            if (!fallbackCandidate || priority > fallbackCandidate.priority) {
              fallbackCandidate = { classIdx: i, pickId: p.id, priority };
            }
          }
        }
      }
      if (fallbackCandidate) {
        matchedClassIdx = fallbackCandidate.classIdx;
        matchedPickId = fallbackCandidate.pickId;
      }
    }

    if (matchedClassIdx >= 0 && matchedPickId) {
      const rawClass = draftData.classes[matchedClassIdx];
      const evaluatedClass = evaluateDraftClass(rawClass, 'balanced');
      const evaluatedPick =
        evaluatedClass.picksByRedraft.find((p) => p.id === matchedPickId) || null;

      if (evaluatedPick) {
        const top5Peers = evaluatedClass.picksByRedraft.slice(0, 5);
        const isInTop5 = top5Peers.some((p) => p.id === evaluatedPick.id);
        const denom = Math.max(1, evaluatedClass.pickCount - 1);
        const classPercentile = Math.max(
          1,
          Math.min(
            99,
            Math.round(((evaluatedClass.pickCount - evaluatedPick.redraftRank) / denom) * 100)
          )
        );

        const active27Pts = rawClass.picks
          .map((p) => p.season27PtsPg)
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
        const careerPpgs = rawClass.picks
          .map((p) => p.careerPpg)
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);

        const classAvgSeason27Pts =
          active27Pts.length > 0
            ? round1(active27Pts.reduce((a, b) => a + b, 0) / active27Pts.length)
            : null;
        const classAvgCareerPpg =
          careerPpgs.length > 0
            ? round1(careerPpgs.reduce((a, b) => a + b, 0) / careerPpgs.length)
            : null;

        draft = {
          pick: evaluatedPick,
          evaluatedClass,
          classPercentile,
          top5Peers,
          isInTop5,
          tradedNoteEs: formatDraftTradeNoteEs(evaluatedPick.tradeNote),
          verdictMeta: getDraftVerdictMeta(
            evaluatedPick.verdict,
            evaluatedPick.overall,
            evaluatedPick.redraftRank
          ),
          classAvgSeason27Pts,
          classAvgCareerPpg,
        };
      }
    } else {
      isUndrafted = true;
      // Compute benchmark vs active 2nd-round picks in 2026-27
      const secondRoundPts: number[] = [];
      for (const cls of draftData.classes) {
        for (const p of cls.picks) {
          if (
            p.round >= 2 &&
            p.isActive2027 &&
            typeof p.season27PtsPg === 'number' &&
            Number.isFinite(p.season27PtsPg) &&
            p.season27PtsPg > 0
          ) {
            secondRoundPts.push(p.season27PtsPg);
          }
        }
      }
      const avg2nd =
        secondRoundPts.length > 0
          ? round1(secondRoundPts.reduce((a, b) => a + b, 0) / secondRoundPts.length)
          : null;
      const playerPts =
        typeof player.ptsAvg === 'number'
          ? player.ptsAvg
          : player.games.length > 0
          ? round1(
              player.games.reduce((acc, g) => acc + Number(g.points || 0), 0) /
                player.games.length
            )
          : 0;
      const activeUndraftedContextEs =
        avg2nd !== null && playerPts > 0
          ? playerPts >= avg2nd + 4
            ? `Con ${playerPts.toFixed(1)} PTS/PJ rinde muy por encima de la media de 2ª ronda activa (${avg2nd.toFixed(1)} PTS): perfil de gran hallazgo Undrafted.`
            : playerPts >= avg2nd
            ? `Con ${playerPts.toFixed(1)} PTS/PJ supera la media de anotación de los jugadores de 2ª ronda en activo (${avg2nd.toFixed(1)} PTS).`
            : `Rol de rotación/complemento (${playerPts.toFixed(1)} PTS/PJ frente a ${avg2nd.toFixed(1)} PTS de media en 2ª ronda activa).`
          : 'Llegó a la NBA fuera del Draft (agente libre no seleccionado).';

      undraftedBenchmark = {
        activeSecondRoundAvgPts27: avg2nd,
        activeUndraftedContextEs,
      };
    }
  }

  return {
    contract,
    teamCapSheetFallback,
    draft,
    isUndrafted,
    undraftedBenchmark,
  };
}

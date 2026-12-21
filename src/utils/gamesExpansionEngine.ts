import type {
  DraftHistoryPayload,
  LeagueContractsPayload,
  PlayerSummary,
} from '../types/nba';
import { computePlayerSeason27Averages } from './gamesConfig';
import {
  buildMysteryPlayerProfile,
  fnv1a32,
  mulberry32,
  type MysteryPlayerFactProfile,
} from './mysteryPlayerEngine';

// ─────────────────────────────────────────────────────────────────────────────
// 1. ADIVINA EL CONTRATO / DRAFT (5-question Daily + Practice quiz)
// ─────────────────────────────────────────────────────────────────────────────

export type ContractDraftQuestionKind = 'salary_bracket' | 'draft_origin' | 'higher_salary';

export interface ContractDraftOption {
  label: string;
  sublabel?: string;
}

export interface ContractDraftQuestion {
  id: string;
  kind: ContractDraftQuestionKind;
  prompt: string;
  playerA: MysteryPlayerFactProfile;
  playerB?: MysteryPlayerFactProfile;
  options: ContractDraftOption[];
  correctIdx: number;
  revealDetail: string;
}

function formatMillionLabel(m: number): string {
  if (m >= 10) return `$${m.toFixed(1)}M`;
  return `$${m.toFixed(2)}M`;
}

function buildSalaryDistractors(exactM: number, rand: () => number): number[] {
  const candidates = new Set<number>();
  const stepOptions =
    exactM >= 40
      ? [-14, -9.5, -5.5, 5.2, 8.8, 12.5]
      : exactM >= 22
      ? [-11, -6.5, -4, 4.5, 7.8, 12]
      : exactM >= 10
      ? [-6.5, -3.8, 3.6, 6.4, 10.2, 14]
      : [-2.8, 2.5, 5.4, 8.6, 12.2];

  const shuffled = [...stepOptions].sort(() => rand() - 0.5);
  for (const delta of shuffled) {
    const val = Math.round(Math.max(1.8, Math.min(62.5, exactM + delta)) * 10) / 10;
    if (Math.abs(val - exactM) >= 2.2) {
      candidates.add(val);
    }
    if (candidates.size >= 3) break;
  }
  while (candidates.size < 3) {
    const fallback = Math.round((4 + rand() * 44) * 10) / 10;
    if (Math.abs(fallback - exactM) >= 3) candidates.add(fallback);
  }
  return Array.from(candidates).slice(0, 3);
}

function buildDraftDistractors(
  target: MysteryPlayerFactProfile,
  allDraftProfiles: MysteryPlayerFactProfile[],
  rand: () => number
): string[] {
  const exactLabel = target.isUndrafted
    ? 'Undrafted (No elegido)'
    : `Draft ${target.draftYear} · Pick #${target.draftPick}`;

  const pool = allDraftProfiles
    .filter((p) => p.id !== target.id && (p.draftYear !== null || p.isUndrafted))
    .map((p) =>
      p.isUndrafted ? 'Undrafted (No elegido)' : `Draft ${p.draftYear} · Pick #${p.draftPick}`
    )
    .filter((lbl) => lbl !== exactLabel);

  const uniquePool = Array.from(new Set(pool));
  const picked: string[] = [];
  const copy = [...uniquePool];
  while (picked.length < 3 && copy.length > 0) {
    const idx = Math.floor(rand() * copy.length);
    picked.push(copy[idx]);
    copy.splice(idx, 1);
  }
  const fallbackLabels = [
    'Draft 2021 · Pick #14',
    'Draft 2019 · Pick #8',
    'Draft 2023 · Pick #22',
    'Undrafted (No elegido)',
  ];
  for (const fb of fallbackLabels) {
    if (picked.length >= 3) break;
    if (fb !== exactLabel && !picked.includes(fb)) picked.push(fb);
  }
  return picked.slice(0, 3);
}

export function generateContractDraftQuiz(params: {
  players: PlayerSummary[];
  contractsData: LeagueContractsPayload | null;
  draftData: DraftHistoryPayload | null;
  seedKey: string;
  count?: number;
}): ContractDraftQuestion[] {
  const { players, contractsData, draftData, seedKey, count = 5 } = params;
  const profiles = players
    .filter((p) => p && p.id && p.name && p.teamAbbr)
    .map((p) => buildMysteryPlayerProfile(p, contractsData, draftData));

  const withSalary = profiles.filter((p) => p.salaryM !== null && p.salaryM >= 1.5 && p.ppg >= 6);
  const withDraft = profiles.filter(
    (p) => (p.draftYear !== null && p.draftPick !== null) || p.isUndrafted
  );

  if (withSalary.length < 4 && withDraft.length < 4) return [];

  const rand = mulberry32(fnv1a32(`radarnba:contract-draft:v1:${seedKey}`));
  const usedIds = new Set<string>();
  const questions: ContractDraftQuestion[] = [];

  const pickUnused = (arr: MysteryPlayerFactProfile[]): MysteryPlayerFactProfile | null => {
    const avail = arr.filter((p) => !usedIds.has(p.id));
    if (avail.length === 0) return null;
    const chosen = avail[Math.floor(rand() * avail.length)];
    usedIds.add(chosen.id);
    return chosen;
  };

  const pattern: ContractDraftQuestionKind[] = [
    'salary_bracket',
    'draft_origin',
    'higher_salary',
    'draft_origin',
    'salary_bracket',
  ];

  for (let i = 0; i < count; i++) {
    let kind = pattern[i % pattern.length];
    if ((kind === 'salary_bracket' || kind === 'higher_salary') && withSalary.length < 4) {
      kind = 'draft_origin';
    }
    if (kind === 'draft_origin' && withDraft.length < 4) {
      kind = 'salary_bracket';
    }

    if (kind === 'salary_bracket') {
      const target = pickUnused(withSalary);
      if (!target || target.salaryM === null) continue;
      const distractors = buildSalaryDistractors(target.salaryM, rand);
      const rawValues = [
        { val: target.salaryM, isCorrect: true },
        ...distractors.map((v) => ({ val: v, isCorrect: false })),
      ].sort((a, b) => a.val - b.val);

      const correctIdx = rawValues.findIndex((x) => x.isCorrect);
      questions.push({
        id: `cd:${seedKey}:${i}:sal:${target.id}`,
        kind,
        prompt: `¿Cuál es el salario oficial 2026-27 de ${target.name}?`,
        playerA: target,
        options: rawValues.map((x) => ({
          label: formatMillionLabel(x.val),
          sublabel: 'Contrato 2026-27',
        })),
        correctIdx,
        revealDetail: `${target.name} (${target.teamAbbr}) cobra ${target.salaryDisplay} esta temporada (${target.ppg.toFixed(1)} PTS · ${target.rpg.toFixed(1)} REB · ${target.apg.toFixed(1)} AST).`,
      });
    } else if (kind === 'higher_salary') {
      const pA = pickUnused(withSalary);
      if (!pA || pA.salaryM === null) continue;
      const diffPool = withSalary.filter(
        (p) =>
          !usedIds.has(p.id) &&
          p.salaryM !== null &&
          Math.abs(p.salaryM - pA.salaryM!) >= 1.2 &&
          Math.abs(p.salaryM - pA.salaryM!) <= 18
      );
      const pB =
        diffPool.length > 0
          ? diffPool[Math.floor(rand() * diffPool.length)]
          : pickUnused(withSalary.filter((p) => p.salaryM !== pA.salaryM));
      if (!pB || pB.salaryM === null) continue;
      usedIds.add(pB.id);

      const aWins = pA.salaryM > pB.salaryM;
      questions.push({
        id: `cd:${seedKey}:${i}:cmp:${pA.id}:${pB.id}`,
        kind,
        prompt: '¿Qué jugador tiene un salario más alto en 2026-27?',
        playerA: pA,
        playerB: pB,
        options: [
          {
            label: pA.name,
            sublabel: `${pA.teamAbbr} · ${pA.ppg.toFixed(1)} PTS · ${pA.apg.toFixed(1)} AST`,
          },
          {
            label: pB.name,
            sublabel: `${pB.teamAbbr} · ${pB.ppg.toFixed(1)} PTS · ${pB.apg.toFixed(1)} AST`,
          },
        ],
        correctIdx: aWins ? 0 : 1,
        revealDetail: `${pA.name}: ${pA.salaryDisplay} vs ${pB.name}: ${pB.salaryDisplay} (diferencia de ${formatMillionLabel(Math.abs(pA.salaryM - pB.salaryM))}).`,
      });
    } else {
      const target = pickUnused(withDraft);
      if (!target) continue;
      const exactLabel = target.isUndrafted
        ? 'Undrafted (No elegido)'
        : `Draft ${target.draftYear} · Pick #${target.draftPick}`;
      const distractors = buildDraftDistractors(target, withDraft, rand);
      const mixed = [
        { label: exactLabel, isCorrect: true },
        ...distractors.map((l) => ({ label: l, isCorrect: false })),
      ].sort(() => rand() - 0.5);
      const correctIdx = mixed.findIndex((x) => x.isCorrect);

      questions.push({
        id: `cd:${seedKey}:${i}:draft:${target.id}`,
        kind,
        prompt: `¿En qué posición y año del Draft NBA fue elegido ${target.name}?`,
        playerA: target,
        options: mixed.map((m) => ({ label: m.label })),
        correctIdx,
        revealDetail: `${target.name} (${target.teamAbbr}): ${target.draftLabelFull}.`,
      });
    }
  }

  return questions;
}

export function buildContractDraftShareText(params: {
  dateIso: string | null;
  isPractice: boolean;
  results: boolean[];
}): string {
  const { dateIso, isPractice, results } = params;
  const score = results.filter(Boolean).length;
  const emojis = results.map((ok) => (ok ? '🟩' : '🟥')).join('');
  const header = isPractice
    ? 'RadarNBA · Adivina Contrato/Draft (Práctica)'
    : `RadarNBA · Adivina Contrato/Draft (${dateIso || ''})`;
  return [header, `${score}/${results.length} aciertos`, '', emojis].join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. MAPA DE TIRO A CIEGAS (Daily + Practice target selection & sharing)
// ─────────────────────────────────────────────────────────────────────────────

export function pickBlindShotTarget(params: {
  pool: PlayerSummary[];
  dateIso: string;
  isPractice: boolean;
  excludeIds?: Set<string>;
}): PlayerSummary | null {
  const { pool, dateIso, isPractice, excludeIds } = params;
  // Require meaningful shooting volume (>= 11 PPG and >= 20 MIN) so the 6-zone chart has clear character
  const shooters = pool.filter((p) => {
    const avg = computePlayerSeason27Averages(p);
    return avg.ppg >= 11 && avg.mpg >= 20;
  });
  const candidates = (shooters.length >= 20 ? shooters : pool).sort((a, b) =>
    a.id.localeCompare(b.id)
  );
  if (candidates.length === 0) return null;

  if (!isPractice) {
    const idx = fnv1a32(`radarnba:blind-shot:v1:${dateIso}`) % candidates.length;
    return candidates[idx] || candidates[0];
  }

  const fresh = excludeIds
    ? candidates.filter((c) => !excludeIds.has(c.id))
    : candidates;
  const activePool = fresh.length > 0 ? fresh : candidates;
  return activePool[Math.floor(Math.random() * activePool.length)] || activePool[0];
}

export function buildBlindShotShareText(params: {
  dateIso: string | null;
  isPractice: boolean;
  won: boolean;
  attemptsUsed: number;
  maxAttempts: number;
}): string {
  const { dateIso, isPractice, won, attemptsUsed, maxAttempts } = params;
  const cells = Array.from({ length: attemptsUsed }, (_, idx) =>
    won && idx === attemptsUsed - 1 ? '🟩' : '⬛'
  ).join('');
  const header = isPractice
    ? 'RadarNBA · Mapa de Tiro a Ciegas (Práctica)'
    : `RadarNBA · Mapa de Tiro a Ciegas (${dateIso || ''})`;
  return [
    header,
    won ? `Acertado en ${attemptsUsed}/${maxAttempts}` : `Sin acierto (X/${maxAttempts})`,
    '',
    `🎯 ${cells}`,
  ].join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. MAYOR O MENOR (HIGHER / LOWER) — Endless streak engine
// ─────────────────────────────────────────────────────────────────────────────

export type HigherLowerMetricKey =
  | 'ppg'
  | 'rpg'
  | 'apg'
  | 'fg3mPg'
  | 'tsPct'
  | 'stocks'
  | 'mpg'
  | 'salaryM';

export interface HigherLowerMetricDef {
  key: HigherLowerMetricKey;
  label: string;
  shortLabel: string;
  unit: string;
  decimals: number;
  minGap: number;
  extract: (p: MysteryPlayerFactProfile) => number | null;
  format: (v: number) => string;
}

export const HIGHER_LOWER_METRICS: HigherLowerMetricDef[] = [
  {
    key: 'ppg',
    label: 'Puntos por partido (26-27)',
    shortLabel: 'PTS/P',
    unit: 'PTS',
    decimals: 1,
    minGap: 0.8,
    extract: (p) => p.ppg,
    format: (v) => `${v.toFixed(1)} PTS`,
  },
  {
    key: 'rpg',
    label: 'Rebotes por partido (26-27)',
    shortLabel: 'REB/P',
    unit: 'REB',
    decimals: 1,
    minGap: 0.5,
    extract: (p) => p.rpg,
    format: (v) => `${v.toFixed(1)} REB`,
  },
  {
    key: 'apg',
    label: 'Asistencias por partido (26-27)',
    shortLabel: 'AST/P',
    unit: 'AST',
    decimals: 1,
    minGap: 0.5,
    extract: (p) => p.apg,
    format: (v) => `${v.toFixed(1)} AST`,
  },
  {
    key: 'fg3mPg',
    label: 'Triples anotados/P (26-27)',
    shortLabel: '3PM/P',
    unit: '3PM',
    decimals: 1,
    minGap: 0.3,
    extract: (p) => p.fg3mPg,
    format: (v) => `${v.toFixed(1)} 3PM`,
  },
  {
    key: 'tsPct',
    label: 'Eficiencia True Shooting (TS%)',
    shortLabel: 'TS%',
    unit: '%',
    decimals: 1,
    minGap: 1.2,
    extract: (p) => (p.ppg >= 8 ? p.tsPct : null),
    format: (v) => `${v.toFixed(1)}% TS`,
  },
  {
    key: 'stocks',
    label: 'Robos + Tapones/P (Stocks)',
    shortLabel: 'Stocks',
    unit: 'STK',
    decimals: 1,
    minGap: 0.3,
    extract: (p) => Math.round((p.spg + p.bpg) * 10) / 10,
    format: (v) => `${v.toFixed(1)} STK`,
  },
  {
    key: 'mpg',
    label: 'Minutos por partido (26-27)',
    shortLabel: 'MIN/P',
    unit: 'MIN',
    decimals: 1,
    minGap: 1.2,
    extract: (p) => p.mpg,
    format: (v) => `${v.toFixed(1)} MIN`,
  },
  {
    key: 'salaryM',
    label: 'Salario oficial 2026-27 ($M)',
    shortLabel: 'Salario',
    unit: '$M',
    decimals: 1,
    minGap: 2.0,
    extract: (p) => (p.salaryM !== null && p.salaryM >= 1.5 ? p.salaryM : null),
    format: (v) => formatMillionLabel(v),
  },
];

export interface HigherLowerMatchup {
  roundIndex: number;
  metric: HigherLowerMetricDef;
  leftPlayer: MysteryPlayerFactProfile;
  leftValue: number;
  rightPlayer: MysteryPlayerFactProfile;
  rightValue: number;
}

export function generateHigherLowerRound(params: {
  profiles: MysteryPlayerFactProfile[];
  roundIndex: number;
  seedBase: string;
  previousRightId?: string | null;
  recentIds?: Set<string>;
}): HigherLowerMatchup | null {
  const { profiles, roundIndex, seedBase, previousRightId, recentIds } = params;
  if (profiles.length < 4) return null;

  const rand = mulberry32(fnv1a32(`radarnba:hl:v1:${seedBase}:${roundIndex}`));

  // Pick a metric that has enough valid players
  const minEligible = Math.min(10, Math.max(2, profiles.length));
  const validMetrics = HIGHER_LOWER_METRICS.filter(
    (m) => profiles.filter((p) => m.extract(p) !== null).length >= minEligible
  );
  if (validMetrics.length === 0) return null;

  for (let attempt = 0; attempt < 25; attempt++) {
    const metric = validMetrics[Math.floor(rand() * validMetrics.length)];
    const eligible = profiles.filter((p) => metric.extract(p) !== null);

    let leftPlayer: MysteryPlayerFactProfile | undefined;
    if (previousRightId && attempt < 10) {
      leftPlayer = eligible.find((p) => p.id === previousRightId);
    }
    if (!leftPlayer) {
      const freshLeft = recentIds
        ? eligible.filter((p) => !recentIds.has(p.id))
        : eligible;
      const poolLeft = freshLeft.length >= 4 ? freshLeft : eligible;
      leftPlayer = poolLeft[Math.floor(rand() * poolLeft.length)];
    }
    if (!leftPlayer) continue;
    const leftVal = metric.extract(leftPlayer);
    if (leftVal === null) continue;

    // Choose a right player that is close enough to be interesting, yet clearly different (>= minGap)
    const rightCandidates = eligible.filter((p) => {
      if (p.id === leftPlayer!.id) return false;
      const rv = metric.extract(p);
      if (rv === null) return false;
      return Math.abs(rv - leftVal) >= metric.minGap;
    });
    if (rightCandidates.length === 0) continue;

    // Bias toward closer, more engaging comparisons (top 45% closest values)
    const sortedByCloseness = [...rightCandidates].sort((a, b) => {
      const da = Math.abs((metric.extract(a) ?? 0) - leftVal);
      const db = Math.abs((metric.extract(b) ?? 0) - leftVal);
      return da - db;
    });
    const interestingSlice = sortedByCloseness.slice(
      0,
      Math.max(4, Math.floor(sortedByCloseness.length * 0.45))
    );
    const rightPlayer = interestingSlice[Math.floor(rand() * interestingSlice.length)];
    const rightVal = metric.extract(rightPlayer);
    if (rightVal === null) continue;

    return {
      roundIndex,
      metric,
      leftPlayer,
      leftValue: leftVal,
      rightPlayer,
      rightValue: rightVal,
    };
  }

  return null;
}

export function evaluateHigherLowerChoice(
  matchup: HigherLowerMatchup,
  choice: 'higher' | 'lower'
): boolean {
  if (choice === 'higher') {
    return matchup.rightValue >= matchup.leftValue;
  }
  return matchup.rightValue <= matchup.leftValue;
}

export function buildHigherLowerShareText(params: {
  streak: number;
  bestStreak: number;
  dateIso: string;
}): string {
  const { streak, bestStreak, dateIso } = params;
  const shownGreens = Math.min(streak, 15);
  const trail = `${'🟩'.repeat(shownGreens)}${streak > 15 ? `+${streak - 15}` : ''}🟥`;
  return [
    `RadarNBA · Mayor o Menor (${dateIso})`,
    `🔥 Racha: ${streak} · Récord personal: ${Math.max(streak, bestStreak)}`,
    '',
    trail,
  ].join('\n');
}

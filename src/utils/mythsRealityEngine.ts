import type {
  NbaClutchEntry,
  NbaDefenseHustleEntry,
  NbaScoringSplitsEntry,
  NbaShotZonesEntry,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import type { IndexedZeroCostAnalytics } from './zeroCostClient';
import { mean, round1 } from './analytics';
import type { SnapshotCellTone } from './exportImageCard';

export type MythVerdict = 'confirmed' | 'busted' | 'nuanced';
export type MythEntityType = 'team' | 'player';
export type MythCategoryId =
  | 'shooting'
  | 'defense'
  | 'clutch'
  | 'context'
  | 'creation'
  | 'impact';

export interface MythEvidenceMetric {
  label: string;
  value: string;
  benchmark?: string;
  tone?: SnapshotCellTone;
}

export interface MythCheckResult {
  id: string;
  checkerId: string;
  entityType: MythEntityType;
  entityId: string;
  entityName: string;
  teamAbbr: string;
  category: MythCategoryId;
  categoryLabelEs: string;
  claimQuestionEs: string;
  verdict: MythVerdict;
  verdictLabelEs: string;
  headlineEs: string;
  explanationEs: string;
  evidenceMetrics: MythEvidenceMetric[];
  sampleLabelEs: string;
  /** 0–100 score used to rank the most compelling myths in the League Global Radar */
  convictionScore: number;
}

export interface MythAdvancedPlayerLayers {
  clutchByPlayerId?: Record<string, NbaClutchEntry>;
  scoringByPlayerId?: Record<string, NbaScoringSplitsEntry>;
  defHustleByPlayerId?: Record<string, NbaDefenseHustleEntry>;
  shotZonesByPlayerId?: Record<string, NbaShotZonesEntry>;
}

export interface LeagueMythsRealityReport {
  allMyths: MythCheckResult[];
  topLeagueRadar: MythCheckResult[];
  teamMythsByAbbr: Record<string, MythCheckResult[]>;
  playerMythsById: Record<string, MythCheckResult[]>;
  summaryCounts: {
    total: number;
    confirmed: number;
    busted: number;
    nuanced: number;
    teamsEvaluated: number;
    playersEvaluated: number;
  };
}

export const MYTH_CATEGORY_LABELS: Record<MythCategoryId, string> = {
  shooting: 'Tiro y Triple',
  defense: 'Defensa y Suerte',
  clutch: 'Clutch y Finales',
  context: 'Contexto y Rivales',
  creation: 'Creación y Rol',
  impact: 'Impacto Real',
};

export const MYTH_VERDICT_META: Record<
  MythVerdict,
  {
    labelEs: string;
    shortEs: string;
    tone: SnapshotCellTone;
  }
> = {
  confirmed: {
    labelEs: 'REALIDAD CONFIRMADA',
    shortEs: 'Realidad',
    tone: 'positive',
  },
  busted: {
    labelEs: 'MITO DESMONTADO',
    shortEs: 'Mito desmontado',
    tone: 'negative',
  },
  nuanced: {
    labelEs: 'CON MATICES',
    shortEs: 'Con matices',
    tone: 'warning',
  },
};

function fmtSigned(n: number, dec = 1, suffix = ''): string {
  const abs = Math.abs(n).toFixed(dec);
  if (Math.abs(n) < 0.05) return `0.${'0'.repeat(dec)}${suffix}`;
  return `${n > 0 ? '+' : '−'}${abs}${suffix}`;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function getTeamNetRtg(t: TeamSummary): number {
  if (typeof t.netRtg === 'number' && Number.isFinite(t.netRtg)) return t.netRtg;
  if (typeof t.advanced?.netRtg === 'number' && Number.isFinite(t.advanced.netRtg)) {
    return t.advanced.netRtg;
  }
  return t.differential || 0;
}

function getTeamDefRtg(t: TeamSummary): number {
  if (typeof t.defRtg === 'number' && Number.isFinite(t.defRtg) && t.defRtg > 0) {
    return t.defRtg;
  }
  if (typeof t.advanced?.defRtg === 'number' && t.advanced.defRtg > 0) {
    return t.advanced.defRtg;
  }
  return t.avgPointsAgainst || 114;
}

interface LeagueTeamBaselines {
  avg3PAr: number;
  avgFg3Pct: number;
  avgDefRtg: number;
  avgHomeAwayGapPct: number;
  avgAstPct: number;
  teamWinPctByAbbr: Record<string, number>;
  defRankByAbbr: Record<string, number>;
}

function computeLeagueTeamBaselines(teams: TeamSummary[]): LeagueTeamBaselines {
  const threeRates: number[] = [];
  const fg3Pcts: number[] = [];
  const defRtgs: number[] = [];
  const homeAwayGaps: number[] = [];
  const astPcts: number[] = [];
  const teamWinPctByAbbr: Record<string, number> = {};

  for (const t of teams) {
    const abbr = String(t.abbreviation || '').toUpperCase();
    const gp = (t.wins || 0) + (t.losses || 0);
    teamWinPctByAbbr[abbr] = gp > 0 ? t.wins / gp : t.winPct || 0.5;

    const sumFga = t.games.reduce((s, g) => s + (g.fga || 0), 0);
    const sumFg3a = t.games.reduce((s, g) => s + (g.fg3a || 0), 0);
    const sumFg3m = t.games.reduce((s, g) => s + (g.fg3m || 0), 0);
    const sumFgm = t.games.reduce((s, g) => s + (g.fgm || 0), 0);
    const sumAst = t.games.reduce((s, g) => s + (g.ast || 0), 0);

    if (sumFga > 0) threeRates.push((sumFg3a / sumFga) * 100);
    if (sumFg3a > 0) fg3Pcts.push((sumFg3m / sumFg3a) * 100);
    defRtgs.push(getTeamDefRtg(t));
    if (sumFgm > 0) astPcts.push((sumAst / sumFgm) * 100);

    const homeGames = t.games.filter((g) => g.isHome);
    const awayGames = t.games.filter((g) => !g.isHome);
    if (homeGames.length > 0 && awayGames.length > 0) {
      const hW = homeGames.filter((g) => g.result === 'W').length / homeGames.length;
      const aW = awayGames.filter((g) => g.result === 'W').length / awayGames.length;
      homeAwayGaps.push((hW - aW) * 100);
    }
  }

  const sortedDef = [...teams].sort((a, b) => getTeamDefRtg(a) - getTeamDefRtg(b));
  const defRankByAbbr: Record<string, number> = {};
  sortedDef.forEach((t, idx) => {
    defRankByAbbr[String(t.abbreviation || '').toUpperCase()] = idx + 1;
  });

  return {
    avg3PAr: threeRates.length > 0 ? mean(threeRates) : 40.0,
    avgFg3Pct: fg3Pcts.length > 0 ? mean(fg3Pcts) : 36.2,
    avgDefRtg: defRtgs.length > 0 ? mean(defRtgs) : 114.0,
    avgHomeAwayGapPct: homeAwayGaps.length > 0 ? mean(homeAwayGaps) : 11.5,
    avgAstPct: astPcts.length > 0 ? mean(astPcts) : 63.0,
    teamWinPctByAbbr,
    defRankByAbbr,
  };
}

export function evaluateTeamMyths(
  team: TeamSummary,
  allTeams: TeamSummary[],
  allPlayers: PlayerSummary[],
  zeroCostData?: IndexedZeroCostAnalytics | null,
  precomputedBaselines?: LeagueTeamBaselines
): MythCheckResult[] {
  const baselines = precomputedBaselines || computeLeagueTeamBaselines(allTeams);
  const abbr = String(team.abbreviation || '').toUpperCase();
  const games = Array.isArray(team.games) ? team.games : [];
  const gp = Math.max(1, games.length || (team.wins || 0) + (team.losses || 0));
  const winPct = (team.wins || 0) + (team.losses || 0) > 0
    ? team.wins / (team.wins + team.losses)
    : team.winPct || 0.5;
  const netRtg = getTeamNetRtg(team);
  const defRtg = getTeamDefRtg(team);
  const defRank = baselines.defRankByAbbr[abbr] ?? 15;
  const zc = zeroCostData?.teamsByAbbr[abbr] || zeroCostData?.teamsById[String(team.id)];

  const results: MythCheckResult[] = [];

  // -------------------------------------------------------------------------
  // 1. ¿Vive solo del triple?
  // -------------------------------------------------------------------------
  {
    const sumFga = games.reduce((s, g) => s + (g.fga || 0), 0);
    const sumFg3a = games.reduce((s, g) => s + (g.fg3a || 0), 0);
    const sumFg3m = games.reduce((s, g) => s + (g.fg3m || 0), 0);
    const sumFgm = games.reduce((s, g) => s + (g.fgm || 0), 0);
    const threeRate = sumFga > 0 ? (sumFg3a / sumFga) * 100 : baselines.avg3PAr;
    const fg3Pct = sumFg3a > 0 ? (sumFg3m / sumFg3a) * 100 : team.fg3Pct || 36;
    const fg2Pct = sumFga - sumFg3a > 0 ? ((sumFgm - sumFg3m) / (sumFga - sumFg3a)) * 100 : 54;

    const cold3Games = games.filter(
      (g) => g.fg3a > 0 && (g.fg3m / g.fg3a) * 100 < 33.0
    );
    const cold3Wins = cold3Games.filter((g) => g.result === 'W').length;
    const cold3WinPct =
      cold3Games.length > 0 ? (cold3Wins / cold3Games.length) * 100 : winPct * 100;
    const rateDelta = threeRate - baselines.avg3PAr;

    let verdict: MythVerdict = 'nuanced';
    let headlineEs = `${team.shortName} combina volumen exterior con recursos interiores`;
    let explanationEs = `Lanza un ${threeRate.toFixed(1)}% de sus tiros desde el triple (${fmtSigned(rateDelta, 1, ' pp')} vs media NBA) y gana el ${cold3WinPct.toFixed(0)}% cuando baja del 33% exterior.`;
    let conviction = 58;

    if (rateDelta >= 3.2 && cold3Games.length >= 5 && cold3WinPct <= 35) {
      verdict = 'confirmed';
      headlineEs = `Alta dependencia del triple: sufre cuando baja del 33%`;
      explanationEs = `Con ${threeRate.toFixed(1)}% de frecuencia exterior (${fmtSigned(rateDelta, 1, ' pp')} sobre la liga), su balance cae a ${cold3Wins}-${cold3Games.length - cold3Wins} (${cold3WinPct.toFixed(0)}%V) en noches frías desde el arco.`;
      conviction = clamp(72 + Math.abs(rateDelta) * 3.5 + (40 - cold3WinPct) * 0.4, 70, 96);
    } else if (rateDelta >= 3.2 && cold3Games.length >= 5 && cold3WinPct >= 52) {
      verdict = 'busted';
      headlineEs = `Lanza muchos triples, pero también gana sin acierto exterior`;
      explanationEs = `Aunque tira un ${threeRate.toFixed(1)}% desde el triple, sostiene un ${cold3Wins}-${cold3Games.length - cold3Wins} (${cold3WinPct.toFixed(0)}%V) cuando no llega al 33% exterior y anota el ${fg2Pct.toFixed(1)}% en tiros de 2.`;
      conviction = clamp(74 + Math.abs(rateDelta) * 3 + (cold3WinPct - 45) * 0.5, 72, 95);
    } else if (rateDelta <= -3.0) {
      verdict = 'busted';
      headlineEs = `No vive del triple: su identidad pasa por la pintura y el tiro de 2`;
      explanationEs = `Solo el ${threeRate.toFixed(1)}% de sus lanzamientos son triples (${fmtSigned(rateDelta, 1, ' pp')} bajo la media NBA), apoyándose en un ${fg2Pct.toFixed(1)}% en tiros de 2.`;
      conviction = clamp(68 + Math.abs(rateDelta) * 3.2, 65, 92);
    }

    results.push({
      id: `team:${abbr}:3pt`,
      checkerId: 'team_three_point_dependent',
      entityType: 'team',
      entityId: String(team.id),
      entityName: team.name,
      teamAbbr: abbr,
      category: 'shooting',
      categoryLabelEs: MYTH_CATEGORY_LABELS.shooting,
      claimQuestionEs: `¿${team.shortName} vive solo del triple?`,
      verdict,
      verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
      headlineEs,
      explanationEs,
      evidenceMetrics: [
        {
          label: 'Frec. Triple (3PAr)',
          value: `${threeRate.toFixed(1)}%`,
          benchmark: `NBA ${baselines.avg3PAr.toFixed(1)}%`,
          tone: rateDelta >= 3 ? 'accent' : 'neutral',
        },
        {
          label: 'Balance si <33% 3P',
          value: cold3Games.length > 0 ? `${cold3Wins}-${cold3Games.length - cold3Wins}` : '—',
          benchmark: `${cold3WinPct.toFixed(0)}%V`,
          tone: cold3WinPct >= 50 ? 'positive' : cold3WinPct <= 35 ? 'negative' : 'warning',
        },
        {
          label: 'Acierto 3P% / 2P%',
          value: `${fg3Pct.toFixed(1)}% / ${fg2Pct.toFixed(1)}%`,
          benchmark: `3P NBA ${baselines.avgFg3Pct.toFixed(1)}%`,
          tone: fg2Pct >= 55 ? 'positive' : 'neutral',
        },
      ],
      sampleLabelEs: `${gp} PJ · ${cold3Games.length} noches <33% 3P`,
      convictionScore: round1(conviction),
    });
  }

  // -------------------------------------------------------------------------
  // 2. ¿Defensa real o suerte en el triple rival?
  // -------------------------------------------------------------------------
  {
    const opp3Pct = zc?.oppFg3Pct ?? null;
    const opp3Luck = zc?.opp3PtLuckDelta ?? null; // positive = opponents shooting WORSE than NBA avg (favorable luck for defense)
    const defDelta = baselines.avgDefRtg - defRtg; // positive = better than league avg

    let verdict: MythVerdict = 'nuanced';
    let headlineEs = `Defensa #${defRank} NBA en línea con el rendimiento esperado`;
    let explanationEs = `Presenta un DefRtg de ${defRtg.toFixed(1)} (${fmtSigned(-defDelta, 1)} vs media NBA ${baselines.avgDefRtg.toFixed(1)}).`;
    let conviction = 55;

    if (opp3Pct !== null && opp3Luck !== null) {
      if (defRank <= 12 && opp3Luck >= 1.6) {
        verdict = 'busted';
        headlineEs = `Alerta de regresión: su defensa se beneficia de un 3P% rival bajo (${opp3Pct.toFixed(1)}%)`;
        explanationEs = `Es defensa #${defRank} (${defRtg.toFixed(1)} DefRtg), pero sus rivales solo aciertan el ${opp3Pct.toFixed(1)}% en triples (${fmtSigned(-opp3Luck, 1, ' pp')} bajo la media NBA), un factor históricamente volátil.`;
        conviction = clamp(74 + opp3Luck * 6.5, 72, 95);
      } else if (defRank <= 10 && opp3Luck <= 1.0) {
        verdict = 'confirmed';
        headlineEs = `Defensa de élite sostenible (#${defRank} NBA) sin ayuda del triple rival`;
        explanationEs = `Mantiene un ${defRtg.toFixed(1)} DefRtg pese a que los rivales tiran un ${opp3Pct.toFixed(1)}% de tres, demostrando solidez estructural en protección de aro y pérdidas.`;
        conviction = clamp(78 + defDelta * 3.5, 74, 96);
      } else if (defRank >= 18 && opp3Luck <= -1.4) {
        verdict = 'busted';
        headlineEs = `Su defensa está castigada por acierto rival anormal en el triple (${opp3Pct.toFixed(1)}%)`;
        explanationEs = `Figura #${defRank} en DefRtg (${defRtg.toFixed(1)}), pero soporta un ${opp3Pct.toFixed(1)}% rival desde el arco (${fmtSigned(-opp3Luck, 1, ' pp')} sobre la media), con margen de mejora por regresión.`;
        conviction = clamp(72 + Math.abs(opp3Luck) * 6, 70, 93);
      } else {
        explanationEs = `Defensa #${defRank} (${defRtg.toFixed(1)} DefRtg) con ${opp3Pct.toFixed(1)}% rival en triples (desviación ${fmtSigned(-opp3Luck, 1, ' pp')}), sin sesgo extremo de suerte exterior.`;
        conviction = clamp(52 + Math.abs(defDelta) * 3, 50, 72);
      }
    } else if (defRank <= 8) {
      verdict = 'confirmed';
      headlineEs = `Bloque defensivo consolidado en el Top 8 NBA (#${defRank})`;
      explanationEs = `Con ${defRtg.toFixed(1)} DefRtg (${fmtSigned(-defDelta, 1)} mejor que la media de liga), sostiene una de las defensas más fiables del campeonato.`;
      conviction = clamp(70 + defDelta * 3.2, 68, 90);
    } else if (defRank >= 23) {
      verdict = 'busted';
      headlineEs = `Defensa vulnerable en el tercio inferior de la liga (#${defRank})`;
      explanationEs = `Encaja ${defRtg.toFixed(1)} puntos por 100 posesiones (${fmtSigned(-defDelta, 1)} peor que la media NBA), un lastre estructural en duelos de alto nivel.`;
      conviction = clamp(68 + Math.abs(defDelta) * 3.0, 66, 89);
    }

    results.push({
      id: `team:${abbr}:defense`,
      checkerId: 'team_defense_or_3pt_luck',
      entityType: 'team',
      entityId: String(team.id),
      entityName: team.name,
      teamAbbr: abbr,
      category: 'defense',
      categoryLabelEs: MYTH_CATEGORY_LABELS.defense,
      claimQuestionEs: `¿La defensa de ${team.shortName} es real o suerte en el triple rival?`,
      verdict,
      verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
      headlineEs,
      explanationEs,
      evidenceMetrics: [
        {
          label: 'DefRtg (Rango NBA)',
          value: `${defRtg.toFixed(1)} (#${defRank})`,
          benchmark: `NBA ${baselines.avgDefRtg.toFixed(1)}`,
          tone: defRank <= 10 ? 'positive' : defRank >= 21 ? 'negative' : 'neutral',
        },
        {
          label: '3P% Rival Permitido',
          value: opp3Pct !== null ? `${opp3Pct.toFixed(1)}%` : '—',
          benchmark: opp3Luck !== null ? `Suerte ${fmtSigned(opp3Luck, 1, ' pp')}` : 'Sin split 3P rival',
          tone:
            opp3Luck !== null
              ? opp3Luck >= 1.5
                ? 'warning'
                : opp3Luck <= -1.4
                ? 'sky'
                : 'positive'
              : 'muted',
        },
        {
          label: 'Puntos Encajados',
          value: `${team.avgPointsAgainst.toFixed(1)}`,
          benchmark: `Net ${fmtSigned(netRtg, 1)}`,
          tone: netRtg >= 3 ? 'positive' : netRtg <= -3 ? 'negative' : 'neutral',
        },
      ],
      sampleLabelEs: `${gp} PJ temporada regular`,
      convictionScore: round1(conviction),
    });
  }

  // -------------------------------------------------------------------------
  // 3. ¿Equipo Clutch real o espejismo en finales apretados?
  // -------------------------------------------------------------------------
  {
    const closeGames = games.filter((g) => Math.abs(g.differential) <= 5);
    const closeWins = closeGames.filter((g) => g.result === 'W').length;
    const closeLosses = closeGames.length - closeWins;
    const closeWinPct =
      closeGames.length > 0 ? (closeWins / closeGames.length) * 100 : winPct * 100;
    const pythWins =
      zc?.pythagoreanWins ??
      round1(
        gp *
          (Math.pow(Math.max(1, team.avgPointsFor), 13.91) /
            (Math.pow(Math.max(1, team.avgPointsFor), 13.91) +
              Math.pow(Math.max(1, team.avgPointsAgainst), 13.91)))
      );
    const luckWinsDelta = zc?.luckWinsDelta ?? round1((team.wins || 0) - pythWins);
    const clutchGap = closeWinPct - winPct * 100;

    let verdict: MythVerdict = 'nuanced';
    let headlineEs = `Cierre equilibrado: ${closeWins}-${closeLosses} en partidos decididos por ≤5 pts`;
    let explanationEs = `Su porcentaje en finales ajustados (${closeWinPct.toFixed(0)}%) acompaña su rendimiento global (${(winPct * 100).toFixed(0)}%V, Δ Pitágoras ${fmtSigned(luckWinsDelta, 1)}V).`;
    let conviction = 54;

    if (closeGames.length >= 8 && closeWinPct >= 64 && luckWinsDelta >= 2.5) {
      verdict = 'busted';
      headlineEs = `Balance inflado en finales apretados (${closeWins}-${closeLosses}) por encima de su NetRtg`;
      explanationEs = `Lleva ${fmtSigned(luckWinsDelta, 1)} victorias por encima de su proyección Pitagórica (${pythWins.toFixed(1)}V esperadas), impulsado por un ${closeWinPct.toFixed(0)}%V en finales de ≤5 pts.`;
      conviction = clamp(74 + luckWinsDelta * 4.2, 72, 95);
    } else if (closeGames.length >= 8 && closeWinPct >= 62 && netRtg >= 2.5) {
      verdict = 'confirmed';
      headlineEs = `Ejecución clutch respaldada por dominio colectivo (${closeWins}-${closeLosses})`;
      explanationEs = `Combina un sólido NetRtg (${fmtSigned(netRtg, 1)}) con un excelente ${closeWinPct.toFixed(0)}%V en finales de ≤5 puntos, confirmando fiabilidad en posesiones decisivas.`;
      conviction = clamp(72 + (closeWinPct - 55) * 0.9, 70, 93);
    } else if (closeGames.length >= 8 && closeWinPct <= 36) {
      verdict = 'busted';
      headlineEs = `Se atasca en finales apretados: solo ${closeWins}-${closeLosses} en partidos de ≤5 pts`;
      explanationEs = `Cae al ${closeWinPct.toFixed(0)}%V en duelos cerrados (${fmtSigned(clutchGap, 0, ' pp')} respecto a su %V global), con ${fmtSigned(luckWinsDelta, 1)}V frente a Pitágoras.`;
      conviction = clamp(72 + (45 - closeWinPct) * 0.9, 70, 94);
    }

    results.push({
      id: `team:${abbr}:clutch`,
      checkerId: 'team_clutch_mirage',
      entityType: 'team',
      entityId: String(team.id),
      entityName: team.name,
      teamAbbr: abbr,
      category: 'clutch',
      categoryLabelEs: MYTH_CATEGORY_LABELS.clutch,
      claimQuestionEs: `¿${team.shortName} es clutch de verdad o espejismo en finales apretados?`,
      verdict,
      verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
      headlineEs,
      explanationEs,
      evidenceMetrics: [
        {
          label: 'Finales ≤5 pts',
          value: closeGames.length > 0 ? `${closeWins}-${closeLosses}` : '0 PJ',
          benchmark: `${closeWinPct.toFixed(0)}%V`,
          tone: closeWinPct >= 60 ? 'positive' : closeWinPct <= 38 ? 'negative' : 'neutral',
        },
        {
          label: 'Victorias vs Pitágoras',
          value: fmtSigned(luckWinsDelta, 1, ' V'),
          benchmark: `Esp. ${pythWins.toFixed(1)}V`,
          tone:
            luckWinsDelta >= 2.5
              ? 'warning'
              : luckWinsDelta <= -2.5
              ? 'sky'
              : 'positive',
        },
        {
          label: 'NetRtg Global',
          value: fmtSigned(netRtg, 1),
          benchmark: `Global ${(winPct * 100).toFixed(0)}%V`,
          tone: netRtg >= 3 ? 'positive' : netRtg <= -3 ? 'negative' : 'neutral',
        },
      ],
      sampleLabelEs: `${closeGames.length} finales ≤5 pts en ${gp} PJ`,
      convictionScore: round1(conviction),
    });
  }

  // -------------------------------------------------------------------------
  // 4. ¿Solo funciona en casa / se desploma fuera?
  // -------------------------------------------------------------------------
  {
    const homeGames = games.filter((g) => g.isHome);
    const awayGames = games.filter((g) => !g.isHome);
    const homeW = homeGames.filter((g) => g.result === 'W').length;
    const awayW = awayGames.filter((g) => g.result === 'W').length;
    const homePct = homeGames.length > 0 ? (homeW / homeGames.length) * 100 : winPct * 100;
    const awayPct = awayGames.length > 0 ? (awayW / awayGames.length) * 100 : winPct * 100;
    const gap = homePct - awayPct;
    const homeNet = homeGames.length > 0 ? mean(homeGames.map((g) => g.netRtg)) : netRtg;
    const awayNet = awayGames.length > 0 ? mean(awayGames.map((g) => g.netRtg)) : netRtg;

    let verdict: MythVerdict = 'nuanced';
    let headlineEs = `Brecha Casa/Fuera estándar (${fmtSigned(gap, 0, ' pp')})`;
    let explanationEs = `Firma ${homeW}-${homeGames.length - homeW} en casa (${homePct.toFixed(0)}%) y ${awayW}-${awayGames.length - awayW} fuera (${awayPct.toFixed(0)}%), cerca de la media NBA (${baselines.avgHomeAwayGapPct.toFixed(0)} pp).`;
    let conviction = 52;

    if (homeGames.length >= 6 && awayGames.length >= 6 && gap >= 22) {
      verdict = 'confirmed';
      headlineEs = `Fuerte dependencia de su pabellón: cae ${gap.toFixed(0)} pp como visitante`;
      explanationEs = `En casa rinde al ${homePct.toFixed(0)}%V (${fmtSigned(homeNet, 1)} NetRtg), pero lejos de su pista se desploma al ${awayPct.toFixed(0)}%V (${fmtSigned(awayNet, 1)} NetRtg).`;
      conviction = clamp(72 + (gap - 18) * 1.1, 70, 96);
    } else if (homeGames.length >= 6 && awayGames.length >= 6 && awayPct >= 55 && gap <= 8) {
      verdict = 'busted';
      headlineEs = `Fiable en cualquier pabellón: ${awayW}-${awayGames.length - awayW} a domicilio (${awayPct.toFixed(0)}%V)`;
      explanationEs = `No depende del factor cancha: mantiene un ${awayPct.toFixed(0)}%V fuera con ${fmtSigned(awayNet, 1)} NetRtg visitante, mejor estabilidad que el promedio NBA.`;
      conviction = clamp(72 + (awayPct - 50) * 0.75, 70, 94);
    } else if (homeGames.length >= 6 && awayGames.length >= 6 && gap <= -8) {
      verdict = 'busted';
      headlineEs = `Rinde incluso mejor como visitante (${awayPct.toFixed(0)}%V) que en casa`;
      explanationEs = `Lejos de su pabellón suma ${awayW}-${awayGames.length - awayW} (${fmtSigned(awayNet, 1)} NetRtg), superando su rendimiento local (${homePct.toFixed(0)}%V).`;
      conviction = clamp(74 + Math.abs(gap) * 0.9, 72, 92);
    }

    results.push({
      id: `team:${abbr}:homeaway`,
      checkerId: 'team_home_away_split',
      entityType: 'team',
      entityId: String(team.id),
      entityName: team.name,
      teamAbbr: abbr,
      category: 'context',
      categoryLabelEs: MYTH_CATEGORY_LABELS.context,
      claimQuestionEs: `¿${team.shortName} solo funciona en casa y se desploma fuera?`,
      verdict,
      verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
      headlineEs,
      explanationEs,
      evidenceMetrics: [
        {
          label: 'Casa',
          value: `${homeW}-${homeGames.length - homeW} (${homePct.toFixed(0)}%)`,
          benchmark: `Net ${fmtSigned(homeNet, 1)}`,
          tone: homePct >= 60 ? 'positive' : 'neutral',
        },
        {
          label: 'Fuera',
          value: `${awayW}-${awayGames.length - awayW} (${awayPct.toFixed(0)}%)`,
          benchmark: `Net ${fmtSigned(awayNet, 1)}`,
          tone: awayPct >= 55 ? 'positive' : awayPct <= 35 ? 'negative' : 'warning',
        },
        {
          label: 'Brecha Local − Vis.',
          value: fmtSigned(gap, 0, ' pp'),
          benchmark: `Media NBA +${baselines.avgHomeAwayGapPct.toFixed(0)} pp`,
          tone: gap >= 22 ? 'negative' : gap <= 8 ? 'positive' : 'neutral',
        },
      ],
      sampleLabelEs: `${homeGames.length}C / ${awayGames.length}F disputados`,
      convictionScore: round1(conviction),
    });
  }

  // -------------------------------------------------------------------------
  // 5. ¿Compite contra equipos ≥.500 o solo engorda ante débiles?
  // -------------------------------------------------------------------------
  {
    const vsGood = games.filter(
      (g) => (baselines.teamWinPctByAbbr[String(g.opponentAbbr || '').toUpperCase()] ?? 0.5) >= 0.5
    );
    const vsWeak = games.filter(
      (g) => (baselines.teamWinPctByAbbr[String(g.opponentAbbr || '').toUpperCase()] ?? 0.5) < 0.5
    );
    const goodW = vsGood.filter((g) => g.result === 'W').length;
    const weakW = vsWeak.filter((g) => g.result === 'W').length;
    const goodPct = vsGood.length > 0 ? (goodW / vsGood.length) * 100 : 50;
    const weakPct = vsWeak.length > 0 ? (weakW / vsWeak.length) * 100 : 50;
    const goodNet = vsGood.length > 0 ? mean(vsGood.map((g) => g.netRtg)) : 0;

    let verdict: MythVerdict = 'nuanced';
    let headlineEs = `Balance coherente frente a rivales de zona alta (${goodW}-${vsGood.length - goodW})`;
    let explanationEs = `Registra un ${goodPct.toFixed(0)}%V ante conjuntos ≥.500 (${fmtSigned(goodNet, 1)} NetRtg) y un ${weakPct.toFixed(0)}%V frente a equipos <.500.`;
    let conviction = 55;

    if (vsGood.length >= 8 && goodPct >= 55 && goodNet >= 1.5) {
      verdict = 'confirmed';
      headlineEs = `Aspirante contrastado: balance ganador (${goodW}-${vsGood.length - goodW}) ante rivales ≥.500`;
      explanationEs = `No vive del calendario blando: gana el ${goodPct.toFixed(0)}% contra equipos de récord positivo con un ${fmtSigned(goodNet, 1)} NetRtg en duelos directos.`;
      conviction = clamp(74 + (goodPct - 50) * 0.9, 72, 95);
    } else if (vsGood.length >= 8 && winPct >= 0.5 && goodPct <= 40 && weakPct - goodPct >= 28) {
      verdict = 'busted';
      headlineEs = `Engorda ante equipos <.500 (${weakPct.toFixed(0)}%V) pero sufre ante rivales ≥.500 (${goodPct.toFixed(0)}%V)`;
      explanationEs = `Pese a su récord global positivo, cae a ${goodW}-${vsGood.length - goodW} (${fmtSigned(goodNet, 1)} NetRtg) cuando se mide a rivales de Playoffs.`;
      conviction = clamp(76 + (weakPct - goodPct - 20) * 0.7, 74, 96);
    } else if (vsGood.length >= 8 && goodPct <= 30) {
      verdict = 'busted';
      headlineEs = `Muy lejos de la élite: solo ${goodW}-${vsGood.length - goodW} frente a equipos ≥.500`;
      explanationEs = `Apenas gana el ${goodPct.toFixed(0)}% contra conjuntos de récord positivo (${fmtSigned(goodNet, 1)} NetRtg).`;
      conviction = clamp(68 + (35 - goodPct) * 0.8, 66, 90);
    }

    results.push({
      id: `team:${abbr}:vsgood`,
      checkerId: 'team_beats_good_teams',
      entityType: 'team',
      entityId: String(team.id),
      entityName: team.name,
      teamAbbr: abbr,
      category: 'context',
      categoryLabelEs: MYTH_CATEGORY_LABELS.context,
      claimQuestionEs: `¿${team.shortName} compite de verdad contra rivales ≥.500?`,
      verdict,
      verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
      headlineEs,
      explanationEs,
      evidenceMetrics: [
        {
          label: 'vs Rivales ≥.500',
          value: `${goodW}-${vsGood.length - goodW}`,
          benchmark: `${goodPct.toFixed(0)}%V`,
          tone: goodPct >= 54 ? 'positive' : goodPct <= 40 ? 'negative' : 'warning',
        },
        {
          label: 'NetRtg vs ≥.500',
          value: fmtSigned(goodNet, 1),
          benchmark: `${vsGood.length} duelos`,
          tone: goodNet >= 1.5 ? 'positive' : goodNet <= -2 ? 'negative' : 'neutral',
        },
        {
          label: 'vs Rivales <.500',
          value: `${weakW}-${vsWeak.length - weakW}`,
          benchmark: `${weakPct.toFixed(0)}%V`,
          tone: weakPct >= 70 ? 'positive' : 'neutral',
        },
      ],
      sampleLabelEs: `${vsGood.length} PJ vs ≥.500 · ${vsWeak.length} PJ vs <.500`,
      convictionScore: round1(conviction),
    });
  }

  // -------------------------------------------------------------------------
  // 6. ¿Ataque coral o dependencia extrema de una sola estrella?
  // -------------------------------------------------------------------------
  {
    const roster = allPlayers
      .filter((p) => String(p.teamAbbr || '').toUpperCase() === abbr && (p.gamesPlayed || p.games.length) >= 5)
      .sort((a, b) => (b.ptsAvg || 0) - (a.ptsAvg || 0));
    const topScorer = roster[0];
    const topScorerShare =
      topScorer && team.avgPointsFor > 0
        ? ((topScorer.ptsAvg || 0) / team.avgPointsFor) * 100
        : 22;
    const sumFgm = games.reduce((s, g) => s + (g.fgm || 0), 0);
    const sumAst = games.reduce((s, g) => s + (g.ast || 0), 0);
    const astPct =
      typeof team.advanced?.astPct === 'number' && team.advanced.astPct > 0
        ? team.advanced.astPct
        : sumFgm > 0
        ? (sumAst / sumFgm) * 100
        : baselines.avgAstPct;
    const pillarDiff = zc?.pillarOnOffNetDiff ?? null;
    const pillarName = zc?.pillarPlayerName || topScorer?.name || 'Referente';

    let verdict: MythVerdict = 'nuanced';
    let headlineEs = `Equilibrio entre referente principal (${topScorer?.name || 'Líder'}) y reparto coral`;
    let explanationEs = `Su máximo anotador concentra el ${topScorerShare.toFixed(1)}% de los puntos y el equipo asiste el ${astPct.toFixed(1)}% de sus canastas.`;
    let conviction = 54;

    if (
      topScorerShare >= 26.5 ||
      (pillarDiff !== null && pillarDiff >= 10.5 && topScorerShare >= 23)
    ) {
      verdict = 'confirmed';
      headlineEs = `Alta dependencia de ${pillarName}: sostiene el techo ofensivo del equipo`;
      explanationEs = `${topScorer?.name || pillarName} absorbe el ${topScorerShare.toFixed(1)}% de la anotación${pillarDiff !== null ? ` y registra un impacto On/Off de ${fmtSigned(pillarDiff, 1)} NetRtg` : ''}.`;
      conviction = clamp(
        72 + Math.max(0, topScorerShare - 24) * 3 + Math.max(0, (pillarDiff ?? 0) - 8) * 1.4,
        70,
        95
      );
    } else if (astPct >= baselines.avgAstPct + 3.0 && topScorerShare <= 22.5) {
      verdict = 'busted';
      headlineEs = `Ataque coral genuino: alta circulación (${astPct.toFixed(1)}% AST) y anotación repartida`;
      explanationEs = `Ningún jugador supera el ${topScorerShare.toFixed(1)}% de los puntos del equipo y su tasa de canastas asistidas supera en ${fmtSigned(astPct - baselines.avgAstPct, 1, ' pp')} a la liga.`;
      conviction = clamp(72 + (astPct - baselines.avgAstPct) * 3.5, 70, 93);
    }

    results.push({
      id: `team:${abbr}:coral`,
      checkerId: 'team_star_dependency',
      entityType: 'team',
      entityId: String(team.id),
      entityName: team.name,
      teamAbbr: abbr,
      category: 'creation',
      categoryLabelEs: MYTH_CATEGORY_LABELS.creation,
      claimQuestionEs: `¿${team.shortName} tiene dependencia extrema de una sola estrella?`,
      verdict,
      verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
      headlineEs,
      explanationEs,
      evidenceMetrics: [
        {
          label: 'Cuota del Líder PTS',
          value: `${topScorerShare.toFixed(1)}%`,
          benchmark: topScorer ? `${topScorer.name.split(' ').slice(-1)[0]} (${(topScorer.ptsAvg || 0).toFixed(1)})` : 'Plantilla',
          tone: topScorerShare >= 26.5 ? 'warning' : topScorerShare <= 22 ? 'positive' : 'neutral',
        },
        {
          label: '% Canastas Asistidas',
          value: `${astPct.toFixed(1)}%`,
          benchmark: `NBA ${baselines.avgAstPct.toFixed(1)}%`,
          tone: astPct >= baselines.avgAstPct + 2.5 ? 'positive' : 'neutral',
        },
        {
          label: 'Impacto On/Off Pilar',
          value: pillarDiff !== null ? fmtSigned(pillarDiff, 1) : '—',
          benchmark: pillarName.split(' ').slice(-1)[0],
          tone:
            pillarDiff !== null
              ? pillarDiff >= 10
                ? 'warning'
                : 'positive'
              : 'muted',
        },
      ],
      sampleLabelEs: `${roster.length} jugadores de rotación`,
      convictionScore: round1(conviction),
    });
  }

  return results.sort((a, b) => b.convictionScore - a.convictionScore);
}

export function evaluatePlayerMyths(
  player: PlayerSummary,
  allTeams: TeamSummary[],
  zeroCostData?: IndexedZeroCostAnalytics | null,
  advancedLayers?: MythAdvancedPlayerLayers
): MythCheckResult[] {
  const games = Array.isArray(player.games) ? player.games : [];
  const gp = Math.max(1, player.gamesPlayed || games.length || 1);
  const mpg = player.minutesAvg || (games.length > 0 ? mean(games.map((g) => g.minutes)) : 0);
  const pts = player.ptsAvg || (games.length > 0 ? mean(games.map((g) => g.points)) : 0);
  const tsPct = player.tsPct || (games.length > 0 ? mean(games.map((g) => g.tsPct)) : 56);
  const efgPct = player.efgPct || (games.length > 0 ? mean(games.map((g) => g.efgPct)) : 52);
  const usg = player.usgAvg || 20;
  const plusMinus = player.plusMinusAvg ?? (games.length > 0 ? mean(games.map((g) => g.plusMinus)) : 0);
  const abbr = String(player.teamAbbr || '').toUpperCase();

  const zc = zeroCostData?.playersById[String(player.id)];
  const clutchRow = advancedLayers?.clutchByPlayerId?.[String(player.id)];
  const scoringRow = advancedLayers?.scoringByPlayerId?.[String(player.id)];
  const defHustleRow = advancedLayers?.defHustleByPlayerId?.[String(player.id)];

  const results: MythCheckResult[] = [];

  // -------------------------------------------------------------------------
  // 1. ¿Anotador clutch real o volumen ineficiente?
  // -------------------------------------------------------------------------
  {
    const cGp = clutchRow?.gp ?? 0;
    const cPts = clutchRow?.pts ?? null;
    const cFgPct = clutchRow?.fgPct ?? null;
    const cPm = clutchRow?.plusMinus ?? null;

    if (cGp >= 6 && cPts !== null && cFgPct !== null) {
      const cTsApprox = clutchRow?.tsPct ?? cFgPct + 5;
      let verdict: MythVerdict = 'nuanced';
      let headlineEs = `Rendimiento clutch estándar (${cPts.toFixed(1)} PTS · ${cFgPct.toFixed(1)}% TC)`;
      let explanationEs = `En ${cGp} finales cerrados mantiene ${cPts.toFixed(1)} puntos con ${cFgPct.toFixed(1)}% en tiros de campo y ${fmtSigned(cPm ?? 0, 1)} en +/-.`;
      let conviction = 56;

      if (cPts >= 2.8 && cFgPct >= 47.0 && (cPm ?? 0) >= 0) {
        verdict = 'confirmed';
        headlineEs = `Ejecutor clutch contrastado: ${cPts.toFixed(1)} PTS con ${cFgPct.toFixed(1)}% TC en cierres`;
        explanationEs = `En ${cGp} partidos clutch sostiene alta producción y eficiencia real (${cTsApprox.toFixed(1)}% TS aprox.) con balance positivo (${fmtSigned(cPm ?? 0, 1)} +/-).`;
        conviction = clamp(74 + cPts * 2.8 + (cFgPct - 45) * 0.9, 72, 96);
      } else if (cPts >= 2.0 && cFgPct <= 38.5) {
        verdict = 'busted';
        headlineEs = `Más volumen que acierto en el clutch: baja al ${cFgPct.toFixed(1)}% TC`;
        explanationEs = `Asume protagonismo en los últimos 5 minutos (${cPts.toFixed(1)} PTS), pero su acierto cae al ${cFgPct.toFixed(1)}% TC frente a su curso (${(player.fgPct || 46).toFixed(1)}%).`;
        conviction = clamp(74 + (42 - cFgPct) * 1.4, 72, 95);
      } else if (cPts >= 2.2 && (cPm ?? 0) <= -1.2) {
        verdict = 'nuanced';
        headlineEs = `Produce en cierres (${cPts.toFixed(1)} PTS), pero su equipo cede en pista (${fmtSigned(cPm ?? 0, 1)})`;
        explanationEs = `Anota con ${cFgPct.toFixed(1)}% TC en ${cGp} partidos clutch, aunque el balance colectivo con él en cancha es negativo.`;
        conviction = 64;
      }

      results.push({
        id: `player:${player.id}:clutch`,
        checkerId: 'player_clutch_real',
        entityType: 'player',
        entityId: String(player.id),
        entityName: player.name,
        teamAbbr: abbr,
        category: 'clutch',
        categoryLabelEs: MYTH_CATEGORY_LABELS.clutch,
        claimQuestionEs: `¿${player.name} es clutch de verdad o volumen ineficiente?`,
        verdict,
        verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
        headlineEs,
        explanationEs,
        evidenceMetrics: [
          {
            label: 'PTS Clutch',
            value: `${cPts.toFixed(1)}`,
            benchmark: `${cGp} PJ clutch`,
            tone: cPts >= 3.0 ? 'accent' : 'neutral',
          },
          {
            label: 'TC% Clutch',
            value: `${cFgPct.toFixed(1)}%`,
            benchmark: `Curso ${(player.fgPct || 46).toFixed(1)}%`,
            tone: cFgPct >= 47 ? 'positive' : cFgPct <= 38.5 ? 'negative' : 'warning',
          },
          {
            label: '+/- Clutch',
            value: fmtSigned(cPm ?? 0, 1),
            benchmark: 'Últ. 5 min ≤5 pts',
            tone: (cPm ?? 0) > 0.3 ? 'positive' : (cPm ?? 0) < -0.5 ? 'negative' : 'neutral',
          },
        ],
        sampleLabelEs: `${cGp} partidos en situación Clutch`,
        convictionScore: round1(conviction),
      });
    }
  }

  // -------------------------------------------------------------------------
  // 2. ¿Eficiencia real de tiro o inflada por tiros libres (foul merchant)?
  // -------------------------------------------------------------------------
  {
    const sumFga = games.reduce((s, g) => s + (g.fga || 0), 0);
    const sumFta = games.reduce((s, g) => s + (g.fta || 0), 0);
    const sumFtm = games.reduce((s, g) => s + (g.ftm || 0), 0);
    const sumPts = games.reduce((s, g) => s + (g.points || 0), 0);
    const ftRate = sumFga > 0 ? (sumFta / sumFga) * 100 : 25;
    const pctPtsFt = sumPts > 0 ? (sumFtm / sumPts) * 100 : 18;
    const tsMinusEfg = tsPct - efgPct;

    let verdict: MythVerdict = 'nuanced';
    let headlineEs = `Balance equilibrado entre tiro de campo (${efgPct.toFixed(1)}% eFG) y línea de personal`;
    let explanationEs = `El ${pctPtsFt.toFixed(1)}% de sus puntos llega desde el tiro libre (FTr ${ftRate.toFixed(1)}%), aportando ${fmtSigned(tsMinusEfg, 1, ' pp')} entre TS% y eFG%.`;
    let conviction = 52;

    if (pts >= 14 && (ftRate >= 42 || pctPtsFt >= 27) && efgPct < 54.5) {
      verdict = 'confirmed';
      headlineEs = `Su eficiencia depende mucho del tiro libre: ${pctPtsFt.toFixed(1)}% de sus puntos desde la línea`;
      explanationEs = `Presenta un gran salto de ${tsMinusEfg.toFixed(1)} pp entre su eFG% (${efgPct.toFixed(1)}%) y su TS% (${tsPct.toFixed(1)}%), con una altísima tasa de tiros libres (FTr ${ftRate.toFixed(1)}%).`;
      conviction = clamp(74 + (ftRate - 38) * 1.1, 72, 95);
    } else if (pts >= 14 && efgPct >= 56.5 && tsPct >= 60.0) {
      verdict = 'busted';
      headlineEs = `Eficiencia genuina de tiro de campo (${efgPct.toFixed(1)}% eFG), no solo tiros libres`;
      explanationEs = `Aunque sume desde la línea (${pctPtsFt.toFixed(1)}% de sus puntos), ya destroza la media NBA en tiro puro (${efgPct.toFixed(1)}% eFG y ${tsPct.toFixed(1)}% TS).`;
      conviction = clamp(73 + (efgPct - 55) * 2.2, 70, 94);
    } else if (pts >= 12 && ftRate <= 16) {
      verdict = 'busted';
      headlineEs = `Apenas visita la línea de personal (FTr ${ftRate.toFixed(1)}%): todo llega del juego vivo`;
      explanationEs = `Solo el ${pctPtsFt.toFixed(1)}% de sus puntos proviene de tiros libres, el perfil opuesto a un anotador dependiente de faltas.`;
      conviction = clamp(68 + (18 - ftRate) * 1.3, 66, 88);
    }

    results.push({
      id: `player:${player.id}:ft`,
      checkerId: 'player_foul_merchant',
      entityType: 'player',
      entityId: String(player.id),
      entityName: player.name,
      teamAbbr: abbr,
      category: 'shooting',
      categoryLabelEs: MYTH_CATEGORY_LABELS.shooting,
      claimQuestionEs: `¿La eficiencia de ${player.name} está inflada por los tiros libres?`,
      verdict,
      verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
      headlineEs,
      explanationEs,
      evidenceMetrics: [
        {
          label: 'TS% vs eFG%',
          value: `${tsPct.toFixed(1)}% / ${efgPct.toFixed(1)}%`,
          benchmark: `Δ +${tsMinusEfg.toFixed(1)} pp`,
          tone: tsMinusEfg >= 6.5 ? 'warning' : efgPct >= 56 ? 'positive' : 'neutral',
        },
        {
          label: 'Tasa Tiros Libres (FTr)',
          value: `${ftRate.toFixed(1)}%`,
          benchmark: 'Media NBA ~26%',
          tone: ftRate >= 42 ? 'warning' : 'neutral',
        },
        {
          label: '% PTS desde TL',
          value: `${pctPtsFt.toFixed(1)}%`,
          benchmark: `${(sumFta / Math.max(1, gp)).toFixed(1)} TLA/p`,
          tone: pctPtsFt >= 27 ? 'warning' : 'positive',
        },
      ],
      sampleLabelEs: `${gp} PJ · ${sumFga} TC y ${sumFta} TL`,
      convictionScore: round1(conviction),
    });
  }

  // -------------------------------------------------------------------------
  // 3. ¿Creador autónomo o finalizador asistido?
  // -------------------------------------------------------------------------
  {
    const pctUast = zc?.pctUastFgm ?? scoringRow?.pctUastFgm ?? null;
    const pctAst = zc?.pctAstFgm ?? scoringRow?.pctAstFgm ?? null;
    const astPg = player.astAvg ?? 0;

    if (pctUast !== null && pctAst !== null) {
      let verdict: MythVerdict = 'nuanced';
      let headlineEs = `Perfil híbrido: ${pctUast.toFixed(0)}% creación propia y ${pctAst.toFixed(0)}% asistido`;
      let explanationEs = `Combina autogeneración con finalización asistida (${astPg.toFixed(1)} AST y ${usg.toFixed(1)}% USG).`;
      let conviction = 53;

      if (pctUast >= 58 && usg >= 24) {
        verdict = 'confirmed';
        headlineEs = `Creador autónomo puro: se fabrica el ${pctUast.toFixed(0)}% de sus canastas`;
        explanationEs = `Con ${usg.toFixed(1)}% de uso y ${astPg.toFixed(1)} asistencias por noche, lidera su ataque sin depender de que otros le generen ventajas.`;
        conviction = clamp(72 + (pctUast - 54) * 1.1, 70, 95);
      } else if (pctAst >= 72) {
        verdict = 'busted';
        headlineEs = `Finalizador asistido: el ${pctAst.toFixed(0)}% de sus canastas llega tras pase`;
        explanationEs = `Solo el ${pctUast.toFixed(0)}% de sus tiros convertidos es autogenerado; brilla como ejecutor sin balón y complemento de sistema.`;
        conviction = clamp(72 + (pctAst - 68) * 1.1, 70, 94);
      }

      results.push({
        id: `player:${player.id}:creation`,
        checkerId: 'player_self_creator',
        entityType: 'player',
        entityId: String(player.id),
        entityName: player.name,
        teamAbbr: abbr,
        category: 'creation',
        categoryLabelEs: MYTH_CATEGORY_LABELS.creation,
        claimQuestionEs: `¿${player.name} genera sus propios tiros o depende de pases?`,
        verdict,
        verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
        headlineEs,
        explanationEs,
        evidenceMetrics: [
          {
            label: '% Canastas sin Asist.',
            value: `${pctUast.toFixed(1)}%`,
            benchmark: `Asist. ${pctAst.toFixed(1)}%`,
            tone: pctUast >= 58 ? 'accent' : 'sky',
          },
          {
            label: 'Uso / Asistencias',
            value: `${usg.toFixed(1)}% / ${astPg.toFixed(1)}`,
            benchmark: zc?.creatorArchetype || 'Rol ofensivo',
            tone: 'neutral',
          },
          {
            label: 'Seg. por Toque',
            value:
              zc?.avgSecPerTouch !== null && zc?.avgSecPerTouch !== undefined
                ? `${zc.avgSecPerTouch.toFixed(2)}s`
                : '—',
            benchmark:
              zc?.avgDribPerTouch !== null && zc?.avgDribPerTouch !== undefined
                ? `${zc.avgDribPerTouch.toFixed(1)} botes`
                : 'Tracking',
            tone: 'neutral',
          },
        ],
        sampleLabelEs: `${gp} PJ · ${mpg.toFixed(1)} MIN/p`,
        convictionScore: round1(conviction),
      });
    }
  }

  // -------------------------------------------------------------------------
  // 4. ¿Tirador fiable o racha extrema en los últimos 10 partidos?
  // -------------------------------------------------------------------------
  {
    const sortedGames = [...games].sort((a, b) => b.date.localeCompare(a.date));
    const l10 = sortedGames.slice(0, 10);
    const l10Fg3a = l10.reduce((s, g) => s + (g.fg3a || 0), 0);
    const l10Fg3m = l10.reduce((s, g) => s + (g.fg3m || 0), 0);
    const seasonFg3a = games.reduce((s, g) => s + (g.fg3a || 0), 0);
    const seasonFg3m = games.reduce((s, g) => s + (g.fg3m || 0), 0);

    if (l10.length >= 6 && seasonFg3a >= 30 && l10Fg3a >= 15) {
      const season3Pct = (seasonFg3m / seasonFg3a) * 100;
      const l103Pct = (l10Fg3m / l10Fg3a) * 100;
      const delta3 = l103Pct - season3Pct;
      const smoe = zc?.smoeEfg ?? null;

      let verdict: MythVerdict = 'nuanced';
      let headlineEs = `Acierto exterior estable en L10 (${l103Pct.toFixed(1)}% vs ${season3Pct.toFixed(1)}% curso)`;
      let explanationEs = `Su rendimiento reciente desde el triple varía apenas ${fmtSigned(delta3, 1, ' pp')} respecto a su línea anual.`;
      let conviction = 50;

      if (delta3 >= 7.5 && l103Pct >= 42) {
        verdict = 'busted';
        headlineEs = `Pico caliente en L10 (${l103Pct.toFixed(1)}% 3P): +${delta3.toFixed(1)} pp sobre su curso`;
        explanationEs = `Lleva ${l10Fg3m}/${l10Fg3a} en triples en los últimos ${l10.length} partidos, muy por encima de su ${season3Pct.toFixed(1)}% anual: probable moderación a corto plazo.`;
        conviction = clamp(72 + delta3 * 1.6, 70, 95);
      } else if (delta3 <= -7.5) {
        verdict = 'busted';
        headlineEs = `Bache puntual en L10 (${l103Pct.toFixed(1)}% 3P): ${delta3.toFixed(1)} pp bajo su media`;
        explanationEs = `Acumula ${l10Fg3m}/${l10Fg3a} en sus últimos ${l10.length} partidos frente a un ${season3Pct.toFixed(1)}% global; los datos apuntan a rebote estadístico.`;
        conviction = clamp(72 + Math.abs(delta3) * 1.5, 70, 94);
      } else if (season3Pct >= 39.5 && Math.abs(delta3) <= 4.5 && seasonFg3a >= 75) {
        verdict = 'confirmed';
        headlineEs = `Tirador de élite sostenido: ${season3Pct.toFixed(1)}% anual y ${l103Pct.toFixed(1)}% en L10`;
        explanationEs = `Sin depender de una racha aislada, sostiene un alto volumen (${(seasonFg3a / gp).toFixed(1)} T3A/p) con notable estabilidad reciente.`;
        conviction = clamp(71 + (season3Pct - 38) * 2.2, 69, 92);
      }

      results.push({
        id: `player:${player.id}:shooting_streak`,
        checkerId: 'player_hot_streak_vs_real',
        entityType: 'player',
        entityId: String(player.id),
        entityName: player.name,
        teamAbbr: abbr,
        category: 'shooting',
        categoryLabelEs: MYTH_CATEGORY_LABELS.shooting,
        claimQuestionEs: `¿El momento exterior de ${player.name} es real o racha pasajera?`,
        verdict,
        verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
        headlineEs,
        explanationEs,
        evidenceMetrics: [
          {
            label: '3P% Últimos 10',
            value: `${l103Pct.toFixed(1)}%`,
            benchmark: `${l10Fg3m}/${l10Fg3a}`,
            tone: delta3 >= 7 ? 'positive' : delta3 <= -7 ? 'negative' : 'neutral',
          },
          {
            label: '3P% Temporada',
            value: `${season3Pct.toFixed(1)}%`,
            benchmark: `${(seasonFg3a / gp).toFixed(1)} T3A/p`,
            tone: season3Pct >= 39 ? 'positive' : 'neutral',
          },
          {
            label: 'Desviación L10',
            value: fmtSigned(delta3, 1, ' pp'),
            benchmark: smoe !== null ? `SMOE ${fmtSigned(smoe, 1)}` : 'Vs línea anual',
            tone: Math.abs(delta3) >= 7.5 ? 'warning' : 'positive',
          },
        ],
        sampleLabelEs: `L10 (${l10Fg3a} T3A) vs curso (${seasonFg3a} T3A)`,
        convictionScore: round1(conviction),
      });
    }
  }

  // -------------------------------------------------------------------------
  // 5. ¿Números vacíos o impacto ganador real?
  // -------------------------------------------------------------------------
  {
    const onOff = zc?.onOffNetDiff ?? null;
    const team = allTeams.find((t) => String(t.abbreviation || '').toUpperCase() === abbr);
    const teamWinPct = team
      ? (team.wins || 0) / Math.max(1, (team.wins || 0) + (team.losses || 0))
      : 0.5;

    let verdict: MythVerdict = 'nuanced';
    let headlineEs = `Impacto acorde al contexto colectivo (${fmtSigned(plusMinus, 1)} +/-)`;
    let explanationEs = `Promedia ${pts.toFixed(1)} puntos (${tsPct.toFixed(1)}% TS) con ${fmtSigned(plusMinus, 1)} de +/- por partido${onOff !== null ? ` y ${fmtSigned(onOff, 1)} en On/Off` : ''}.`;
    let conviction = 53;

    if (pts >= 16 && plusMinus >= 3.0 && (onOff === null || onOff >= 3.0) && tsPct >= 57) {
      verdict = 'busted';
      headlineEs = `Impacto ganador rotundo: no son números vacíos (${fmtSigned(plusMinus, 1)} +/-)`;
      explanationEs = `Traduce sus ${pts.toFixed(1)} PTS (${tsPct.toFixed(1)}% TS) en ventaja real en pista${onOff !== null ? ` (${fmtSigned(onOff, 1)} NetRtg On/Off)` : ''}.`;
      conviction = clamp(73 + plusMinus * 2.1 + Math.max(0, onOff ?? 0) * 1.1, 70, 96);
    } else if (pts >= 16 && (plusMinus <= -3.5 || (onOff !== null && onOff <= -4.5)) && tsPct < 56.5) {
      verdict = 'confirmed';
      headlineEs = `Alerta de números vacíos: alto volumen (${pts.toFixed(1)} PTS) pero impacto negativo`;
      explanationEs = `Anota con eficiencia discreta (${tsPct.toFixed(1)}% TS) mientras su equipo pierde el parcial con él en pista (${fmtSigned(plusMinus, 1)} +/-${onOff !== null ? `, ${fmtSigned(onOff, 1)} On/Off` : ''}).`;
      conviction = clamp(74 + Math.abs(plusMinus) * 2.2, 72, 95);
    } else if (pts >= 18 && teamWinPct < 0.4 && onOff !== null && onOff >= 4.0) {
      verdict = 'busted';
      headlineEs = `Sostiene a un equipo de parte baja: ${fmtSigned(onOff, 1)} NetRtg On/Off real`;
      explanationEs = `Aunque su franquicia gane el ${(teamWinPct * 100).toFixed(0)}%, el equipo mejora claramente cuando él está en pista (${fmtSigned(onOff, 1)} On/Off).`;
      conviction = clamp(76 + onOff * 1.4, 74, 95);
    }

    results.push({
      id: `player:${player.id}:impact`,
      checkerId: 'player_empty_stats',
      entityType: 'player',
      entityId: String(player.id),
      entityName: player.name,
      teamAbbr: abbr,
      category: 'impact',
      categoryLabelEs: MYTH_CATEGORY_LABELS.impact,
      claimQuestionEs: `¿${player.name} hace números vacíos o genera impacto ganador?`,
      verdict,
      verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
      headlineEs,
      explanationEs,
      evidenceMetrics: [
        {
          label: 'PTS / TS%',
          value: `${pts.toFixed(1)} / ${tsPct.toFixed(1)}%`,
          benchmark: `${mpg.toFixed(1)} MIN/p`,
          tone: tsPct >= 58 ? 'positive' : tsPct < 54 ? 'negative' : 'neutral',
        },
        {
          label: '+/- por Partido',
          value: fmtSigned(plusMinus, 1),
          benchmark: `Eq. ${(teamWinPct * 100).toFixed(0)}%V`,
          tone: plusMinus >= 2.5 ? 'positive' : plusMinus <= -3 ? 'negative' : 'neutral',
        },
        {
          label: 'NetRtg On/Off',
          value: onOff !== null ? fmtSigned(onOff, 1) : '—',
          benchmark: 'Con vs sin él',
          tone:
            onOff !== null
              ? onOff >= 3
                ? 'positive'
                : onOff <= -3.5
                ? 'negative'
                : 'neutral'
              : 'muted',
        },
      ],
      sampleLabelEs: `${gp} PJ temporada 26–27`,
      convictionScore: round1(conviction),
    });
  }

  // -------------------------------------------------------------------------
  // 6. ¿Defensor de impacto real o puro robo arriesgado?
  // -------------------------------------------------------------------------
  {
    const dfgDiff = zc?.pctPlusMinus ?? defHustleRow?.pctPlusMinus ?? null;
    const deflections = zc?.deflectionsPg ?? defHustleRow?.deflections ?? null;
    const stl = player.stlAvg ?? 0;
    const blk = player.blkAvg ?? 0;
    const pf = zc?.pfPg ?? (games.length > 0 ? mean(games.map((g) => g.fouls || 0)) : 2.0);

    if (dfgDiff !== null || deflections !== null) {
      let verdict: MythVerdict = 'nuanced';
      let headlineEs = `Aporte defensivo equilibrado (${(stl + blk).toFixed(1)} stocks · ${pf.toFixed(1)} faltas)`;
      let explanationEs = `Registra ${stl.toFixed(1)} robos, ${blk.toFixed(1)} tapones${dfgDiff !== null ? ` y altera el tiro rival en ${fmtSigned(dfgDiff, 1, ' pp')}` : ''}.`;
      let conviction = 52;

      if (dfgDiff !== null && dfgDiff <= -2.5 && (deflections === null || deflections >= 1.8)) {
        verdict = 'confirmed';
        headlineEs = `Impacto defensivo real: reduce el tiro rival en ${Math.abs(dfgDiff).toFixed(1)} pp`;
        explanationEs = `Más allá de los números básicos, baja el acierto de su defendido (${fmtSigned(dfgDiff, 1, ' pp')} DFG% Diff) y suma ${deflections !== null ? `${deflections.toFixed(1)} desvíos` : `${(stl + blk).toFixed(1)} stocks`} con ${pf.toFixed(1)} faltas.`;
        conviction = clamp(74 + Math.abs(dfgDiff) * 3.8, 72, 95);
      } else if (stl >= 1.3 && dfgDiff !== null && dfgDiff >= 2.2) {
        verdict = 'busted';
        headlineEs = `Más robo que contención: suma ${stl.toFixed(1)} ROB pero concede ${fmtSigned(dfgDiff, 1, ' pp')} en DFG%`;
        explanationEs = `Su cifra de robos (${stl.toFixed(1)}/p) maquilla una defensa individual permisiva: sus emparejamientos tiran ${fmtSigned(dfgDiff, 1, ' pp')} por encima de lo esperado.`;
        conviction = clamp(75 + dfgDiff * 3.5, 73, 95);
      }

      results.push({
        id: `player:${player.id}:defense`,
        checkerId: 'player_defensive_gambler',
        entityType: 'player',
        entityId: String(player.id),
        entityName: player.name,
        teamAbbr: abbr,
        category: 'defense',
        categoryLabelEs: MYTH_CATEGORY_LABELS.defense,
        claimQuestionEs: `¿${player.name} tiene impacto defensivo real o vive del robo arriesgado?`,
        verdict,
        verdictLabelEs: MYTH_VERDICT_META[verdict].labelEs,
        headlineEs,
        explanationEs,
        evidenceMetrics: [
          {
            label: 'DFG% Diff Rival',
            value: dfgDiff !== null ? fmtSigned(dfgDiff, 1, ' pp') : '—',
            benchmark: 'Negativo = mejor',
            tone:
              dfgDiff !== null
                ? dfgDiff <= -2
                  ? 'positive'
                  : dfgDiff >= 2
                  ? 'negative'
                  : 'neutral'
                : 'muted',
          },
          {
            label: 'Desvíos / Stocks',
            value: `${deflections !== null ? deflections.toFixed(1) : '—'} / ${(stl + blk).toFixed(1)}`,
            benchmark: `${stl.toFixed(1)} ROB · ${blk.toFixed(1)} TAP`,
            tone: (deflections ?? 0) >= 2.5 ? 'positive' : 'neutral',
          },
          {
            label: 'Faltas / Partido',
            value: `${pf.toFixed(1)}`,
            benchmark: 'Disciplina',
            tone: pf >= 3.2 ? 'warning' : 'neutral',
          },
        ],
        sampleLabelEs: `${gp} PJ · ${mpg.toFixed(1)} MIN/p`,
        convictionScore: round1(conviction),
      });
    }
  }

  return results.sort((a, b) => b.convictionScore - a.convictionScore);
}

export function buildLeagueMythsRealityReport(
  teams: TeamSummary[],
  players: PlayerSummary[],
  zeroCostData?: IndexedZeroCostAnalytics | null,
  advancedLayers?: MythAdvancedPlayerLayers
): LeagueMythsRealityReport {
  const baselines = computeLeagueTeamBaselines(teams);
  const teamMythsByAbbr: Record<string, MythCheckResult[]> = {};
  const playerMythsById: Record<string, MythCheckResult[]> = {};
  const allMyths: MythCheckResult[] = [];

  for (const t of teams) {
    const abbr = String(t.abbreviation || '').toUpperCase();
    const list = evaluateTeamMyths(t, teams, players, zeroCostData, baselines);
    teamMythsByAbbr[abbr] = list;
    allMyths.push(...list);
  }

  // Evaluate qualified rotation players (at least 10 GP & 18 MPG, or top 180 by GmSc)
  const qualifiedPlayers = players.filter((p) => {
    const gp = p.gamesPlayed || p.games.length || 0;
    const mpg = p.minutesAvg || 0;
    return gp >= 8 && mpg >= 18;
  });

  for (const p of qualifiedPlayers) {
    const list = evaluatePlayerMyths(p, teams, zeroCostData, advancedLayers);
    playerMythsById[String(p.id)] = list;
    allMyths.push(...list);
  }

  // Build curated, high-conviction League Global Radar (diverse across entities & categories, max 2 per entity)
  const sortedAll = [...allMyths].sort((a, b) => b.convictionScore - a.convictionScore);
  const topLeagueRadar: MythCheckResult[] = [];
  const entityCount = new Map<string, number>();

  for (const m of sortedAll) {
    if (topLeagueRadar.length >= 48) break;
    const key = `${m.entityType}:${m.entityId}`;
    const c = entityCount.get(key) || 0;
    if (c >= 2) continue;
    entityCount.set(key, c + 1);
    topLeagueRadar.push(m);
  }

  return {
    allMyths: sortedAll,
    topLeagueRadar,
    teamMythsByAbbr,
    playerMythsById,
    summaryCounts: {
      total: sortedAll.length,
      confirmed: sortedAll.filter((m) => m.verdict === 'confirmed').length,
      busted: sortedAll.filter((m) => m.verdict === 'busted').length,
      nuanced: sortedAll.filter((m) => m.verdict === 'nuanced').length,
      teamsEvaluated: Object.keys(teamMythsByAbbr).length,
      playersEvaluated: Object.keys(playerMythsById).length,
    },
  };
}

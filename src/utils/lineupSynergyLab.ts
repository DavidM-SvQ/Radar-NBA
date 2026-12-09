import type {
  InjuriesRotationPayload,
  InjuryPlayerReportItem,
  NbaLineupEntry,
  NbaOnOffSplitEntry,
  NbaTeamDossierAdvancedResponse,
  PlayerSummary,
  TeamSummary,
} from '../types/nba';
import { formatSigned, mean, round1 } from './analytics';
import {
  buildInjuriesLookupIndex,
  normalizeInjuryLookupName,
} from './injuriesClient';

export type SampleReliabilityTier =
  | 'solid'
  | 'moderate'
  | 'low'
  | 'none'
  | 'subset_only';

export interface LabRosterPlayer {
  playerId: string;
  name: string;
  shortName: string;
  position: string;
  teamAbbr: string;
  gp: number;
  minOnPg: number | null;
  totalMinOnEst: number;
  minOffPg: number | null;
  offRtgOn: number | null;
  defRtgOn: number | null;
  netRtgOn: number | null;
  offRtgOff: number | null;
  defRtgOff: number | null;
  netRtgOff: number | null;
  netDiff: number | null;
  offDiff: number | null;
  defDiff: number | null;
  paceOn: number | null;
  efgOn: number | null;
  tsOn: number | null;
  hasOnOff: boolean;
  lineupAppearancesMin: number;
  injury: InjuryPlayerReportItem | null;
  isUnavailable: boolean;
  isQuestionable: boolean;
  onOffEntry: NbaOnOffSplitEntry | null;
}

export interface TeamLabBaseline {
  teamId: string;
  teamAbbr: string;
  teamName: string;
  wins: number;
  losses: number;
  offRtg: number;
  defRtg: number;
  netRtg: number;
  pace: number;
  efgPct: number | null;
  tsPct: number | null;
  orebPct: number | null;
  tovPct: number | null;
  fg3Pct: number | null;
}

export interface NearestLineupSuggestion {
  lineup: NbaLineupEntry;
  sharedCount: number;
  missingSelectedNames: string[];
  addedPlayerNames: string[];
  playerIds: string[];
}

export interface TacticalVerdict {
  headline: string;
  summary: string;
  tone: 'positive' | 'negative' | 'warning' | 'neutral';
  tags: string[];
}

export interface LineupEvaluationResult {
  selectedIds: string[];
  selectedPlayers: LabRosterPlayer[];
  exactMatch: NbaLineupEntry | null;
  sampleTier: SampleReliabilityTier;
  sampleLabel: string;
  sampleWarningMessage: string | null;
  containedTrios: NbaLineupEntry[];
  containedDuos: NbaLineupEntry[];
  containingLineups5: NbaLineupEntry[];
  nearestLineups5: NearestLineupSuggestion[];
  avgSelectedNetOn: number | null;
  avgSelectedNetOff: number | null;
  avgSelectedNetDiff: number | null;
  deltaVsTeamNet: number | null;
  synergyVsIndividualOn: number | null;
  verdict: TacticalVerdict;
}

export type LabPresetId = 'starters' | 'best_net' | 'healthy' | 'clutch';

export interface LabPresetOption {
  id: LabPresetId;
  label: string;
  subtitle: string;
  playerIds: string[];
  lineup: NbaLineupEntry | null;
  disabled: boolean;
  excludedInjuredNames?: string[];
}

export interface PairSynergyCell {
  playerAId: string;
  playerBId: string;
  playerAName: string;
  playerBName: string;
  duo: NbaLineupEntry | null;
  min: number;
  poss: number;
  gp: number;
  netRtg: number | null;
  offRtg: number | null;
  defRtg: number | null;
  pace: number | null;
  efgPct: number | null;
  tsPct: number | null;
  expectedNetRtg: number | null;
  synergyLift: number | null;
  vsTeamDelta: number | null;
  sampleTier: 'solid' | 'moderate' | 'low' | 'none';
}

export interface PairSynergyMatrixResult {
  players: LabRosterPlayer[];
  cellsByKey: Record<string, PairSynergyCell>;
  topSynergyPairs: PairSynergyCell[];
  frictionPairs: PairSynergyCell[];
  topNetPairs: PairSynergyCell[];
}

export interface ComparisonMetricRowItem {
  key: string;
  label: string;
  helpKey?: string;
  valA: number | null;
  valB: number | null;
  fmtA: string;
  fmtB: string;
  delta: number | null;
  fmtDelta: string;
  winner: 'A' | 'B' | 'tie';
  lowerIsBetter: boolean;
  shareA: number;
}

export interface AbComparisonResult {
  rows: ComparisonMetricRowItem[];
  winsA: number;
  winsB: number;
  ties: number;
  verdict: TacticalVerdict;
  bothHaveExactMatch: boolean;
}

export const SOLID_MIN_THRESHOLD = 25;
export const SOLID_POSS_THRESHOLD = 50;
export const MODERATE_MIN_THRESHOLD = 10;
export const MODERATE_POSS_THRESHOLD = 20;

export function parseLineupGroup(
  groupId: string,
  groupName: string
): Array<{ id: string; name: string }> {
  const ids = String(groupId || '')
    .split('-')
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s));
  const names = String(groupName || '')
    .split(' - ')
    .map((s) => s.trim())
    .filter(Boolean);

  if (ids.length === 0) return [];
  return ids.map((id, idx) => ({
    id,
    name: names[idx] || id,
  }));
}

export function getLineupIdSet(groupId: string): Set<string> {
  const set = new Set<string>();
  for (const part of String(groupId || '').split('-')) {
    const clean = part.trim();
    if (/^\d+$/.test(clean)) set.add(clean);
  }
  return set;
}

export function formatShortPlayerName(fullName: string): string {
  const clean = String(fullName || '').trim();
  if (!clean) return '—';
  if (/^[A-Z]\.\s+/.test(clean)) return clean;
  const parts = clean.split(/\s+/);
  if (parts.length < 2) return clean;
  return `${parts[0][0]}. ${parts.slice(1).join(' ')}`;
}

export function buildPairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`;
}

function classifyLineupSample(
  lineup: NbaLineupEntry | null
): 'solid' | 'moderate' | 'low' | 'none' {
  if (!lineup || (lineup.min <= 0 && lineup.poss <= 0)) return 'none';
  if (lineup.min >= SOLID_MIN_THRESHOLD || lineup.poss >= SOLID_POSS_THRESHOLD) {
    return 'solid';
  }
  if (
    lineup.min >= MODERATE_MIN_THRESHOLD ||
    lineup.poss >= MODERATE_POSS_THRESHOLD
  ) {
    return 'moderate';
  }
  return 'low';
}

function findInjuryForLabMember(
  playerId: string,
  playerName: string,
  teamAbbr: string,
  injuriesIndex: ReturnType<typeof buildInjuriesLookupIndex>
): InjuryPlayerReportItem | null {
  const byId = injuriesIndex.byPlayerId.get(playerId);
  if (byId) return byId;

  const normName = normalizeInjuryLookupName(playerName);
  if (!normName) return null;
  const byExact = injuriesIndex.byNormName.get(normName);
  if (byExact && byExact.teamAbbr.toUpperCase() === teamAbbr.toUpperCase()) {
    return byExact;
  }

  const teamInj = injuriesIndex.byTeamAbbr.get(teamAbbr.toUpperCase());
  if (!teamInj) return null;

  const tokens = normName.split(' ').filter(Boolean);
  if (tokens.length >= 2) {
    const initial = tokens[0][0];
    const surname = tokens.slice(1).join(' ');
    for (const inj of teamInj.injuries) {
      const injNorm = normalizeInjuryLookupName(inj.name);
      const injTokens = injNorm.split(' ').filter(Boolean);
      if (injTokens.length >= 2) {
        const injInitial = injTokens[0][0];
        const injSurname = injTokens.slice(1).join(' ');
        if (injSurname === surname && injInitial === initial) {
          return inj;
        }
      }
    }
  }
  return null;
}

export function computeTeamBaseline(
  team: TeamSummary | undefined,
  dossier: NbaTeamDossierAdvancedResponse | null
): TeamLabBaseline {
  const games = team?.games || [];
  const offRtg =
    games.length > 0
      ? round1(mean(games.map((g) => g.offRtg)))
      : dossier?.onOffSplits?.length
      ? round1(mean(dossier.onOffSplits.map((s) => s.offRtgOn)))
      : 114.0;
  const defRtg =
    games.length > 0
      ? round1(mean(games.map((g) => g.defRtg)))
      : dossier?.onOffSplits?.length
      ? round1(mean(dossier.onOffSplits.map((s) => s.defRtgOn)))
      : 114.0;
  const netRtg = round1(offRtg - defRtg);
  const pace =
    games.length > 0
      ? round1(mean(games.map((g) => g.pace)))
      : dossier?.onOffSplits?.length
      ? round1(mean(dossier.onOffSplits.map((s) => s.paceOn)))
      : 99.0;

  const ff = dossier?.fourFactors;
  const efgPct =
    typeof ff?.efgPct === 'number'
      ? round1(ff.efgPct)
      : games.length > 0
      ? round1(mean(games.map((g) => g.efgPct)))
      : null;
  const tsPct =
    games.length > 0 ? round1(mean(games.map((g) => g.tsPct))) : null;
  const orebPct =
    typeof ff?.orebPct === 'number'
      ? round1(ff.orebPct)
      : games.length > 0
      ? round1(mean(games.map((g) => g.orebPct)))
      : null;
  const tovPct =
    typeof ff?.tmTovPct === 'number'
      ? round1(ff.tmTovPct)
      : games.length > 0
      ? round1(mean(games.map((g) => g.tovPct)))
      : null;
  const fg3Vals = games
    .map((g) =>
      typeof g.fg3Pct === 'number'
        ? g.fg3Pct
        : g.fg3a > 0
        ? (g.fg3m / g.fg3a) * 100
        : null
    )
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const fg3Pct = fg3Vals.length > 0 ? round1(mean(fg3Vals)) : null;

  return {
    teamId: team?.id || dossier?.teamId || '',
    teamAbbr: team?.abbreviation || dossier?.lineups5?.[0]?.teamAbbr || 'NBA',
    teamName: team?.name || 'Franquicia NBA',
    wins: team?.wins ?? 0,
    losses: team?.losses ?? 0,
    offRtg,
    defRtg,
    netRtg,
    pace,
    efgPct,
    tsPct,
    orebPct,
    tovPct,
    fg3Pct,
  };
}

export function buildTeamLabRoster(
  dossier: NbaTeamDossierAdvancedResponse | null,
  team: TeamSummary | undefined,
  leaguePlayers: PlayerSummary[],
  injuriesData: InjuriesRotationPayload | null
): LabRosterPlayer[] {
  if (!dossier) return [];

  const teamAbbr = (
    team?.abbreviation ||
    dossier.lineups5?.[0]?.teamAbbr ||
    dossier.lineups2?.[0]?.teamAbbr ||
    ''
  ).toUpperCase();
  const injuriesIndex = buildInjuriesLookupIndex(injuriesData);

  const playerLookup = new Map<string, PlayerSummary>();
  for (const p of leaguePlayers) {
    playerLookup.set(String(p.id), p);
  }

  const onOffMap = new Map<string, NbaOnOffSplitEntry>();
  for (const s of dossier.onOffSplits || []) {
    onOffMap.set(String(s.playerId), s);
  }

  // Track lineup appearances & abbreviated names from lineups5, lineups3, lineups2
  const lineupMinutesById = new Map<string, number>();
  const lineupNameById = new Map<string, string>();
  const allLineups = [
    ...(dossier.lineups5 || []),
    ...(dossier.lineups3 || []),
    ...(dossier.lineups2 || []),
  ];

  for (const l of allLineups) {
    const members = parseLineupGroup(l.groupId, l.groupName);
    for (const m of members) {
      if (!lineupNameById.has(m.id)) {
        lineupNameById.set(m.id, m.name);
      }
      if (l.groupQuantity === 5) {
        lineupMinutesById.set(
          m.id,
          (lineupMinutesById.get(m.id) || 0) + (l.min || 0)
        );
      } else if (!lineupMinutesById.has(m.id)) {
        lineupMinutesById.set(m.id, (l.min || 0) * 0.25);
      }
    }
  }

  const allIds = new Set<string>([
    ...Array.from(onOffMap.keys()),
    ...Array.from(lineupNameById.keys()),
  ]);

  const roster: LabRosterPlayer[] = [];
  for (const id of allIds) {
    const split = onOffMap.get(id) || null;
    const lp = playerLookup.get(id) || null;
    const fullName =
      split?.playerName || lp?.name || lineupNameById.get(id) || `Jugador #${id}`;
    const shortName = formatShortPlayerName(fullName);
    const injury = findInjuryForLabMember(id, fullName, teamAbbr, injuriesIndex);
    const isUnavailable = Boolean(
      injury &&
        (injury.statusCode === 'out' ||
          injury.statusCode === 'ir' ||
          injury.statusCode === 'suspended' ||
          injury.statusCode === 'doubtful')
    );
    const isQuestionable = Boolean(
      injury &&
        !isUnavailable &&
        (injury.statusCode === 'questionable' || injury.statusCode === 'dtd')
    );

    const gp = split?.gp ?? lp?.games.length ?? 0;
    const minOnPg = split ? round1(split.minOn) : null;
    const totalMinOnEst = split
      ? round1(split.minOn * Math.max(1, split.gp))
      : round1(lineupMinutesById.get(id) || 0);

    roster.push({
      playerId: id,
      name: fullName,
      shortName,
      position: lp?.position || '',
      teamAbbr,
      gp,
      minOnPg,
      totalMinOnEst,
      minOffPg: split ? round1(split.minOff) : null,
      offRtgOn: split ? round1(split.offRtgOn) : null,
      defRtgOn: split ? round1(split.defRtgOn) : null,
      netRtgOn: split ? round1(split.netRtgOn) : null,
      offRtgOff: split ? round1(split.offRtgOff) : null,
      defRtgOff: split ? round1(split.defRtgOff) : null,
      netRtgOff: split ? round1(split.netRtgOff) : null,
      netDiff: split ? round1(split.netDiff) : null,
      offDiff: split ? round1(split.offDiff) : null,
      defDiff: split ? round1(split.defDiff) : null,
      paceOn: split ? round1(split.paceOn) : null,
      efgOn: split ? round1(split.efgOn) : null,
      tsOn: split ? round1(split.tsOn) : null,
      hasOnOff: Boolean(split),
      lineupAppearancesMin: round1(lineupMinutesById.get(id) || 0),
      injury,
      isUnavailable,
      isQuestionable,
      onOffEntry: split,
    });
  }

  return roster.sort(
    (a, b) =>
      Number(b.hasOnOff) - Number(a.hasOnOff) ||
      b.totalMinOnEst - a.totalMinOnEst ||
      b.lineupAppearancesMin - a.lineupAppearancesMin ||
      a.name.localeCompare(b.name)
  );
}

function isSubsetOf(subSet: Set<string>, superSet: Set<string>): boolean {
  if (subSet.size > superSet.size) return false;
  for (const id of subSet) {
    if (!superSet.has(id)) return false;
  }
  return true;
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) {
    if (!b.has(id)) return false;
  }
  return true;
}

function buildSelectionVerdict(
  selectedPlayers: LabRosterPlayer[],
  exactMatch: NbaLineupEntry | null,
  sampleTier: SampleReliabilityTier,
  teamBaseline: TeamLabBaseline,
  deltaVsTeamNet: number | null,
  synergyVsIndividualOn: number | null,
  containedTrios: NbaLineupEntry[],
  containedDuos: NbaLineupEntry[]
): TacticalVerdict {
  const count = selectedPlayers.length;
  if (count < 2) {
    return {
      headline: 'Selecciona entre 2 y 5 jugadores para activar la radiografía',
      summary:
        'Pulsa sobre los jugadores de la rotación o usa uno de los presets tácticos rápidos para auditar su rendimiento real en pista.',
      tone: 'neutral',
      tags: [],
    };
  }

  if (sampleTier === 'subset_only') {
    const bestTrio = [...containedTrios].sort((a, b) => b.min - a.min)[0];
    const bestDuo = [...containedDuos].sort((a, b) => b.min - a.min)[0];
    return {
      headline: 'Núcleo de 4 jugadores · Desglose real por tríos, dúos y quintetos',
      summary: bestTrio
        ? `NBA.com agrupa alineaciones oficiales de 2, 3 y 5 hombres. Dentro de este cuarteto, el trío con más muestra (${bestTrio.groupName}) firma ${formatSigned(bestTrio.netRtg)} NetRtg en ${round1(bestTrio.min)} min.`
        : bestDuo
        ? `Revisa abajo los quintetos reales que contienen a estos 4 jugadores y el rendimiento de sus parejas reales (${bestDuo.groupName}: ${formatSigned(bestDuo.netRtg)} NetRtg).`
        : 'Añade un 5.º jugador para evaluar el quinteto exacto o consulta el impacto individual On/Off de cada pieza.',
      tone: 'neutral',
      tags: [`${containedTrios.length} tríos reales`, `${containedDuos.length} dúos reales`],
    };
  }

  if (!exactMatch || sampleTier === 'none') {
    const topTrio = [...containedTrios].sort((a, b) => b.min - a.min)[0];
    const topDuo = [...containedDuos].sort((a, b) => b.min - a.min)[0];
    const bestSignal = topTrio
      ? `Su trío más rodado (${topTrio.groupName}) registra ${formatSigned(topTrio.netRtg)} NetRtg en ${round1(topTrio.min)} min.`
      : topDuo
      ? `Su pareja más rodada (${topDuo.groupName}) registra ${formatSigned(topDuo.netRtg)} NetRtg en ${round1(topDuo.min)} min.`
      : 'Tampoco existen sub-unidades con minutos relevantes; apoya la lectura en los splits individuales On/Off.';
    return {
      headline: `Sin coincidencia real registrada (${count} jugadores juntos: 0 min)`,
      summary: `No inventamos ratings sintéticos: esta combinación exacta no ha compartido pista esta temporada. ${bestSignal}`,
      tone: 'warning',
      tags: ['0 min exactos', `${containedTrios.length} tríos`, `${containedDuos.length} dúos`],
    };
  }

  const tags: string[] = [];
  const offDelta = round1(exactMatch.offRtg - teamBaseline.offRtg);
  const defImprovement = round1(teamBaseline.defRtg - exactMatch.defRtg); // positive = better defense
  const paceDelta = round1(exactMatch.pace - teamBaseline.pace);

  if (offDelta >= 3.5) tags.push(`Ataque +${offDelta.toFixed(1)}`);
  else if (offDelta <= -3.5) tags.push(`Ataque ${offDelta.toFixed(1)}`);

  if (defImprovement >= 3.5) tags.push(`Defensa +${defImprovement.toFixed(1)} mejor`);
  else if (defImprovement <= -3.5) tags.push(`Defensa ${Math.abs(defImprovement).toFixed(1)} peor`);

  if (paceDelta >= 2.5) tags.push(`Ritmo alto (${exactMatch.pace.toFixed(1)})`);
  else if (paceDelta <= -2.5) tags.push(`Ritmo pausado (${exactMatch.pace.toFixed(1)})`);

  if (sampleTier === 'low') {
    return {
      headline: `Muestra muy reducida (${round1(exactMatch.min)} min · ${Math.round(exactMatch.poss)} poss) — leer con cautela`,
      summary: `Registra ${formatSigned(exactMatch.netRtg)} NetRtg (${exactMatch.offRtg.toFixed(1)} Off / ${exactMatch.defRtg.toFixed(1)} Def), pero el volumen es demasiado bajo para sacar conclusiones definitivas; contraste obligatorio con los tríos y dúos reales de abajo.`,
      tone: 'warning',
      tags: ['Muestra baja', ...tags.slice(0, 2)],
    };
  }

  const net = exactMatch.netRtg;
  const vsTeam = deltaVsTeamNet ?? 0;

  let driver = '';
  if (offDelta >= 3 && defImprovement >= 3) {
    driver = `domina en ambos lados (+${offDelta.toFixed(1)} en ataque y mejora en ${defImprovement.toFixed(1)} pts/100 la defensa del equipo)`;
  } else if (defImprovement >= offDelta && defImprovement >= 2.5) {
    driver = `construye la ventaja desde atrás (DefRtg ${exactMatch.defRtg.toFixed(1)}, ${defImprovement.toFixed(1)} pts mejor que el equipo)`;
  } else if (offDelta >= 2.5) {
    driver = `marca diferencias por pólvora ofensiva (OffRtg ${exactMatch.offRtg.toFixed(1)}, eFG% ${exactMatch.efgPct.toFixed(1)}%)`;
  } else if (offDelta <= -3 && defImprovement <= -3) {
    driver = `sufre en ambos aros (${offDelta.toFixed(1)} en ataque y ${Math.abs(defImprovement).toFixed(1)} pts peor en defensa)`;
  } else if (defImprovement <= -3) {
    driver = `concede demasiado atrás (DefRtg ${exactMatch.defRtg.toFixed(1)}, ${Math.abs(defImprovement).toFixed(1)} pts peor que la base)`;
  } else if (offDelta <= -3) {
    driver = `se atasca en ataque (OffRtg ${exactMatch.offRtg.toFixed(1)}, eFG% ${exactMatch.efgPct.toFixed(1)}%)`;
  } else {
    driver = `replica un perfil equilibrado respecto a la media de ${teamBaseline.teamAbbr} (${exactMatch.offRtg.toFixed(1)} Off / ${exactMatch.defRtg.toFixed(1)} Def)`;
  }

  const synergyNote =
    synergyVsIndividualOn !== null && Math.abs(synergyVsIndividualOn) >= 2.0
      ? synergyVsIndividualOn > 0
        ? ` Además, suma ${formatSigned(synergyVsIndividualOn)} de sinergia extra sobre la media individual On de sus piezas.`
        : ` Sin embargo, rinde ${formatSigned(synergyVsIndividualOn)} por debajo de lo que promedian sus piezas por separado.`
      : '';

  if (net >= 6.0 && vsTeam >= 2.0) {
    return {
      headline: `Unidad diferencial (${formatSigned(net)} NetRtg · ${formatSigned(vsTeam)} vs equipo)`,
      summary: `En ${round1(exactMatch.min)} min (${Math.round(exactMatch.poss)} poss), esta combinación ${driver}.${synergyNote}`,
      tone: 'positive',
      tags: [sampleTier === 'solid' ? 'Muestra sólida' : 'Muestra moderada', ...tags],
    };
  }

  if (net > 0) {
    return {
      headline: `Rendimiento positivo (${formatSigned(net)} NetRtg · ${formatSigned(vsTeam)} vs equipo)`,
      summary: `En ${round1(exactMatch.min)} min (${Math.round(exactMatch.poss)} poss), esta combinación ${driver}.${synergyNote}`,
      tone: vsTeam >= -1.5 ? 'positive' : 'neutral',
      tags: [sampleTier === 'solid' ? 'Muestra sólida' : 'Muestra moderada', ...tags],
    };
  }

  return {
    headline: `Combinación en negativo (${formatSigned(net)} NetRtg · ${formatSigned(vsTeam)} vs equipo)`,
    summary: `En ${round1(exactMatch.min)} min (${Math.round(exactMatch.poss)} poss), esta unidad ${driver}.${synergyNote}`,
    tone: 'negative',
    tags: [sampleTier === 'solid' ? 'Muestra sólida' : 'Muestra moderada', ...tags],
  };
}

export function evaluateLineupSelection(
  selectedIds: string[],
  dossier: NbaTeamDossierAdvancedResponse | null,
  roster: LabRosterPlayer[],
  teamBaseline: TeamLabBaseline
): LineupEvaluationResult {
  const uniqueIds = Array.from(new Set(selectedIds)).slice(0, 5);
  const idSet = new Set(uniqueIds);
  const rosterById = new Map(roster.map((p) => [p.playerId, p]));
  const selectedPlayers = uniqueIds
    .map((id) => rosterById.get(id))
    .filter((p): p is LabRosterPlayer => Boolean(p));

  const lineups5 = dossier?.lineups5 || [];
  const lineups3 = dossier?.lineups3 || [];
  const lineups2 = dossier?.lineups2 || [];

  let exactMatch: NbaLineupEntry | null = null;
  if (uniqueIds.length === 5) {
    exactMatch = lineups5.find((l) => setsEqual(getLineupIdSet(l.groupId), idSet)) || null;
  } else if (uniqueIds.length === 3) {
    exactMatch = lineups3.find((l) => setsEqual(getLineupIdSet(l.groupId), idSet)) || null;
  } else if (uniqueIds.length === 2) {
    exactMatch = lineups2.find((l) => setsEqual(getLineupIdSet(l.groupId), idSet)) || null;
  }

  // Real sub-units contained inside the selected group
  const containedTrios =
    uniqueIds.length >= 3
      ? lineups3
          .filter((l) => {
            const lSet = getLineupIdSet(l.groupId);
            return lSet.size === 3 && isSubsetOf(lSet, idSet);
          })
          .sort((a, b) => b.min - a.min || b.netRtg - a.netRtg)
      : [];

  const containedDuos =
    uniqueIds.length >= 2
      ? lineups2
          .filter((l) => {
            const lSet = getLineupIdSet(l.groupId);
            return lSet.size === 2 && isSubsetOf(lSet, idSet);
          })
          .sort((a, b) => b.min - a.min || b.netRtg - a.netRtg)
      : [];

  // Full 5-man lineups that contain all selected players (when 2, 3, or 4 players selected)
  const containingLineups5 =
    uniqueIds.length >= 2 && uniqueIds.length <= 4
      ? lineups5
          .filter((l) => {
            const lSet = getLineupIdSet(l.groupId);
            return isSubsetOf(idSet, lSet);
          })
          .sort((a, b) => b.min - a.min || b.netRtg - a.netRtg)
          .slice(0, 8)
      : [];

  // Nearest 5-man real lineups (sharing 4/5 or 3/5 players)
  const nearestLineups5: NearestLineupSuggestion[] =
    uniqueIds.length === 5
      ? lineups5
          .map((l) => {
            const parsed = parseLineupGroup(l.groupId, l.groupName);
            const lIds = parsed.map((p) => p.id);
            const lSet = new Set(lIds);
            let sharedCount = 0;
            const missingSelectedNames: string[] = [];
            for (const sp of selectedPlayers) {
              if (lSet.has(sp.playerId)) sharedCount += 1;
              else missingSelectedNames.push(sp.shortName);
            }
            const addedPlayerNames = parsed
              .filter((p) => !idSet.has(p.id))
              .map((p) => rosterById.get(p.id)?.shortName || p.name);
            return {
              lineup: l,
              sharedCount,
              missingSelectedNames,
              addedPlayerNames,
              playerIds: lIds,
            };
          })
          .filter((item) => item.sharedCount >= 3 && item.sharedCount < 5 && item.lineup.min >= 5)
          .sort(
            (a, b) =>
              b.sharedCount - a.sharedCount ||
              b.lineup.min - a.lineup.min ||
              b.lineup.netRtg - a.lineup.netRtg
          )
          .slice(0, 4)
      : [];

  let sampleTier: SampleReliabilityTier;
  let sampleLabel: string;
  let sampleWarningMessage: string | null = null;

  if (uniqueIds.length === 4) {
    sampleTier = 'subset_only';
    sampleLabel = 'Cuarteto · Desglose real de sub-unidades';
    sampleWarningMessage =
      'NBA.com publica combinaciones exactas de 2, 3 y 5 jugadores. Para 4 jugadores mostramos abajo los quintetos reales que los incluyen y todos sus tríos y dúos reales.';
  } else {
    const rawTier = classifyLineupSample(exactMatch);
    sampleTier = rawTier;
    if (rawTier === 'solid') {
      sampleLabel = `Muestra sólida · ${round1(exactMatch!.min)} min`;
    } else if (rawTier === 'moderate') {
      sampleLabel = `Muestra moderada · ${round1(exactMatch!.min)} min`;
      sampleWarningMessage = `Esta combinación suma ${round1(exactMatch!.min)} min (${Math.round(exactMatch!.poss)} posesiones). Es útil como tendencia, pero conviene contrastarla con el desglose de tríos, dúos y On/Off.`;
    } else if (rawTier === 'low') {
      sampleLabel = `Muestra reducida · ${round1(exactMatch!.min)} min`;
      sampleWarningMessage = `Aviso de muestra baja: solo ${round1(exactMatch!.min)} min (${Math.round(exactMatch!.poss)} posesiones) compartidos esta temporada. Los porcentajes pueden estar distorsionados; apóyate en los tríos/dúos reales y en los splits On/Off.`;
    } else {
      sampleLabel = '0 min exactos juntos';
      sampleWarningMessage =
        uniqueIds.length >= 2
          ? `Esta combinación exacta de ${uniqueIds.length} jugadores no registra minutos juntos en la temporada actual. No se fabrican ratings sintéticos: consulta abajo los tríos reales, dúos reales, quintetos vecinos (4/5) y splits On/Off individuales.`
          : null;
    }
  }

  const splitsWithData = selectedPlayers.filter((p) => p.hasOnOff && p.netRtgOn !== null);
  const avgSelectedNetOn =
    splitsWithData.length > 0
      ? round1(mean(splitsWithData.map((p) => p.netRtgOn as number)))
      : null;
  const avgSelectedNetOff =
    splitsWithData.length > 0
      ? round1(mean(splitsWithData.map((p) => p.netRtgOff as number)))
      : null;
  const avgSelectedNetDiff =
    splitsWithData.length > 0
      ? round1(mean(splitsWithData.map((p) => p.netDiff as number)))
      : null;

  const deltaVsTeamNet = exactMatch
    ? round1(exactMatch.netRtg - teamBaseline.netRtg)
    : null;
  const synergyVsIndividualOn =
    exactMatch && avgSelectedNetOn !== null
      ? round1(exactMatch.netRtg - avgSelectedNetOn)
      : null;

  const verdict = buildSelectionVerdict(
    selectedPlayers,
    exactMatch,
    sampleTier,
    teamBaseline,
    deltaVsTeamNet,
    synergyVsIndividualOn,
    containedTrios,
    containedDuos
  );

  return {
    selectedIds: uniqueIds,
    selectedPlayers,
    exactMatch,
    sampleTier,
    sampleLabel,
    sampleWarningMessage,
    containedTrios,
    containedDuos,
    containingLineups5,
    nearestLineups5,
    avgSelectedNetOn,
    avgSelectedNetOff,
    avgSelectedNetDiff,
    deltaVsTeamNet,
    synergyVsIndividualOn,
    verdict,
  };
}

export function computeTeamLabPresets(
  dossier: NbaTeamDossierAdvancedResponse | null,
  roster: LabRosterPlayer[]
): LabPresetOption[] {
  const lineups5 = dossier?.lineups5 || [];
  const unavailableIds = new Set(
    roster.filter((p) => p.isUnavailable).map((p) => p.playerId)
  );
  const unavailableNames = roster
    .filter((p) => p.isUnavailable)
    .map((p) => p.shortName);

  // 1. Titulares habituales (más minutos juntos)
  const startersLineup =
    [...lineups5].sort((a, b) => b.min - a.min || b.gp - a.gp)[0] || null;
  const startersIds = startersLineup
    ? parseLineupGroup(startersLineup.groupId, startersLineup.groupName).map((p) => p.id)
    : roster.slice(0, 5).map((p) => p.playerId);

  // 2. Mejor NetRtg (con filtro progresivo de minutos para evitar ruido de 1 min)
  const pickBestNet = (pool: NbaLineupEntry[]): NbaLineupEntry | null => {
    for (const minFloor of [25, 15, 10, 5, 0]) {
      const qualified = pool.filter((l) => l.min >= minFloor);
      if (qualified.length > 0) {
        return [...qualified].sort(
          (a, b) => b.netRtg - a.netRtg || b.min - a.min
        )[0];
      }
    }
    return null;
  };
  const bestNetLineup = pickBestNet(lineups5);
  const bestNetIds = bestNetLineup
    ? parseLineupGroup(bestNetLineup.groupId, bestNetLineup.groupName).map((p) => p.id)
    : [];

  // 3. Sin lesionados
  const healthyPool = lineups5.filter((l) => {
    const ids = parseLineupGroup(l.groupId, l.groupName).map((p) => p.id);
    return ids.every((id) => !unavailableIds.has(id));
  });
  const healthyLineup = pickBestNet(healthyPool);
  const healthyIds = healthyLineup
    ? parseLineupGroup(healthyLineup.groupId, healthyLineup.groupName).map((p) => p.id)
    : roster
        .filter((p) => !p.isUnavailable)
        .slice(0, 5)
        .map((p) => p.playerId);

  // 4. Cierre / Clutch
  const clutchPool = lineups5.filter(
    (l) => l.advClutch && (l.advClutch.min >= 1.5 || l.advClutch.gp >= 2)
  );
  const clutchLineup =
    clutchPool.length > 0
      ? [...clutchPool].sort(
          (a, b) =>
            (b.advClutch?.netRtg ?? -999) - (a.advClutch?.netRtg ?? -999) ||
            (b.advClutch?.min ?? 0) - (a.advClutch?.min ?? 0)
        )[0]
      : [...lineups5]
          .filter((l) => l.min >= 15)
          .sort((a, b) => b.netRtg * Math.log10(b.min + 1) - a.netRtg * Math.log10(a.min + 1))[0] ||
        startersLineup;
  const clutchIds = clutchLineup
    ? parseLineupGroup(clutchLineup.groupId, clutchLineup.groupName).map((p) => p.id)
    : [];

  return [
    {
      id: 'starters',
      label: 'Titulares habituales',
      subtitle: startersLineup
        ? `${round1(startersLineup.min)} min · ${formatSigned(startersLineup.netRtg)} Net`
        : 'Mayor volumen',
      playerIds: startersIds,
      lineup: startersLineup,
      disabled: startersIds.length < 2,
    },
    {
      id: 'best_net',
      label: 'Mejor NetRtg',
      subtitle: bestNetLineup
        ? `${formatSigned(bestNetLineup.netRtg)} Net · ${round1(bestNetLineup.min)} min`
        : 'Sin muestra',
      playerIds: bestNetIds,
      lineup: bestNetLineup,
      disabled: bestNetIds.length < 2,
    },
    {
      id: 'healthy',
      label: 'Sin lesionados',
      subtitle:
        unavailableNames.length > 0
          ? `Excluye ${unavailableNames.length} baja${unavailableNames.length > 1 ? 's' : ''}`
          : 'Plantilla completa sana',
      playerIds: healthyIds,
      lineup: healthyLineup,
      disabled: healthyIds.length < 2,
      excludedInjuredNames: unavailableNames,
    },
    {
      id: 'clutch',
      label: 'Cierre / Clutch',
      subtitle: clutchLineup?.advClutch
        ? `${formatSigned(clutchLineup.advClutch.netRtg)} Cl.Net · ${round1(clutchLineup.advClutch.min)}m`
        : clutchLineup
        ? `${formatSigned(clutchLineup.netRtg)} Net · ${round1(clutchLineup.min)}m`
        : 'Sin muestra',
      playerIds: clutchIds,
      lineup: clutchLineup,
      disabled: clutchIds.length < 2,
    },
  ];
}

export function computePairSynergyMatrix(
  dossier: NbaTeamDossierAdvancedResponse | null,
  roster: LabRosterPlayer[],
  teamBaseline: TeamLabBaseline,
  maxPlayers = 10,
  minSharedMinutes = 15
): PairSynergyMatrixResult {
  const lineups2 = dossier?.lineups2 || [];
  const duoMap = new Map<string, NbaLineupEntry>();
  const duoMinutesByPlayer = new Map<string, number>();

  for (const l of lineups2) {
    const parsed = parseLineupGroup(l.groupId, l.groupName);
    if (parsed.length !== 2) continue;
    const key = buildPairKey(parsed[0].id, parsed[1].id);
    const prev = duoMap.get(key);
    if (!prev || l.min > prev.min) {
      duoMap.set(key, l);
    }
    duoMinutesByPlayer.set(
      parsed[0].id,
      (duoMinutesByPlayer.get(parsed[0].id) || 0) + (l.min || 0)
    );
    duoMinutesByPlayer.set(
      parsed[1].id,
      (duoMinutesByPlayer.get(parsed[1].id) || 0) + (l.min || 0)
    );
  }

  // Pick top N rotation players that have either On/Off splits or duo minutes
  const players = roster
    .filter((p) => p.hasOnOff || (duoMinutesByPlayer.get(p.playerId) || 0) > 0)
    .slice(0, maxPlayers);

  const cellsByKey: Record<string, PairSynergyCell> = {};
  const uniquePairs: PairSynergyCell[] = [];

  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const pA = players[i];
      const pB = players[j];
      const key = buildPairKey(pA.playerId, pB.playerId);
      const duo = duoMap.get(key) || null;
      const sampleTier = classifyLineupSample(duo);

      const expectedNetRtg =
        pA.netRtgOn !== null && pB.netRtgOn !== null
          ? round1((pA.netRtgOn + pB.netRtgOn) / 2)
          : teamBaseline.netRtg;

      const synergyLift =
        duo && expectedNetRtg !== null ? round1(duo.netRtg - expectedNetRtg) : null;
      const vsTeamDelta = duo ? round1(duo.netRtg - teamBaseline.netRtg) : null;

      const cell: PairSynergyCell = {
        playerAId: pA.playerId,
        playerBId: pB.playerId,
        playerAName: pA.shortName,
        playerBName: pB.shortName,
        duo,
        min: duo ? round1(duo.min) : 0,
        poss: duo ? Math.round(duo.poss) : 0,
        gp: duo ? duo.gp : 0,
        netRtg: duo ? round1(duo.netRtg) : null,
        offRtg: duo ? round1(duo.offRtg) : null,
        defRtg: duo ? round1(duo.defRtg) : null,
        pace: duo ? round1(duo.pace) : null,
        efgPct: duo ? round1(duo.efgPct) : null,
        tsPct: duo ? round1(duo.tsPct) : null,
        expectedNetRtg,
        synergyLift,
        vsTeamDelta,
        sampleTier,
      };

      cellsByKey[key] = cell;
      if (duo) uniquePairs.push(cell);
    }
  }

  const qualified = uniquePairs.filter(
    (c) => c.min >= minSharedMinutes && c.synergyLift !== null
  );
  const pool =
    qualified.length >= 3
      ? qualified
      : uniquePairs.filter((c) => c.min > 0 && c.synergyLift !== null);

  const topSynergyPairs = [...pool]
    .sort((a, b) => (b.synergyLift ?? -999) - (a.synergyLift ?? -999) || b.min - a.min)
    .slice(0, 3);

  const frictionPairs = [...pool]
    .sort((a, b) => (a.synergyLift ?? 999) - (b.synergyLift ?? 999) || b.min - a.min)
    .slice(0, 3);

  const topNetPairs = [...pool]
    .sort((a, b) => (b.netRtg ?? -999) - (a.netRtg ?? -999) || b.min - a.min)
    .slice(0, 3);

  return {
    players,
    cellsByKey,
    topSynergyPairs,
    frictionPairs,
    topNetPairs,
  };
}

export function compareTwoEvaluations(
  evalA: LineupEvaluationResult,
  evalB: LineupEvaluationResult
): AbComparisonResult {
  const mA = evalA.exactMatch;
  const mB = evalB.exactMatch;
  const bothHaveExactMatch = Boolean(mA && mB);

  const defs: Array<{
    key: string;
    label: string;
    helpKey?: string;
    getVal: (l: NbaLineupEntry | null) => number | null;
    decimals: number;
    suffix?: string;
    signed?: boolean;
    lowerIsBetter?: boolean;
    scoreCategory?: boolean;
  }> = [
    {
      key: 'netRtg',
      label: 'Net Rating',
      helpKey: 'lineupNetRtg',
      getVal: (l) => (l ? round1(l.netRtg) : null),
      decimals: 1,
      signed: true,
      scoreCategory: true,
    },
    {
      key: 'offRtg',
      label: 'Off Rating',
      helpKey: 'offRtg',
      getVal: (l) => (l ? round1(l.offRtg) : null),
      decimals: 1,
      scoreCategory: true,
    },
    {
      key: 'defRtg',
      label: 'Def Rating (menor mejor)',
      helpKey: 'defRtg',
      getVal: (l) => (l ? round1(l.defRtg) : null),
      decimals: 1,
      lowerIsBetter: true,
      scoreCategory: true,
    },
    {
      key: 'efgPct',
      label: 'eFG%',
      helpKey: 'efgPct',
      getVal: (l) => (l ? round1(l.efgPct) : null),
      decimals: 1,
      suffix: '%',
      scoreCategory: true,
    },
    {
      key: 'tsPct',
      label: 'TS%',
      helpKey: 'tsPct',
      getVal: (l) => (l ? round1(l.tsPct) : null),
      decimals: 1,
      suffix: '%',
      scoreCategory: true,
    },
    {
      key: 'fg3Pct',
      label: '3P%',
      helpKey: 'fg3Pct',
      getVal: (l) => (l && typeof l.fg3Pct === 'number' ? round1(l.fg3Pct) : null),
      decimals: 1,
      suffix: '%',
      scoreCategory: true,
    },
    {
      key: 'orebPct',
      label: 'OREB%',
      helpKey: 'orebPct',
      getVal: (l) => (l ? round1(l.orebPct) : null),
      decimals: 1,
      suffix: '%',
      scoreCategory: true,
    },
    {
      key: 'rebPct',
      label: 'REB%',
      helpKey: 'rebPct',
      getVal: (l) => (l ? round1(l.rebPct) : null),
      decimals: 1,
      suffix: '%',
      scoreCategory: true,
    },
    {
      key: 'astPct',
      label: 'AST%',
      helpKey: 'astPct',
      getVal: (l) => (l ? round1(l.astPct) : null),
      decimals: 1,
      suffix: '%',
      scoreCategory: true,
    },
    {
      key: 'tovPct',
      label: 'TOV% (menor mejor)',
      helpKey: 'tovPct',
      getVal: (l) => (l ? round1(l.tovPct) : null),
      decimals: 1,
      suffix: '%',
      lowerIsBetter: true,
      scoreCategory: true,
    },
    {
      key: 'pace',
      label: 'Pace (Ritmo)',
      helpKey: 'paceSimple',
      getVal: (l) => (l ? round1(l.pace) : null),
      decimals: 1,
      scoreCategory: false,
    },
    {
      key: 'min',
      label: 'Minutos juntos',
      helpKey: 'minutesPerGame',
      getVal: (l) => (l ? round1(l.min) : null),
      decimals: 1,
      suffix: ' min',
      scoreCategory: false,
    },
  ];

  let winsA = 0;
  let winsB = 0;
  let ties = 0;

  const rows: ComparisonMetricRowItem[] = defs.map((d) => {
    const valA = d.getVal(mA);
    const valB = d.getVal(mB);
    const lowerIsBetter = Boolean(d.lowerIsBetter);
    const suffix = d.suffix || '';

    const fmtVal = (v: number | null) => {
      if (v === null) return '—';
      return d.signed
        ? formatSigned(v, d.decimals, suffix)
        : `${v.toFixed(d.decimals)}${suffix}`;
    };

    const delta = valA !== null && valB !== null ? round1(valA - valB) : null;
    const fmtDelta =
      delta === null ? '—' : formatSigned(delta, d.decimals, suffix === ' min' ? '' : suffix);

    let winner: 'A' | 'B' | 'tie' = 'tie';
    if (valA !== null && valB !== null && Math.abs(valA - valB) >= 0.05) {
      if (d.scoreCategory) {
        winner = lowerIsBetter
          ? valA < valB
            ? 'A'
            : 'B'
          : valA > valB
          ? 'A'
          : 'B';
        if (winner === 'A') winsA += 1;
        else winsB += 1;
      }
    } else if (valA !== null && valB !== null && d.scoreCategory) {
      ties += 1;
    }

    // Visual share bar centered at 50%
    let shareA = 50;
    if (valA !== null && valB !== null) {
      if (d.key === 'netRtg') {
        const diff = Math.max(-25, Math.min(25, valA - valB));
        shareA = Math.round(50 + (diff / 25) * 40);
      } else {
        const absSum = Math.abs(valA) + Math.abs(valB);
        if (absSum > 0) {
          const raw = (Math.abs(valA) / absSum) * 100;
          shareA = Math.max(15, Math.min(85, Math.round(raw)));
        }
      }
    }

    return {
      key: d.key,
      label: d.label,
      helpKey: d.helpKey,
      valA,
      valB,
      fmtA: fmtVal(valA),
      fmtB: fmtVal(valB),
      delta,
      fmtDelta,
      winner,
      lowerIsBetter,
      shareA,
    };
  });

  if (!mA || !mB) {
    return {
      rows,
      winsA,
      winsB,
      ties,
      bothHaveExactMatch: false,
      verdict: {
        headline: 'Falta muestra exacta en al menos una de las dos combinaciones',
        summary:
          !mA && !mB
            ? 'Ni la Unidad A ni la Unidad B registran minutos exactos juntas. Selecciona presets o combinaciones con minutos reales para compararlas métrica a métrica.'
            : !mA
            ? 'La Unidad A no tiene minutos exactos juntos. Cámbiala o carga un preset para habilitar el duelo A vs B completo.'
            : 'La Unidad B no tiene minutos exactos juntos. Cámbiala o carga un preset para habilitar el duelo A vs B completo.',
        tone: 'warning',
        tags: ['Comparación incompleta'],
      },
    };
  }

  const netDiff = round1(mA.netRtg - mB.netRtg);
  const offDiff = round1(mA.offRtg - mB.offRtg);
  const defEdgeA = round1(mB.defRtg - mA.defRtg); // positive means A defends better

  const sampleCaveat =
    evalA.sampleTier === 'low' || evalB.sampleTier === 'low'
      ? ' (Atención: al menos una unidad tiene muestra reducida <10 min).'
      : '';

  if (Math.abs(netDiff) < 1.0 && winsA === winsB) {
    return {
      rows,
      winsA,
      winsB,
      ties,
      bothHaveExactMatch: true,
      verdict: {
        headline: `Empate técnico en impacto neto (${formatSigned(mA.netRtg)} vs ${formatSigned(mB.netRtg)})`,
        summary: `Ambas unidades se reparten las categorías (${winsA}-${winsB}). La Unidad A anota ${formatSigned(offDiff)} en OffRtg y defiende ${formatSigned(defEdgeA)} frente a B.${sampleCaveat}`,
        tone: 'neutral',
        tags: [`Marcador ${winsA}-${winsB}`, `Δ Net ${formatSigned(netDiff)}`],
      },
    };
  }

  const aLeads = netDiff > 0 || (netDiff === 0 && winsA > winsB);
  const leaderLabel = aLeads ? 'Unidad A' : 'Unidad B';
  const marginNet = Math.abs(netDiff);
  const leaderOffEdge = aLeads ? offDiff : -offDiff;
  const leaderDefEdge = aLeads ? defEdgeA : -defEdgeA;

  const reason =
    leaderOffEdge >= 2.5 && leaderDefEdge >= 2.5
      ? `supera a su rival tanto en ataque (+${leaderOffEdge.toFixed(1)} OffRtg) como en defensa (+${leaderDefEdge.toFixed(1)} pts mejor DefRtg)`
      : leaderDefEdge > leaderOffEdge
      ? `construye la ventaja en defensa (${leaderDefEdge.toFixed(1)} pts/100 menos encajados)`
      : `se impone por producción ofensiva (+${leaderOffEdge.toFixed(1)} OffRtg)`;

  return {
    rows,
    winsA,
    winsB,
    ties,
    bothHaveExactMatch: true,
    verdict: {
      headline: `${leaderLabel} domina el duelo (+${marginNet.toFixed(1)} NetRtg · ${winsA}-${winsB} categorías)`,
      summary: `${leaderLabel} ${reason}. Volumen real: A suma ${round1(mA.min)} min (${Math.round(mA.poss)} poss) frente a ${round1(mB.min)} min (${Math.round(mB.poss)} poss) de B.${sampleCaveat}`,
      tone: evalA.sampleTier === 'low' || evalB.sampleTier === 'low' ? 'warning' : 'positive',
      tags: [`${leaderLabel} +${marginNet.toFixed(1)} Net`, `Categorías ${winsA}-${winsB}`],
    },
  };
}

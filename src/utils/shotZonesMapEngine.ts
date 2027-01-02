import type {
  GameDayShotMapPayload,
  GameDayShotMapPlayerEntry,
  GameDayShotMapTeamEntry,
  GameShotMapPayload,
  GameShotMapPlayerBucket,
  GameShotMapTeamBucket,
  GameShotPoint,
  ShotDominatorMode,
  ShotQuarterFilter,
  ShotZoneAggregate,
  ShotZoneId,
} from '../types/nba.ts';

export const SHOT_ZONE_IDS: readonly ShotZoneId[] = [
  'restrictedArea',
  'paintNonRa',
  'midRange',
  'leftCorner3',
  'rightCorner3',
  'aboveBreak3',
] as const;

export interface ShotZoneMetaItem {
  id: ShotZoneId;
  labelEs: string;
  shortLabelEs: string;
  isThreePoint: boolean;
  nbaAvgFgPct: number;
  ptsPerMake: 2 | 3;
}

export const SHOT_ZONE_META: Record<ShotZoneId, ShotZoneMetaItem> = {
  restrictedArea: {
    id: 'restrictedArea',
    labelEs: 'Zona Restringida',
    shortLabelEs: 'Aro',
    isThreePoint: false,
    nbaAvgFgPct: 65.0,
    ptsPerMake: 2,
  },
  paintNonRa: {
    id: 'paintNonRa',
    labelEs: 'Pintura (no RA)',
    shortLabelEs: 'Pintura',
    isThreePoint: false,
    nbaAvgFgPct: 43.0,
    ptsPerMake: 2,
  },
  midRange: {
    id: 'midRange',
    labelEs: 'Media Distancia',
    shortLabelEs: 'Media Dist.',
    isThreePoint: false,
    nbaAvgFgPct: 42.0,
    ptsPerMake: 2,
  },
  leftCorner3: {
    id: 'leftCorner3',
    labelEs: 'Triple Esquina Izq.',
    shortLabelEs: 'Esq. Izq.',
    isThreePoint: true,
    nbaAvgFgPct: 38.5,
    ptsPerMake: 3,
  },
  rightCorner3: {
    id: 'rightCorner3',
    labelEs: 'Triple Esquina Der.',
    shortLabelEs: 'Esq. Der.',
    isThreePoint: true,
    nbaAvgFgPct: 38.5,
    ptsPerMake: 3,
  },
  aboveBreak3: {
    id: 'aboveBreak3',
    labelEs: 'Triple Frontal / 45°',
    shortLabelEs: 'Triple Arc',
    isThreePoint: true,
    nbaAvgFgPct: 36.0,
    ptsPerMake: 3,
  },
};

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export interface ShotZoneHeatStyle {
  fill: string;
  stroke: string;
  textPrimary: string;
  textSecondary: string;
  tier: 'cold' | 'cool' | 'neutral' | 'warm' | 'hot' | 'empty';
}

/**
 * Computes accessible dual-theme SVG heat fill & typography colors relative to NBA zone FG% average.
 */
export function getShotZoneHeatPalette(
  zoneId: ShotZoneId,
  fgPct: number,
  fga: number,
  isLight: boolean
): ShotZoneHeatStyle {
  if (fga <= 0) {
    return isLight
      ? {
          fill: 'rgba(203, 213, 225, 0.34)',
          stroke: 'rgba(148, 163, 184, 0.55)',
          textPrimary: '#475569',
          textSecondary: '#64748b',
          tier: 'empty',
        }
      : {
          fill: 'rgba(30, 41, 59, 0.52)',
          stroke: 'rgba(71, 85, 105, 0.5)',
          textPrimary: '#94a3b8',
          textSecondary: '#64748b',
          tier: 'empty',
        };
  }

  const benchmark = SHOT_ZONE_META[zoneId].nbaAvgFgPct;
  const delta = fgPct - benchmark;

  if (delta >= 8) {
    return isLight
      ? {
          fill: 'rgba(234, 88, 12, 0.42)',
          stroke: 'rgba(194, 65, 12, 0.85)',
          textPrimary: '#7c2d12',
          textSecondary: '#9a3412',
          tier: 'hot',
        }
      : {
          fill: 'rgba(249, 115, 22, 0.44)',
          stroke: 'rgba(251, 146, 60, 0.85)',
          textPrimary: '#ffedd5',
          textSecondary: '#fed7aa',
          tier: 'hot',
        };
  }
  if (delta >= 2.5) {
    return isLight
      ? {
          fill: 'rgba(245, 158, 11, 0.32)',
          stroke: 'rgba(217, 119, 6, 0.72)',
          textPrimary: '#78350f',
          textSecondary: '#92400e',
          tier: 'warm',
        }
      : {
          fill: 'rgba(245, 158, 11, 0.32)',
          stroke: 'rgba(251, 191, 36, 0.68)',
          textPrimary: '#fef3c7',
          textSecondary: '#fde68a',
          tier: 'warm',
        };
  }
  if (delta >= -3.5) {
    return isLight
      ? {
          fill: 'rgba(148, 163, 184, 0.28)',
          stroke: 'rgba(100, 116, 139, 0.55)',
          textPrimary: '#0f172a',
          textSecondary: '#334155',
          tier: 'neutral',
        }
      : {
          fill: 'rgba(71, 85, 105, 0.36)',
          stroke: 'rgba(148, 163, 184, 0.48)',
          textPrimary: '#f1f5f9',
          textSecondary: '#cbd5e1',
          tier: 'neutral',
        };
  }
  if (delta >= -9.5) {
    return isLight
      ? {
          fill: 'rgba(14, 165, 233, 0.25)',
          stroke: 'rgba(2, 132, 199, 0.62)',
          textPrimary: '#0c4a6e',
          textSecondary: '#075985',
          tier: 'cool',
        }
      : {
          fill: 'rgba(56, 189, 248, 0.24)',
          stroke: 'rgba(56, 189, 248, 0.58)',
          textPrimary: '#e0f2fe',
          textSecondary: '#bae6fd',
          tier: 'cool',
        };
  }
  return isLight
    ? {
        fill: 'rgba(37, 99, 235, 0.34)',
        stroke: 'rgba(29, 78, 216, 0.75)',
        textPrimary: '#1e3a8a',
        textSecondary: '#1e40af',
        tier: 'cold',
      }
    : {
        fill: 'rgba(59, 130, 246, 0.34)',
        stroke: 'rgba(96, 165, 250, 0.75)',
        textPrimary: '#dbeafe',
        textSecondary: '#bfdbfe',
        tier: 'cold',
      };
}

/**
 * Classifies a shot in normalized half-court feet (hoop at (0, 0), xFt in [-25, 25], yFt in [-4.75, 42.25])
 * into one of the 6 canonical NBA shot zones.
 */
export function classifyShotZoneFromCoords(
  xFt: number,
  yFt: number,
  isThreePoint: boolean
): ShotZoneId {
  const dist = Math.hypot(xFt, yFt);
  if (isThreePoint) {
    if (yFt <= 8.95 && xFt <= -21.5) return 'leftCorner3';
    if (yFt <= 8.95 && xFt >= 21.5) return 'rightCorner3';
    return 'aboveBreak3';
  }
  if (dist <= 4.15) return 'restrictedArea';
  if (Math.abs(xFt) <= 8.05 && yFt >= -4.75 && yFt <= 13.85) return 'paintNonRa';
  return 'midRange';
}

/**
 * Maps NBA CDN area string directly when present, falling back to coordinate classification.
 */
function classifyFromNbaArea(
  areaRaw: string,
  xFt: number,
  yFt: number,
  isThreePoint: boolean
): ShotZoneId {
  const low = String(areaRaw || '').trim().toLowerCase();
  if (low === 'restricted area') return 'restrictedArea';
  if (low.includes('in the paint')) return 'paintNonRa';
  if (low === 'mid-range' || low === 'mid range') return 'midRange';
  if (low === 'left corner 3') return 'leftCorner3';
  if (low === 'right corner 3') return 'rightCorner3';
  if (low === 'above the break 3' || low === 'backcourt') return 'aboveBreak3';
  return classifyShotZoneFromCoords(xFt, yFt, isThreePoint);
}

/**
 * Projects half-court feet (hoop at (0, 0)) into the canonical 320x302 half-court SVG viewBox.
 * Matches ShotZonesCourtPanel geometry: 6px = 1ft, hoop = (160, 41.5), court box [10..310] x [10..292].
 */
export function projectHalfCourtFeetToSvg(xFt: number, yFt: number): { svgX: number; svgY: number } {
  const clampedX = clamp(xFt, -24.4, 24.4);
  const clampedY = clamp(yFt, -4.4, 40.8);
  return {
    svgX: round1(160 + clampedX * 6),
    svgY: round1(41.5 + clampedY * 6),
  };
}

/**
 * Translates NBA/ESPN shot subType/description into concise Spanish.
 */
export function translateShotTypeCompactEs(subType: string, description: string, isThreePoint: boolean): string {
  const src = `${subType || ''} ${description || ''}`.toLowerCase();
  if (src.includes('alley oop dunk')) return 'Alley-oop (mate)';
  if (src.includes('alley oop')) return 'Alley-oop';
  if (src.includes('putback dunk')) return 'Mate tras rebote';
  if (src.includes('dunk')) return 'Mate';
  if (src.includes('driving finger roll') || src.includes('finger roll')) return 'Bandeja suave';
  if (src.includes('reverse layup')) return 'Bandeja a aro pasado';
  if (src.includes('driving layup') || src.includes('running layup')) return 'Bandeja en penetración';
  if (src.includes('tip layup') || src.includes('tip shot') || src.includes('putback')) return 'Palmeo en el aro';
  if (src.includes('layup')) return 'Bandeja';
  if (src.includes('floating') || src.includes('floater')) return 'Bomba / Flotador';
  if (src.includes('hook')) return 'Gancho';
  if (src.includes('step back') || src.includes('step-back')) return isThreePoint ? 'Triple en step-back' : 'Tiro en step-back';
  if (src.includes('fadeaway') || src.includes('turnaround')) return isThreePoint ? 'Triple a la media vuelta' : 'Suspensión en fadeaway';
  if (src.includes('pullup') || src.includes('pull-up')) return isThreePoint ? 'Triple tras bote' : 'Tiro tras bote';
  if (src.includes('heave')) return 'Triple desesperado';
  if (src.includes('jump shot') || src.includes('jumper') || src.includes('3pt')) {
    return isThreePoint ? 'Triple en suspensión' : 'Tiro en suspensión';
  }
  return isThreePoint ? 'Triple' : 'Tiro de 2';
}

function parseNbaClockString(clockRaw: unknown): { display: string; secondsRemaining: number } {
  const str = String(clockRaw || '').trim();
  if (!str) return { display: '0:00', secondsRemaining: 0 };
  const isoMatch = /PT(?:(\d+)M)?([\d.]+)S/i.exec(str);
  if (isoMatch) {
    const mins = Number(isoMatch[1] || 0);
    const secs = Math.floor(Number(isoMatch[2] || 0));
    const total = mins * 60 + secs;
    return { display: `${mins}:${String(secs).padStart(2, '0')}`, secondsRemaining: total };
  }
  const mmss = /^(\d{1,2}):(\d{2})(?:\.\d+)?$/.exec(str);
  if (mmss) {
    const mins = Number(mmss[1]);
    const secs = Number(mmss[2]);
    return { display: `${mins}:${String(secs).padStart(2, '0')}`, secondsRemaining: mins * 60 + secs };
  }
  return { display: str, secondsRemaining: 0 };
}

function normalizeAbbr(raw: unknown): string {
  const up = String(raw || '').trim().toUpperCase();
  if (up === 'GS') return 'GSW';
  if (up === 'NO') return 'NOP';
  if (up === 'NY') return 'NYK';
  if (up === 'SA') return 'SAS';
  if (up === 'UTAH') return 'UTA';
  if (up === 'WSH') return 'WAS';
  if (up === 'PHO') return 'PHX';
  return up;
}

/**
 * Generates deterministic fallback coordinates inside a zone when a PBP event has area/distance but missing X/Y.
 */
function fallbackCoordsForZone(zoneId: ShotZoneId, seedIndex: number): { xFt: number; yFt: number } {
  const hash = Math.sin(seedIndex * 12.9898) * 43758.5453;
  const frac = hash - Math.floor(hash); // 0..1
  const spread = (frac - 0.5) * 2; // -1..1
  switch (zoneId) {
    case 'restrictedArea':
      return { xFt: round1(spread * 2.5), yFt: round1(1.2 + frac * 1.8) };
    case 'paintNonRa':
      return { xFt: round1(spread * 5.8), yFt: round1(5.8 + frac * 6.4) };
    case 'midRange':
      return { xFt: round1((spread >= 0 ? 1 : -1) * (10 + frac * 7)), yFt: round1(7 + frac * 10) };
    case 'leftCorner3':
      return { xFt: -23.0, yFt: round1(1.0 + frac * 6.5) };
    case 'rightCorner3':
      return { xFt: 23.0, yFt: round1(1.0 + frac * 6.5) };
    case 'aboveBreak3':
      return { xFt: round1(spread * 18.5), yFt: round1(20.5 + (1 - Math.abs(spread)) * 5.5) };
  }
}

/**
 * Normalizes a single NBA CDN Play-by-Play action into a canonical GameShotPoint, or null if not a field goal.
 */
export function normalizeNbaPbpShotAction(
  action: any,
  awayAbbr: string,
  homeAbbr: string,
  seedIndex = 0
): GameShotPoint | null {
  if (!action || typeof action !== 'object') return null;
  const actType = String(action.actionType || '').trim().toLowerCase();
  const isFieldGoal = actType === '2pt' || actType === '3pt';
  if (!isFieldGoal) return null;

  const shotResult = String(action.shotResult || '').trim().toLowerCase();
  if (shotResult !== 'made' && shotResult !== 'missed') return null;

  const made = shotResult === 'made';
  const isThreePoint = actType === '3pt';
  const ptsValue: 2 | 3 = isThreePoint ? 3 : 2;
  const teamAbbr = normalizeAbbr(action.teamTricode || '');
  if (!teamAbbr || (awayAbbr && homeAbbr && teamAbbr !== awayAbbr && teamAbbr !== homeAbbr)) {
    return null;
  }

  const areaRaw = String(action.area || '').trim();
  const areaLow = areaRaw.toLowerCase();

  let xFt: number | null = null;
  let yFt: number | null = null;

  const xLegacy = Number(action.xLegacy);
  const yLegacy = Number(action.yLegacy);
  if (Number.isFinite(xLegacy) && Number.isFinite(yLegacy) && (action.xLegacy !== undefined || action.yLegacy !== undefined)) {
    // NBA legacy coordinates: tenths of a foot from hoop center.
    // Standard chart looks from halfcourt toward hoop: negative xLegacy = left side of court on broadcast view.
    xFt = xLegacy / 10;
    yFt = yLegacy / 10;
  } else {
    const xPct = Number(action.x);
    const yPct = Number(action.y);
    if (Number.isFinite(xPct) && Number.isFinite(yPct) && action.x !== undefined && action.y !== undefined) {
      // NBA Live CDN normalized 0..100 court coords (x along 94ft length, y along 50ft width)
      const shootingRight = action.side ? String(action.side).toLowerCase() === 'right' : xPct > 50;
      const distFromBaseline = shootingRight ? (100 - xPct) * 0.94 : xPct * 0.94;
      yFt = distFromBaseline - 5.25;
      xFt = shootingRight ? (50 - yPct) * 0.5 : (yPct - 50) * 0.5;
    }
  }

  // Enforce consistent Left/Right Corner orientation if area explicitly names the corner
  if (xFt !== null) {
    if (areaLow === 'left corner 3' && xFt > 0) xFt = -xFt;
    if (areaLow === 'right corner 3' && xFt < 0) xFt = -xFt;
  }

  // Fold full-court/backcourt heaves gracefully into the visible half-court boundary
  if (yFt !== null && yFt > 41.5) {
    yFt = 40.2;
  }

  let zoneId: ShotZoneId;
  if (xFt !== null && yFt !== null) {
    zoneId = classifyFromNbaArea(areaRaw, xFt, yFt, isThreePoint);
  } else {
    zoneId = classifyFromNbaArea(areaRaw, 0, isThreePoint ? 24 : 2, isThreePoint);
    const fb = fallbackCoordsForZone(zoneId, seedIndex);
    xFt = fb.xFt;
    yFt = fb.yFt;
  }

  // Clamp coordinates cleanly inside court limits
  xFt = round1(clamp(xFt, -24.5, 24.5));
  yFt = round1(clamp(yFt, -4.5, 41.0));

  const period = Math.max(1, Number(action.period) || 1);
  const { display: clock, secondsRemaining } = parseNbaClockString(action.clock);

  const scoreAway = Number(action.scoreAway);
  const scoreHome = Number(action.scoreHome);
  const margin = Number.isFinite(scoreAway) && Number.isFinite(scoreHome) ? Math.abs(scoreAway - scoreHome) : 99;
  const isClutch = period >= 4 && secondsRemaining <= 300 && margin <= 5;

  const rawDist = Number(action.shotDistance);
  const distanceFt = Number.isFinite(rawDist) && rawDist >= 0 ? round1(rawDist) : round1(Math.hypot(xFt, yFt));

  const playerId = String(action.personId || '').trim() || `name:${String(action.playerNameI || action.playerName || 'unknown').toLowerCase()}`;
  const playerName = String(action.playerNameI || action.playerName || 'Jugador').trim();

  return {
    xFt,
    yFt,
    zoneId,
    made,
    ptsValue,
    teamAbbr,
    playerId,
    playerName,
    period,
    clock,
    distanceFt,
    shotTypeEs: translateShotTypeCompactEs(String(action.subType || ''), String(action.description || ''), isThreePoint),
    isClutch,
  };
}

const CORRUPTED_SHOT_PLAYER_NAME_RX =
  /\b(?:blocks|makes|misses|layup|dunk|jumper|jump\s+shot|hook\s+shot|tip\s+shot|two\s+point|three\s+point|free\s+throw|\d+-foot)\b/i;

export function isCorruptedShotPlayerName(rawName: string): boolean {
  const clean = String(rawName || '').trim();
  if (!clean) return false;
  return clean.length > 42 || CORRUPTED_SHOT_PLAYER_NAME_RX.test(clean);
}

/**
 * Extracts a clean shooter display name even when ESPN play-by-play fallback text leaks a
 * blocked-shot description ("Morez Johnson Jr. blocks Alperen Sengun 's 3-foot driving floating jump shot")
 * or a makes/misses sentence into the player name field.
 */
export function sanitizeShotPlayerName(rawName: string, fallbackDesc = ''): string {
  const candidate = String(rawName || '').trim() || String(fallbackDesc || '').trim();
  if (!candidate) return 'Jugador';

  const blockMatch = /^.+?\s+blocks\s+(.+?)(?:\s*['’]s|\s*['’])(?:\s|$)/i.exec(candidate);
  if (blockMatch && blockMatch[1]) {
    const shooter = blockMatch[1].replace(/\s+/g, ' ').trim();
    if (shooter) return shooter;
  }

  const actionMatch = /^(.+?)\s+(?:makes|misses)\b/i.exec(candidate);
  if (actionMatch && actionMatch[1]) {
    const shooter = actionMatch[1].replace(/\s+/g, ' ').trim();
    if (shooter) return shooter;
  }

  return candidate.replace(/\s+/g, ' ').trim() || 'Jugador';
}

/**
 * Normalizes an ESPN Summary play object into a canonical GameShotPoint (fallback source).
 */
export function normalizeEspnPlayShot(
  play: any,
  awayAbbr: string,
  homeAbbr: string,
  teamIdToAbbr?: Map<string, string>,
  seedIndex = 0,
  athleteIdToName?: Map<string, string>
): GameShotPoint | null {
  if (!play || !play.shootingPlay) return null;
  const typeText = String(play.type?.text || '');
  const desc = String(play.text || '');
  if (/free throw/i.test(typeText) || /free throw/i.test(desc)) return null;

  const teamId = String(play.team?.id || '');
  const teamAbbr = normalizeAbbr(
    play.team?.abbreviation || (teamId && teamIdToAbbr ? teamIdToAbbr.get(teamId) : '') || ''
  );
  if (!teamAbbr || (awayAbbr && homeAbbr && teamAbbr !== awayAbbr && teamAbbr !== homeAbbr)) {
    return null;
  }

  const made = Boolean(play.scoringPlay);
  const scoreVal = Number(play.scoreValue);
  const isThreePoint = scoreVal === 3 || /\bthree point\b|\b3-point\b|\b3pt\b/i.test(`${typeText} ${desc}`);
  const ptsValue: 2 | 3 = isThreePoint ? 3 : 2;

  let xFt: number | null = null;
  let yFt: number | null = null;
  const rawX = Number(play.coordinate?.x);
  const rawY = Number(play.coordinate?.y);
  // ESPN basketball coords: x in [0, 50] (width, 25 = center), y in [0, 47] (distance from baseline, hoop ~ 5.25)
  if (Number.isFinite(rawX) && Number.isFinite(rawY) && rawX >= -1 && rawX <= 51 && rawY >= -1 && rawY <= 95) {
    const foldedY = rawY > 47 ? 94 - rawY : rawY;
    xFt = rawX - 25;
    yFt = foldedY - 5.25;
  }

  let zoneId: ShotZoneId;
  if (xFt !== null && yFt !== null) {
    zoneId = classifyShotZoneFromCoords(xFt, yFt, isThreePoint);
  } else {
    zoneId = isThreePoint ? 'aboveBreak3' : /layup|dunk|tip|alley/i.test(`${typeText} ${desc}`) ? 'restrictedArea' : 'midRange';
    const fb = fallbackCoordsForZone(zoneId, seedIndex);
    xFt = fb.xFt;
    yFt = fb.yFt;
  }

  xFt = round1(clamp(xFt, -24.5, 24.5));
  yFt = round1(clamp(yFt, -4.5, 41.0));

  const period = Math.max(1, Number(play.period?.number) || 1);
  const { display: clock, secondsRemaining } = parseNbaClockString(play.clock?.displayValue || '0:00');
  const awayScore = Number(play.awayScore);
  const homeScore = Number(play.homeScore);
  const margin = Number.isFinite(awayScore) && Number.isFinite(homeScore) ? Math.abs(awayScore - homeScore) : 99;
  const isClutch = period >= 4 && secondsRemaining <= 300 && margin <= 5;

  const participant = Array.isArray(play.participants) && play.participants[0]?.athlete ? play.participants[0].athlete : null;
  const athleteId = String(play.athlete?.id || participant?.id || '').trim();
  const boxscoreName = athleteId && athleteIdToName ? athleteIdToName.get(athleteId) : '';
  const rawCandidate = String(
    play.athlete?.displayName || participant?.displayName || boxscoreName || desc || 'Jugador'
  ).trim();
  const playerName = sanitizeShotPlayerName(rawCandidate, desc);
  const playerId = athleteId || `name:${playerName.toLowerCase()}`;

  const distMatch = /(\d{1,2})-foot/i.exec(desc);
  const distanceFt = distMatch ? Number(distMatch[1]) : round1(Math.hypot(xFt, yFt));

  return {
    xFt,
    yFt,
    zoneId,
    made,
    ptsValue,
    teamAbbr,
    playerId,
    playerName,
    period,
    clock,
    distanceFt,
    shotTypeEs: translateShotTypeCompactEs(typeText, desc, isThreePoint),
    isClutch,
  };
}

export function createEmptyZonesRecord(): Record<ShotZoneId, ShotZoneAggregate> {
  return {
    restrictedArea: { zoneId: 'restrictedArea', fgm: 0, fga: 0, fgPct: 0, pts: 0, freqPct: 0, efgPct: 0 },
    paintNonRa: { zoneId: 'paintNonRa', fgm: 0, fga: 0, fgPct: 0, pts: 0, freqPct: 0, efgPct: 0 },
    midRange: { zoneId: 'midRange', fgm: 0, fga: 0, fgPct: 0, pts: 0, freqPct: 0, efgPct: 0 },
    leftCorner3: { zoneId: 'leftCorner3', fgm: 0, fga: 0, fgPct: 0, pts: 0, freqPct: 0, efgPct: 0 },
    rightCorner3: { zoneId: 'rightCorner3', fgm: 0, fga: 0, fgPct: 0, pts: 0, freqPct: 0, efgPct: 0 },
    aboveBreak3: { zoneId: 'aboveBreak3', fgm: 0, fga: 0, fgPct: 0, pts: 0, freqPct: 0, efgPct: 0 },
  };
}

export function aggregateShotsIntoBucket(teamAbbr: string, shots: GameShotPoint[]): GameShotMapTeamBucket {
  const zones = createEmptyZonesRecord();
  let totalFgm = 0;
  let totalFga = 0;
  let totalPts = 0;
  let totalThreeFgm = 0;

  for (const s of shots) {
    const z = zones[s.zoneId];
    if (!z) continue;
    z.fga += 1;
    totalFga += 1;
    if (s.made) {
      z.fgm += 1;
      z.pts += s.ptsValue;
      totalFgm += 1;
      totalPts += s.ptsValue;
      if (s.ptsValue === 3) totalThreeFgm += 1;
    }
  }

  for (const zid of SHOT_ZONE_IDS) {
    const z = zones[zid];
    z.fgPct = z.fga > 0 ? round1((z.fgm / z.fga) * 100) : 0;
    z.freqPct = totalFga > 0 ? round1((z.fga / totalFga) * 100) : 0;
    const is3 = SHOT_ZONE_META[zid].isThreePoint;
    z.efgPct = z.fga > 0 ? round1(((z.fgm + (is3 ? 0.5 * z.fgm : 0)) / z.fga) * 100) : 0;
  }

  const totalFgPct = totalFga > 0 ? round1((totalFgm / totalFga) * 100) : 0;
  const totalEfgPct = totalFga > 0 ? round1(((totalFgm + 0.5 * totalThreeFgm) / totalFga) * 100) : 0;

  return {
    teamAbbr,
    totalFgm,
    totalFga,
    totalFgPct,
    totalPts,
    totalEfgPct,
    zones,
  };
}

export function buildGameShotMapFromShots(
  meta: {
    eventId: string;
    gameDate: string;
    awayAbbr: string;
    homeAbbr: string;
    awayScore?: number | null;
    homeScore?: number | null;
    source: 'nba_pbp' | 'espn_pbp' | 'none';
  },
  shots: GameShotPoint[]
): GameShotMapPayload {
  const sanitizedShots = shots.map((s) => {
    if (!isCorruptedShotPlayerName(s.playerName)) return s;
    const cleanName = sanitizeShotPlayerName(s.playerName);
    const cleanId = s.playerId.startsWith('name:') ? `name:${cleanName.toLowerCase()}` : s.playerId;
    return { ...s, playerName: cleanName, playerId: cleanId };
  });

  const awayShots = sanitizedShots.filter((s) => s.teamAbbr === meta.awayAbbr);
  const homeShots = sanitizedShots.filter((s) => s.teamAbbr === meta.homeAbbr);

  const playerGroups = new Map<string, { playerId: string; playerName: string; teamAbbr: string; shots: GameShotPoint[] }>();
  for (const s of sanitizedShots) {
    const key = `${s.teamAbbr}:${s.playerId}`;
    const prev = playerGroups.get(key);
    if (prev) {
      if (
        (isCorruptedShotPlayerName(prev.playerName) || prev.playerName === 'Jugador') &&
        s.playerName &&
        !isCorruptedShotPlayerName(s.playerName) &&
        s.playerName !== 'Jugador'
      ) {
        prev.playerName = s.playerName;
      }
      prev.shots.push(s);
    } else {
      playerGroups.set(key, {
        playerId: s.playerId,
        playerName: s.playerName,
        teamAbbr: s.teamAbbr,
        shots: [s],
      });
    }
  }

  const players: GameShotMapPlayerBucket[] = Array.from(playerGroups.values())
    .map((g) => {
      const agg = aggregateShotsIntoBucket(g.teamAbbr, g.shots);
      return {
        playerId: g.playerId,
        playerName: g.playerName,
        teamAbbr: g.teamAbbr,
        totalFgm: agg.totalFgm,
        totalFga: agg.totalFga,
        totalFgPct: agg.totalFgPct,
        totalPts: agg.totalPts,
        zones: agg.zones,
      };
    })
    .sort((a, b) => b.totalFga - a.totalFga || b.totalPts - a.totalPts || a.playerName.localeCompare(b.playerName));

  return {
    version: 1,
    eventId: meta.eventId,
    gameDate: meta.gameDate,
    awayAbbr: meta.awayAbbr,
    homeAbbr: meta.homeAbbr,
    awayScore: meta.awayScore ?? null,
    homeScore: meta.homeScore ?? null,
    source: meta.source,
    totalShots: sanitizedShots.length,
    generatedAt: new Date().toISOString(),
    overall: aggregateShotsIntoBucket('ALL', sanitizedShots),
    away: aggregateShotsIntoBucket(meta.awayAbbr, awayShots),
    home: aggregateShotsIntoBucket(meta.homeAbbr, homeShots),
    players,
    shots: sanitizedShots,
  };
}

function mergePlayerBuckets<T extends GameShotMapPlayerBucket & { eventId?: string; gamePts?: number }>(
  players: T[],
  keyFn: (p: T) => string
): T[] {
  const merged = new Map<string, T>();
  for (const raw of players) {
    const cleanName = sanitizeShotPlayerName(raw.playerName);
    const cleanId = raw.playerId.startsWith('name:') ? `name:${cleanName.toLowerCase()}` : raw.playerId;
    const item: T = { ...raw, playerName: cleanName, playerId: cleanId };
    const k = keyFn(item);
    const prev = merged.get(k);
    if (!prev) {
      const zones = createEmptyZonesRecord();
      for (const zid of SHOT_ZONE_IDS) {
        if (item.zones?.[zid]) {
          zones[zid] = { ...item.zones[zid] };
        }
      }
      merged.set(k, { ...item, zones });
      continue;
    }

    let totalFgm = 0;
    let totalFga = 0;
    let totalPts = 0;
    for (const zid of SHOT_ZONE_IDS) {
      const dst = prev.zones[zid];
      const src = item.zones?.[zid];
      if (src) {
        dst.fgm += src.fgm;
        dst.fga += src.fga;
        dst.pts += src.pts;
      }
      totalFgm += dst.fgm;
      totalFga += dst.fga;
      totalPts += dst.pts;
    }
    for (const zid of SHOT_ZONE_IDS) {
      const z = prev.zones[zid];
      z.fgPct = z.fga > 0 ? round1((z.fgm / z.fga) * 100) : 0;
      z.freqPct = totalFga > 0 ? round1((z.fga / totalFga) * 100) : 0;
      const is3 = SHOT_ZONE_META[zid].isThreePoint;
      z.efgPct = z.fga > 0 ? round1(((z.fgm + (is3 ? 0.5 * z.fgm : 0)) / z.fga) * 100) : 0;
    }
    prev.totalFgm = totalFgm;
    prev.totalFga = totalFga;
    prev.totalPts = totalPts;
    prev.totalFgPct = totalFga > 0 ? round1((totalFgm / totalFga) * 100) : 0;
    if (typeof item.gamePts === 'number' && Number.isFinite(item.gamePts)) {
      prev.gamePts =
        typeof prev.gamePts === 'number' && Number.isFinite(prev.gamePts)
          ? Math.max(prev.gamePts, item.gamePts)
          : item.gamePts;
    }
    if (prev.playerId.startsWith('name:') && !item.playerId.startsWith('name:')) {
      prev.playerId = item.playerId;
    }
  }
  return Array.from(merged.values()).sort(
    (a, b) => b.totalFga - a.totalFga || b.totalPts - a.totalPts || a.playerName.localeCompare(b.playerName)
  );
}

/**
 * Self-heals archived/cached GameShotMapPayload records whose playerName leaked an ESPN blocked-shot description.
 * Fast zero-allocation passthrough when payload is already clean.
 */
export function sanitizeGameShotMapPayload(payload: GameShotMapPayload): GameShotMapPayload {
  if (!payload) return payload;
  const hasBadPlayer = Array.isArray(payload.players) && payload.players.some((p) => isCorruptedShotPlayerName(p?.playerName));
  const hasBadShot = Array.isArray(payload.shots) && payload.shots.some((s) => isCorruptedShotPlayerName(s?.playerName));
  if (!hasBadPlayer && !hasBadShot) return payload;

  if (Array.isArray(payload.shots) && payload.shots.length > 0) {
    const rebuilt = buildGameShotMapFromShots(
      {
        eventId: payload.eventId,
        gameDate: payload.gameDate,
        awayAbbr: payload.awayAbbr,
        homeAbbr: payload.homeAbbr,
        awayScore: payload.awayScore,
        homeScore: payload.homeScore,
        source: payload.source,
      },
      payload.shots
    );
    return {
      ...payload,
      players: rebuilt.players,
      shots: rebuilt.shots,
    };
  }

  return {
    ...payload,
    players: mergePlayerBuckets(payload.players || [], (p) => `${p.teamAbbr}:${p.playerName.toLowerCase()}`),
  };
}

/**
 * Self-heals archived/cached GameDayShotMapPayload records whose player entries leaked ESPN blocked-shot text.
 * Fast zero-allocation passthrough when payload is already clean.
 */
export function sanitizeGameDayShotMapPayload(payload: GameDayShotMapPayload): GameDayShotMapPayload {
  if (!payload) return payload;
  const hasBadPlayer = Array.isArray(payload.players) && payload.players.some((p) => isCorruptedShotPlayerName(p?.playerName));
  if (!hasBadPlayer) return payload;

  return {
    ...payload,
    players: mergePlayerBuckets(
      payload.players || [],
      (p) => `${p.eventId || ''}:${p.teamAbbr}:${p.playerName.toLowerCase()}`
    ),
  };
}

export function filterShotsByQuarter(shots: GameShotPoint[], quarter: ShotQuarterFilter): GameShotPoint[] {
  if (quarter === 'all') return shots;
  if (quarter === 'ot') return shots.filter((s) => s.period >= 5);
  if (quarter === 'clutch') return shots.filter((s) => Boolean(s.isClutch));
  const targetP = Number(quarter);
  return shots.filter((s) => s.period === targetP);
}

export function filterGameShotMap(
  rawPayload: GameShotMapPayload,
  options: {
    scope: 'all' | 'away' | 'home' | 'player';
    playerId?: string | null;
    quarter: ShotQuarterFilter;
  }
): {
  bucket: GameShotMapTeamBucket;
  awayBucket: GameShotMapTeamBucket;
  homeBucket: GameShotMapTeamBucket;
  filteredShots: GameShotPoint[];
  quarterPayload: GameShotMapPayload;
} {
  const payload = sanitizeGameShotMapPayload(rawPayload);
  const quarterShots = filterShotsByQuarter(payload.shots, options.quarter);
  const quarterPayload =
    options.quarter === 'all'
      ? payload
      : buildGameShotMapFromShots(
          {
            eventId: payload.eventId,
            gameDate: payload.gameDate,
            awayAbbr: payload.awayAbbr,
            homeAbbr: payload.homeAbbr,
            awayScore: payload.awayScore,
            homeScore: payload.homeScore,
            source: payload.source,
          },
          quarterShots
        );

  let filteredShots = quarterShots;
  let label = 'ALL';
  if (options.scope === 'away') {
    filteredShots = quarterShots.filter((s) => s.teamAbbr === payload.awayAbbr);
    label = payload.awayAbbr;
  } else if (options.scope === 'home') {
    filteredShots = quarterShots.filter((s) => s.teamAbbr === payload.homeAbbr);
    label = payload.homeAbbr;
  } else if (options.scope === 'player' && options.playerId) {
    filteredShots = quarterShots.filter((s) => s.playerId === options.playerId);
    label = filteredShots[0]?.teamAbbr || 'PLY';
  }

  return {
    bucket: aggregateShotsIntoBucket(label, filteredShots),
    awayBucket: quarterPayload.away,
    homeBucket: quarterPayload.home,
    filteredShots,
    quarterPayload,
  };
}

// ============================================================================
// Dominators Engine (Absolute & Relative with Adaptive Minimum FGA Thresholds)
// ============================================================================
export interface ZoneTeamLeader {
  teamAbbr: string;
  fgm: number;
  fga: number;
  fgPct: number;
  pts: number;
  gamePts?: number;
  eventId?: string;
  opponentAbbr?: string;
  matchupLabel?: string;
  scoreDisplay?: string;
  isFallbackSample?: boolean;
  isTiedAtTop?: boolean;
}

export interface ZonePlayerLeader {
  playerId: string;
  playerName: string;
  teamAbbr: string;
  fgm: number;
  fga: number;
  fgPct: number;
  pts: number;
  gamePts?: number;
  eventId?: string;
  opponentAbbr?: string;
  matchupLabel?: string;
  isFallbackSample?: boolean;
  isTiedAtTop?: boolean;
}

export interface GameZoneDominatorRow {
  zoneId: ShotZoneId;
  minTeamFga: number;
  minPlayerFga: number;
  bestTeam: ZoneTeamLeader | null;
  bestOverallPlayer: ZonePlayerLeader | null;
  bestAwayPlayer: ZonePlayerLeader | null;
  bestHomePlayer: ZonePlayerLeader | null;
}

export interface GameDayZoneDominatorRow {
  zoneId: ShotZoneId;
  minTeamFga: number;
  minPlayerFga: number;
  bestTeam: ZoneTeamLeader | null;
  bestPlayer: ZonePlayerLeader | null;
  topTeams: ZoneTeamLeader[];
  topPlayers: ZonePlayerLeader[];
  teamTieCountAtTop: number;
  playerTieCountAtTop: number;
}

function getRelativeMinFga(zoneId: ShotZoneId, scope: 'game_team' | 'game_player' | 'day_team' | 'day_player'): number {
  const isCorner = zoneId === 'leftCorner3' || zoneId === 'rightCorner3';
  if (scope === 'game_team') return isCorner ? 2 : 4;
  if (scope === 'game_player') return isCorner ? 2 : 3;
  if (scope === 'day_team') return isCorner ? 3 : 5;
  return isCorner ? 2 : 4;
}

type CandidateComparable = {
  fgm: number;
  fga: number;
  fgPct: number;
  pts: number;
  gamePts?: number;
  _totalFga?: number;
};

function pickTopCandidates<T extends CandidateComparable>(
  candidates: T[],
  mode: ShotDominatorMode,
  minFgaForRelative: number,
  limit = 5
): { items: Array<T & { isFallbackSample?: boolean; isTiedAtTop?: boolean }>; tieCountAtTop: number } {
  const withShots = candidates.filter((c) => c.fga > 0 && (mode === 'relative' || c.fgm > 0));
  if (withShots.length === 0) return { items: [], tieCountAtTop: 0 };

  const cmpZone =
    mode === 'absolute'
      ? (a: T, b: T) => b.pts - a.pts || b.fgm - a.fgm || b.fgPct - a.fgPct || a.fga - b.fga
      : (a: T, b: T) => b.fgPct - a.fgPct || b.fgm - a.fgm || a.fga - b.fga || b.pts - a.pts;

  const cmpWithTieBreak = (a: T, b: T) =>
    cmpZone(a, b) ||
    (b.gamePts ?? 0) - (a.gamePts ?? 0) ||
    (b._totalFga ?? 0) - (a._totalFga ?? 0);

  if (mode === 'absolute') {
    const sorted = [...withShots].sort(cmpWithTieBreak);
    const leader = sorted[0];
    const tieCountAtTop = sorted.filter((c) => cmpZone(c, leader) === 0).length;
    const items = sorted.slice(0, limit).map((item) => ({
      ...item,
      isFallbackSample: false,
      isTiedAtTop: tieCountAtTop > 1 && cmpZone(item, leader) === 0,
    }));
    return { items, tieCountAtTop };
  }

  // Relative mode: rank candidates meeting minimum attempts first; backfill remaining slots cleanly with low-sample entries tagged isFallbackSample: true
  const qualified = withShots
    .filter((c) => c.fga >= minFgaForRelative)
    .sort(cmpWithTieBreak)
    .map((item) => ({ ...item, isFallbackSample: false }));
  const lowSample = withShots
    .filter((c) => c.fga < minFgaForRelative)
    .sort(cmpWithTieBreak)
    .map((item) => ({ ...item, isFallbackSample: true }));

  const primaryPool = qualified.length > 0 ? qualified : lowSample;
  const leader = primaryPool[0];
  const tieCountAtTop = leader
    ? primaryPool.filter((c) => cmpZone(c, leader) === 0).length
    : 0;
  const combined = [...qualified, ...lowSample].slice(0, limit).map((item) => ({
    ...item,
    isTiedAtTop:
      tieCountAtTop > 1 &&
      Boolean(leader) &&
      item.isFallbackSample === leader.isFallbackSample &&
      cmpZone(item, leader) === 0,
  }));
  return { items: combined, tieCountAtTop };
}

function pickLeader<T extends CandidateComparable>(
  candidates: T[],
  mode: ShotDominatorMode,
  minFgaForRelative: number
): (T & { isFallbackSample?: boolean; isTiedAtTop?: boolean }) | null {
  return pickTopCandidates(candidates, mode, minFgaForRelative, 1).items[0] ?? null;
}

export function computeGameZoneDominators(
  rawPayload: GameShotMapPayload,
  mode: ShotDominatorMode
): GameZoneDominatorRow[] {
  const payload = sanitizeGameShotMapPayload(rawPayload);
  return SHOT_ZONE_IDS.map((zoneId) => {
    const minTeamFga = getRelativeMinFga(zoneId, 'game_team');
    const minPlayerFga = getRelativeMinFga(zoneId, 'game_player');

    const teamCandidates: ZoneTeamLeader[] = [payload.away, payload.home].map((t) => {
      const z = t.zones[zoneId];
      return {
        teamAbbr: t.teamAbbr,
        fgm: z.fgm,
        fga: z.fga,
        fgPct: z.fgPct,
        pts: z.pts,
      };
    });

    const playerCandidates: ZonePlayerLeader[] = payload.players.map((p) => {
      const z = p.zones[zoneId];
      return {
        playerId: p.playerId,
        playerName: p.playerName,
        teamAbbr: p.teamAbbr,
        fgm: z.fgm,
        fga: z.fga,
        fgPct: z.fgPct,
        pts: z.pts,
      };
    });

    return {
      zoneId,
      minTeamFga,
      minPlayerFga,
      bestTeam: pickLeader(teamCandidates, mode, minTeamFga),
      bestOverallPlayer: pickLeader(playerCandidates, mode, minPlayerFga),
      bestAwayPlayer: pickLeader(
        playerCandidates.filter((p) => p.teamAbbr === payload.awayAbbr),
        mode,
        minPlayerFga
      ),
      bestHomePlayer: pickLeader(
        playerCandidates.filter((p) => p.teamAbbr === payload.homeAbbr),
        mode,
        minPlayerFga
      ),
    };
  });
}

/**
 * Aggregates multiple per-game shot maps into a compact GameDayShotMapPayload (no raw shot list stored at day level).
 */
export function buildGameDayShotMapFromGames(
  date: string,
  gamesCount: number,
  gameEntries: Array<{
    shotMap: GameShotMapPayload;
    awayScore?: number | null;
    homeScore?: number | null;
  }>
): GameDayShotMapPayload {
  const validGames = gameEntries.filter((g) => g.shotMap && g.shotMap.totalShots > 0);
  const allShots: GameShotPoint[] = [];
  const teams: GameDayShotMapTeamEntry[] = [];
  const players: GameDayShotMapPlayerEntry[] = [];

  for (const item of validGames) {
    const sm = sanitizeGameShotMapPayload(item.shotMap);
    allShots.push(...sm.shots);
    const awaySc = item.awayScore ?? sm.awayScore ?? null;
    const homeSc = item.homeScore ?? sm.homeScore ?? null;
    const scoreStr = awaySc !== null && homeSc !== null ? `${awaySc}-${homeSc}` : undefined;
    const matchupLabel = `${sm.awayAbbr} @ ${sm.homeAbbr}`;

    teams.push({
      ...sm.away,
      eventId: sm.eventId,
      opponentAbbr: sm.homeAbbr,
      matchupLabel,
      scoreDisplay: scoreStr,
    });
    teams.push({
      ...sm.home,
      eventId: sm.eventId,
      opponentAbbr: sm.awayAbbr,
      matchupLabel,
      scoreDisplay: scoreStr,
    });

    for (const p of sm.players) {
      const opp = p.teamAbbr === sm.awayAbbr ? sm.homeAbbr : sm.awayAbbr;
      players.push({
        ...p,
        eventId: sm.eventId,
        opponentAbbr: opp,
        matchupLabel,
      });
    }
  }

  return {
    version: 1,
    date,
    gamesCount,
    gamesWithShotMap: validGames.length,
    totalShots: allShots.length,
    generatedAt: new Date().toISOString(),
    overall: aggregateShotsIntoBucket('NBA', allShots),
    teams,
    players,
  };
}

export function computeGameDayZoneDominators(
  rawPayload: GameDayShotMapPayload,
  mode: ShotDominatorMode
): GameDayZoneDominatorRow[] {
  const payload = sanitizeGameDayShotMapPayload(rawPayload);
  return SHOT_ZONE_IDS.map((zoneId) => {
    const minTeamFga = getRelativeMinFga(zoneId, 'day_team');
    const minPlayerFga = getRelativeMinFga(zoneId, 'day_player');

    const teamCandidates: Array<ZoneTeamLeader & { _totalFga?: number }> = payload.teams.map((t) => {
      const z = t.zones[zoneId];
      let parsedScore: number | undefined;
      if (typeof t.gamePts === 'number' && Number.isFinite(t.gamePts)) {
        parsedScore = t.gamePts;
      } else if (t.scoreDisplay && t.matchupLabel) {
        const parts = t.scoreDisplay.split('-').map((n) => Number(n.trim()));
        const isAway = t.matchupLabel.startsWith(`${t.teamAbbr} `);
        const candidateScore = isAway ? parts[0] : parts[1];
        if (Number.isFinite(candidateScore)) parsedScore = candidateScore;
      }
      return {
        teamAbbr: t.teamAbbr,
        fgm: z.fgm,
        fga: z.fga,
        fgPct: z.fgPct,
        pts: z.pts,
        gamePts: parsedScore ?? t.totalPts,
        _totalFga: t.totalFga,
        eventId: t.eventId,
        opponentAbbr: t.opponentAbbr,
        matchupLabel: t.matchupLabel,
        scoreDisplay: t.scoreDisplay,
      };
    });

    const playerCandidates: Array<ZonePlayerLeader & { _totalFga?: number }> = payload.players.map((p) => {
      const z = p.zones[zoneId];
      const resolvedGamePts =
        typeof p.gamePts === 'number' && Number.isFinite(p.gamePts) ? p.gamePts : p.totalPts;
      return {
        playerId: p.playerId,
        playerName: p.playerName,
        teamAbbr: p.teamAbbr,
        fgm: z.fgm,
        fga: z.fga,
        fgPct: z.fgPct,
        pts: z.pts,
        gamePts: resolvedGamePts,
        _totalFga: p.totalFga,
        eventId: p.eventId,
        opponentAbbr: p.opponentAbbr,
        matchupLabel: p.matchupLabel,
      };
    });

    const cleanTeamLeader = (raw: (ZoneTeamLeader & { _totalFga?: number }) | null | undefined): ZoneTeamLeader | null => {
      if (!raw) return null;
      const { _totalFga, ...rest } = raw;
      return rest;
    };
    const cleanPlayerLeader = (raw: (ZonePlayerLeader & { _totalFga?: number }) | null | undefined): ZonePlayerLeader | null => {
      if (!raw) return null;
      const { _totalFga, ...rest } = raw;
      return rest;
    };

    const teamRank = pickTopCandidates(teamCandidates, mode, minTeamFga, 5);
    const playerRank = pickTopCandidates(playerCandidates, mode, minPlayerFga, 5);
    const topTeams = teamRank.items.map((x) => cleanTeamLeader(x)!);
    const topPlayers = playerRank.items.map((x) => cleanPlayerLeader(x)!);

    return {
      zoneId,
      minTeamFga,
      minPlayerFga,
      bestTeam: topTeams[0] ?? null,
      bestPlayer: topPlayers[0] ?? null,
      topTeams,
      topPlayers,
      teamTieCountAtTop: teamRank.tieCountAtTop,
      playerTieCountAtTop: playerRank.tieCountAtTop,
    };
  });
}

/**
 * Generates concise Spanish tactical insights from a GameShotMapPayload for Chronicle preview & PNG verdict.
 */
export function buildGameShotMapInsights(rawPayload: GameShotMapPayload): {
  bullets: string[];
  verdictLine: string;
} {
  const payload = sanitizeGameShotMapPayload(rawPayload);
  if (!payload || payload.totalShots === 0) {
    return {
      bullets: [],
      verdictLine: 'Sin coordenadas oficiales de tiro registradas para este encuentro.',
    };
  }

  const away = payload.away;
  const home = payload.home;

  const awayPaintPts = away.zones.restrictedArea.pts + away.zones.paintNonRa.pts;
  const homePaintPts = home.zones.restrictedArea.pts + home.zones.paintNonRa.pts;
  const paintDiff = awayPaintPts - homePaintPts;

  const awayThreeFgm =
    away.zones.leftCorner3.fgm + away.zones.rightCorner3.fgm + away.zones.aboveBreak3.fgm;
  const awayThreeFga =
    away.zones.leftCorner3.fga + away.zones.rightCorner3.fga + away.zones.aboveBreak3.fga;
  const homeThreeFgm =
    home.zones.leftCorner3.fgm + home.zones.rightCorner3.fgm + home.zones.aboveBreak3.fgm;
  const homeThreeFga =
    home.zones.leftCorner3.fga + home.zones.rightCorner3.fga + home.zones.aboveBreak3.fga;

  const awayThreePct = awayThreeFga > 0 ? round1((awayThreeFgm / awayThreeFga) * 100) : 0;
  const homeThreePct = homeThreeFga > 0 ? round1((homeThreeFgm / homeThreeFga) * 100) : 0;

  // Biggest team zone differential in points
  let biggestZone: ShotZoneId = 'restrictedArea';
  let biggestZoneDiff = 0;
  let biggestZoneWinner = away.teamAbbr;
  for (const zid of SHOT_ZONE_IDS) {
    const diff = away.zones[zid].pts - home.zones[zid].pts;
    if (Math.abs(diff) > Math.abs(biggestZoneDiff)) {
      biggestZoneDiff = diff;
      biggestZone = zid;
      biggestZoneWinner = diff >= 0 ? away.teamAbbr : home.teamAbbr;
    }
  }

  const dominators = computeGameZoneDominators(payload, 'absolute');
  const raLeader = dominators.find((d) => d.zoneId === 'restrictedArea')?.bestOverallPlayer;
  const arcLeader = dominators.find((d) => d.zoneId === 'aboveBreak3')?.bestOverallPlayer;

  const bullets: string[] = [];

  if (Math.abs(paintDiff) >= 4) {
    const paintWinner = paintDiff > 0 ? away.teamAbbr : home.teamAbbr;
    const winPts = Math.max(awayPaintPts, homePaintPts);
    const losePts = Math.min(awayPaintPts, homePaintPts);
    bullets.push(
      `Dominio interior de ${paintWinner}: ${winPts} puntos en la pintura frente a ${losePts} del rival (+${Math.abs(paintDiff)} pts).`
    );
  } else {
    bullets.push(
      `Pulso parejo en la pintura: ${away.teamAbbr} (${awayPaintPts} pts) frente a ${home.teamAbbr} (${homePaintPts} pts).`
    );
  }

  bullets.push(
    `Perímetro: ${away.teamAbbr} firmó ${awayThreeFgm}/${awayThreeFga} T3 (${awayThreePct.toFixed(1)}%) frente al ${homeThreeFgm}/${homeThreeFga} (${homeThreePct.toFixed(1)}%) de ${home.teamAbbr}.`
  );

  if (raLeader && raLeader.fgm >= 3) {
    bullets.push(
      `Rey del aro: ${raLeader.playerName} (${raLeader.teamAbbr}) con ${raLeader.fgm}/${raLeader.fga} (${raLeader.fgPct.toFixed(1)}%) en Zona Restringida.`
    );
  } else if (arcLeader && arcLeader.fgm >= 2) {
    bullets.push(
      `Tirador más letal del arco: ${arcLeader.playerName} (${arcLeader.teamAbbr}) con ${arcLeader.fgm}/${arcLeader.fga} triples frontales.`
    );
  } else if (Math.abs(biggestZoneDiff) >= 2) {
    bullets.push(
      `Mayor brecha zonal en ${SHOT_ZONE_META[biggestZone].labelEs}: +${Math.abs(biggestZoneDiff)} pts a favor de ${biggestZoneWinner}.`
    );
  }

  const verdictLine =
    Math.abs(biggestZoneDiff) >= 4
      ? `${biggestZoneWinner} inclinó el mapa de tiro en ${SHOT_ZONE_META[biggestZone].labelEs} (+${Math.abs(biggestZoneDiff)} pts) · eFG% ${away.teamAbbr} ${away.totalEfgPct.toFixed(1)}% vs ${home.teamAbbr} ${home.totalEfgPct.toFixed(1)}%.`
      : `Mapa equilibrado · ${away.teamAbbr} ${away.totalFgm}/${away.totalFga} (${away.totalFgPct.toFixed(1)}%) vs ${home.teamAbbr} ${home.totalFgm}/${home.totalFga} (${home.totalFgPct.toFixed(1)}%).`;

  return { bullets, verdictLine };
}

export interface ChronicleMatchupRef {
  eventId?: string;
  away: {
    abbr?: string;
    name?: string;
    shortName?: string;
    score: number;
    isWinner?: boolean;
  };
  home: {
    abbr?: string;
    name?: string;
    shortName?: string;
    score: number;
    isWinner?: boolean;
  };
}

export interface ChronicleDynamicSectionLike {
  kicker?: string;
  title: string;
  body: string;
}

const SCORELINE_RX = /\b\d{2,3}\s*[-–—]\s*\d{2,3}\b/;
const LEADING_BOLD_SCORELINE_RX = /^\*\*[^*\n]{3,130}\b\d{2,3}\s*[-–—]\s*\d{2,3}\b[^*\n]*\*\*/;
const PLAIN_LEAD_SCORELINE_RX =
  /^([^\n.]{4,88}?\b\d{2,3}\s*[-–—]\s*\d{2,3}\b[^\n.:—–]{0,42}?)\s*(?:[:—–-]|\.(?=\s))\s+(.+)$/s;
const NARRATIVE_VERB_RX =
  /\b(gano|ganó|vencio|venció|supero|superó|cayo|cayó|derroto|derrotó|impuso|logro|logró|firmo|firmó|sello|selló|remonto|remontó|aseguro|aseguró|domino|dominó|aplasto|aplastó|doblego|doblegó)\b/i;

const EXTRA_TEAM_ALIASES: Record<string, string[]> = {
  PHI: ['sixers', '76ers', 'filadelfia'],
  MIN: ['wolves', 'timberwolves'],
  DAL: ['mavs', 'mavericks'],
  CLE: ['cavs', 'cavaliers'],
  POR: ['blazers', 'trail blazers'],
  NYK: ['knicks', 'nueva york'],
  BKN: ['nets', 'brooklyn'],
  LAL: ['lakers'],
  LAC: ['clippers'],
  GSW: ['warriors', 'golden state'],
  SAS: ['spurs', 'san antonio'],
  NOP: ['pelicans', 'nueva orleans'],
  OKC: ['thunder', 'oklahoma'],
};

function stripAccentsLower(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getTeamTerms(side: ChronicleMatchupRef['away']): string[] {
  const terms = new Set<string>();
  const add = (raw?: string) => {
    const clean = stripAccentsLower(raw || '').trim();
    if (clean.length >= 2) terms.add(clean);
  };
  add(side.name);
  add(side.shortName);
  add(side.abbr);

  const nameTokens = stripAccentsLower(side.name || '')
    .split(/\s+/)
    .filter(Boolean);
  if (nameTokens.length >= 2) {
    const lastWord = nameTokens[nameTokens.length - 1];
    if (lastWord.length >= 4) terms.add(lastWord);
  }
  const abbrUpper = String(side.abbr || '').trim().toUpperCase();
  if (abbrUpper && EXTRA_TEAM_ALIASES[abbrUpper]) {
    for (const alias of EXTRA_TEAM_ALIASES[abbrUpper]) {
      add(alias);
    }
  }
  return Array.from(terms);
}

function findEarliestTermIndex(normText: string, terms: string[]): number {
  let bestIdx = -1;
  for (const term of terms) {
    let idx = -1;
    if (term.length <= 3) {
      const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(term)}(?:[^a-z0-9]|$)`);
      const match = rx.exec(normText);
      idx = match ? match.index : -1;
    } else {
      idx = normText.indexOf(term);
    }
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
      bestIdx = idx;
    }
  }
  return bestIdx;
}

function findScorelineIndex(text: string, s1: number, s2: number): number {
  if (!Number.isFinite(s1) || !Number.isFinite(s2) || (s1 === 0 && s2 === 0)) return -1;
  const rx = new RegExp(`\\b(?:${s1}\\s*[-–—]\\s*${s2}|${s2}\\s*[-–—]\\s*${s1})\\b`);
  const match = rx.exec(text);
  return match ? match.index : -1;
}

export function formatChronicleMatchupLabel(m: ChronicleMatchupRef): string {
  const awayLabel = String(m.away.name || m.away.shortName || m.away.abbr || '').trim();
  const homeLabel = String(m.home.name || m.home.shortName || m.home.abbr || '').trim();
  return `${awayLabel} ${m.away.score}-${m.home.score} ${homeLabel}`.trim();
}

export function findChronicleMatchupInText(
  text: string,
  matchups: ChronicleMatchupRef[],
  excludeEventIds?: Set<string>
): { matched: ChronicleMatchupRef | null; matchedCount: number } {
  const raw = String(text || '');
  if (!raw.trim() || !Array.isArray(matchups) || matchups.length === 0) {
    return { matched: null, matchedCount: 0 };
  }
  const norm = stripAccentsLower(raw);

  const candidates: Array<{
    matchup: ChronicleMatchupRef;
    score: number;
    firstPos: number;
  }> = [];

  for (const m of matchups) {
    if (excludeEventIds && m.eventId && excludeEventIds.has(String(m.eventId))) {
      continue;
    }
    const awayPos = findEarliestTermIndex(norm, getTeamTerms(m.away));
    const homePos = findEarliestTermIndex(norm, getTeamTerms(m.home));
    const scorePos = findScorelineIndex(raw, m.away.score, m.home.score);
    const hasAway = awayPos !== -1;
    const hasHome = homePos !== -1;
    const hasScore = scorePos !== -1;

    let rank = 0;
    if (hasAway && hasHome && hasScore) {
      rank = 100;
    } else if (hasAway && hasHome) {
      rank = 70;
    } else if ((hasAway || hasHome) && hasScore) {
      rank = 60;
    }

    if (rank > 0) {
      const positions = [awayPos, homePos, scorePos].filter((p) => p >= 0);
      candidates.push({
        matchup: m,
        score: rank,
        firstPos: positions.length > 0 ? Math.min(...positions) : Number.MAX_SAFE_INTEGER,
      });
    }
  }

  if (candidates.length === 0) {
    return { matched: null, matchedCount: 0 };
  }

  candidates.sort((a, b) => b.score - a.score || a.firstPos - b.firstPos);
  const topScore = candidates[0].score;
  const topTier = candidates.filter((c) => c.score >= Math.max(70, topScore - 10));

  return {
    matched: candidates[0].matchup,
    matchedCount: topTier.length,
  };
}

const GENERIC_FOCUS_TITLE_RX =
  /^(?:foco\s+principal|segundo\s+foco(?:\s+t[aá]ctico)?|tema\s+de\s+apertura)$/i;

/**
 * Normalizes a Foco Principal or Segundo Foco heading to the official NBA convention:
 * "Nombre completo Visitante XXX-YYY Nombre completo Local" (plus " — Subtítulo" when a subtitle exists).
 * Automatically corrects Home-first, Winner-first, abbreviated, or scoreline-missing titles.
 */
export function formatFocusChapterTitle(
  rawTitle: string,
  rawBody: string,
  matchups: ChronicleMatchupRef[],
  excludeEventIds?: Set<string>
): string {
  const cleanTitle = String(rawTitle || '')
    .replace(/\*\*/g, '')
    .trim();
  if (!Array.isArray(matchups) || matchups.length === 0) {
    return cleanTitle;
  }

  // Prefer finding the matchup in the title first; fall back to title + body
  let found =
    (cleanTitle
      ? findChronicleMatchupInText(cleanTitle, matchups, excludeEventIds).matched
      : null) ||
    findChronicleMatchupInText(`${cleanTitle}\n${rawBody || ''}`, matchups, excludeEventIds)
      .matched;
  if (!found && excludeEventIds && excludeEventIds.size > 0) {
    found =
      (cleanTitle ? findChronicleMatchupInText(cleanTitle, matchups).matched : null) ||
      findChronicleMatchupInText(`${cleanTitle}\n${rawBody || ''}`, matchups).matched;
  }
  if (!found) {
    return cleanTitle;
  }

  const label = formatChronicleMatchupLabel(found);
  if (!cleanTitle || GENERIC_FOCUS_TITLE_RX.test(cleanTitle)) {
    return label;
  }

  // Strip a leading matchup+scoreline prefix (whether Away-first, Home-first, Winner-first, or abbreviated)
  // so we can rebuild it cleanly in canonical NBA Away-first format while preserving any editorial subtitle.
  const sepMatch = /^([^\n]{4,120}?)\s*(?:[—–:]|\s-\s)\s*(.+)$/.exec(cleanTitle);
  if (sepMatch) {
    const leadingPart = sepMatch[1].trim();
    const subtitlePart = sepMatch[2].trim();
    if (
      SCORELINE_RX.test(leadingPart) &&
      !NARRATIVE_VERB_RX.test(leadingPart) &&
      findScorelineIndex(leadingPart, found.away.score, found.home.score) !== -1
    ) {
      return subtitlePart ? `${label} — ${subtitlePart}` : label;
    }
  }

  // Pure matchup + scoreline title without subtitle (e.g. "Boston Celtics 118-115 Detroit Pistons" or "BOS 118-115 DET")
  if (
    SCORELINE_RX.test(cleanTitle) &&
    !NARRATIVE_VERB_RX.test(cleanTitle) &&
    findScorelineIndex(cleanTitle, found.away.score, found.home.score) !== -1 &&
    cleanTitle.length <= 95
  ) {
    return label;
  }

  // Title already begins with canonical label followed by punctuation or whitespace
  if (stripAccentsLower(cleanTitle).startsWith(stripAccentsLower(label))) {
    const rest = cleanTitle.slice(label.length).replace(/^[\s—–:.-]+/, '').trim();
    return rest ? `${label} — ${rest}` : label;
  }

  return `${label} — ${cleanTitle}`;
}

export function formatSecondFocusTitle(
  rawTitle: string,
  rawBody: string,
  matchups: ChronicleMatchupRef[],
  excludeEventIds?: Set<string>
): string {
  const cleanTitle = String(rawTitle || '').trim();
  if (!Array.isArray(matchups) || matchups.length < 2) {
    return cleanTitle;
  }
  return formatFocusChapterTitle(cleanTitle, rawBody, matchups, excludeEventIds);
}

export function formatPanoramaParagraph(
  rawPara: string,
  matchups: ChronicleMatchupRef[]
): string {
  let para = String(rawPara || '')
    .trim()
    .replace(/^\*{1,2}\s+(?=\S)/, '');
  if (!para) return '';

  // Normalize legacy "Matchup :: Body" syntax
  const sepMatch = /^([^\n:]{4,125}?)\s*::\s*(.+)$/s.exec(para);
  if (sepMatch) {
    const lead = sepMatch[1]
      .replace(/\*\*/g, '')
      .replace(/[.:—–-]+$/, '')
      .trim();
    const rest = sepMatch[2].trim().replace(/^\*{1,2}\s+(?=\S)/, '');
    if (lead && rest) {
      para = `**${lead}.** ${rest}`;
    }
  }

  // Already begins with a bold matchup + scoreline header -> normalize to NBA Away-first if matched cleanly
  if (LEADING_BOLD_SCORELINE_RX.test(para)) {
    const boldMatch = /^\*\*([^*\n]{3,130})\*\*\s*(.*)$/s.exec(para);
    if (boldMatch) {
      const leadRaw = boldMatch[1].replace(/[.:—–-]+$/, '').trim();
      const rest = boldMatch[2].trim();
      const { matched, matchedCount } = findChronicleMatchupInText(leadRaw, matchups);
      if (
        matched &&
        matchedCount <= 1 &&
        !NARRATIVE_VERB_RX.test(leadRaw) &&
        findScorelineIndex(leadRaw, matched.away.score, matched.home.score) !== -1
      ) {
        const label = formatChronicleMatchupLabel(matched);
        return rest ? `**${label}.** ${rest}` : `**${label}.**`;
      }
    }
    return para;
  }

  // Plain-text concise matchup + scoreline header at the start (e.g. "Boston Celtics 118-105 New York Knicks: ...")
  const plainLeadMatch = PLAIN_LEAD_SCORELINE_RX.exec(para);
  if (plainLeadMatch) {
    const candidateLead = plainLeadMatch[1].replace(/\*\*/g, '').replace(/[.:—–-]+$/, '').trim();
    const candidateRest = plainLeadMatch[2].trim();
    if (
      candidateLead.length >= 6 &&
      candidateLead.length <= 92 &&
      !NARRATIVE_VERB_RX.test(candidateLead) &&
      candidateRest.length >= 20
    ) {
      const { matched, matchedCount } = findChronicleMatchupInText(candidateLead, matchups);
      const finalLead =
        matched &&
        matchedCount <= 1 &&
        findScorelineIndex(candidateLead, matched.away.score, matched.home.score) !== -1
          ? formatChronicleMatchupLabel(matched)
          : candidateLead;
      return `**${finalLead}.** ${candidateRest}`;
    }
  }

  // Identify the single matchup covered by this paragraph and prepend its official header
  const { matched, matchedCount } = findChronicleMatchupInText(para, matchups);
  if (matched && matchedCount <= 1) {
    const label = formatChronicleMatchupLabel(matched);
    return `**${label}.** ${para}`;
  }

  return para;
}

export function formatChronicleDynamicSections<T extends ChronicleDynamicSectionLike>(
  sections: T[],
  matchups: ChronicleMatchupRef[]
): T[] {
  if (!Array.isArray(sections) || sections.length === 0) return [];
  const safeMatchups = Array.isArray(matchups) ? matchups : [];

  let focus1EventId: string | null = null;
  if (sections[0] && safeMatchups.length > 0) {
    const f1 = findChronicleMatchupInText(
      `${sections[0].title || ''}\n${sections[0].body || ''}`,
      safeMatchups
    ).matched;
    if (f1?.eventId) {
      focus1EventId = String(f1.eventId);
    }
  }

  return sections.map((sec, idx) => {
    const kicker = String(sec.kicker || '');
    const isPanorama = idx >= 2 || /panorama de la cartelera/i.test(kicker);
    const isFirstFocus = !isPanorama && (idx === 0 || /foco principal/i.test(kicker));
    const isSecondFocus = !isPanorama && !isFirstFocus && (idx === 1 || /segundo foco/i.test(kicker));

    const rawTitle = String(sec.title || '').trim();
    const rawBody = String(sec.body || '').trim();

    if (isFirstFocus) {
      const nextTitle = formatFocusChapterTitle(rawTitle, rawBody, safeMatchups);
      return {
        ...sec,
        title: nextTitle,
      };
    }

    if (isSecondFocus) {
      const exclude = focus1EventId ? new Set<string>([focus1EventId]) : undefined;
      const nextTitle = formatSecondFocusTitle(rawTitle, rawBody, safeMatchups, exclude);
      return {
        ...sec,
        title: nextTitle,
      };
    }

    if (isPanorama) {
      const titleIsMatchupScoreline = SCORELINE_RX.test(rawTitle);
      const displayTitle = titleIsMatchupScoreline
        ? 'Resumen del resto de la cartelera'
        : rawTitle || 'Resumen del resto de la cartelera';

      const rawParagraphs = rawBody
        .replace(/([^\n])\n([^\n])/g, '$1\n\n$2')
        .split(/\n{2,}/)
        .map((p) => p.trim().replace(/^\*{1,2}\s+(?=\S)/, ''))
        .filter(Boolean);

      const formattedParagraphs = rawParagraphs.map((para, pIdx) => {
        const withRecoveredTitle =
          titleIsMatchupScoreline && pIdx === 0 && !LEADING_BOLD_SCORELINE_RX.test(para)
            ? `**${rawTitle.replace(/[.:—–-]+$/, '').trim()}.** ${para}`
            : para;
        return formatPanoramaParagraph(withRecoveredTitle, safeMatchups);
      });

      return {
        ...sec,
        title: displayTitle,
        body: formattedParagraphs.join('\n\n'),
      };
    }

    return sec;
  });
}

export interface FocusSelectionMatchupLike extends ChronicleMatchupRef {
  margin?: number;
  totalPoints?: number;
  away: ChronicleMatchupRef['away'] & { recordAfter?: string };
  home: ChronicleMatchupRef['home'] & { recordAfter?: string };
}

export interface FocusSelectionContext {
  heroicEventIds?: Set<string>;
  overtimeEventIds?: Set<string>;
  mvpTeamAbbr?: string;
  statementTeamAbbr?: string;
  teamWinPctByAbbr?: Map<string, number>;
}

/**
 * Parses a "W-L" record string into a gently Empirical-Bayes-smoothed win% (0..1)
 * so early-season 1-0 records don't wildly outrank established contenders.
 */
export function parseRecordWinPct(recordStr?: string): number | null {
  const m = /^(\d{1,2})\s*[-–]\s*(\d{1,2})$/.exec(String(recordStr || '').trim());
  if (!m) return null;
  const wins = Number(m[1]);
  const losses = Number(m[2]);
  const gp = wins + losses;
  if (!Number.isFinite(gp) || gp <= 0) return null;
  const priorGames = 3;
  return (wins + priorGames * 0.5) / (gp + priorGames);
}

export function scoreChronicleMatchupPriority(
  m: FocusSelectionMatchupLike,
  ctx: FocusSelectionContext = {}
): { totalScore: number; teamLevelScore: number; awayWinPct: number; homeWinPct: number } {
  const awayFallback = ctx.teamWinPctByAbbr?.get(String(m.away?.abbr || '').toUpperCase());
  const homeFallback = ctx.teamWinPctByAbbr?.get(String(m.home?.abbr || '').toUpperCase());
  const awayWinPct = parseRecordWinPct(m.away?.recordAfter) ?? (typeof awayFallback === 'number' ? awayFallback : 0.5);
  const homeWinPct = parseRecordWinPct(m.home?.recordAfter) ?? (typeof homeFallback === 'number' ? homeFallback : 0.5);

  const avgWinPct = (awayWinPct + homeWinPct) / 2;
  const minWinPct = Math.min(awayWinPct, homeWinPct);
  const maxWinPct = Math.max(awayWinPct, homeWinPct);

  // Criterion #1 (dominant weight): Quality & standings level of BOTH teams.
  // Rewards contender-vs-contender & playoff-vs-playoff duels heavily and penalizes lottery-vs-lottery clashes.
  let teamLevelScore = avgWinPct * 48 + minWinPct * 42;
  if (minWinPct >= 0.55) {
    teamLevelScore += 10; // Direct clash between top contenders
  } else if (minWinPct >= 0.5) {
    teamLevelScore += 6; // Direct playoff/play-in caliber matchup
  } else if (maxWinPct < 0.43) {
    teamLevelScore -= 14; // Lottery vs lottery matchup
  }

  // Secondary bounded modifiers (drama, heroic finish, OT, MVP, statement win, upset)
  let secondaryScore = 0;
  const margin = Number.isFinite(Number(m.margin))
    ? Math.abs(Number(m.margin))
    : Math.abs(Number(m.away?.score || 0) - Number(m.home?.score || 0));

  const eid = String(m.eventId || '');
  if (eid && ctx.heroicEventIds?.has(eid)) secondaryScore += 11;
  if (eid && ctx.overtimeEventIds?.has(eid)) secondaryScore += 6;

  if (margin <= 3) secondaryScore += 7;
  else if (margin <= 6) secondaryScore += 4.5;
  else if (margin <= 10) secondaryScore += 2;
  else if (margin >= 20) secondaryScore -= 4;

  const awayAbbr = String(m.away?.abbr || '').toUpperCase();
  const homeAbbr = String(m.home?.abbr || '').toUpperCase();
  const mvpAbbr = String(ctx.mvpTeamAbbr || '').toUpperCase();
  const stmtAbbr = String(ctx.statementTeamAbbr || '').toUpperCase();

  if (mvpAbbr && (awayAbbr === mvpAbbr || homeAbbr === mvpAbbr)) {
    secondaryScore += 5;
  }
  if (stmtAbbr && (awayAbbr === stmtAbbr || homeAbbr === stmtAbbr)) {
    secondaryScore += 3;
  }

  // Notable upset bonus: clear underdog defeats a >=.600 contender
  const awayWon = Boolean(m.away?.isWinner) || Number(m.away?.score || 0) > Number(m.home?.score || 0);
  const winnerWinPct = awayWon ? awayWinPct : homeWinPct;
  const loserWinPct = awayWon ? homeWinPct : awayWinPct;
  if (loserWinPct >= 0.6 && loserWinPct - winnerWinPct >= 0.16) {
    secondaryScore += 4;
  }

  return {
    totalScore: teamLevelScore + secondaryScore,
    teamLevelScore,
    awayWinPct,
    homeWinPct,
  };
}

/**
 * Selects Foco Principal (focus1), Segundo Foco (focus2), and remaining Panorama matchups.
 * Criterion #1 for BOTH focus1 and focus2 is the competitive level (win% / standings quality)
 * of the teams involved, refined by bounded drama/heroic/MVP tie-breakers.
 */
export function selectChronicleFocusMatchups<T extends FocusSelectionMatchupLike>(
  matchups: T[],
  ctx: FocusSelectionContext = {}
): { focus1: T | null; focus2: T | null; panorama: T[]; ranked: T[] } {
  const list = Array.isArray(matchups) ? matchups : [];
  if (list.length === 0) {
    return { focus1: null, focus2: null, panorama: [], ranked: [] };
  }

  const scored = list.map((m, idx) => ({
    m,
    idx,
    ...scoreChronicleMatchupPriority(m, ctx),
  }));

  scored.sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      b.teamLevelScore - a.teamLevelScore ||
      (a.m.margin ?? 99) - (b.m.margin ?? 99) ||
      (b.m.totalPoints ?? 0) - (a.m.totalPoints ?? 0) ||
      a.idx - b.idx
  );

  const ranked = scored.map((s) => s.m);
  const focus1 = ranked[0] ?? null;
  const focus2 = ranked[1] ?? null;
  const focusIds = new Set([focus1?.eventId, focus2?.eventId].filter(Boolean));
  const panorama = list.filter((m) => !focusIds.has(m.eventId));

  return { focus1, focus2, panorama, ranked };
}


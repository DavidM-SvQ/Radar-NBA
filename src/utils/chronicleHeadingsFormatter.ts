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
  if (SCORELINE_RX.test(cleanTitle)) {
    return cleanTitle;
  }

  const combined = `${cleanTitle}\n${rawBody || ''}`;
  let found = findChronicleMatchupInText(combined, matchups, excludeEventIds).matched;
  if (!found && excludeEventIds && excludeEventIds.size > 0) {
    found = findChronicleMatchupInText(combined, matchups).matched;
  }
  if (!found) {
    return cleanTitle;
  }

  const label = formatChronicleMatchupLabel(found);
  if (!cleanTitle || /^segundo foco(\s+t[aá]ctico)?$/i.test(cleanTitle)) {
    return label;
  }
  return `${label} — ${cleanTitle}`;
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

  // Already begins with a bold matchup + scoreline header
  if (LEADING_BOLD_SCORELINE_RX.test(para)) {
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
      return `**${candidateLead}.** ${candidateRest}`;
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
    const isSecondFocus = !isPanorama && (idx === 1 || /segundo foco/i.test(kicker));

    const rawTitle = String(sec.title || '').trim();
    const rawBody = String(sec.body || '').trim();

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

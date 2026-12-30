import type {
  InjuriesRotationPayload,
  LeagueContractsPayload,
  LeagueNewsPayload,
  LeagueNewsSummary,
  LeagueTransactionsPayload,
  MilestoneNotificationItem,
  NbaNewsCategory,
  NbaNewsContextCard,
  NbaNewsEntityRef,
  NbaNewsImpactTier,
  NbaNewsItem,
  NbaNewsSourceKind,
  NbaTransactionItem,
  PlayerSummary,
  ScoreboardGame,
  TeamSummary,
} from "../types/nba.ts";
import { resolveTeamAbbr } from "./transactionsEngine.ts";
import type { NewsRecordTypeId } from "./newsHubConfig.ts";
import {
  TPE_ALERT_MAX_DAYS,
  TPE_ALERT_MIN_AMOUNT,
  TPE_CBA_ALLOWANCE,
  TPE_CRITICAL_MAX_DAYS,
  flattenLeagueTradeExceptions,
  formatTpeDateEs,
  getExpiringTradeExceptionAlerts,
} from "./tradeExceptionsEngine.ts";

export interface InjuryTrackerEntry {
  playerKey: string;
  playerId?: string;
  name: string;
  teamAbbr: string;
  teamName: string;
  statusCode: string;
  statusLabelEs: string;
  absenceTier?: string;
  detailEs?: string;
  returnDate?: string;
  pointsPg: number;
  minutesPg: number;
  isStarter: boolean;
  isKeyRotation: boolean;
  firstSeenAt: string;
  lastChangedAt: string;
}

export type InjuryTrackerMap = Record<string, InjuryTrackerEntry>;

export interface NewsCatalogContext {
  teamByAbbr: Map<string, TeamSummary>;
  teamNameIndex: Array<{ needle: string; abbr: string; name: string }>;
  playerByNormName: Map<string, PlayerSummary>;
  playerById: Map<string, PlayerSummary>;
  topPlayers: PlayerSummary[];
}

export interface RawEspnNewsArticle {
  id?: string | number;
  dataSourceIdentifier?: string;
  type?: string;
  headline?: string;
  description?: string;
  published?: string;
  lastModified?: string;
  images?: Array<{
    url?: string;
    caption?: string;
    alt?: string;
    name?: string;
    width?: number;
    height?: number;
  }>;
  links?: {
    web?: {
      href?: string;
    };
  };
  categories?: Array<{
    type?: string;
    description?: string;
    teamId?: number;
    athleteId?: number;
    team?: {
      id?: number;
      description?: string;
      abbreviation?: string;
    };
    athlete?: {
      id?: number;
      description?: string;
    };
  }>;
}

export interface RawRssItem {
  guid?: string;
  title: string;
  description: string;
  link?: string;
  pubDate?: string;
  imageUrl?: string;
  categories: string[];
}

const TEAM_NICKNAME_TO_ABBR: Record<string, string> = {
  hawks: "ATL",
  celtics: "BOS",
  nets: "BKN",
  hornets: "CHA",
  bulls: "CHI",
  cavaliers: "CLE",
  cavs: "CLE",
  mavericks: "DAL",
  mavs: "DAL",
  nuggets: "DEN",
  pistons: "DET",
  warriors: "GSW",
  rockets: "HOU",
  pacers: "IND",
  clippers: "LAC",
  lakers: "LAL",
  grizzlies: "MEM",
  heat: "MIA",
  bucks: "MIL",
  timberwolves: "MIN",
  wolves: "MIN",
  pelicans: "NOP",
  knicks: "NYK",
  thunder: "OKC",
  magic: "ORL",
  sixers: "PHI",
  "76ers": "PHI",
  suns: "PHX",
  "trail blazers": "POR",
  blazers: "POR",
  kings: "SAC",
  spurs: "SAS",
  raptors: "TOR",
  jazz: "UTA",
  wizards: "WAS",
};

const TEAM_FULL_NAME_BY_ABBR: Record<string, string> = {
  ATL: "Atlanta Hawks",
  BOS: "Boston Celtics",
  BKN: "Brooklyn Nets",
  CHA: "Charlotte Hornets",
  CHI: "Chicago Bulls",
  CLE: "Cleveland Cavaliers",
  DAL: "Dallas Mavericks",
  DEN: "Denver Nuggets",
  DET: "Detroit Pistons",
  GSW: "Golden State Warriors",
  HOU: "Houston Rockets",
  IND: "Indiana Pacers",
  LAC: "LA Clippers",
  LAL: "Los Angeles Lakers",
  MEM: "Memphis Grizzlies",
  MIA: "Miami Heat",
  MIL: "Milwaukee Bucks",
  MIN: "Minnesota Timberwolves",
  NOP: "New Orleans Pelicans",
  NYK: "New York Knicks",
  OKC: "Oklahoma City Thunder",
  ORL: "Orlando Magic",
  PHI: "Philadelphia 76ers",
  PHX: "Phoenix Suns",
  POR: "Portland Trail Blazers",
  SAC: "Sacramento Kings",
  SAS: "San Antonio Spurs",
  TOR: "Toronto Raptors",
  UTA: "Utah Jazz",
  WAS: "Washington Wizards",
};

export function normalizeTextKey(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function decodeHtmlEntities(input: string): string {
  if (!input) return "";
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&hellip;/g, "...")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 65536
        ? String.fromCharCode(code)
        : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 65536
        ? String.fromCharCode(code)
        : "";
    });
}

export function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(String(input || ""))
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isSafeHttpUrl(url: unknown): url is string {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function toIsoTimestampSafe(raw: unknown, fallbackNowIso: string): string {
  if (typeof raw === "string" && raw.trim()) {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return `${trimmed}T18:00:00.000Z`;
    }
    const ms = Date.parse(trimmed);
    if (Number.isFinite(ms)) {
      return new Date(ms).toISOString();
    }
  }
  return fallbackNowIso;
}

export function toDateIsoFromTimestamp(isoTs: string): string {
  const ms = Date.parse(isoTs);
  if (!Number.isFinite(ms)) return new Date().toISOString().slice(0, 10);
  // Shift -5h (NBA Eastern Time alignment) so late-night ET games stay on their game date
  const etDate = new Date(ms - 5 * 60 * 60 * 1000);
  return etDate.toISOString().slice(0, 10);
}

export function stableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function parseRssFeedXml(xml: string): RawRssItem[] {
  if (!xml || typeof xml !== "string") return [];
  const items: RawRssItem[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];

  const extractTag = (block: string, tag: string): string => {
    const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
    const match = block.match(re);
    return match ? stripHtmlTags(match[1]) : "";
  };

  for (const block of itemMatches) {
    const title = extractTag(block, "title");
    if (!title) continue;
    const description =
      extractTag(block, "description") ||
      extractTag(block, "content:encoded") ||
      "";
    const link = extractTag(block, "link");
    const guid = extractTag(block, "guid") || link || title;
    const pubDate = extractTag(block, "pubDate") || extractTag(block, "dc:date");

    const categories: string[] = [];
    const catMatches = block.matchAll(/<category(?:\s[^>]*)?>([\s\S]*?)<\/category>/gi);
    for (const cm of catMatches) {
      const cleanCat = stripHtmlTags(cm[1]);
      if (cleanCat) categories.push(cleanCat);
    }

    let imageUrl: string | undefined;
    const mediaMatch =
      block.match(/<media:content[^>]*\burl=["']([^"']+)["']/i) ||
      block.match(/<media:thumbnail[^>]*\burl=["']([^"']+)["']/i) ||
      block.match(/<enclosure[^>]*\burl=["']([^"']+)["'][^>]*type=["']image\//i) ||
      block.match(/<img[^>]*\bsrc=["']([^"']+)["']/i);
    if (mediaMatch && isSafeHttpUrl(mediaMatch[1])) {
      imageUrl = decodeHtmlEntities(mediaMatch[1]).trim();
    }

    items.push({
      guid,
      title,
      description,
      link: isSafeHttpUrl(link) ? link : undefined,
      pubDate,
      imageUrl,
      categories,
    });
  }

  return items;
}

export interface PlayerHeadlineAverages {
  gamesPlayed: number;
  ptsAvg: number;
  rebAvg: number;
  astAvg: number;
  minutesAvg: number;
}

/**
 * Computes real season averages from PlayerSummary.games (prioritizing active 2026-27 games),
 * falling back to pre-populated ptsAvg/rebAvg/astAvg fields when present (e.g. unit mocks).
 */
export function computePlayerHeadlineAverages(
  player: PlayerSummary | null | undefined
): PlayerHeadlineAverages {
  if (!player) {
    return { gamesPlayed: 0, ptsAvg: 0, rebAvg: 0, astAvg: 0, minutesAvg: 0 };
  }
  const allGames = Array.isArray(player.games) ? player.games : [];
  if (allGames.length > 0) {
    const games27 = allGames.filter((g) => g.seasonLabel === "2026-27");
    const pool = games27.length > 0 ? games27 : allGames;
    let pts = 0;
    let reb = 0;
    let ast = 0;
    let min = 0;
    for (const g of pool) {
      pts += Number(g.points) || 0;
      reb += Number(g.rebounds) || 0;
      ast += Number(g.assists) || 0;
      min += Number(g.minutes) || 0;
    }
    const n = pool.length;
    return {
      gamesPlayed: n,
      ptsAvg: pts / n,
      rebAvg: reb / n,
      astAvg: ast / n,
      minutesAvg: min / n,
    };
  }
  const hasExplicit =
    typeof player.ptsAvg === "number" ||
    typeof player.rebAvg === "number" ||
    typeof player.astAvg === "number";
  return {
    gamesPlayed:
      typeof player.gamesPlayed === "number"
        ? player.gamesPlayed
        : hasExplicit && ((player.ptsAvg || 0) > 0 || (player.minutesAvg || 0) > 0)
        ? 1
        : 0,
    ptsAvg: Number(player.ptsAvg) || 0,
    rebAvg: Number(player.rebAvg) || 0,
    astAvg: Number(player.astAvg) || 0,
    minutesAvg: Number(player.minutesAvg) || 0,
  };
}

export function buildNewsCatalogContext(
  players: PlayerSummary[] = [],
  teams: TeamSummary[] = []
): NewsCatalogContext {
  const teamByAbbr = new Map<string, TeamSummary>();
  const teamNameIndex: Array<{ needle: string; abbr: string; name: string }> = [];

  for (const t of teams) {
    const abbr = String(t.abbreviation || "").toUpperCase();
    if (!abbr) continue;
    teamByAbbr.set(abbr, t);
    const fullNorm = normalizeTextKey(t.name);
    if (fullNorm) teamNameIndex.push({ needle: fullNorm, abbr, name: t.name });
  }

  for (const [nick, abbr] of Object.entries(TEAM_NICKNAME_TO_ABBR)) {
    const team = teamByAbbr.get(abbr);
    teamNameIndex.push({
      needle: nick,
      abbr,
      name: team?.name || TEAM_FULL_NAME_BY_ABBR[abbr] || abbr,
    });
  }
  for (const [abbr, fullName] of Object.entries(TEAM_FULL_NAME_BY_ABBR)) {
    const norm = normalizeTextKey(fullName);
    if (!teamNameIndex.some((e) => e.needle === norm)) {
      teamNameIndex.push({ needle: norm, abbr, name: fullName });
    }
  }
  // Longer needles first to avoid partial collisions
  teamNameIndex.sort((a, b) => b.needle.length - a.needle.length);

  const playerByNormName = new Map<string, PlayerSummary>();
  const playerById = new Map<string, PlayerSummary>();
  const playerScoreMap = new Map<string, number>();
  for (const p of players) {
    if (!p?.id || !p?.name) continue;
    playerById.set(p.id, p);
    const norm = normalizeTextKey(p.name);
    if (norm && !playerByNormName.has(norm)) {
      playerByNormName.set(norm, p);
    }
    const avg = computePlayerHeadlineAverages(p);
    playerScoreMap.set(p.id, avg.ptsAvg * 1.4 + avg.minutesAvg);
  }

  const topPlayers = [...players]
    .filter((p) => p.name && p.name.length >= 6)
    .sort(
      (a, b) =>
        (playerScoreMap.get(b.id) || 0) - (playerScoreMap.get(a.id) || 0)
    )
    .slice(0, 360);

  return {
    teamByAbbr,
    teamNameIndex,
    playerByNormName,
    playerById,
    topPlayers,
  };
}

export function extractEntitiesFromText(
  text: string,
  catalog: NewsCatalogContext,
  extraTeamHints: string[] = [],
  extraPlayerHints: string[] = []
): { teamAbbrs: string[]; entities: NbaNewsEntityRef[] } {
  const norm = ` ${normalizeTextKey(text)} `;
  const teamSet = new Set<string>();
  const entities: NbaNewsEntityRef[] = [];
  const seenEntity = new Set<string>();

  const addTeam = (abbrRaw: string) => {
    const abbr =
      resolveTeamAbbr({ abbr: abbrRaw, text: abbrRaw }) || abbrRaw.toUpperCase();
    if (!abbr || !TEAM_FULL_NAME_BY_ABBR[abbr]) return;
    teamSet.add(abbr);
    const key = `team:${abbr}`;
    if (!seenEntity.has(key)) {
      seenEntity.add(key);
      const t = catalog.teamByAbbr.get(abbr);
      entities.push({
        type: "team",
        id: t?.id || abbr,
        name: t?.name || TEAM_FULL_NAME_BY_ABBR[abbr],
        teamAbbr: abbr,
      });
    }
  };

  const addPlayer = (p: PlayerSummary) => {
    const key = `player:${p.id}`;
    if (!seenEntity.has(key)) {
      seenEntity.add(key);
      entities.push({
        type: "player",
        id: p.id,
        name: p.name,
        teamAbbr: p.teamAbbr,
      });
    }
    if (p.teamAbbr) addTeam(p.teamAbbr);
  };

  // 1. Match players explicitly mentioned in the actual headline/description FIRST
  // (avoids unrelated franchise stars tagged in external metadata overriding the real subject)
  let matchedPlayers = 0;
  const matchedInTextPlayers: PlayerSummary[] = [];
  for (const p of catalog.topPlayers) {
    if (matchedPlayers >= 4) break;
    const pNorm = normalizeTextKey(p.name);
    if (!pNorm || !pNorm.includes(" ")) continue;
    if (norm.includes(` ${pNorm} `)) {
      matchedInTextPlayers.push(p);
      matchedPlayers += 1;
    }
  }
  // Order players by appearance position in the text (so headline protagonist comes first)
  matchedInTextPlayers.sort((a, b) => {
    const posA = norm.indexOf(` ${normalizeTextKey(a.name)} `);
    const posB = norm.indexOf(` ${normalizeTextKey(b.name)} `);
    return posA - posB;
  });
  for (const p of matchedInTextPlayers) {
    addPlayer(p);
  }

  // 2. External player hints (e.g. ESPN athlete tags): only accept if their surname/name
  // actually appears in the headline/description, OR as fallback if no player matched in text
  for (const hint of extraPlayerHints) {
    if (matchedPlayers >= 4) break;
    const normHint = normalizeTextKey(hint);
    if (!normHint) continue;
    const p = catalog.playerByNormName.get(normHint);
    if (!p) continue;
    const parts = normHint.split(" ").filter((w) => w.length >= 3);
    const lastName = parts[parts.length - 1] || "";
    const mentionedInText =
      norm.includes(` ${normHint} `) ||
      (lastName.length >= 4 && norm.includes(` ${lastName} `));
    if (mentionedInText || matchedPlayers === 0) {
      addPlayer(p);
      matchedPlayers += 1;
    }
  }

  // 3. Match team names / nicknames explicitly in text, ordered by appearance
  const matchedTeams: Array<{ abbr: string; pos: number }> = [];
  const seenTeamInText = new Set<string>();
  for (const entry of catalog.teamNameIndex) {
    if (entry.needle.length < 4) continue;
    const pos = norm.indexOf(` ${entry.needle} `);
    if (pos !== -1 && !seenTeamInText.has(entry.abbr)) {
      seenTeamInText.add(entry.abbr);
      matchedTeams.push({ abbr: entry.abbr, pos });
    }
  }
  matchedTeams.sort((a, b) => a.pos - b.pos);
  for (const entry of matchedTeams) {
    if (teamSet.size >= 4) break;
    addTeam(entry.abbr);
  }

  // 4. External team hints only if room remains and relevant
  for (const hint of extraTeamHints) {
    if (teamSet.size >= 4) break;
    const abbr = resolveTeamAbbr({ abbr: hint, text: hint });
    if (abbr) addTeam(abbr);
  }

  // Keep players before teams for editorial scanability
  entities.sort((a, b) => {
    if (a.type === b.type) return 0;
    return a.type === "player" ? -1 : 1;
  });

  return {
    teamAbbrs: Array.from(teamSet),
    entities: entities.slice(0, 6),
  };
}

export function classifyExternalNewsCategory(
  headline: string,
  description: string,
  sourceKind: NbaNewsSourceKind,
  categories: string[] = []
): NbaNewsCategory {
  const headNorm = normalizeTextKey(headline);
  const combined = normalizeTextKey(`${headline} ${description} ${categories.join(" ")}`);

  // 1. Awards / 65-game rule / institutional NBA league stories (before injury so "Out Sunday, Won't Meet 65-Game Criteria" stays in Liga)
  if (
    /\b(65 game|65 partidos|award eligibility|coaching search|head coach search|fired|dismissed|hired as|despedido|contratado como entrenador|suspended|suspension|sancionado|sancion|fined|multado|multa|commissioner|adam silver|expansion|expansi[oó]n|salary cap|cba|draft lottery|loteria del draft)\b/.test(
      combined
    )
  ) {
    return "coaching_league";
  }

  // 2. Explicit rumors / speculation ("NBA rumors:", "What's next...", "eyeing a star", "trade deadline", "interested in")
  const hasExplicitRumorSignal =
    /\b(rumor|rumors|rumores|interested in|eyes|eyeing|what s next|shopping|exploring|buzz|intel|trade talks|trade deadline|trade market|could trade|should trade|flipping|trading|trade candidate|trade target|listening to offers|suena para|busca traspaso|podria salir|en el radar)\b/.test(
      combined
    );
  const hasCompletedMarketMove =
    /\b(signs?|signed|signing|waives?|waived|buyout|extension|extend|non guaranteed|two way|contract|trade grades?|blockbuster|officially|agrees to|agreed to|finalizes|acuerda|oficial|ficha a|fichaje|renueva|renovacion|traspasado|traspaso oficial)\b/.test(
      headNorm
    ) ||
    (/\btrade\b/.test(headNorm) && !hasExplicitRumorSignal);

  if (hasCompletedMarketMove && !/\b(rumors?:|rumor:)\b/.test(headNorm)) {
    return "trade_market";
  }

  if (hasExplicitRumorSignal) {
    return "rumor";
  }

  // 3. Completed market & trade coverage in description or body (e.g. post-trade GM reaction / analysis without rumor language)
  if (
    /\b(trade|traded|trades|blockbuster|sign|signed|signing|extension|contract|waived|buyout|free agency|free agent|traspaso|fichaje|renovacion|agente libre)\b/.test(
      combined
    ) &&
    !/\b(notes:.*(losing streak|crossroads|gafford|brunson)|remonta|vence|gano|triunfo|victoria)\b/.test(
      combined
    )
  ) {
    return "trade_market";
  }

  // 4. Injuries & medical updates (including Hoops Rumors "Injury Notes:" and "Out Multiple Weeks / Sprain / Strain")
  if (
    /\b(injury notes|injur|ruled out|out at least|out sunday|out monday|out tuesday|out wednesday|out thursday|out friday|out saturday|miss multiple weeks|out for|sprain|strain|torn|acl|achilles|hamstring|knee|ankle|calf|wrist|shoulder|surgery|sidelined|concussion|doubtful|questionable|mri|re evaluated|return from injury|lesion|lesionado|esguince|desgarro|baja medica|cirugia|parte medico|descartado)\b/.test(
      combined
    )
  ) {
    return "injury";
  }

  // 5. Institutional / front-office league news
  if (
    /\b(front office|general manager|all star|mvp|dpoy|all nba|propietario|franquicia de expansion|nuevo entrenador)\b/.test(
      combined
    )
  ) {
    return "coaching_league";
  }

  // 6. Records & historic milestones (only when clearly a record/milestone headline, not every game recap)
  if (
    /\b(buzzer beater|game winner|career high|triple double|triple doble|record personal|record historico|milestone|50 point|60 point|70 point|sobre la bocina|supera a .* en la historia)\b/.test(
      headNorm
    )
  ) {
    return "milestone";
  }

  // 7. Game previews / picks / odds
  if (/\b(preview|previa|picks|odds|predictions|matchup|horario y donde ver)\b/.test(headNorm)) {
    return "preview";
  }

  // 8. Day-to-day basketball news: game recaps, comebacks, star debuts, team slumps & notes -> Actualidad
  if (sourceKind === "hoops_rumors" && /\b(free agency|cap space|luxury tax|apron)\b/.test(combined)) {
    return "rumor";
  }
  return "breaking_news";
}

/**
 * Detects external post-game reports / match recaps (ESPN Recaps, ESPN Deportes match clips,
 * daily score roundups) so RadarNBA can hide them when the user prefers our own GameDay engine.
 * Preserves off-court news, features, coach quotes, debut announcements, and Hoops Rumors team notes.
 */
export function isGameRecapNewsItem(
  item: Pick<
    NbaNewsItem,
    | "category"
    | "sourceKind"
    | "sourceUrl"
    | "headlineEs"
    | "summaryEs"
    | "rawHeadlineEn"
    | "rawDescriptionEn"
    | "isGameRecap"
  >
): boolean {
  if (item.isGameRecap === true) return true;
  if (item.category !== "breaking_news") return false;
  if (item.sourceKind !== "espn_news" && item.sourceKind !== "cbs_sports") {
    return false;
  }

  const url = String(item.sourceUrl || "").toLowerCase();
  if (
    url.includes("/nba/recap") ||
    url.includes("/resumen-nba-") ||
    url.includes("/nba/game?") ||
    url.includes("/nba/boxscore")
  ) {
    return true;
  }

  const rawHeadText = `${item.headlineEs || ""} ${item.rawHeadlineEn || ""}`;
  const rawSummaryText = `${item.summaryEs || ""} ${item.rawDescriptionEn || ""}`;
  const headNorm = normalizeTextKey(rawHeadText);
  const fullNorm = normalizeTextKey(`${rawHeadText} ${rawSummaryText}`);

  const scoreRegex = /\b(?:7\d|8\d|9\d|1[0-7]\d)\s*(?:[-–]|a)\s*(?:7\d|8\d|9\d|1[0-7]\d)\b/i;
  // NBA final score pattern in headline (always recap) or in summary for video clips
  if (scoreRegex.test(rawHeadText)) {
    return true;
  }
  if (url.includes("/video/clip/") && scoreRegex.test(rawSummaryText)) {
    return true;
  }

  // Explicit Spanish game recap / match result headline patterns
  if (
    /\b(vence a|vencio a|vencen a|gano a|derrota a|derroto a|supera a|supero a|se impone|se imponen|remonta y vence|remontan y|triunfo de|victoria de|dio la sorpresa ante|sorpresa de .+ ante|se lucio ante|se hizo fuerte en la visita|se llevan un partidazo|frena la mala racha de|guia a .+ ante|guia a .+ frente a|lidera la epica remontada|lidera la remontada|ganaron|tropezaron y)\b/.test(
      headNorm
    )
  ) {
    return true;
  }

  // Explicit English game recap headline patterns
  if (
    /\b(leads .+ past|leads .+ with \d+ points in winning|in winning debut|scores \d+ points .+ as .+ (beat|down|top|topple|defeat|rally|edge|rout)|rally to (beat|topple|down|defeat)|rally in the 4th quarter|topple|in victory over|in win over)\b/.test(
      headNorm
    )
  ) {
    return true;
  }

  // ESPN Deportes match clip summaries that recap a single game outcome
  if (
    url.includes("/video/clip/") &&
    /\b(gano|vencio|supero|remonto|triunfo|victoria|partidazo|puntos y \d+ rebotes|puntos y \d+ asistencias)\b/.test(
      fullNorm
    )
  ) {
    return true;
  }

  return false;
}

const SPANISH_SIGNAL_REGEX =
  /\b(el|la|los|las|un|una|unos|unas|del|al|para|tras|ante|sobre|entre|hasta|desde|seg[uú]n|hacia|pero|aunque|mientras|porque|donde|cuando|como|qu[eé]|qui[eé]n|c[oó]mo|cu[aá]ndo|est[aá]|est[aá]n|ser[aá]|ser[aá]n|fue|fueron|son|han|hay|tiene|tienen|puede|pueden|podr[ií]a|vence|venci[oó]|vencen|gana|gan[oó]|derrota|supera|remonta|firma|ficha|fichaje|traspaso|traspasa|traspasan|renueva|renovaci[oó]n|corta|lesi[oó]n|lesionado|baja|alta|parte|m[eé]dico|partido|partidos|temporada|jornada|equipo|equipos|jugador|jugadores|entrenador|estrella|r[eé]cord|racha|victoria|triunfo|derrotas|puntos|rebotes|asistencias|tapones|triples|rodilla|tobillo|gemelo|hombro|mu[nñ]eca|isquiotibiales|molestias|esguince|cirug[ií]a|multa|multado|sanci[oó]n|sancionado|rumores|actualidad|previa|an[aá]lisis|despachos|mercado|plantilla|banquillo|pr[oó]rroga|hist[oó]rico|hist[oó]rica|pr[oó]ximo|pr[oó]xima|nuevo|nueva|nuevos|nuevas|primero|primera|[uú]ltimo|[uú]ltima|mejor|mejores|m[aá]s|sin|con|por|su|sus|se|le|les|lo)\b/gi;

const ENGLISH_SIGNAL_REGEX =
  /\b(the|with|from|after|before|into|about|against|without|through|under|between|around|during|while|because|where|when|what|what['’]s|why|how|who|whose|which|this|that|these|those|their|his|her|him|them|our|your|will|won['’]t|could|would|should|can['’]t|doesn['’]t|didn['’]t|isn['’]t|aren['’]t|has|have|had|been|being|were|was|are|is|says|said|report|reports|reportedly|sources|source|per|according|signs|signed|signing|waives|waived|traded|trades|trading|acquires|acquired|agrees|agreed|extends|extended|hired|fired|dismissed|suspended|fined|ruled|expected|likely|unlikely|set|due|miss|missing|missed|out\s+for|out\s+at\s+least|out\s+indefinitely|returns|returning|returned|beats|beat|downs|tops|topples|edges|routs|rallies|rally|scores|scored|drops|leads|led|guiding|past|over|game|games|season|team|teams|player|players|coach|coaching|head\s+coach|front\s+office|free\s+agent|free\s+agency|contract|extension|injury|injuries|injured|sprain|strain|soreness|surgery|torn|sidelined|concussion|questionable|doubtful|available|unavailable|notes:|rumors:|grades?|winners?|losers?|takeaways?|rankings?|power\s+rankings|mailbag|live\s+chat|subscriber|subscribers|first|second|third|fourth|quarter|halftime|overtime|win|wins|winning|loss|losses|losing|streak|skid|victory|defeat|points|rebounds|assists|blocks|steals|three-pointers|knee|ankle|calf|hamstring|shoulder|wrist|back|hip|foot|groin|guard|forward|center|rookie|veteran|star|stars|more|next|update|updates|latest|breaking|watch|look|here['’]s|still|already|again|now|today|tonight|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi;

const NBA_ALLOWED_LOANWORDS_AND_NAMES =
  /\b(new york|new orleans|golden state|los angeles|oklahoma city|san antonio|portland trail blazers|trail blazers|timberwolves|all-star game|all-star weekend|all-star|rising stars|play-in|playoffs|nba cup|trade deadline|g league|two-way|buyout|draft|fantasy|career high|season high|buzzer beater|game winner|double-double|triple-double|power ranking|top \d+|rookies|sophomores|coach|day-to-day|dtd|out|questionable|doubtful|probable|mvp|dpoy|roy|sixth man|hall of fame|nba|wnba|ncaa|espn|cbs sports|hoops rumors)\b/gi;

/**
 * Detects whether a headline or deck is still written in English rather than Spanish,
 * while ignoring legitimate NBA proper names and standard Spanish-NBA loanwords.
 */
export function looksLikeEnglishHeadlineOrText(text: string): boolean {
  const raw = stripHtmlTags(String(text || "")).trim();
  if (!raw || raw.length < 8) return false;

  // Strip known Spanish category prefix if an older deterministic fallback prepended one
  const withoutPrefix = raw
    .replace(
      /^(?:Actualidad NBA|Mercado NBA|Rumor NBA|Parte m[eé]dico|R[eé]cord NBA|Previa NBA|Liga NBA):\s*/i,
      ""
    )
    .trim();
  if (!withoutPrefix) return false;

  // Quick structural checks for unmistakable English NBA wire formats
  if (/^(?:Sources|Report|NBA Rumors|Injury Notes|[A-Z][a-z]+ Notes|And-Ones|Quick Hits|Hoops Rumors):/i.test(withoutPrefix)) {
    return true;
  }

  // Mask NBA team/award loanwords before counting language signals
  const cleaned = withoutPrefix.replace(NBA_ALLOWED_LOANWORDS_AND_NAMES, " ");
  const hasSpanishAccentsOrPunct = /[áéíóúüñ¡¿]/i.test(withoutPrefix);

  const esMatches = cleaned.match(SPANISH_SIGNAL_REGEX) || [];
  const enMatches = cleaned.match(ENGLISH_SIGNAL_REGEX) || [];

  const esCount = esMatches.length;
  const enCount = enMatches.length;

  if (enCount >= 3 && enCount > esCount) return true;
  if (enCount >= 2 && esCount === 0 && !hasSpanishAccentsOrPunct) return true;
  if (enCount >= 1 && esCount === 0 && !hasSpanishAccentsOrPunct && /\b(to|for|with|from|after|vs\.?|will|out|signs|waives|trades|notes|rumors)\b/i.test(cleaned)) {
    return true;
  }
  return false;
}

export function isItemUntranslatedEnglish(item: NbaNewsItem): boolean {
  if (item.translationSource === "deterministic_es") return true;
  if (looksLikeEnglishHeadlineOrText(item.headlineEs)) return true;
  if (item.summaryEs && looksLikeEnglishHeadlineOrText(item.summaryEs)) return true;
  return false;
}

/**
 * Deterministic Spanish translator/synthesizer fallback for English NBA news headlines & decks.
 * Guarantees 100% Spanish copy (never leaking raw English headlines) even if Gemini is temporarily unavailable.
 */
export function synthesizeDeterministicSpanishFromEnglish(
  headlineEn: string,
  descriptionEn: string,
  category: NbaNewsCategory,
  sourceName: string,
  entities: NbaNewsEntityRef[]
): { headlineEs: string; summaryEs: string } {
  const cleanHead = stripHtmlTags(headlineEn).replace(/\s+/g, " ").trim();
  const cleanDesc = stripHtmlTags(descriptionEn).replace(/\s+/g, " ").trim();
  const normHead = normalizeTextKey(`${cleanHead} ${cleanDesc}`);

  const playerNames = entities.filter((e) => e.type === "player").map((e) => e.name);
  const teamNames = entities.filter((e) => e.type === "team").map((e) => e.name);

  const primaryPlayer = playerNames[0] || "";
  const primaryTeam = teamNames[0] || "";
  const secondaryTeam = teamNames[1] || "";

  const subjectLabel =
    primaryPlayer && primaryTeam
      ? `${primaryPlayer} y ${primaryTeam}`
      : primaryPlayer || (secondaryTeam ? `${primaryTeam} y ${secondaryTeam}` : primaryTeam) || "la actualidad de la NBA";

  const isAllTimeTripleDouble =
    /\btriple doubles?\b/.test(normHead) &&
    /\b(all time|history|historic|most|leaders?|list|ranking|passes|passed|ties|tied)\b/.test(normHead);
  const isPowerRanking = /\bpower rankings?\b/.test(normHead);
  const isAllTimeList =
    /\b(all time|nba history|most .* in nba history|leaderboard|top \d+|rankings?)\b/.test(normHead);
  const isTradeGrades = /\btrade grades?\b/.test(normHead);
  const isMvpRace = /\bmvp\b/.test(normHead) && /\b(race|ladder|award|candidate|odds|favorite)\b/.test(normHead);
  const isAllStar = /\ball star\b/.test(normHead);

  let headlineEs = "";
  if (isAllTimeTripleDouble) {
    headlineEs = primaryPlayer
      ? `Triples-dobles en la historia de la NBA: ${primaryPlayer} y la clasificación histórica`
      : `Clasificación histórica de triples-dobles en la NBA`;
  } else if (isTradeGrades) {
    headlineEs =
      primaryTeam && secondaryTeam
        ? `Notas del traspaso entre ${primaryTeam} y ${secondaryTeam}${primaryPlayer ? ` por ${primaryPlayer}` : ""}`
        : primaryPlayer
        ? `Valoración y notas del traspaso de ${primaryPlayer}`
        : `Notas y análisis de los traspasos en la NBA`;
  } else if (isPowerRanking) {
    headlineEs = primaryTeam
      ? `Power Rankings NBA: dónde se sitúa ${primaryTeam} en la clasificación`
      : `Power Rankings NBA: así queda la clasificación de equipos`;
  } else if (isMvpRace) {
    headlineEs = primaryPlayer
      ? `Carrera por el MVP NBA: el momento de ${primaryPlayer} y sus rivales`
      : `Carrera por el MVP de la NBA: últimos movimientos en la clasificación`;
  } else if (isAllStar && /\b(roster|voting|votes|starters|reserves|picks|selections|ballot)\b/.test(normHead)) {
    headlineEs = primaryPlayer
      ? `All-Star NBA: votaciones y selección con protagonismo de ${primaryPlayer}`
      : `All-Star NBA: votaciones, titulares y convocatorias`;
  } else if (isAllTimeList && primaryPlayer) {
    headlineEs = `Récords históricos NBA: ${primaryPlayer} escala en la clasificación`;
  } else {
    switch (category) {
      case "injury": {
        const isOut = /\b(out|ruled out|miss|surgery|torn|sidelined|indefinitely)\b/.test(normHead);
        const isReturn = /\b(return|cleared|available|nearing|back)\b/.test(normHead);
        if (primaryPlayer && primaryTeam) {
          headlineEs = isReturn
            ? `Parte médico en ${primaryTeam}: evolución positiva de ${primaryPlayer}`
            : isOut
            ? `Parte médico en ${primaryTeam}: situación de baja de ${primaryPlayer}`
            : `Parte médico en ${primaryTeam}: novedad física sobre ${primaryPlayer}`;
        } else if (primaryPlayer) {
          headlineEs = isReturn
            ? `Parte médico NBA: evolución y regreso de ${primaryPlayer}`
            : `Parte médico NBA: actualización sobre la lesión de ${primaryPlayer}`;
        } else if (primaryTeam) {
          headlineEs = `Parte médico en ${primaryTeam}: novedades en la enfermería`;
        } else {
          headlineEs = `Parte médico NBA: últimas novedades físicas en la liga`;
        }
        break;
      }
      case "trade_market": {
        const isTrade = /\b(trade|traded|blockbuster|deal|swap)\b/.test(normHead);
        const isSign = /\b(sign|signed|signing|contract|extension|extend|two way|g league)\b/.test(normHead);
        const isWaive = /\b(waive|waived|buyout|release)\b/.test(normHead);
        if (isTrade && primaryTeam && secondaryTeam) {
          headlineEs = primaryPlayer
            ? `Mercado NBA: traspaso entre ${primaryTeam} y ${secondaryTeam} con ${primaryPlayer}`
            : `Mercado NBA: operación de traspaso entre ${primaryTeam} y ${secondaryTeam}`;
        } else if (isWaive && primaryPlayer) {
          headlineEs = primaryTeam
            ? `Mercado NBA: ${primaryTeam} decide sobre el futuro de ${primaryPlayer}`
            : `Mercado NBA: movimiento de corte y mercado en torno a ${primaryPlayer}`;
        } else if (isSign && primaryPlayer) {
          headlineEs = primaryTeam
            ? `Mercado NBA: movimiento contractual de ${primaryTeam} con ${primaryPlayer}`
            : `Mercado NBA: novedad contractual en torno a ${primaryPlayer}`;
        } else {
          headlineEs = `Mercado NBA: últimos movimientos en torno a ${subjectLabel}`;
        }
        break;
      }
      case "rumor": {
        if (primaryPlayer && primaryTeam) {
          headlineEs = `Rumores NBA: escenario de mercado en ${primaryTeam} con ${primaryPlayer}`;
        } else if (primaryTeam && secondaryTeam) {
          headlineEs = `Rumores NBA: movimientos de despachos entre ${primaryTeam} y ${secondaryTeam}`;
        } else if (primaryTeam) {
          headlineEs = `Rumores NBA: movimiento de despachos y planes de ${primaryTeam}`;
        } else if (primaryPlayer) {
          headlineEs = `Rumores NBA: seguimiento de mercado en torno a ${primaryPlayer}`;
        } else {
          headlineEs = `Rumores NBA: últimos movimientos y sondeos de despachos en la liga`;
        }
        break;
      }
      case "coaching_league": {
        const isFine = /\b(fined|fine|suspended|suspension)\b/.test(normHead);
        const isCoach = /\b(coach|coaching|fired|hired|front office|president|general manager)\b/.test(normHead);
        if (isFine && primaryPlayer) {
          headlineEs = `Liga NBA: sanción disciplinaria con protagonismo de ${primaryPlayer}`;
        } else if (isCoach && primaryTeam) {
          headlineEs = `Banquillos y despachos en ${primaryTeam}: novedad institucional`;
        } else if (primaryTeam) {
          headlineEs = `Liga NBA: novedad institucional vinculada a ${primaryTeam}`;
        } else {
          headlineEs = `Liga NBA: actualidad institucional, normativa y banquillos`;
        }
        break;
      }
      case "milestone": {
        headlineEs = primaryPlayer
          ? `Récord NBA: marca destacada firmada por ${primaryPlayer}`
          : `Récord NBA: hito destacado en la jornada de la liga`;
        break;
      }
      case "preview": {
        headlineEs =
          primaryTeam && secondaryTeam
            ? `Previa NBA: claves del duelo entre ${primaryTeam} y ${secondaryTeam}`
            : `Previa NBA: análisis previo en torno a ${subjectLabel}`;
        break;
      }
      case "breaking_news":
      default: {
        if (primaryPlayer && primaryTeam) {
          headlineEs = `Actualidad de ${primaryTeam}: novedades en torno a ${primaryPlayer}`;
        } else if (primaryTeam && secondaryTeam) {
          headlineEs = `Actualidad NBA: foco en ${primaryTeam} y ${secondaryTeam}`;
        } else if (primaryTeam) {
          headlineEs = `Actualidad en ${primaryTeam}: última hora de la franquicia`;
        } else if (primaryPlayer) {
          headlineEs = `Actualidad NBA: última hora sobre ${primaryPlayer}`;
        } else {
          headlineEs = `Actualidad NBA: resumen de última hora publicado por ${sourceName}`;
        }
        break;
      }
    }
  }

  const categoryIntro: Record<NbaNewsCategory, string> = {
    breaking_news: `Actualidad NBA publicada por ${sourceName} en torno a ${subjectLabel}.`,
    trade_market: `Información de mercado publicada por ${sourceName} con foco en ${subjectLabel}.`,
    rumor: `Seguimiento de despachos y rumores recogido por ${sourceName} sobre ${subjectLabel}.`,
    injury: `Actualización médica publicada por ${sourceName} sobre ${subjectLabel}.`,
    milestone: `Marca destacada recogida por ${sourceName} con protagonismo de ${subjectLabel}.`,
    preview: `Análisis previo publicado por ${sourceName} en torno a ${subjectLabel}.`,
    coaching_league: `Novedad institucional y de banquillos publicada por ${sourceName} vinculada a ${subjectLabel}.`,
  };

  const summaryEs = cleanDesc
    ? `${categoryIntro[category]} Abre el informe para consultar el resumen editorial completo en español.`
    : `${categoryIntro[category]} Abre el panel para leer el análisis completo en español.`;

  return {
    headlineEs,
    summaryEs,
  };
}

export function isPromotionalBettingSpam(headline: string, description = ""): boolean {
  const text = normalizeTextKey(`${headline} ${description}`);
  if (!text) return false;
  return (
    /\b(betting promos?|promo code|bonus bets?|sportsbooks?|draftkings|fanduel|betmgm|caesars sportsbook|bet365|get almost \$\d|claim \$\d|best bets odds|nfl week \d|tnf|college football|mlb|nhl)\b/.test(
      text
    ) && !/\b(trade|traded|signs?|signed|waived|injury|out|doubtful|questionable|coach|fired|hired|suspension|record|triple double)\b/.test(text)
  );
}

export function scoreNewsImpact(
  category: NbaNewsCategory,
  sourceKind: NbaNewsSourceKind,
  publishedAtIso: string,
  entities: NbaNewsEntityRef[],
  catalog: NewsCatalogContext,
  headline: string,
  extraBoost = 0
): { impactScore: number; impactTier: NbaNewsImpactTier } {
  const nowMs = Date.now();
  const pubMs = Date.parse(publishedAtIso) || nowMs;
  const ageHours = Math.max(0, (nowMs - pubMs) / (1000 * 60 * 60));

  let score = 46 + extraBoost;

  // Category salience
  switch (category) {
    case "trade_market":
      score += 18;
      break;
    case "breaking_news":
      score += 14;
      break;
    case "injury":
      score += 13;
      break;
    case "milestone":
      score += 12;
      break;
    case "coaching_league":
      score += 11;
      break;
    case "preview":
      score += 9;
      break;
    case "rumor":
      score += 8;
      break;
  }

  // Source credibility boost
  if (sourceKind === "espn_news") score += 7;
  else if (sourceKind === "radarnba_transactions" || sourceKind === "radarnba_milestones") score += 6;
  else if (sourceKind === "cbs_sports") score += 4;
  else if (sourceKind === "hoops_rumors") score += 3;

  // Star player salience boost
  for (const ent of entities) {
    if (ent.type === "player") {
      const p = catalog.playerById.get(ent.id);
      if (p) {
        const pts = computePlayerHeadlineAverages(p).ptsAvg;
        if (pts >= 24) score += 14;
        else if (pts >= 18) score += 9;
        else if (pts >= 13) score += 5;
        break;
      }
    }
  }

  // Breaking keywords boost
  const hNorm = normalizeTextKey(headline);
  if (/\b(blockbuster|traspaso|trade|buzzer beater|bocina|despedido|fired|suspendido|torn|acl|achilles|temporada|mvp|all star|record)\b/.test(hNorm)) {
    score += 10;
  }

  // Recency curve
  if (ageHours <= 6) score += 10;
  else if (ageHours <= 24) score += 6;
  else if (ageHours <= 48) score += 2;
  else if (ageHours > 120) score -= 12;
  else if (ageHours > 72) score -= 6;

  const clamped = Math.max(10, Math.min(100, Math.round(score)));
  const impactTier: NbaNewsImpactTier =
    clamped >= 80 && ageHours <= 48
      ? "breaking"
      : clamped >= 62
      ? "featured"
      : "standard";

  return { impactScore: clamped, impactTier };
}

export function buildDedupeKey(
  category: NbaNewsCategory,
  dateIso: string,
  teamAbbrs: string[],
  entities: NbaNewsEntityRef[],
  headline: string
): string {
  const players = entities
    .filter((e) => e.type === "player")
    .map((e) => normalizeTextKey(e.name))
    .sort()
    .slice(0, 2);
  const teams = [...teamAbbrs].sort().slice(0, 2);

  if (players.length > 0 && (category === "injury" || category === "trade_market" || category === "milestone")) {
    return `${category}|${dateIso}|p:${players.join("+")}`;
  }
  if (teams.length >= 2 && (category === "trade_market" || category === "preview")) {
    return `${category}|${dateIso}|t:${teams.join("+")}`;
  }

  const headTokens = normalizeTextKey(headline)
    .split(" ")
    .filter((w) => w.length >= 4 && !["nba", "para", "tras", "sobre", "with", "from", "that", "this", "into", "after"].includes(w))
    .slice(0, 6)
    .sort()
    .join("_");
  return `${category}|${dateIso}|h:${headTokens || stableHash(headline)}`;
}

export function parseEspnNewsArticles(
  articles: RawEspnNewsArticle[],
  catalog: NewsCatalogContext,
  nowIso: string,
  language: "en" | "es" = "en"
): NbaNewsItem[] {
  const out: NbaNewsItem[] = [];
  const isSpanishNative = language === "es";
  const sourceName = isSpanishNative ? "ESPN Deportes NBA" : "ESPN NBA";

  for (const art of articles) {
    const rawHeadline = stripHtmlTags(art.headline || "");
    if (!rawHeadline) continue;
    const rawDesc = stripHtmlTags(art.description || "");
    if (isPromotionalBettingSpam(rawHeadline, rawDesc)) continue;

    // Skip repetitive AP automated preview/highlight stubs from EN feed (RadarNBA generates richer Spanish previews)
    const artType = String(art.type || "").toLowerCase();
    if (!isSpanishNative && (artType === "preview" || artType === "media")) {
      continue;
    }

    const publishedAt = toIsoTimestampSafe(art.published || art.lastModified, nowIso);
    const dateIso = toDateIsoFromTimestamp(publishedAt);

    const extraTeams: string[] = [];
    const extraPlayers: string[] = [];
    const catLabels: string[] = [];
    for (const c of art.categories || []) {
      if (c.description) catLabels.push(c.description);
      if (c.type === "team" && c.team?.description) extraTeams.push(c.team.description);
      if (c.type === "team" && c.team?.abbreviation) extraTeams.push(c.team.abbreviation);
      if (c.type === "athlete" && c.athlete?.description) extraPlayers.push(c.athlete.description);
    }

    const category = classifyExternalNewsCategory(rawHeadline, rawDesc, "espn_news", catLabels);
    const { teamAbbrs, entities } = extractEntitiesFromText(
      `${rawHeadline} ${rawDesc}`,
      catalog,
      extraTeams,
      extraPlayers
    );

    const bestImg = (art.images || []).find((img) => isSafeHttpUrl(img.url));
    const sourceUrl = isSafeHttpUrl(art.links?.web?.href) ? art.links!.web!.href : undefined;

    // Guard against ESPN Deportes occasionally serving untranslated English AP/wire items
    const actuallySpanishNative =
      isSpanishNative &&
      !looksLikeEnglishHeadlineOrText(rawHeadline) &&
      (!rawDesc || !looksLikeEnglishHeadlineOrText(rawDesc));

    let headlineEs = rawHeadline;
    let summaryEs = rawDesc || rawHeadline;
    if (!actuallySpanishNative) {
      const synth = synthesizeDeterministicSpanishFromEnglish(
        rawHeadline,
        rawDesc,
        category,
        sourceName,
        entities
      );
      headlineEs = synth.headlineEs;
      summaryEs = synth.summaryEs;
    }

    const { impactScore, impactTier } = scoreNewsImpact(
      category,
      "espn_news",
      publishedAt,
      entities,
      catalog,
      rawHeadline,
      actuallySpanishNative ? 4 : 0
    );

    const idSeed = String(art.id || art.dataSourceIdentifier || sourceUrl || rawHeadline);
    const candidateItem: NbaNewsItem = {
      id: `${isSpanishNative ? "espn_es" : "espn"}_${stableHash(idSeed)}`,
      dedupeKey: buildDedupeKey(category, dateIso, teamAbbrs, entities, rawHeadline),
      publishedAt,
      dateIso,
      category,
      impactTier,
      impactScore,
      headlineEs,
      summaryEs,
      rawHeadlineEn: actuallySpanishNative ? undefined : rawHeadline,
      rawDescriptionEn: actuallySpanishNative ? undefined : rawDesc || undefined,
      translationSource: actuallySpanishNative ? "native_es" : "deterministic_es",
      sourceKind: "espn_news",
      sourceName,
      sourceUrl,
      imageUrl: bestImg?.url,
      imageAlt: stripHtmlTags(bestImg?.alt || bestImg?.caption || headlineEs) || headlineEs,
      teamAbbrs,
      entities,
    };
    if (artType === "recap" || isGameRecapNewsItem(candidateItem)) {
      candidateItem.isGameRecap = true;
    }
    out.push(candidateItem);
  }
  return out;
}

export function parseExternalRssNews(
  xml: string,
  sourceKind: "hoops_rumors" | "cbs_sports",
  sourceName: string,
  catalog: NewsCatalogContext,
  nowIso: string,
  maxItems = 25
): NbaNewsItem[] {
  const rawItems = parseRssFeedXml(xml).slice(0, maxItems);
  const out: NbaNewsItem[] = [];

  for (const item of rawItems) {
    const headlineEn = item.title;
    const descEn = item.description;
    if (!headlineEn) continue;
    if (isPromotionalBettingSpam(headlineEn, descEn)) continue;
    const publishedAt = toIsoTimestampSafe(item.pubDate, nowIso);
    const dateIso = toDateIsoFromTimestamp(publishedAt);

    const category = classifyExternalNewsCategory(
      headlineEn,
      descEn,
      sourceKind,
      item.categories
    );
    const { teamAbbrs, entities } = extractEntitiesFromText(
      `${headlineEn} ${descEn} ${item.categories.join(" ")}`,
      catalog,
      item.categories
    );

    const { headlineEs, summaryEs } = synthesizeDeterministicSpanishFromEnglish(
      headlineEn,
      descEn,
      category,
      sourceName,
      entities
    );
    const { impactScore, impactTier } = scoreNewsImpact(
      category,
      sourceKind,
      publishedAt,
      entities,
      catalog,
      headlineEn
    );

    const idSeed = item.guid || item.link || headlineEn;
    out.push({
      id: `${sourceKind === "hoops_rumors" ? "hr" : "cbs"}_${stableHash(idSeed)}`,
      dedupeKey: buildDedupeKey(category, dateIso, teamAbbrs, entities, headlineEn),
      publishedAt,
      dateIso,
      category,
      impactTier,
      impactScore,
      headlineEs,
      summaryEs,
      rawHeadlineEn: headlineEn,
      rawDescriptionEn: descEn || undefined,
      translationSource: "deterministic_es",
      sourceKind,
      sourceName,
      sourceUrl: item.link,
      imageUrl: item.imageUrl,
      imageAlt: headlineEs,
      teamAbbrs,
      entities,
    });
  }

  return out;
}

function formatUsdToMillionsShort(valUsd: number | null | undefined): string {
  if (valUsd === null || valUsd === undefined || !Number.isFinite(valUsd)) return "Salario no publicado";
  const m = valUsd / 1_000_000;
  if (Math.abs(m) < 0.05) return "$0.0M";
  return `$${m.toFixed(1)}M`;
}

export function buildNewsFromTransactions(
  payload: LeagueTransactionsPayload | null | undefined,
  catalog: NewsCatalogContext,
  windowDays = 21
): NbaNewsItem[] {
  if (!payload?.transactions?.length) return [];
  const cutoffMs = Date.now() - windowDays * 24 * 60 * 60 * 1000;
  const out: NbaNewsItem[] = [];

  // Prioritize trades, extensions, and high-importance signings/waivers
  const candidates = payload.transactions
    .filter((tx: NbaTransactionItem) => {
      const ts = Date.parse(`${tx.date}T18:00:00Z`);
      if (!Number.isFinite(ts) || ts < cutoffMs) return false;
      if (tx.category === "trade" || tx.category === "extension") return true;
      if (tx.importanceScore >= 45) return true;
      return false;
    })
    .slice(0, 32);

  for (const tx of candidates) {
    const publishedAt = `${tx.date}T19:00:00.000Z`;
    const entities: NbaNewsEntityRef[] = [];
    const seen = new Set<string>();

    for (const p of tx.players || []) {
      const key = `player:${p.playerId || p.name}`;
      if (!seen.has(key)) {
        seen.add(key);
        entities.push({
          type: "player",
          id: p.playerId || p.name,
          name: p.name,
          teamAbbr: p.currentTeamAbbr || tx.primaryTeamAbbr,
        });
      }
    }
    for (const abbr of tx.teamsInvolved || []) {
      const t = catalog.teamByAbbr.get(abbr);
      const key = `team:${abbr}`;
      if (!seen.has(key)) {
        seen.add(key);
        entities.push({
          type: "team",
          id: t?.id || abbr,
          name: t?.name || TEAM_FULL_NAME_BY_ABBR[abbr] || abbr,
          teamAbbr: abbr,
        });
      }
    }

    const teamImpactLines = (tx.tradeBreakdown?.sides || []).map((tb) => {
      const t = catalog.teamByAbbr.get(tb.teamAbbr);
      const capSpaceM =
        tb.postCapSpace !== null && tb.postCapSpace !== undefined
          ? Number((tb.postCapSpace / 1_000_000).toFixed(1))
          : null;
      const capStatusLabel =
        tb.postCapStatusSummaryEs ||
        (capSpaceM !== null
          ? capSpaceM > 0
            ? `Margen Cap: +$${capSpaceM.toFixed(1)}M`
            : `Sobre Cap: $${Math.abs(capSpaceM).toFixed(1)}M`
          : "Cap actualizado");

      return {
        teamAbbr: tb.teamAbbr,
        teamName: t?.name || tb.teamName || TEAM_FULL_NAME_BY_ABBR[tb.teamAbbr] || tb.teamAbbr,
        deltaSalaryMillions: Number(((tb.netSalaryDelta || 0) / 1_000_000).toFixed(1)),
        capSpaceMillions: capSpaceM,
        capStatusLabel,
        incomingLabels: (tb.received || []).map((a) => a.label).slice(0, 4),
        outgoingLabels: (tb.sent || []).map((a) => a.label).slice(0, 4),
      };
    });

    if (teamImpactLines.length === 0 && tx.teamCapSnapshots?.length) {
      for (const tc of tx.teamCapSnapshots) {
        const t = catalog.teamByAbbr.get(tc.teamAbbr);
        const capSpaceM = Number(((tc.capSpace || 0) / 1_000_000).toFixed(1));
        teamImpactLines.push({
          teamAbbr: tc.teamAbbr,
          teamName: t?.name || tc.teamName || TEAM_FULL_NAME_BY_ABBR[tc.teamAbbr] || tc.teamAbbr,
          deltaSalaryMillions: Number((((tc.payrollDeltaEstimated || 0) / 1_000_000)).toFixed(1)),
          capSpaceMillions: capSpaceM,
          capStatusLabel: tc.capStatusSummaryEs || "Margen salarial",
          incomingLabels: [],
          outgoingLabels: [],
        });
      }
    }

    const playerSalaries = (tx.players || []).slice(0, 6).map((p) => {
      const salM =
        p.salary2026_27 !== null && p.salary2026_27 !== undefined
          ? Number((p.salary2026_27 / 1_000_000).toFixed(2))
          : null;
      return {
        playerName: p.name,
        playerId: p.playerId || undefined,
        teamAbbr: p.currentTeamAbbr || tx.primaryTeamAbbr || tx.teamsInvolved[0] || "NBA",
        salaryMillions: salM,
        salaryLabel:
          p.salary2026_27 !== null && p.salary2026_27 !== undefined
            ? `${formatUsdToMillionsShort(p.salary2026_27)}${p.salarySource === "cba_estimate" ? " (est.)" : ""}`
            : "Sin dato salarial",
      };
    });

    const contextCard: NbaNewsContextCard = {
      kind: "transaction",
      transactionId: tx.id,
      category: tx.category,
      teamImpactLines,
      playerSalaries,
      canSimulateTrade: tx.category === "trade" && (tx.teamsInvolved?.length || 0) >= 2,
      tradeTeams: tx.teamsInvolved?.slice(0, 4),
    };

    const extraBoost =
      tx.category === "trade"
        ? tx.importanceScore >= 70
          ? 16
          : 10
        : tx.category === "extension"
        ? 10
        : tx.importanceScore >= 65
        ? 8
        : 0;

    const { impactScore, impactTier } = scoreNewsImpact(
      "trade_market",
      "radarnba_transactions",
      publishedAt,
      entities,
      catalog,
      tx.headlineEs,
      extraBoost
    );

    const bulletsEs: string[] = [];
    if (tx.contractTerms?.contractSubtypeEs) {
      const termsParts = [tx.contractTerms.contractSubtypeEs];
      if (tx.contractTerms.years) termsParts.push(`${tx.contractTerms.years} años`);
      if (tx.contractTerms.totalValueUsd) {
        termsParts.push(`${formatUsdToMillionsShort(tx.contractTerms.totalValueUsd)} totales`);
      }
      bulletsEs.push(`Detalle contractual: ${termsParts.join(" · ")}.`);
    }
    for (const line of teamImpactLines.slice(0, 2)) {
      if (line.incomingLabels.length > 0) {
        bulletsEs.push(`${line.teamAbbr} recibe: ${line.incomingLabels.join(", ")} (${line.capStatusLabel}).`);
      }
    }

    out.push({
      id: `tx_${stableHash(tx.id)}`,
      dedupeKey: buildDedupeKey("trade_market", tx.date, tx.teamsInvolved || [], entities, tx.headlineEs),
      publishedAt,
      dateIso: tx.date,
      category: "trade_market",
      impactTier,
      impactScore,
      headlineEs: tx.headlineEs,
      summaryEs: tx.summaryEs,
      bulletsEs: bulletsEs.length > 0 ? bulletsEs : undefined,
      translationSource: "native_es",
      sourceKind: "radarnba_transactions",
      sourceName: "RadarNBA Mercado",
      teamAbbrs: tx.teamsInvolved || [],
      entities: entities.slice(0, 6),
      contextCard,
    });
  }

  return out;
}

/**
 * Generates deterministic Spanish trade-market alerts for active NBA Trade Exceptions (TPE)
 * nearing expiration (default: <= 30 days remaining and >= $5M value).
 */
export function buildNewsFromExpiringTradeExceptions(
  contractsPayload: LeagueContractsPayload | null | undefined,
  catalog: NewsCatalogContext,
  nowIso: string,
  minAmount: number = TPE_ALERT_MIN_AMOUNT,
  maxDays: number = TPE_ALERT_MAX_DAYS
): NbaNewsItem[] {
  const allTpes = flattenLeagueTradeExceptions(contractsPayload);
  const alerts = getExpiringTradeExceptionAlerts(allTpes, minAmount, maxDays).slice(0, 12);
  if (alerts.length === 0) return [];

  const dateIso = toDateIsoFromTimestamp(nowIso);
  const baseMs = Date.parse(toIsoTimestampSafe(nowIso, nowIso)) || Date.now();
  const out: NbaNewsItem[] = [];

  for (let idx = 0; idx < alerts.length; idx += 1) {
    const tpe = alerts[idx];
    const team = catalog.teamByAbbr.get(tpe.teamAbbr);
    const amountLabel = formatUsdToMillionsShort(tpe.amount);
    const maxAbsorbLabel = formatUsdToMillionsShort(tpe.amount + TPE_CBA_ALLOWANCE);
    const expiryEs = formatTpeDateEs(tpe.expirationDate);
    const createdEs = formatTpeDateEs(tpe.createdDate);
    const isCritical = tpe.daysRemaining <= TPE_CRITICAL_MAX_DAYS;
    const isUsable = tpe.cbaEligibility === "usable";

    const headlineEs =
      tpe.daysRemaining === 0
        ? `Último día: la TPE de ${amountLabel} de ${tpe.teamName} caduca hoy`
        : isCritical
        ? `Cuenta atrás: la TPE de ${amountLabel} de ${tpe.teamName} caduca en ${tpe.daysRemaining} día${tpe.daysRemaining === 1 ? "" : "s"}`
        : `${tpe.teamName} entra en los últimos ${tpe.daysRemaining} días de su TPE de ${amountLabel}`;

    const cbaStatusText = isUsable
      ? "Utilizable en traspasos absorbiendo salarios sin enviar contrato a cambio (activa Hard Cap al 1er Apron)."
      : tpe.cbaEligibility === "blocked_second_apron"
      ? "Actualmente bloqueada por el CBA 2023 al superar el 2º Apron."
      : "Actualmente bloqueada por el CBA 2023 al superar el 1er Apron.";

    const summaryEs = `${tpe.teamName} (${tpe.teamAbbr}) tiene hasta el ${expiryEs} para aprovechar su Trade Exception de ${amountLabel} (máximo absorbible ${maxAbsorbLabel}), originada en el ${tpe.originSummaryEs.toLowerCase()}. ${cbaStatusText}`;

    const entities: NbaNewsEntityRef[] = [
      {
        type: "team",
        id: team?.id || tpe.teamAbbr,
        name: team?.name || tpe.teamName,
        teamAbbr: tpe.teamAbbr,
      },
    ];
    if (tpe.originPlayerName) {
      const playerObj =
        (tpe.originPlayerId ? catalog.playerById.get(tpe.originPlayerId) : undefined) ||
        catalog.playerByNormName.get(normalizeTextKey(tpe.originPlayerName));
      entities.push({
        type: "player",
        id: playerObj?.id || tpe.originPlayerId || tpe.originPlayerName,
        name: playerObj?.name || tpe.originPlayerName,
        teamAbbr: tpe.originFromTeamAbbr || tpe.teamAbbr,
      });
    }

    const teamAbbrs = [tpe.teamAbbr];
    if (tpe.originFromTeamAbbr && tpe.originFromTeamAbbr !== tpe.teamAbbr) {
      teamAbbrs.push(tpe.originFromTeamAbbr);
    }

    const publishedAt = new Date(baseMs - idx * 60 * 1000).toISOString();
    const impactTier: NbaNewsImpactTier =
      isCritical || tpe.amount >= 15_000_000 ? "breaking" : "featured";
    const impactScore = isCritical
      ? Math.min(94, 82 + Math.round(tpe.amount / 3_000_000))
      : Math.min(84, 72 + Math.round(tpe.amount / 4_000_000));

    out.push({
      id: `tpe_exp_${stableHash(`${tpe.teamAbbr}:${tpe.id}:${tpe.expirationDate}`)}`,
      dedupeKey: `trade_market|tpe_exp|${tpe.teamAbbr}|${tpe.expirationDate}|${Math.round(tpe.amount / 100_000)}`,
      publishedAt,
      dateIso,
      category: "trade_market",
      impactTier,
      impactScore,
      headlineEs,
      summaryEs,
      bulletsEs: [
        `Importe oficial: ${amountLabel} (permite absorber contratos de hasta ${maxAbsorbLabel} sin agregar salarios).`,
        `Origen: ${tpe.originSummaryEs} (creada el ${createdEs} · caduca el ${expiryEs}).`,
        `Situación CBA: ${isUsable ? "Utilizable hoy (activa Hard Cap al 1er Apron)" : tpe.cbaEligibilityNoteEs}`,
      ],
      translationSource: "native_es",
      sourceKind: "radarnba_transactions",
      sourceName: "RadarNBA Cap & TPE",
      teamAbbrs,
      entities,
    });
  }

  return out;
}

const DTD_VOLATILE_STATUS_CODES = new Set([
  "day_to_day",
  "questionable",
  "doubtful",
  "probable",
]);

function normalizeInjuryPlayerKey(playerId?: string | null, teamAbbr?: string, name?: string): string {
  if (playerId) return `pid:${String(playerId).trim()}`;
  return `name:${String(teamAbbr || "").toUpperCase()}:${normalizeTextKey(name || "")}`;
}

export function buildInjuryTrackerSnapshot(
  payload: InjuriesRotationPayload | null | undefined,
  nowIso: string,
  prevTracker?: InjuryTrackerMap | null
): InjuryTrackerMap {
  const next: InjuryTrackerMap = {};
  if (!payload?.entries?.length) return next;
  const prev = prevTracker || {};

  for (const inj of payload.entries) {
    const abbr = String(inj.teamAbbr || "").toUpperCase();
    const key = normalizeInjuryPlayerKey(inj.playerId, abbr, inj.name);
    const old = prev[key];
    const statusCode = String(inj.statusCode || "out").toLowerCase();
    const detailEs = String(inj.detailEs || "").trim();
    const returnDate = String(inj.returnDate || "").trim();

    const changed =
      !old ||
      old.statusCode !== statusCode ||
      (DTD_VOLATILE_STATUS_CODES.has(statusCode) &&
        (old.detailEs !== detailEs || old.returnDate !== returnDate));

    next[key] = {
      playerKey: key,
      playerId: inj.playerId || undefined,
      name: inj.name,
      teamAbbr: abbr,
      teamName: inj.teamName || TEAM_FULL_NAME_BY_ABBR[abbr] || abbr,
      statusCode,
      statusLabelEs: inj.statusLabelEs || statusCode,
      absenceTier: inj.absenceTier,
      detailEs: detailEs || undefined,
      returnDate: returnDate || undefined,
      pointsPg: inj.pointsPg || 0,
      minutesPg: inj.minutesPg || 0,
      isStarter: Boolean(inj.isStarter),
      isKeyRotation: Boolean(inj.isKeyRotation),
      firstSeenAt: old?.firstSeenAt || nowIso,
      lastChangedAt: changed ? nowIso : old.lastChangedAt,
    };
  }
  return next;
}

export function buildNewsFromInjuries(
  payload: InjuriesRotationPayload | null | undefined,
  catalog: NewsCatalogContext,
  nowIso: string,
  prevTracker?: InjuryTrackerMap | null
): NbaNewsItem[] {
  if (!payload?.entries?.length) return [];
  const out: NbaNewsItem[] = [];

  const beneficiariesByTeam = new Map<
    string,
    Array<{ playerId?: string; playerName: string; minutesDelta?: number; pointsDelta?: number; usageDelta?: number }>
  >();
  for (const teamBlock of payload.teams || []) {
    const abbr = String(teamBlock.teamAbbr || "").toUpperCase();
    if (!abbr) continue;
    beneficiariesByTeam.set(
      abbr,
      (teamBlock.beneficiaries || []).slice(0, 3).map((b) => ({
        playerId: b.playerId,
        playerName: b.name,
        minutesDelta: b.projectedMinDelta,
        pointsDelta: b.projectedPtsDelta,
        usageDelta: b.projectedUsgDelta,
      }))
    );
  }

  const hasBaseline = Boolean(prevTracker && Object.keys(prevTracker).length > 0);
  const prev = prevTracker || {};
  const currentKeys = new Set<string>();

  type CandidateEvent = {
    eventType: "new_injury" | "dtd_change" | "status_update" | "cleared";
    playerId?: string;
    name: string;
    abbr: string;
    teamName: string;
    statusCode: string;
    statusLabelEs: string;
    previousStatus?: string;
    detailEs?: string;
    returnDate?: string;
    pointsPg: number;
    minutesPg: number;
    isStarter: boolean;
    isKeyRotation: boolean;
    priority: number;
  };

  const events: CandidateEvent[] = [];

  for (const inj of payload.entries) {
    const abbr = String(inj.teamAbbr || "").toUpperCase();
    const key = normalizeInjuryPlayerKey(inj.playerId, abbr, inj.name);
    currentKeys.add(key);

    const statusCode = String(inj.statusCode || "out").toLowerCase();
    const isRelevantPlayer = Boolean(inj.isStarter || inj.isKeyRotation || (inj.pointsPg || 0) >= 11);
    if (!isRelevantPlayer) continue;

    const team = catalog.teamByAbbr.get(abbr);
    const teamName = team?.name || inj.teamName || TEAM_FULL_NAME_BY_ABBR[abbr] || abbr;
    const statusLabelEs =
      inj.statusLabelEs ||
      (statusCode === "doubtful"
        ? "Duda seria (Doubtful)"
        : statusCode === "questionable"
        ? "Duda (Questionable)"
        : statusCode === "day_to_day"
        ? "Día a día (DTD)"
        : statusCode === "probable"
        ? "Probable"
        : statusCode === "suspended"
        ? "Suspendido"
        : "Baja confirmada (Out)");

    if (hasBaseline) {
      const old = prev[key];
      if (!old) {
        // Brand-new entry in the injury report!
        events.push({
          eventType: "new_injury",
          playerId: inj.playerId || undefined,
          name: inj.name,
          abbr,
          teamName,
          statusCode,
          statusLabelEs,
          detailEs: inj.detailEs || undefined,
          returnDate: inj.returnDate || undefined,
          pointsPg: inj.pointsPg || 0,
          minutesPg: inj.minutesPg || 0,
          isStarter: Boolean(inj.isStarter),
          isKeyRotation: Boolean(inj.isKeyRotation),
          priority: 100 + (inj.pointsPg || 0) + (inj.isStarter ? 20 : 0),
        });
      } else {
        const statusChanged = old.statusCode !== statusCode;
        const isDtdRelated =
          DTD_VOLATILE_STATUS_CODES.has(statusCode) ||
          DTD_VOLATILE_STATUS_CODES.has(old.statusCode);
        const detailOrReturnChanged =
          isDtdRelated &&
          ((inj.detailEs || "").trim() !== (old.detailEs || "").trim() ||
            (inj.returnDate || "").trim() !== (old.returnDate || "").trim());

        if (statusChanged || detailOrReturnChanged) {
          events.push({
            eventType: isDtdRelated ? "dtd_change" : "status_update",
            playerId: inj.playerId || undefined,
            name: inj.name,
            abbr,
            teamName,
            statusCode,
            statusLabelEs,
            previousStatus: old.statusLabelEs,
            detailEs: inj.detailEs || undefined,
            returnDate: inj.returnDate || undefined,
            pointsPg: inj.pointsPg || 0,
            minutesPg: inj.minutesPg || 0,
            isStarter: Boolean(inj.isStarter),
            isKeyRotation: Boolean(inj.isKeyRotation),
            priority: 85 + (inj.pointsPg || 0) + (inj.isStarter ? 15 : 0),
          });
        }
      }
    } else {
      // First-time baseline: NEVER surface long-term / IR injuries (e.g. players out for months).
      // Only show active DTD / Questionable / Doubtful / Probable or punctual short-term status.
      const isLongTerm =
        inj.absenceTier === "long_term" ||
        statusCode === "ir" ||
        /larga duraci|temporada|quirurg|cirug/i.test(
          normalizeTextKey(`${inj.statusLabelEs || ""} ${inj.detailEs || ""}`)
        );
      if (isLongTerm) continue;

      const isDtdOrPunctual =
        DTD_VOLATILE_STATUS_CODES.has(statusCode) || inj.absenceTier === "punctual";
      if (!isDtdOrPunctual) continue;

      events.push({
        eventType: DTD_VOLATILE_STATUS_CODES.has(statusCode) ? "dtd_change" : "status_update",
        playerId: inj.playerId || undefined,
        name: inj.name,
        abbr,
        teamName,
        statusCode,
        statusLabelEs,
        detailEs: inj.detailEs || undefined,
        returnDate: inj.returnDate || undefined,
        pointsPg: inj.pointsPg || 0,
        minutesPg: inj.minutesPg || 0,
        isStarter: Boolean(inj.isStarter),
        isKeyRotation: Boolean(inj.isKeyRotation),
        priority:
          (DTD_VOLATILE_STATUS_CODES.has(statusCode) ? 70 : 40) +
          (inj.pointsPg || 0) +
          (inj.isStarter ? 10 : 0),
      });
    }
  }

  // Detect players cleared from injury report when we have a baseline
  if (hasBaseline) {
    for (const [key, old] of Object.entries(prev)) {
      if (currentKeys.has(key)) continue;
      if (!old.isStarter && !old.isKeyRotation && old.pointsPg < 12) continue;
      events.push({
        eventType: "cleared",
        playerId: old.playerId,
        name: old.name,
        abbr: old.teamAbbr,
        teamName: old.teamName,
        statusCode: "active",
        statusLabelEs: "Disponible / Alta médica",
        previousStatus: old.statusLabelEs,
        detailEs: old.detailEs,
        pointsPg: old.pointsPg,
        minutesPg: old.minutesPg,
        isStarter: old.isStarter,
        isKeyRotation: old.isKeyRotation,
        priority: 75 + old.pointsPg + (old.isStarter ? 15 : 0),
      });
    }
  }

  const selectedEvents = events
    .sort((a, b) => b.priority - a.priority)
    .slice(0, hasBaseline ? 12 : 5);

  const baseMs = Date.parse(toIsoTimestampSafe(payload.generatedAt, nowIso)) || Date.now();
  const dateIso = toDateIsoFromTimestamp(nowIso);

  for (let idx = 0; idx < selectedEvents.length; idx += 1) {
    const ev = selectedEvents[idx];
    const team = catalog.teamByAbbr.get(ev.abbr);
    const playerObj = ev.playerId
      ? catalog.playerById.get(ev.playerId)
      : catalog.playerByNormName.get(normalizeTextKey(ev.name));

    // Real detected transitions get current timestamp; baseline DTD items stagger cleanly
    const publishedAt = hasBaseline
      ? new Date(baseMs - idx * 60 * 1000).toISOString()
      : new Date(baseMs - (180 + idx * 45) * 60 * 1000).toISOString();

    const ptsStr = ev.pointsPg > 0 ? `${ev.pointsPg.toFixed(1)} PTS` : null;
    const minStr = ev.minutesPg > 0 ? `${ev.minutesPg.toFixed(1)} MIN` : null;
    const teamBen = ev.eventType === "cleared" ? [] : beneficiariesByTeam.get(ev.abbr) || [];
    const benLine =
      teamBen.length > 0
        ? ` Principales beneficiados en la rotación: ${teamBen.map((b) => b.playerName).join(", ")}.`
        : "";

    let headlineEs = "";
    let summaryEs = "";
    if (ev.eventType === "new_injury") {
      headlineEs = `Nueva baja en ${ev.teamName}: ${ev.name} entra como ${ev.statusLabelEs}${
        ev.detailEs ? ` (${ev.detailEs})` : ""
      }`;
      summaryEs = `${ev.name} (${ev.abbr}${ptsStr ? ` · ${ptsStr}` : ""}${
        minStr ? ` · ${minStr}` : ""
      }) se incorpora hoy al parte médico oficial con estado ${ev.statusLabelEs}.${
        ev.returnDate ? ` Retorno estimado: ${ev.returnDate}.` : ""
      }${benLine}`;
    } else if (ev.eventType === "cleared") {
      headlineEs = `Alta médica en ${ev.teamName}: ${ev.name} sale del parte de lesiones`;
      summaryEs = `${ev.name} (${ev.abbr}${ptsStr ? ` · ${ptsStr}` : ""}) deja atrás su estado previo (${
        ev.previousStatus || "lesionado"
      }) y figura ya sin restricción en el parte oficial de ${ev.teamName}.`;
    } else if (ev.eventType === "dtd_change") {
      headlineEs = ev.previousStatus
        ? `Cambio DTD en ${ev.teamName}: ${ev.name} pasa de ${ev.previousStatus} a ${ev.statusLabelEs}`
        : `Seguimiento DTD en ${ev.teamName}: ${ev.name} figura como ${ev.statusLabelEs}${
            ev.detailEs ? ` (${ev.detailEs})` : ""
          }`;
      summaryEs = ev.previousStatus
        ? `Actualización de disponibilidad para ${ev.name} (${ev.abbr}${ptsStr ? ` · ${ptsStr}` : ""}): su estado cambia de ${ev.previousStatus} a ${ev.statusLabelEs}${
            ev.detailEs ? ` por ${ev.detailEs}` : ""
          }.${ev.returnDate ? ` Retorno estimado: ${ev.returnDate}.` : ""}${benLine}`
        : `${ev.name} (${ev.abbr}${ptsStr ? ` · ${ptsStr}` : ""}) permanece bajo seguimiento día a día (${ev.statusLabelEs})${
            ev.detailEs ? ` por ${ev.detailEs}` : ""
          }.${ev.returnDate ? ` Retorno estimado: ${ev.returnDate}.` : ""}${benLine}`;
    } else {
      headlineEs = ev.previousStatus
        ? `Actualización médica: ${ev.name} (${ev.abbr}) pasa a ${ev.statusLabelEs}`
        : `Baja puntual en ${ev.teamName}: ${ev.name} (${ev.statusLabelEs})${
            ev.detailEs ? ` — ${ev.detailEs}` : ""
          }`;
      summaryEs = `${ev.teamName} actualiza la situación de ${ev.name}${
        ptsStr || minStr ? ` (${[ptsStr, minStr].filter(Boolean).join(" · ")})` : ""
      }: ${ev.statusLabelEs}${ev.detailEs ? ` (${ev.detailEs})` : ""}.${
        ev.returnDate ? ` Retorno estimado: ${ev.returnDate}.` : ""
      }${benLine}`;
    }

    const entities: NbaNewsEntityRef[] = [];
    if (playerObj) {
      entities.push({
        type: "player",
        id: playerObj.id,
        name: playerObj.name,
        teamAbbr: ev.abbr,
      });
    } else if (ev.playerId) {
      entities.push({
        type: "player",
        id: ev.playerId,
        name: ev.name,
        teamAbbr: ev.abbr,
      });
    }
    entities.push({
      type: "team",
      id: team?.id || ev.abbr,
      name: ev.teamName,
      teamAbbr: ev.abbr,
    });

    const impactLevel: "high" | "medium" | "low" =
      ev.isStarter || ev.pointsPg >= 16
        ? "high"
        : ev.isKeyRotation
        ? "medium"
        : "low";

    const contextCard: NbaNewsContextCard = {
      kind: "injury",
      teamAbbr: ev.abbr,
      teamName: ev.teamName,
      playerName: ev.name,
      playerId: playerObj?.id || ev.playerId || undefined,
      status: ev.statusLabelEs,
      previousStatus: ev.previousStatus,
      injuryEventType: ev.eventType,
      returnNote: [ev.detailEs, ev.returnDate ? `Retorno est.: ${ev.returnDate}` : ""]
        .filter(Boolean)
        .join(" · ") || undefined,
      impactLevel,
      minutesAvg: ev.minutesPg,
      pointsAvg: ev.pointsPg,
      beneficiaries: teamBen,
    };

    const extraBoost =
      hasBaseline && ev.eventType === "new_injury"
        ? ev.pointsPg >= 20
          ? 14
          : 8
        : hasBaseline && (ev.eventType === "dtd_change" || ev.eventType === "cleared")
        ? 6
        : -8; // Baseline punctual/DTD never falsely promoted to "breaking"

    const scored = scoreNewsImpact(
      "injury",
      "radarnba_injuries",
      publishedAt,
      entities,
      catalog,
      headlineEs,
      extraBoost
    );

    const impactTier: NbaNewsImpactTier =
      !hasBaseline && scored.impactTier === "breaking" ? "featured" : scored.impactTier;

    out.push({
      id: `inj_${stableHash(`${ev.abbr}_${ev.name}_${ev.eventType}_${ev.statusCode}_${dateIso}`)}`,
      dedupeKey: buildDedupeKey("injury", dateIso, [ev.abbr], entities, headlineEs),
      publishedAt,
      dateIso,
      category: "injury",
      impactTier,
      impactScore: scored.impactScore,
      headlineEs,
      summaryEs,
      translationSource: "native_es",
      sourceKind: "radarnba_injuries",
      sourceName: "Parte de Lesiones RadarNBA",
      teamAbbrs: ev.abbr ? [ev.abbr] : [],
      entities,
      contextCard,
    });
  }

  return out;
}

export function classifyMilestoneRecordType(
  item: Pick<MilestoneNotificationItem, "id" | "category" | "badgeText" | "title">
): NewsRecordTypeId {
  const id = String(item.id || "").toLowerCase();
  const cat = String(item.category || "").toLowerCase();
  const badge = normalizeTextKey(`${item.badgeText || ""} ${item.title || ""}`);

  if (cat === "heroic" || id.startsWith("heroic:") || badge.includes("buzzer") || badge.includes("game winner") || badge.includes("bocina")) {
    return "heroic";
  }
  if (cat === "career_high" || id.startsWith("ch:") || badge.includes("career high") || badge.includes("record personal")) {
    return "career_high";
  }
  if (id.startsWith("imm") || cat === "imminent") {
    return "imminent";
  }
  // Team season win milestones ("Bulls alcanza 10 victorias en 2026-27") & blowouts ALWAYS belong to team_milestone,
  // never to player cumulative milestones even when upstream tags them with category "cumulative".
  if (
    id.startsWith("twins:") ||
    id.startsWith("tblow:") ||
    cat === "team" ||
    /\balcanza\s+\d+\s+victorias\b|\b\d+v\s+temp\b|\bpaliza\b/i.test(badge)
  ) {
    return "team_milestone";
  }
  if (
    id.startsWith("stk:") ||
    id.startsWith("stkbrk:") ||
    id.startsWith("tstreak:") ||
    id.startsWith("tstreakbrk:") ||
    id.startsWith("tlossstreak:") ||
    cat === "streak" ||
    badge.includes("racha")
  ) {
    return "streak";
  }
  if (id.startsWith("td:") || (cat === "triple_double" && badge.includes("triple doble"))) {
    return "triple_double";
  }
  if (id.startsWith("2020:") || badge.includes("exhibicion combinada")) {
    return "twenty_twenty";
  }
  if (id.startsWith("dd:") || badge.includes("doble doble")) {
    return "double_double";
  }
  if (cat === "season_high" || id.startsWith("shpts:") || badge.includes("max temp") || badge.includes("maximo de temporada") || badge.includes("season high")) {
    return "season_high";
  }
  if (id.startsWith("cum") || cat === "cumulative") {
    return "cumulative";
  }
  if (id.startsWith("def:") || cat === "defense" || badge.includes("muro defensivo") || badge.includes("ladron")) {
    return "defense";
  }
  if (cat === "scoring" || id.startsWith("pts:")) {
    return "scoring_explosion";
  }
  if (cat === "record") {
    return "career_high";
  }
  return "scoring_explosion";
}

export function inferNewsRecordType(item: NbaNewsItem): NewsRecordTypeId {
  const badge = normalizeTextKey(
    `${item.contextCard?.kind === "milestone" ? item.contextCard.valueHighlight || "" : ""} ${item.headlineEs}`
  );

  // Override stale archive classifications: team win barriers ("X alcanza 10 victorias en 2026-27")
  // must always resolve to team_milestone rather than player cumulative records.
  if (
    /\balcanza\s+\d+\s+victorias\b|\b\d+v\s+temp\b|\bpaliza\b/i.test(badge) ||
    (item.entities.length > 0 &&
      item.entities.every((e) => e.type === "team") &&
      /\bvictorias\b|\btriunfos\b/i.test(badge))
  ) {
    return "team_milestone";
  }

  if (item.contextCard?.kind === "milestone" && item.contextCard.recordType) {
    return item.contextCard.recordType;
  }
  const sub = item.contextCard?.kind === "milestone" ? item.contextCard.subType : undefined;
  if (sub === "buzzer_beater" || sub === "game_winner" || badge.includes("buzzer") || badge.includes("bocina")) {
    return "heroic";
  }
  if (sub === "career_high" || badge.includes("career high") || badge.includes("record personal")) {
    return "career_high";
  }
  if (badge.includes("triple doble")) return "triple_double";
  if (badge.includes("exhibicion combinada")) return "twenty_twenty";
  if (badge.includes("max temp") || badge.includes("maximo de temporada")) return "season_high";
  if (badge.includes("doble doble")) return "double_double";
  if (badge.includes("racha")) return "streak";
  if (badge.includes("muro defensivo") || badge.includes("tap") || badge.includes("rob")) return "defense";
  if (badge.includes("inminente") || badge.includes("a solo")) return "imminent";
  if (/\bsupera los\s+\d+/i.test(badge)) return "cumulative";
  return "scoring_explosion";
}

export function buildNewsFromMilestones(
  notifications: MilestoneNotificationItem[] = [],
  catalog: NewsCatalogContext,
  nowIso: string
): NbaNewsItem[] {
  if (!notifications.length) return [];
  const out: NbaNewsItem[] = [];

  const relevant = notifications.slice(0, 40);
  for (const item of relevant) {
    // Expiring TPE alerts have their own dedicated trade_market stream via buildNewsFromExpiringTradeExceptions
    if (String(item.id || "").startsWith("tpeexp:")) continue;
    const publishedAt = toIsoTimestampSafe(item.date, nowIso);
    const dateIso = toDateIsoFromTimestamp(publishedAt);
    const abbr = String(item.teamAbbr || "").toUpperCase();
    const team = catalog.teamByAbbr.get(abbr);
    const playerObj =
      item.entityType === "player"
        ? catalog.playerById.get(item.entityId) ||
          catalog.playerByNormName.get(normalizeTextKey(item.entityName))
        : undefined;

    const entities: NbaNewsEntityRef[] = [];
    if (playerObj) {
      entities.push({
        type: "player",
        id: playerObj.id,
        name: playerObj.name,
        teamAbbr: playerObj.teamAbbr,
      });
    } else if (item.entityType === "player" && item.entityName) {
      entities.push({
        type: "player",
        id: item.entityId,
        name: item.entityName,
        teamAbbr: abbr || undefined,
      });
    }
    if (abbr) {
      entities.push({
        type: "team",
        id: team?.id || abbr,
        name: team?.name || TEAM_FULL_NAME_BY_ABBR[abbr] || abbr,
        teamAbbr: abbr,
      });
    }

    const rawTitle = String(item.title || "").trim();
    const rawDetail = String(item.detail || "").trim();
    if (!rawTitle) continue;

    const recordType = classifyMilestoneRecordType(item);
    const kindRaw = String(item.category || item.badgeText || "").toLowerCase();
    const subType: "buzzer_beater" | "game_winner" | "career_high" | "milestone" | "monster_line" =
      recordType === "heroic"
        ? kindRaw.includes("buzzer")
          ? "buzzer_beater"
          : "game_winner"
        : recordType === "career_high"
        ? "career_high"
        : recordType === "scoring_explosion" || recordType === "twenty_twenty" || recordType === "season_high"
        ? "monster_line"
        : "milestone";

    const matchupLabel =
      abbr && item.opponentAbbr ? `${abbr} vs ${item.opponentAbbr}` : undefined;

    const contextCard: NbaNewsContextCard = {
      kind: "milestone",
      subType,
      recordType,
      gameId: item.eventId,
      gameDate: item.date || dateIso,
      matchupLabel,
      statLine: rawDetail || undefined,
      valueHighlight: item.badgeText || undefined,
      contextNote: rawDetail || undefined,
    };

    const extraBoost =
      recordType === "heroic"
        ? 16
        : recordType === "career_high" || item.severity === "epic"
        ? 13
        : recordType === "triple_double" || recordType === "cumulative"
        ? 10
        : 4;

    const { impactScore, impactTier } = scoreNewsImpact(
      "milestone",
      "radarnba_milestones",
      publishedAt,
      entities,
      catalog,
      rawTitle,
      extraBoost
    );

    out.push({
      id: `ms_${stableHash(item.id || `${rawTitle}_${dateIso}`)}`,
      dedupeKey: buildDedupeKey("milestone", dateIso, abbr ? [abbr] : [], entities, rawTitle),
      publishedAt,
      dateIso,
      category: "milestone",
      impactTier,
      impactScore,
      headlineEs: rawTitle,
      summaryEs:
        rawDetail ||
        `Récord detectado automáticamente por el motor analítico de RadarNBA${matchupLabel ? ` en el duelo ${matchupLabel}` : ""}.`,
      translationSource: "native_es",
      sourceKind: "radarnba_milestones",
      sourceName: "RadarNBA Récords y Clutch",
      teamAbbrs: abbr ? [abbr] : [],
      entities,
      contextCard,
    });
  }

  return out;
}

export function buildNewsFromNextDayPreviews(
  upcomingGames: ScoreboardGame[] = [],
  catalog: NewsCatalogContext,
  nowIso: string
): NbaNewsItem[] {
  if (!upcomingGames.length) return [];

  // Score games by combined win% & point differential to pick top 5 marquee matchups
  const scored = upcomingGames
    .filter((g) => !g.isCompleted)
    .map((g) => {
      const awayAbbr = String(g.awayAbbr || "").toUpperCase();
      const homeAbbr = String(g.homeAbbr || "").toUpperCase();
      const awayTeam = catalog.teamByAbbr.get(awayAbbr);
      const homeTeam = catalog.teamByAbbr.get(homeAbbr);
      const awayWinPct =
        awayTeam && awayTeam.wins + awayTeam.losses > 0
          ? awayTeam.wins / (awayTeam.wins + awayTeam.losses)
          : 0.5;
      const homeWinPct =
        homeTeam && homeTeam.wins + homeTeam.losses > 0
          ? homeTeam.wins / (homeTeam.wins + homeTeam.losses)
          : 0.5;
      const awayDiff = awayTeam?.differential ?? 0;
      const homeDiff = homeTeam?.differential ?? 0;
      const quality = (awayWinPct + homeWinPct) * 50 + (awayDiff + homeDiff) * 1.1;
      const competitiveness = 15 - Math.min(15, Math.abs(awayDiff - homeDiff));
      return {
        game: g,
        awayAbbr,
        homeAbbr,
        awayTeam,
        homeTeam,
        awayDiff,
        homeDiff,
        marqueeScore: quality + competitiveness,
      };
    })
    .filter((entry) => entry.awayAbbr && entry.homeAbbr)
    .sort((a, b) => b.marqueeScore - a.marqueeScore)
    .slice(0, 5);

  const out: NbaNewsItem[] = [];
  for (const entry of scored) {
    const { game, awayAbbr, homeAbbr, awayTeam, homeTeam, awayDiff, homeDiff } = entry;
    const awayName = awayTeam?.name || game.awayName || TEAM_FULL_NAME_BY_ABBR[awayAbbr] || awayAbbr;
    const homeName = homeTeam?.name || game.homeName || TEAM_FULL_NAME_BY_ABBR[homeAbbr] || homeAbbr;

    // Home court edge (~+2.4 pts/game differential)
    const homeEdge = homeDiff - awayDiff + 2.4;
    const homeProb = Math.max(25, Math.min(82, Math.round(50 + homeEdge * 3.1)));
    const favoriteTeamAbbr = homeProb >= 50 ? homeAbbr : awayAbbr;
    const favoriteProbPct = homeProb >= 50 ? homeProb : 100 - homeProb;

    const awayOff = awayTeam?.avgPointsFor ?? 113;
    const homeOff = homeTeam?.avgPointsFor ?? 114;
    const projectedAwayPts = Math.round((awayOff + (114 - homeEdge * 0.4)) / 2);
    const projectedHomePts = Math.round((homeOff + (114 + homeEdge * 0.4)) / 2);

    const awayRecord = awayTeam ? `${awayTeam.wins}-${awayTeam.losses}` : undefined;
    const homeRecord = homeTeam ? `${homeTeam.wins}-${homeTeam.losses}` : undefined;

    const gameDate = String(game.date || nowIso.slice(0, 10)).slice(0, 10);
    const headlineEs = `Previa destacada: ${awayName} visita a ${homeName} con ${favoriteTeamAbbr} como favorito (${favoriteProbPct}%)`;
    const keyFactors: string[] = [
      `Diferencial de puntos temporada: ${awayAbbr} ${awayDiff >= 0 ? "+" : ""}${awayDiff.toFixed(1)} vs ${homeAbbr} ${homeDiff >= 0 ? "+" : ""}${homeDiff.toFixed(1)}.`,
      `Marcador proyectado por eficiencia: ${awayAbbr} ${projectedAwayPts} - ${projectedHomePts} ${homeAbbr}.`,
    ];
    if (awayRecord && homeRecord) {
      keyFactors.push(`Balance actual: ${awayAbbr} (${awayRecord}) ante ${homeAbbr} (${homeRecord}).`);
    }

    const summaryEs = `Duelo de máxima exigencia en la próxima jornada (${gameDate}). ${
      favoriteTeamAbbr === homeAbbr ? homeName : awayName
    } parte con un ${favoriteProbPct}% de probabilidad estimada en el Termómetro Táctico de RadarNBA. ${keyFactors[0]}`;

    const entities: NbaNewsEntityRef[] = [
      { type: "team", id: awayTeam?.id || awayAbbr, name: awayName, teamAbbr: awayAbbr },
      { type: "team", id: homeTeam?.id || homeAbbr, name: homeName, teamAbbr: homeAbbr },
    ];

    const contextCard: NbaNewsContextCard = {
      kind: "preview",
      gameId: game.id,
      gameDate,
      tipoffLabel: game.startTimeEs || game.statusText || undefined,
      awayTeamAbbr: awayAbbr,
      awayTeamName: awayName,
      awayRecord,
      homeTeamAbbr: homeAbbr,
      homeTeamName: homeName,
      homeRecord,
      favoriteTeamAbbr,
      favoriteProbPct,
      projectedAwayPts,
      projectedHomePts,
      keyFactors,
    };

    const { impactScore, impactTier } = scoreNewsImpact(
      "preview",
      "radarnba_preview",
      nowIso,
      entities,
      catalog,
      headlineEs,
      6
    );

    out.push({
      id: `prev_${stableHash(`${gameDate}_${awayAbbr}_${homeAbbr}`)}`,
      dedupeKey: buildDedupeKey("preview", gameDate, [awayAbbr, homeAbbr], entities, headlineEs),
      publishedAt: nowIso,
      dateIso: gameDate,
      category: "preview",
      impactTier,
      impactScore,
      headlineEs,
      summaryEs,
      bulletsEs: keyFactors,
      translationSource: "native_es",
      sourceKind: "radarnba_preview",
      sourceName: "RadarNBA Previa Táctica",
      teamAbbrs: [awayAbbr, homeAbbr],
      entities,
      contextCard,
    });
  }

  return out;
}

function itemRichnessScore(item: NbaNewsItem): number {
  let score = item.impactScore;
  if (item.contextCard) score += 25;
  if (item.translationSource === "native_es") score += 15;
  else if (item.translationSource === "gemini_ai") score += 12;
  if (item.imageUrl) score += 8;
  if (item.sourceUrl) score += 4;
  return score;
}

export function deduplicateAndRankNews(items: NbaNewsItem[]): NbaNewsItem[] {
  const byDedupe = new Map<string, NbaNewsItem>();

  for (const raw of items) {
    const existing = byDedupe.get(raw.dedupeKey);
    if (!existing) {
      byDedupe.set(raw.dedupeKey, { ...raw });
      continue;
    }

    const incomingRicher = itemRichnessScore(raw) > itemRichnessScore(existing);
    const primary = incomingRicher ? { ...raw } : { ...existing };
    const secondary = incomingRicher ? existing : raw;

    // Borrow image or external link from secondary if missing on primary
    if (!primary.imageUrl && secondary.imageUrl) {
      primary.imageUrl = secondary.imageUrl;
      primary.imageAlt = secondary.imageAlt || primary.headlineEs;
    }
    if (!primary.sourceUrl && secondary.sourceUrl) {
      primary.sourceUrl = secondary.sourceUrl;
    }
    if (!primary.contextCard && secondary.contextCard) {
      primary.contextCard = secondary.contextCard;
    }

    // Track secondary source attribution
    const secSources = [...(primary.secondarySources || [])];
    if (
      secondary.sourceName !== primary.sourceName &&
      !secSources.some((s) => s.sourceName === secondary.sourceName)
    ) {
      secSources.push({
        sourceName: secondary.sourceName,
        sourceUrl: secondary.sourceUrl,
      });
    }
    if (secSources.length > 0) {
      primary.secondarySources = secSources;
    }

    // Keep highest impact score & latest publish timestamp
    primary.impactScore = Math.max(primary.impactScore, secondary.impactScore);
    if (Date.parse(secondary.publishedAt) > Date.parse(primary.publishedAt)) {
      primary.publishedAt = secondary.publishedAt;
    }
    byDedupe.set(raw.dedupeKey, primary);
  }

  return Array.from(byDedupe.values()).sort((a, b) => {
    const tsDiff = (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0);
    // Within 6h, prioritize impactScore; otherwise chronological recency
    if (Math.abs(tsDiff) <= 6 * 60 * 60 * 1000 && a.impactScore !== b.impactScore) {
      return b.impactScore - a.impactScore;
    }
    if (tsDiff !== 0) return tsDiff;
    return b.impactScore - a.impactScore;
  });
}

export function mergeNewsArchive(
  archived: NbaNewsItem[],
  fresh: NbaNewsItem[],
  retentionDays = 30
): NbaNewsItem[] {
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const sanitizeArchivedItem = (item: NbaNewsItem): NbaNewsItem => {
    const headlineIsEn = looksLikeEnglishHeadlineOrText(item.headlineEs);
    const summaryIsEn = Boolean(item.summaryEs && looksLikeEnglishHeadlineOrText(item.summaryEs));
    if (!headlineIsEn && !summaryIsEn) return item;

    const rawHeadlineEn = item.rawHeadlineEn || (headlineIsEn ? item.headlineEs : undefined);
    const rawDescriptionEn = item.rawDescriptionEn || (summaryIsEn ? item.summaryEs : undefined);
    const synth = synthesizeDeterministicSpanishFromEnglish(
      rawHeadlineEn || item.headlineEs,
      rawDescriptionEn || item.summaryEs,
      item.category,
      item.sourceName,
      item.entities || []
    );
    return {
      ...item,
      headlineEs: headlineIsEn ? synth.headlineEs : item.headlineEs,
      summaryEs: summaryIsEn ? synth.summaryEs : item.summaryEs,
      rawHeadlineEn,
      rawDescriptionEn,
      translationSource: "deterministic_es",
    };
  };

  const archivedById = new Map<string, NbaNewsItem>();
  for (const rawItem of archived) {
    if ((Date.parse(rawItem.publishedAt) || 0) >= cutoffMs) {
      archivedById.set(rawItem.id, sanitizeArchivedItem(rawItem));
    }
  }

  // Preserve cached Gemini AI Spanish translations across refreshes (only when genuinely Spanish)
  const enrichedFresh = fresh.map((item) => {
    const prev = archivedById.get(item.id);
    if (
      prev &&
      prev.translationSource === "gemini_ai" &&
      item.translationSource !== "native_es" &&
      !looksLikeEnglishHeadlineOrText(prev.headlineEs)
    ) {
      return {
        ...item,
        headlineEs: prev.headlineEs,
        summaryEs: prev.summaryEs,
        bulletsEs: prev.bulletsEs || item.bulletsEs,
        translationSource: "gemini_ai" as const,
      };
    }
    return item;
  });

  const combined = [...enrichedFresh];
  const freshIds = new Set(enrichedFresh.map((i) => i.id));
  for (const prev of archivedById.values()) {
    // Replace volatile previews & legacy non-transition injury snapshots; keep real injury transition events
    if (prev.sourceKind === "radarnba_preview") continue;
    if (
      prev.sourceKind === "radarnba_injuries" &&
      !(prev.contextCard?.kind === "injury" && prev.contextCard.injuryEventType)
    ) {
      continue;
    }
    // Filter out promotional spam that might have existed in an older archive
    if (prev.rawHeadlineEn && isPromotionalBettingSpam(prev.rawHeadlineEn, prev.rawDescriptionEn || "")) {
      continue;
    }
    if (!freshIds.has(prev.id)) {
      combined.push(prev);
    }
  }

  return deduplicateAndRankNews(combined).slice(0, 260);
}

export function computeNewsSummary(items: NbaNewsItem[], nowMs = Date.now()): LeagueNewsSummary {
  const byCategory: Record<NbaNewsCategory, number> = {
    breaking_news: 0,
    trade_market: 0,
    rumor: 0,
    injury: 0,
    milestone: 0,
    preview: 0,
    coaching_league: 0,
  };

  let last24hCount = 0;
  let last72hCount = 0;
  let breakingCount = 0;
  let featuredCount = 0;
  const sourcesSet = new Set<string>();
  let latestMs = 0;
  let latestPublishedAt: string | null = null;

  for (const item of items) {
    byCategory[item.category] = (byCategory[item.category] || 0) + 1;
    if (item.impactTier === "breaking") breakingCount += 1;
    else if (item.impactTier === "featured") featuredCount += 1;

    sourcesSet.add(item.sourceName);
    const ms = Date.parse(item.publishedAt) || 0;
    if (ms > latestMs) {
      latestMs = ms;
      latestPublishedAt = item.publishedAt;
    }
    const ageH = (nowMs - ms) / (1000 * 60 * 60);
    if (ageH <= 24) last24hCount += 1;
    if (ageH <= 72) last72hCount += 1;
  }

  return {
    totalCount: items.length,
    last24hCount,
    last72hCount,
    breakingCount,
    featuredCount,
    byCategory,
    activeSourcesCount: sourcesSet.size,
    activeSources: Array.from(sourcesSet),
    latestPublishedAt,
  };
}

export function buildEmptyNewsPayload(season = "2026-27"): LeagueNewsPayload {
  return {
    season,
    generatedAt: new Date().toISOString(),
    source: "radarnba_news_aggregator",
    archiveStorage: "memory",
    aiTranslatedCount: 0,
    summary: computeNewsSummary([]),
    items: [],
  };
}

/**
 * Selects an editorially balanced set of top stories (Lead + secondary highlights)
 * so no single category (e.g. batch injury snapshots) monopolizes the front page.
 */
export function pickEditorialShowcase(
  items: NbaNewsItem[],
  count: number
): NbaNewsItem[] {
  if (items.length <= 1 || count <= 0) return items.slice(0, count);

  const pool = [...items.slice(0, Math.min(items.length, 36))].sort((a, b) => {
    const salienceA =
      a.impactScore +
      (a.impactTier === "breaking" ? 10 : a.impactTier === "featured" ? 4 : 0) +
      (a.imageUrl ? 9 : 0) +
      (a.contextCard ? 5 : 0) +
      (a.sourceKind === "espn_news" ? 6 : 0) -
      (a.category === "injury" ? 6 : 0);
    const salienceB =
      b.impactScore +
      (b.impactTier === "breaking" ? 10 : b.impactTier === "featured" ? 4 : 0) +
      (b.imageUrl ? 9 : 0) +
      (b.contextCard ? 5 : 0) +
      (b.sourceKind === "espn_news" ? 6 : 0) -
      (b.category === "injury" ? 6 : 0);
    if (salienceB !== salienceA) return salienceB - salienceA;
    return (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0);
  });

  const selected: NbaNewsItem[] = [];
  const usedIds = new Set<string>();
  const catCount = new Map<NbaNewsCategory, number>();

  // Pass 1: diverse categories (max 1 per category first, preferring rich lead)
  for (const item of pool) {
    if (selected.length >= count) break;
    if ((catCount.get(item.category) || 0) >= 1) continue;
    selected.push(item);
    usedIds.add(item.id);
    catCount.set(item.category, 1);
  }

  // Pass 2: allow up to 2 per non-injury category if more slots remain
  for (const item of pool) {
    if (selected.length >= count) break;
    if (usedIds.has(item.id)) continue;
    const cap = item.category === "injury" ? 1 : 2;
    if ((catCount.get(item.category) || 0) >= cap) continue;
    selected.push(item);
    usedIds.add(item.id);
    catCount.set(item.category, (catCount.get(item.category) || 0) + 1);
  }

  // Pass 3: fill any remaining slots unconditionally
  for (const item of items) {
    if (selected.length >= count) break;
    if (usedIds.has(item.id)) continue;
    selected.push(item);
    usedIds.add(item.id);
  }

  return selected;
}


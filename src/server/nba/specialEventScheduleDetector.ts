import fs from "fs";
import path from "path";
import zlib from "zlib";
import type { SpecialEventDynamicAnchors } from "../../types/nba.ts";
import {
  DEFAULT_2026_27_ANCHORS,
  isValidIsoDateOnly,
} from "../../utils/specialEventsTheme.ts";
import { STATIC_SCHEDULE_2027, getEasternTodayIso } from "../../utils/staticSchedule.ts";

const SPECIAL_GAMES_2027_FILENAME = "nba-special-games-2027.json.gz";
const LIVE_SCHEDULE_URL =
  "https://cdn.nba.com/static/json/staticData/scheduleLeagueV2_1.json";

const LIVE_CACHE_TTL_MS = 60 * 60 * 1000; // 60 min
const LIVE_ERROR_BACKOFF_MS = 10 * 60 * 1000; // 10 min retry backoff

let cachedAnchors: {
  value: SpecialEventDynamicAnchors;
  fetchedAtMs: number;
  failedLive: boolean;
} | null = null;
let inflightDetect: Promise<SpecialEventDynamicAnchors> | null = null;

function readCupFinalDateFromDiskSnapshot(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "data", SPECIAL_GAMES_2027_FILENAME),
    path.resolve("/tmp", SPECIAL_GAMES_2027_FILENAME),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const parsed = JSON.parse(
        zlib.gunzipSync(fs.readFileSync(filePath)).toString("utf8")
      );
      const games = Array.isArray(parsed?.games)
        ? parsed.games
        : Array.isArray(parsed)
        ? parsed
        : [];
      for (const g of games) {
        const gameId = String(g?.eventId || g?.gameId || "").trim();
        const rawDate = String(g?.date || "").slice(0, 10);
        const compType = String(g?.competitionType || "");
        if (
          isValidIsoDateOnly(rawDate) &&
          (compType === "nba_cup_final" || /^00626\d{5}$/.test(gameId))
        ) {
          return rawDate;
        }
      }
    } catch {
      // Ignore unreadable snapshot and try next candidate
    }
  }
  return null;
}

function getStaticRegularSeasonBounds(): {
  openingNightDate: string | null;
  regularSeasonEndDate: string | null;
} {
  let minDate: string | null = null;
  let maxDate: string | null = null;
  for (const g of STATIC_SCHEDULE_2027) {
    const d = g.dateIso;
    if (!isValidIsoDateOnly(d)) continue;
    if (!minDate || d < minDate) minDate = d;
    if (!maxDate || d > maxDate) maxDate = d;
  }
  return { openingNightDate: minDate, regularSeasonEndDate: maxDate };
}

interface ParsedCdnGame {
  gameId: string;
  dateIso: string;
  gameStatus: number; // 1=scheduled, 2=in-progress, 3=final
}

function extractIsoDateFromCdn(rawGame: any, fallbackDayDate: string): string | null {
  const gameEt = String(rawGame?.gameDateEst || rawGame?.gameDateTimeEst || "").slice(0, 10);
  if (isValidIsoDateOnly(gameEt)) return gameEt;
  if (isValidIsoDateOnly(fallbackDayDate)) return fallbackDayDate;
  // Parse MM/DD/YYYY HH:MM:SS format from gameDate
  const mdY = String(fallbackDayDate || "").match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (mdY) {
    const iso = `${mdY[3]}-${mdY[1]}-${mdY[2]}`;
    if (isValidIsoDateOnly(iso)) return iso;
  }
  return null;
}

function resolveRoundCompletionDate(
  games: ParsedCdnGame[],
  expectedSeriesCount: number,
  nextRoundStarted: boolean
): string | null {
  if (games.length === 0) return null;
  const finalDates = games
    .filter((g) => g.gameStatus === 3)
    .map((g) => g.dateIso)
    .sort();
  const scheduledOrLive = games.filter((g) => g.gameStatus !== 3);

  // If the subsequent round has already started and we have final games in this round,
  // the last completed game date of this round is authoritative.
  if (nextRoundStarted && finalDates.length > 0) {
    return finalDates[finalDates.length - 1];
  }

  // Group by series prefix (first 9 digits of 004YY00RSG -> 004YY00RS identifies series)
  const seriesCounts = new Map<string, { finalCount: number; hasPending: boolean }>();
  for (const g of games) {
    const seriesKey = g.gameId.slice(0, 9);
    const cur = seriesCounts.get(seriesKey) || { finalCount: 0, hasPending: false };
    if (g.gameStatus === 3) cur.finalCount += 1;
    else cur.hasPending = true;
    seriesCounts.set(seriesKey, cur);
  }

  // If all expected series exist, each played >= 4 games, and no pending games remain
  const completedSeries = Array.from(seriesCounts.values()).filter(
    (s) => s.finalCount >= 4 && !s.hasPending
  ).length;
  if (
    scheduledOrLive.length === 0 &&
    completedSeries >= expectedSeriesCount &&
    finalDates.length > 0
  ) {
    return finalDates[finalDates.length - 1];
  }

  // Otherwise round is still active or scheduled — use max known date if later than default
  return null;
}

function buildStaticBaselineAnchors(): SpecialEventDynamicAnchors {
  const staticBounds = getStaticRegularSeasonBounds();
  const diskCupDate = readCupFinalDateFromDiskSnapshot();
  return {
    seasonLabel: DEFAULT_2026_27_ANCHORS.seasonLabel,
    openingNightDate:
      staticBounds.openingNightDate || DEFAULT_2026_27_ANCHORS.openingNightDate,
    regularSeasonEndDate:
      staticBounds.regularSeasonEndDate || DEFAULT_2026_27_ANCHORS.regularSeasonEndDate,
    nbaCupFinalDate: diskCupDate || DEFAULT_2026_27_ANCHORS.nbaCupFinalDate,
    globalGamesDates: [...DEFAULT_2026_27_ANCHORS.globalGamesDates],
    playInStartDate: DEFAULT_2026_27_ANCHORS.playInStartDate,
    playInEndDate: DEFAULT_2026_27_ANCHORS.playInEndDate,
    confSemisEndDate: DEFAULT_2026_27_ANCHORS.confSemisEndDate,
    confFinalsEndDate: DEFAULT_2026_27_ANCHORS.confFinalsEndDate,
    nbaFinalsEndDate: DEFAULT_2026_27_ANCHORS.nbaFinalsEndDate,
    allStarStartDate: DEFAULT_2026_27_ANCHORS.allStarStartDate,
    allStarEndDate: DEFAULT_2026_27_ANCHORS.allStarEndDate,
    detectedAt: Date.now(),
    liveSource: diskCupDate ? "nba_snapshot" : "calendar_default",
  };
}

async function fetchLiveNbaAnchors(
  baseline: SpecialEventDynamicAnchors
): Promise<{ anchors: SpecialEventDynamicAnchors; usedLive: boolean }> {
  // Only query the heavy CDN schedule actively during dynamic tournament/postseason months
  // or if we haven't checked yet; always time-boxed to 2.2s so public-config-bundle stays fast.
  const todayEt = getEasternTodayIso();
  const mmdd = todayEt.slice(5, 10);
  const inDynamicWindow =
    (mmdd >= "12-01" && mmdd <= "12-20") || (mmdd >= "04-01" && mmdd <= "07-05");
  if (!inDynamicWindow) {
    return { anchors: baseline, usedLive: false };
  }

  try {
    const res = await fetch(LIVE_SCHEDULE_URL, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; RadarNBA/1.0)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(2200),
    });
    if (!res.ok) return { anchors: baseline, usedLive: false };
    const data: any = await res.json();
    const gameDates = Array.isArray(data?.leagueSchedule?.gameDates)
      ? data.leagueSchedule.gameDates
      : [];
    if (gameDates.length === 0) return { anchors: baseline, usedLive: false };

    let cupFinalDate: string | null = baseline.nbaCupFinalDate || null;
    const regDates: string[] = [];
    const playInDates: string[] = [];
    const semisGames: ParsedCdnGame[] = [];
    const confFinalsGames: ParsedCdnGame[] = [];
    const nbaFinalsGames: ParsedCdnGame[] = [];

    for (const gd of gameDates) {
      const dayFallback = String(gd?.gameDate || "");
      const games = Array.isArray(gd?.games) ? gd.games : [];
      for (const g of games) {
        const gameId = String(g?.gameId || "").trim();
        const dateIso = extractIsoDateFromCdn(g, dayFallback);
        if (!dateIso) continue;
        const gameStatus = Number(g?.gameStatus || 1);

        if (/^00626\d{5}$/.test(gameId)) {
          cupFinalDate = dateIso;
        } else if (/^00226\d{5}$/.test(gameId)) {
          regDates.push(dateIso);
        } else if (/^00526\d{5}$/.test(gameId)) {
          playInDates.push(dateIso);
        } else if (/^00426002\d{2}$/.test(gameId)) {
          semisGames.push({ gameId, dateIso, gameStatus });
        } else if (/^00426003\d{2}$/.test(gameId)) {
          confFinalsGames.push({ gameId, dateIso, gameStatus });
        } else if (/^00426004\d{2}$/.test(gameId)) {
          nbaFinalsGames.push({ gameId, dateIso, gameStatus });
        }
      }
    }

    regDates.sort();
    playInDates.sort();

    const confFinalsStarted = confFinalsGames.some((g) => g.gameStatus >= 2);
    const nbaFinalsStarted = nbaFinalsGames.some((g) => g.gameStatus >= 2);

    const detectedSemisEnd = resolveRoundCompletionDate(semisGames, 4, confFinalsStarted);
    const detectedConfFinalsEnd = resolveRoundCompletionDate(
      confFinalsGames,
      2,
      nbaFinalsStarted
    );
    const detectedNbaFinalsEnd = resolveRoundCompletionDate(nbaFinalsGames, 1, false);

    return {
      usedLive: true,
      anchors: {
        ...baseline,
        openingNightDate: regDates[0] || baseline.openingNightDate,
        regularSeasonEndDate:
          regDates[regDates.length - 1] || baseline.regularSeasonEndDate,
        nbaCupFinalDate: cupFinalDate || baseline.nbaCupFinalDate,
        playInStartDate: playInDates[0] || baseline.playInStartDate,
        playInEndDate:
          playInDates[playInDates.length - 1] || baseline.playInEndDate,
        confSemisEndDate: detectedSemisEnd || baseline.confSemisEndDate,
        confFinalsEndDate: detectedConfFinalsEnd || baseline.confFinalsEndDate,
        nbaFinalsEndDate: detectedNbaFinalsEnd || baseline.nbaFinalsEndDate,
        detectedAt: Date.now(),
        liveSource: "nba_schedule_live",
      },
    };
  } catch {
    return { anchors: baseline, usedLive: false };
  }
}

export function getSpecialEventDynamicAnchorsSync(): SpecialEventDynamicAnchors {
  if (cachedAnchors) return cachedAnchors.value;
  return buildStaticBaselineAnchors();
}

export async function getSpecialEventDynamicAnchors(
  forceRefresh = false
): Promise<SpecialEventDynamicAnchors> {
  const now = Date.now();
  if (!forceRefresh && cachedAnchors) {
    const ttl = cachedAnchors.failedLive ? LIVE_ERROR_BACKOFF_MS : LIVE_CACHE_TTL_MS;
    if (now - cachedAnchors.fetchedAtMs < ttl) {
      return cachedAnchors.value;
    }
  }
  if (!forceRefresh && inflightDetect) {
    return inflightDetect;
  }

  inflightDetect = (async () => {
    const baseline = buildStaticBaselineAnchors();
    const { anchors, usedLive } = await fetchLiveNbaAnchors(baseline);
    cachedAnchors = {
      value: anchors,
      fetchedAtMs: Date.now(),
      failedLive: !usedLive,
    };
    return anchors;
  })().finally(() => {
    inflightDetect = null;
  });

  return inflightDetect;
}

// @ts-nocheck
import { STATIC_SCHEDULE_2027, addDaysIso, getEasternTodayIso } from "../../utils/staticSchedule.ts";
import { ESPN_TEAM_IDS, NBA_TEAMS_MAP } from "../../utils/teamLogos.ts";
import {
  NBA_LIVE_HEADERS,
  NBA_TEAM_ARENAS,
  computeNextGameFatigue,
  formatSpanishScheduleDateTime,
  isSeason2026OrLater,
  normalizeEspnTeamAbbr,
  normalizePlain,
  normalizeScheduleDateToEasternIso,
  round1,
  utcToEasternDateIso,
} from "./scoutingConstants.ts";
import {
  readSharedPersistedNarrative,
  reportInflight,
  writeSharedPersistedNarrative,
} from "./scoutingNarrativeCache.ts";
import { extractDirectQuotesFromRecap, extractTacticalRecapDigest, stripHtmlToPlainText } from "./scoutingTextAndSanitizers.ts";

export function createScoutingDataFetchers(deps: any) {
  async function fetchLivePressContext(dateIso, forceRefresh = false) {
    const yyyymmdd = dateIso.replace(/-/g, "");
    const byMatchup = new Map();
    const dayNotes = [];
    const daySources = [];
    const [sbSettled] = await Promise.allSettled([deps.cachedFetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${yyyymmdd}`, 15 * 60 * 1e3, {}, 7e3, forceRefresh)]);
    if (sbSettled.status === "fulfilled" && Array.isArray(sbSettled.value?.events)) {
      for (const ev of sbSettled.value.events) {
        const comp = ev?.competitions?.[0];
        const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
        const homeComp = competitors.find((c) => c?.homeAway === "home");
        const awayComp = competitors.find((c) => c?.homeAway === "away");
        const homeAbbr = normalizeEspnTeamAbbr(homeComp?.team?.abbreviation || "");
        const awayAbbr = normalizeEspnTeamAbbr(awayComp?.team?.abbreviation || "");
        if (!homeAbbr || !awayAbbr) continue;
        const key = `${awayAbbr}@${homeAbbr}`;
        const notes = [];
        const sources = [];
        const headlines = Array.isArray(comp?.headlines) ? comp.headlines : [];
        for (const hl of headlines) {
          const shortTxt = String(hl?.shortLinkText || "").trim();
          const descTxt = String(hl?.description || "").trim();
          const combined = [shortTxt, descTxt].filter(Boolean).join(" \u2014 ");
          if (combined) {
            notes.push(combined);
            dayNotes.push(`[${awayAbbr} @ ${homeAbbr}] ${combined}`);
          }
        }
        const evLinks = Array.isArray(ev?.links) ? ev.links : [];
        const recapLink = evLinks.find((l) => Array.isArray(l?.rel) && (l.rel.includes("recap") || l.rel.includes("summary"))) || evLinks[0];
        if (recapLink?.href) {
          const src = { uri: String(recapLink.href).replace(/^http:\/\//i, "https://"), title: `${awayAbbr} vs ${homeAbbr} \u2014 Cr\xF3nica y Resumen Oficial ESPN/AP` };
          sources.push(src);
          if (daySources.length < 6) daySources.push(src);
        }
        byMatchup.set(key, { espnEventId: String(ev?.id || ""), notes, sources });
      }
    }
    return { byMatchup, dayNotes, daySources };
  }
  async function fetchEspnFullGameRecap(espnEventIdHint, gameDate, awayAbbr, homeAbbr, forceRefresh = false) {
    try {
      const espnEventId =
        (espnEventIdHint && /^\d{6,14}$/.test(String(espnEventIdHint)) ? String(espnEventIdHint) : "") ||
        (await resolveEspnEventIdForGame(gameDate, awayAbbr, homeAbbr, forceRefresh));
      if (!espnEventId) return null;
      const summary = await deps.cachedFetchJson(
        `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${espnEventId}`,
        20 * 60 * 1000,
        {},
        3500,
        forceRefresh
      );
      const article = summary?.article;
      if (!article || typeof article !== "object") return null;
      const headline = String(article.headline || "").trim();
      const storyText = stripHtmlToPlainText(String(article.story || ""), 3200);
      if (!headline && storyText.length < 120) return null;
      const rawUrl = String(article?.links?.web?.href || article?.links?.mobile?.href || "").trim();
      const url = rawUrl
        ? rawUrl.replace(/^http:\/\//i, "https://")
        : `https://www.espn.com/nba/recap/_/gameId/${espnEventId}`;
      return {
        espnEventId,
        headline,
        storyText,
        url,
        title: `${awayAbbr} vs ${homeAbbr} — Crónica Oficial AP/ESPN`,
      };
    } catch {
      return null;
    }
  }
  async function fetchNbaOfficialBlueprintAndMatchups(
    gameId: string,
    seasonLabel: string,
    dateIso: string,
    awayAbbr: string,
    homeAbbr: string,
    forceRefresh = false
  ) {
    const cleanId = String(gameId || "").trim();
    if (!/^\d{10}$/.test(cleanId) || !isSeason2026OrLater(seasonLabel, dateIso)) {
      return null;
    }
    const cacheKey = `nba_tracking_v1:${cleanId}`;
    if (!forceRefresh) {
      const cached = await readSharedPersistedNarrative(cacheKey);
      if (cached && (cached.blueprintAvailable || cached.matchupsAvailable)) {
        return cached;
      }
    }
    const inflight = reportInflight.get(cacheKey);
    if (inflight) return inflight;

    const promise = (async () => {
      const nbaHeaders: Record<string, string> = {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "application/json, text/plain, */*",
        Referer: "https://www.nba.com/",
        Origin: "https://www.nba.com",
        "x-nba-stats-origin": "stats",
        "x-nba-stats-token": "true",
        "Accept-Language": "en-US,en;q=0.9",
      };

      const fetchWithTimeout = async (url: string, headers: Record<string, string>, timeoutMs: number) => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
          const res = await fetch(url, { headers, signal: ctrl.signal });
          if (!res.ok) return null;
          return await res.text();
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
        }
      };

      const blueprintSlugUrl =
        awayAbbr && homeAbbr
          ? `https://www.nba.com/game/${awayAbbr.toLowerCase()}-vs-${homeAbbr.toLowerCase()}-${cleanId}/blueprint`
          : `https://www.nba.com/game/${cleanId}/blueprint`;

      const [bpHtml, matchupsRaw] = await Promise.all([
        fetchWithTimeout(
          `https://www.nba.com/game/${cleanId}/blueprint`,
          { ...nbaHeaders, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" },
          3800
        ),
        fetchWithTimeout(
          `https://stats.nba.com/stats/boxscorematchupsv3?GameID=${cleanId}`,
          nbaHeaders,
          3800
        ),
      ]);

      const defensiveSpotlights: any[] = [];
      const gravitySpotlights: any[] = [];
      const leverageSpotlights: any[] = [];
      const definingMoments: any[] = [];
      let blueprintAvailable = false;

      if (bpHtml) {
        try {
          const nextMatch = bpHtml.match(
            /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
          );
          const bpReport = nextMatch ? JSON.parse(nextMatch[1])?.props?.pageProps?.blueprintReport : null;
          if (bpReport && typeof bpReport === "object") {
            const defMod = bpReport.defensive_spotlight;
            for (const item of [defMod?.awayDefensiveSpotlight, defMod?.homeDefensiveSpotlight]) {
              if (item && item.defPlayerName && item.offPlayerName) {
                const fga = Number(item.fieldGoalAttempts || 0);
                const fgm = Number(item.fieldGoalMakes || 0);
                defensiveSpotlights.push({
                  defTeamAbbr: String(item.defTeamAbbreviation || ""),
                  offTeamAbbr: String(item.offTeamAbbreviation || ""),
                  defPlayerName: String(item.defPlayerName || "").trim(),
                  offPlayerName: String(item.offPlayerName || "").trim(),
                  matchupTime: String(item.matchupTime || "0:00"),
                  pointsAllowed: Number(item.playerPointsOffFieldGoals || 0),
                  fgm,
                  fga,
                  fgPct: fga > 0 ? Number(((fgm / fga) * 100).toFixed(1)) : 0,
                  fg3m: Number(item.threePointMakes || 0),
                  fg3a: Number(item.threePointAttempts || 0),
                  assists: Number(item.assists || 0),
                  totalDefenseTime: item.totalDefenseTime ? String(item.totalDefenseTime) : undefined,
                });
              }
            }

            const gravMod = bpReport.gravity_spotlight;
            if (gravMod && typeof gravMod === "object") {
              if (gravMod.awayPlayerLastName && typeof gravMod.awayOverallGravity === "number") {
                gravitySpotlights.push({
                  teamAbbr: awayAbbr,
                  playerName: `${gravMod.awayPlayerFirstName || ""} ${gravMod.awayPlayerLastName || ""}`.trim(),
                  jersey: gravMod.awayPlayerJersey ? String(gravMod.awayPlayerJersey) : undefined,
                  position: gravMod.awayPlayerPosition ? String(gravMod.awayPlayerPosition) : undefined,
                  overallGravity: Number(gravMod.awayOverallGravity.toFixed(1)),
                  onBallPerimeter: Number(Number(gravMod.awayOnBallPerimeter || 0).toFixed(1)),
                  offBallPerimeter: Number(Number(gravMod.awayOffBallPerimeter || 0).toFixed(1)),
                  onBallInterior: Number(Number(gravMod.awayOnBallInterior || 0).toFixed(1)),
                  offBallInterior: Number(Number(gravMod.awayOffBallInterior || 0).toFixed(1)),
                });
              }
              if (gravMod.homePlayerLastName && typeof gravMod.homeOverallGravity === "number") {
                gravitySpotlights.push({
                  teamAbbr: homeAbbr,
                  playerName: `${gravMod.homePlayerFirstName || ""} ${gravMod.homePlayerLastName || ""}`.trim(),
                  jersey: gravMod.homePlayerJersey ? String(gravMod.homePlayerJersey) : undefined,
                  position: gravMod.homePlayerPosition ? String(gravMod.homePlayerPosition) : undefined,
                  overallGravity: Number(gravMod.homeOverallGravity.toFixed(1)),
                  onBallPerimeter: Number(Number(gravMod.homeOnBallPerimeter || 0).toFixed(1)),
                  offBallPerimeter: Number(Number(gravMod.homeOffBallPerimeter || 0).toFixed(1)),
                  onBallInterior: Number(Number(gravMod.homeOnBallInterior || 0).toFixed(1)),
                  offBallInterior: Number(Number(gravMod.homeOffBallInterior || 0).toFixed(1)),
                });
              }
            }

            const levMod = bpReport.leverage_spotlight;
            for (const item of [levMod?.awayLeverageSpotlight, levMod?.homeLeverageSpotlight]) {
              if (item && item.lastName && item.leverage && typeof item.leverage.overall === "number") {
                const scale10 = (v: any) => Number((Number(v || 0) * 10).toFixed(1));
                leverageSpotlights.push({
                  teamAbbr: String(item.teamAbbreviation || ""),
                  playerName: `${item.firstName || ""} ${item.lastName || ""}`.trim(),
                  jersey: item.jerseyNumber ? String(item.jerseyNumber) : undefined,
                  position: item.position ? String(item.position) : undefined,
                  overall: scale10(item.leverage.overall),
                  shooting: scale10(item.leverage.shooting),
                  creation: scale10(item.leverage.creation),
                  onBallDefense: scale10(item.leverage.onBallDefense),
                  rebounding: scale10(item.leverage.rebounding),
                  turnovers: scale10(item.leverage.turnovers),
                });
              }
            }

            const defMoments = bpReport.defining_moments?.definingMoments;
            if (Array.isArray(defMoments)) {
              for (const dm of defMoments.slice(0, 3)) {
                if (dm?.summary) {
                  definingMoments.push({
                    rank: Number(dm.rank || 0),
                    title: String(dm.title || "").trim(),
                    summary: String(dm.summary || "").trim(),
                    category: dm.category ? String(dm.category) : undefined,
                  });
                }
              }
            }

            blueprintAvailable =
              defensiveSpotlights.length > 0 ||
              gravitySpotlights.length > 0 ||
              leverageSpotlights.length > 0 ||
              definingMoments.length > 0;
          }
        } catch {
          blueprintAvailable = false;
        }
      }

      const topMatchups: any[] = [];
      let matchupsAvailable = false;

      if (matchupsRaw) {
        try {
          const parsed = JSON.parse(matchupsRaw);
          const box = parsed?.boxScoreMatchups;
          const collectTeamMatchups = (defTeam: any, offTeamAbbr: string) => {
            const defAbbr = String(defTeam?.teamTricode || "");
            const players = Array.isArray(defTeam?.players) ? defTeam.players : [];
            const candidates: any[] = [];
            for (const defPl of players) {
              const defName = `${defPl?.firstName || ""} ${defPl?.familyName || ""}`.trim();
              if (!defName || !Array.isArray(defPl?.matchups)) continue;
              for (const offPl of defPl.matchups) {
                const st = offPl?.statistics || {};
                const sec = Number(st.matchupMinutesSort || 0);
                const pos = Number(st.partialPossessions || 0);
                const fga = Number(st.matchupFieldGoalsAttempted || 0);
                const fgm = Number(st.matchupFieldGoalsMade || 0);
                const pts = Number(st.playerPoints || 0);
                if (sec < 75 && pos < 10) continue;
                if (fga < 2 && pts < 2 && pos < 15) continue;
                const offName = `${offPl?.firstName || ""} ${offPl?.familyName || ""}`.trim();
                if (!offName) continue;
                candidates.push({
                  defTeamAbbr: defAbbr,
                  offTeamAbbr,
                  defenderName: defName,
                  defenderJersey: defPl?.jerseyNum ? String(defPl.jerseyNum) : undefined,
                  offensiveName: offName,
                  offensiveJersey: offPl?.jerseyNum ? String(offPl.jerseyNum) : undefined,
                  matchupMinutes: String(st.matchupMinutes || "0:00"),
                  matchupSeconds: sec,
                  partialPossessions: Number(pos.toFixed(1)),
                  pointsAllowed: pts,
                  fgm,
                  fga,
                  fgPct: fga > 0 ? Number(((fgm / fga) * 100).toFixed(1)) : 0,
                  fg3m: Number(st.matchupThreePointersMade || 0),
                  fg3a: Number(st.matchupThreePointersAttempted || 0),
                  matchupAssists: Number(st.matchupAssists || 0),
                  matchupTurnovers: Number(st.matchupTurnovers || 0),
                  switchesOn: Number(st.switchesOn || 0),
                  _rankScore: pos * 1.3 + fga * 3.5 + sec * 0.05,
                });
              }
            }
            candidates.sort((a, b) => b._rankScore - a._rankScore);
            return candidates.slice(0, 5).map(({ _rankScore, ...rest }) => rest);
          };

          if (box?.awayTeam && box?.homeTeam) {
            const awayDef = collectTeamMatchups(box.awayTeam, String(box.homeTeam.teamTricode || homeAbbr));
            const homeDef = collectTeamMatchups(box.homeTeam, String(box.awayTeam.teamTricode || awayAbbr));
            const merged = [...awayDef, ...homeDef].sort((a, b) => b.partialPossessions - a.partialPossessions);
            topMatchups.push(...merged.slice(0, 10));
            matchupsAvailable = topMatchups.length > 0;
          }
        } catch {
          matchupsAvailable = false;
        }
      }

      if (!blueprintAvailable && !matchupsAvailable) {
        return null;
      }

      const result = {
        sourceSeason: seasonLabel || "2026-27",
        blueprintUrl: blueprintAvailable ? blueprintSlugUrl : undefined,
        blueprintAvailable,
        matchupsAvailable,
        defensiveSpotlights,
        gravitySpotlights,
        leverageSpotlights,
        definingMoments,
        topMatchups,
      };
      await writeSharedPersistedNarrative(cacheKey, result, 30 * 24 * 60 * 60 * 1000);
      return result;
    })();

    reportInflight.set(cacheKey, promise);
    try {
      return await promise;
    } finally {
      reportInflight.delete(cacheKey);
    }
  }
  async function fetchSlateEspnFullRecaps(gd: any, pressCtx: any, forceRefresh = false) {
    const matchups = Array.isArray(gd?.matchups) ? gd.matchups : [];
    const digestsByEventId = new Map<string, { headline: string; digest: string; directQuotes: string[]; url: string; title: string }>();
    const sources: Array<{ uri: string; title: string }> = [];
    if (matchups.length === 0) return { digestsByEventId, sources, fetchedCount: 0 };

    const deadlineMs = 4500;
    const concurrency = 10;
    let cursor = 0;
    let timedOut = false;

    const worker = async () => {
      while (!timedOut) {
        const idx = cursor++;
        if (idx >= matchups.length) break;
        const m = matchups[idx];
        const key = `${m.away.abbr}@${m.home.abbr}`;
        const hintId = pressCtx?.byMatchup?.get(key)?.espnEventId || "";
        const recap = await fetchEspnFullGameRecap(hintId, gd.selectedDate, m.away.abbr, m.home.abbr, forceRefresh).catch(() => null);
        if (recap && !timedOut) {
          const digest = extractTacticalRecapDigest(recap.storyText, 950);
          const directQuotes = extractDirectQuotesFromRecap(recap.storyText, 3);
          if (digest || recap.headline) {
            digestsByEventId.set(m.eventId, {
              headline: recap.headline,
              digest,
              directQuotes,
              url: recap.url,
              title: recap.title,
            });
            if (recap.url) {
              sources.push({ uri: recap.url, title: recap.title });
            }
          }
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, matchups.length) }, () => worker());
    await Promise.race([
      Promise.all(workers),
      new Promise<void>((resolve) =>
        setTimeout(() => {
          timedOut = true;
          resolve();
        }, deadlineMs)
      ),
    ]);

    return {
      digestsByEventId,
      sources,
      fetchedCount: digestsByEventId.size,
    };
  }
  let cachedScheduleList = null;
  async function fetchLeagueScheduleGames(forceRefresh = false) {
    if (!forceRefresh && cachedScheduleList && cachedScheduleList.expiresAt > Date.now()) {
      return cachedScheduleList.games;
    }
    const todayEt = getEasternTodayIso();
    const horizonPlus21 = addDaysIso(todayEt, 21);
    const horizonMinus2 = addDaysIso(todayEt, -2);
    const prevHadNearTbd = Boolean(cachedScheduleList?.hasNearTermTbd);
    const monthDay = todayEt.slice(5, 10);
    const inAnnualCupKnockoutWindow = monthDay >= "11-20" && monthDay <= "12-18";
    const cdnTtlMs = prevHadNearTbd || inAnnualCupKnockoutWindow ? 10 * 60 * 1e3 : 6 * 60 * 60 * 1e3;

    const liveMap = new Map();
    let hasNearTermTbd = false;
    try {
      const raw = await deps.cachedFetchJson("https://cdn.nba.com/static/json/staticData/scheduleLeagueV2_1.json", cdnTtlMs, NBA_LIVE_HEADERS, 8000, forceRefresh);
      const gameDates = Array.isArray(raw?.leagueSchedule?.gameDates) ? raw.leagueSchedule.gameDates : [];
      for (const gd of gameDates) {
        const gamesArr = Array.isArray(gd?.games) ? gd.games : [];
        for (const g of gamesArr) {
          const gameId = String(g?.gameId || "").trim();
          // Restrict strictly to official Regular Season games (002...); exclude preseason (001) & Cup Championship exhibition (006)
          if (gameId && !/^002\d{7}$/.test(gameId)) continue;
          const utcStr = String(g?.gameDateTimeUTC || g?.gameDateUTC || "").trim();
          const dateIso = normalizeScheduleDateToEasternIso(g?.gameDateEst, gd?.gameDate, utcStr);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) continue;
          const homeAbbr = String(g?.homeTeam?.teamTricode || "").trim().toUpperCase();
          const awayAbbr = String(g?.awayTeam?.teamTricode || "").trim().toUpperCase();
          const isTbdMatchup = !homeAbbr || !awayAbbr || homeAbbr === "TBD" || awayAbbr === "TBD";
          if (isTbdMatchup && dateIso >= horizonMinus2 && dateIso <= horizonPlus21) {
            hasNearTermTbd = true;
          }
          const gameLabel = [g?.gameLabel, g?.gameSubLabel]
            .map((part) => String(part || "").trim())
            .filter(Boolean)
            .join(" ");
          const fallbackArena = !isTbdMatchup ? NBA_TEAM_ARENAS[homeAbbr] : null;
          const dedupKey = gameId || `${dateIso}:${awayAbbr || "TBD"}:${homeAbbr || "TBD"}`;
          liveMap.set(dedupKey, {
            gameId,
            dateIso,
            dateTimeUtc: utcStr,
            awayAbbr: awayAbbr || "TBD",
            homeAbbr: homeAbbr || "TBD",
            ...(gameLabel ? { gameLabel } : {}),
            ...(isTbdMatchup ? { isCupPending: true } : {}),
            arenaName: String(g?.arenaName || "").trim() || fallbackArena?.arenaName || (homeAbbr ? `Pabell\xF3n ${homeAbbr}` : "Sede NBA Cup"),
            arenaCity: String(g?.arenaCity || "").trim() || fallbackArena?.arenaCity || "",
          });
        }
      }
    } catch {
    }

    // When live NBA CDN returns the full regular-season schedule (>=500 games), treat it as the single source of truth
    // so flexed/rescheduled games NEVER duplicate stale dates from STATIC_SCHEDULE_2027.
    let gameMap = liveMap;
    if (liveMap.size < 500) {
      gameMap = new Map();
      const canUse2027Fallback = todayEt <= "2027-06-30";
      if (canUse2027Fallback) {
        for (const sg of STATIC_SCHEDULE_2027) {
          const fallbackArena = NBA_TEAM_ARENAS[sg.homeAbbr];
          const key = sg.gameId || `${sg.dateIso}:${sg.awayAbbr}:${sg.homeAbbr}`;
          gameMap.set(key, {
            gameId: sg.gameId,
            dateIso: sg.dateIso,
            dateTimeUtc: sg.dateTimeUtc,
            awayAbbr: sg.awayAbbr,
            homeAbbr: sg.homeAbbr,
            arenaName: fallbackArena?.arenaName || `Pabell\xF3n ${sg.homeAbbr}`,
            arenaCity: fallbackArena?.arenaCity || "",
          });
        }
      }
      for (const [k, v] of liveMap.entries()) {
        gameMap.set(k, v);
      }
    }

    if (gameMap.size === 0) {
      try {
        const full = await deps.getFullLeagueMemory();
        for (const t of full.teams) {
          for (const g of t.games) {
            const dateIso = g.date.slice(0, 10);
            const isHome = g.isHome;
            const homeAbbr = isHome ? t.abbreviation : g.opponentAbbr;
            const awayAbbr = isHome ? g.opponentAbbr : t.abbreviation;
            const key = g.eventId || `${dateIso}:${awayAbbr}:${homeAbbr}`;
            if (!gameMap.has(key)) {
              const fallbackArena = NBA_TEAM_ARENAS[homeAbbr];
              gameMap.set(key, { gameId: g.eventId || `mem_${dateIso}_${awayAbbr}_${homeAbbr}`, dateIso, dateTimeUtc: `${dateIso}T00:00:00Z`, awayAbbr, homeAbbr, arenaName: fallbackArena?.arenaName || `Pabell\xF3n ${homeAbbr}`, arenaCity: fallbackArena?.arenaCity || "" });
            }
          }
        }
      } catch {
      }
    }
    const combined = [...gameMap.values()];
    combined.sort((a, b) => (a.dateIso + "T" + (a.dateTimeUtc || "")).localeCompare(b.dateIso + "T" + (b.dateTimeUtc || "")));
    const listTtlMs = hasNearTermTbd || inAnnualCupKnockoutWindow ? 10 * 60 * 1e3 : 6 * 60 * 60 * 1e3;
    cachedScheduleList = { expiresAt: Date.now() + listTtlMs, hasNearTermTbd, games: combined };
    return combined;
  }
  async function fetchEspnInjuriesByName(forceRefresh = false) {
    const map = new Map();
    try {
      const data = await deps.cachedFetchJson("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries", 20 * 60 * 1e3, {}, 5500, forceRefresh);
      const teamsArr = Array.isArray(data?.injuries) ? data.injuries : [];
      for (const tBlock of teamsArr) {
        const items = Array.isArray(tBlock?.injuries) ? tBlock.injuries : [];
        for (const inj of items) {
          const dispName = String(inj?.athlete?.displayName || "").trim();
          if (!dispName) continue;
          const status = String(inj?.status || "").trim();
          const cleanField = (val) => {
            const s = String(val || "").trim();
            return /^not\s+specified$/i.test(s) ? "" : s;
          };
          const typeDesc = cleanField(inj?.details?.type);
          const sideDesc = cleanField(inj?.details?.side);
          const detailDesc = cleanField(inj?.details?.detail);
          const returnDate = cleanField(inj?.details?.returnDate);
          const comment = String(
            inj?.shortComment ||
            inj?.athlete?.notes?.items?.[0]?.headline ||
            inj?.details?.fantasyStatus?.description ||
            ""
          ).trim();

          const baseDetail = [sideDesc, typeDesc, detailDesc].filter(Boolean).join(" ").trim();
          let combinedDetail = baseDetail;
          if (comment) {
            combinedDetail = combinedDetail ? `${combinedDetail} (${comment})` : comment;
          }
          if (returnDate) {
            combinedDetail = combinedDetail ? `${combinedDetail} [Regreso est: ${returnDate}]` : `Regreso est: ${returnDate}`;
          }
          map.set(normalizePlain(dispName), { status, detail: combinedDetail });
        }
      }
    } catch {
    }
    return map;
  }
  async function resolveEspnEventIdForGame(gameDate, awayAbbr, homeAbbr, forceRefresh = false) {
    if (!gameDate || !awayAbbr || !homeAbbr) return "";
    try {
      const yyyymmdd = String(gameDate).slice(0, 10).replace(/-/g, "");
      if (!/^\d{8}$/.test(yyyymmdd)) return "";
      const sb = await deps.cachedFetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${yyyymmdd}`, 15 * 60 * 1e3, {}, 5500, forceRefresh);
      const events = Array.isArray(sb?.events) ? sb.events : [];
      for (const ev of events) {
        const comp = ev?.competitions?.[0];
        const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
        const h = normalizeEspnTeamAbbr(competitors.find((c) => c?.homeAway === "home")?.team?.abbreviation || "");
        const a = normalizeEspnTeamAbbr(competitors.find((c) => c?.homeAway === "away")?.team?.abbreviation || "");
        if (h === homeAbbr && a === awayAbbr && ev?.id) {
          return String(ev.id);
        }
      }
    } catch {
    }
    return "";
  }
  async function resolveTeamNextGameInfo(params) {
    const { currentEventId, teamObj, recordAfter, fullTeams, gameDate, seasonLabel, scheduleGames, forceRefresh } = params;
    const abbr = teamObj.abbreviation;
    const findTeamIdByAbbr = (targetAbbr) => fullTeams.find((t) => t.abbreviation === targetAbbr)?.id;
    const confPeers = fullTeams.filter((t) => t.conference === teamObj.conference).map((t) => {
      const logs = t.games.filter((g) => g.seasonLabel === seasonLabel && g.date.slice(0, 10) <= gameDate).sort((a, b) => b.date.localeCompare(a.date));
      const w = logs.filter((g) => g.result === "W").length;
      const l = logs.length - w;
      const gp = w + l;
      const pct = gp > 0 ? w / gp : 0;
      const diffSum = logs.reduce((s, g) => s + g.differential, 0);
      return { abbr: t.abbreviation, w, l, gp, pct, avgDiff: gp > 0 ? diffSum / gp : 0, logs };
    }).sort((a, b) => b.pct - a.pct || b.w - a.w || b.avgDiff - a.avgDiff);
    const peerIdx = confPeers.findIndex((p) => p.abbr === abbr);
    const conferenceRank = peerIdx >= 0 ? peerIdx + 1 : teamObj.playoffSeed || 1;
    const myLogs = peerIdx >= 0 ? confPeers[peerIdx].logs : teamObj.games.filter((g) => g.seasonLabel === seasonLabel && g.date.slice(0, 10) <= gameDate).sort((a, b) => b.date.localeCompare(a.date));
    let streakCode = teamObj.streakCode || "\u2014";
    if (myLogs.length > 0) {
      const firstRes = myLogs[0].result;
      let count = 0;
      for (const lg of myLogs) {
        if (lg.result === firstRes) count++;
        else break;
      }
      streakCode = `${firstRes}${count}`;
    }
    const futureTeamLogs = teamObj.games.filter((g) => g.seasonLabel === seasonLabel && g.eventId !== currentEventId && g.date.slice(0, 10) > gameDate).sort((a, b) => a.date.localeCompare(b.date));
    const nextFromSchedule = scheduleGames.find((sg) => sg.gameId !== currentEventId && sg.dateIso > gameDate && (sg.awayAbbr === abbr || sg.homeAbbr === abbr));
    if (futureTeamLogs.length > 0) {
      const nl = futureTeamLogs[0];
      const nlDate = nl.date.slice(0, 10);
      const matchedSched = scheduleGames.find((sg) => sg.gameId === nl.eventId || sg.dateIso === nlDate && (sg.awayAbbr === abbr || sg.homeAbbr === abbr));
      const hostAbbr = nl.isHome ? abbr : nl.opponentAbbr;
      const hostArena = NBA_TEAM_ARENAS[hostAbbr];
      const dtFmt = formatSpanishScheduleDateTime(nlDate, matchedSched?.dateTimeUtc);
      const fatigue = computeNextGameFatigue(gameDate, nlDate);
      return { hasScheduledGame: true, record: recordAfter, conference: teamObj.conference, conferenceRank, streakCode, opponentAbbr: nl.opponentAbbr, opponentName: NBA_TEAMS_MAP[nl.opponentAbbr]?.name || nl.opponentName || nl.opponentAbbr, opponentTeamId: findTeamIdByAbbr(nl.opponentAbbr), isHome: nl.isHome, dateIso: nlDate, dateFormatted: dtFmt.dateFormatted, timeFormatted: dtFmt.timeFormatted, arenaName: matchedSched?.arenaName || hostArena?.arenaName || `Pabell\xF3n ${hostAbbr}`, arenaCity: matchedSched?.arenaCity || hostArena?.arenaCity || "", ...fatigue };
    }
    if (nextFromSchedule) {
      const isHome = nextFromSchedule.homeAbbr === abbr;
      const oppAbbr = isHome ? nextFromSchedule.awayAbbr : nextFromSchedule.homeAbbr;
      const dtFmt = formatSpanishScheduleDateTime(nextFromSchedule.dateIso, nextFromSchedule.dateTimeUtc);
      const fatigue = computeNextGameFatigue(gameDate, nextFromSchedule.dateIso);
      return { hasScheduledGame: true, record: recordAfter, conference: teamObj.conference, conferenceRank, streakCode, opponentAbbr: oppAbbr, opponentName: NBA_TEAMS_MAP[oppAbbr]?.name || oppAbbr, opponentTeamId: findTeamIdByAbbr(oppAbbr), isHome, dateIso: nextFromSchedule.dateIso, dateFormatted: dtFmt.dateFormatted, timeFormatted: dtFmt.timeFormatted, arenaName: nextFromSchedule.arenaName, arenaCity: nextFromSchedule.arenaCity, ...fatigue };
    }
    const espnId = ESPN_TEAM_IDS[abbr];
    if (espnId && seasonLabel === "2026-27") {
      try {
        const espnSched = await deps.cachedFetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${espnId}/schedule`, 2 * 60 * 60 * 1e3, {}, 5500, forceRefresh);
        const events = Array.isArray(espnSched?.events) ? espnSched.events : [];
        for (const ev of events) {
          const evUtc = String(ev?.date || "").trim();
          const evIso = evUtc.includes("T") ? utcToEasternDateIso(evUtc) || evUtc.slice(0, 10) : evUtc.slice(0, 10);
          if (!evIso || evIso <= gameDate) continue;
          const comp = ev?.competitions?.[0];
          const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
          const meComp = competitors.find((c) => normalizeEspnTeamAbbr(c?.team?.abbreviation || "") === abbr);
          const oppComp = competitors.find((c) => normalizeEspnTeamAbbr(c?.team?.abbreviation || "") !== abbr);
          if (!oppComp) continue;
          const oppAbbr = normalizeEspnTeamAbbr(oppComp?.team?.abbreviation || "NBA");
          const isHome = meComp?.homeAway === "home";
          const hostAbbr = isHome ? abbr : oppAbbr;
          const hostArena = NBA_TEAM_ARENAS[hostAbbr];
          const venueName = String(comp?.venue?.fullName || "").trim() || hostArena?.arenaName || `Pabell\xF3n ${hostAbbr}`;
          const venueCity = String(comp?.venue?.address?.city || "").trim() || hostArena?.arenaCity || "";
          const dtFmt = formatSpanishScheduleDateTime(evIso, evUtc);
          const fatigue = computeNextGameFatigue(gameDate, evIso);
          return { hasScheduledGame: true, record: recordAfter, conference: teamObj.conference, conferenceRank, streakCode, opponentAbbr: oppAbbr, opponentName: NBA_TEAMS_MAP[oppAbbr]?.name || String(oppComp?.team?.displayName || oppAbbr), opponentTeamId: findTeamIdByAbbr(oppAbbr), isHome, dateIso: evIso, dateFormatted: dtFmt.dateFormatted, timeFormatted: dtFmt.timeFormatted, arenaName: venueName, arenaCity: venueCity, ...fatigue };
        }
      } catch {
      }
    }
    const emptyFatigue = computeNextGameFatigue(gameDate, void 0);
    return { hasScheduledGame: false, record: recordAfter, conference: teamObj.conference, conferenceRank, streakCode, opponentAbbr: "", opponentName: "Calendario regular completado en este tramo", isHome: true, dateFormatted: "Sin pr\xF3ximo encuentro programado", timeFormatted: "\u2014", arenaName: NBA_TEAM_ARENAS[abbr]?.arenaName || "", arenaCity: NBA_TEAM_ARENAS[abbr]?.arenaCity || "", ...emptyFatigue };
  }

  async function fetchLiveTeamHeadCoaches(teamAbbrs: string[] = [], gameDateIso = "", forceRefresh = false): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (!Array.isArray(teamAbbrs) || teamAbbrs.length === 0) return result;
    if (gameDateIso && /^\d{4}-\d{2}-\d{2}$/.test(String(gameDateIso).trim())) {
      const todayIso = getEasternTodayIso();
      const diffMs = Math.abs(Date.parse(`${todayIso}T12:00:00Z`) - Date.parse(`${String(gameDateIso).trim()}T12:00:00Z`));
      const diffDays = Number.isFinite(diffMs) ? diffMs / (24 * 60 * 60 * 1e3) : 999;
      if (diffDays > 21) return result;
    }
    const uniqueAbbrs = Array.from(new Set(teamAbbrs.map((a) => String(a || "").toUpperCase().trim()).filter(Boolean)));
    const settled = await Promise.allSettled(
      uniqueAbbrs.map(async (abbr) => {
        const meta = NBA_TEAMS_MAP[abbr];
        const espnKey = meta?.espnId || meta?.espnSlug || ESPN_TEAM_IDS[abbr];
        if (!espnKey) return null;
        const data = await deps.cachedFetchJson(
          `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${espnKey}/roster`,
          6 * 60 * 60 * 1e3,
          {},
          3200,
          forceRefresh
        );
        const coachList = Array.isArray(data?.coach) ? data.coach : [];
        const head = coachList[0];
        if (!head) return null;
        const fullName = [String(head.firstName || "").trim(), String(head.lastName || "").trim()].filter(Boolean).join(" ").trim();
        return fullName ? [abbr, fullName] : null;
      })
    );
    for (const item of settled) {
      if (item.status === "fulfilled" && Array.isArray(item.value)) {
        result.set(item.value[0], item.value[1]);
      }
    }
    return result;
  }

  return {
    fetchLivePressContext,
    fetchEspnFullGameRecap,
    fetchNbaOfficialBlueprintAndMatchups,
    fetchSlateEspnFullRecaps,
    fetchLeagueScheduleGames,
    fetchEspnInjuriesByName,
    fetchLiveTeamHeadCoaches,
    resolveEspnEventIdForGame,
    resolveTeamNextGameInfo,
  };
}

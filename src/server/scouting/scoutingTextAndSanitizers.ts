// @ts-nocheck
import {
  getDefendingChampionForSeason,
  normalizePlain,
  round1,
  type DefendingChampionContext,
} from "./scoutingConstants.ts";
import { readNbaBiosSnapshotFromDisk } from "../nbaSnapshotStore.ts";

const KNOWN_NBA_COACH_NAMES = ["Tom Thibodeau", "Coach Thibs", "Thibodeau", "Thibs", "Mike Brown", "Joe Mazzulla", "Mazzulla", "Kenny Atkinson", "JB Bickerstaff", "J.B. Bickerstaff", "Bickerstaff", "Erik Spoelstra", "Spoelstra", "Rick Carlisle", "Carlisle", "Nick Nurse", "Doc Rivers", "Billy Donovan", "Jamahl Mosley", "Quin Snyder", "Charles Lee", "Jordi Fern\xE1ndez", "Jordi Fernandez", "Darko Rajakovic", "Darko Rajakovi\u0107", "Rajakovic", "Rajakovi\u0107", "Brian Keefe", "Mark Daigneault", "Daigneault", "Chris Finch", "JJ Redick", "J.J. Redick", "Redick", "Steve Kerr", "Tyronn Lue", "Ty Lue", "Ime Udoka", "Udoka", "Jason Kidd", "Michael Malone", "Mike Malone", "David Adelman", "Taylor Jenkins", "Tuomas Iisalo", "Iisalo", "Mike Budenholzer", "Budenholzer", "Frank Vogel", "Darvin Ham", "Monty Williams", "Adrian Griffin", "Jacque Vaughn", "Gregg Popovich", "Popovich", "Mitch Johnson", "Willie Green", "Will Hardy", "Chauncey Billups", "Doug Christie", "Jordan Ott", "James Borrego", "Terry Stotts", "Tiago Splitter", "Sam Cassell", "Micah Nori", "Chris Quinn", "Jeff Van Gundy", "Stan Van Gundy", "Brad Stevens", "Pat Riley", "Leon Rose", "Rob Pelinka", "Sam Presti", "Daryl Morey", "Masai Ujiri", "Danny Ainge"].sort((a, b) => b.length - a.length);
const NBA_TEAM_SAFE_TOKENS = ["atlanta", "hawks", "atl", "boston", "celtics", "bos", "brooklyn", "nets", "bkn", "charlotte", "hornets", "cha", "chicago", "bulls", "chi", "cleveland", "cavaliers", "cavs", "cle", "dallas", "mavericks", "mavs", "dal", "denver", "nuggets", "den", "detroit", "pistons", "det", "golden state", "warriors", "gsw", "houston", "rockets", "hou", "indiana", "pacers", "ind", "los angeles", "clippers", "lakers", "lac", "lal", "memphis", "grizzlies", "mem", "miami", "heat", "mia", "milwaukee", "bucks", "mil", "minnesota", "timberwolves", "wolves", "min", "new orleans", "pelicans", "nop", "new york", "knicks", "nyk", "oklahoma city", "thunder", "okc", "orlando", "magic", "orl", "philadelphia", "sixers", "76ers", "phi", "phoenix", "suns", "phx", "portland", "trail blazers", "blazers", "por", "sacramento", "kings", "sac", "san antonio", "spurs", "sas", "toronto", "raptors", "tor", "utah", "jazz", "uta", "washington", "wizards", "was", "nba"];
function buildVerifiedPlayerTokenSet(playerNames) {
  const set = new Set();
  const suffixes = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv"]);
  for (const raw of playerNames) {
    const clean = normalizePlain(raw);
    if (!clean) continue;
    set.add(clean);
    const parts = clean.split(/\s+/).filter((w) => w.length >= 3 && !suffixes.has(w));
    for (const part of parts) {
      set.add(part);
    }
  }
  return set;
}
function preserveCasePhrase(referenceMatch, lowerPhrase) {
  const trimmed = referenceMatch.trimStart();
  if (/^[A-ZÁÉÍÓÚÑ]/.test(trimmed)) {
    return lowerPhrase.charAt(0).toUpperCase() + lowerPhrase.slice(1);
  }
  return lowerPhrase;
}
export function sanitizeUnverifiedCoachClaims(text, verifiedPlayerNames = [], verifiedCoachNames = [], verifiedSourceText = "") {
  if (!text) return text;
  const playerTokens = buildVerifiedPlayerTokenSet(verifiedPlayerNames);
  const coachTokens = buildVerifiedPlayerTokenSet(verifiedCoachNames.flatMap((c) => [c, String(c || "").replace(/\./g, "")]));
  const normSourceText = normalizePlain(String(verifiedSourceText || "")).replace(/\./g, "");
  const teamTokens = new Set(NBA_TEAM_SAFE_TOKENS.map((t) => normalizePlain(t)));
  const isVerifiedCoachInSource = (normCandidate) => {
    if (!normCandidate) return false;
    const flat = normCandidate.replace(/\./g, "");
    if (coachTokens.has(normCandidate) || coachTokens.has(flat)) return true;
    if (normSourceText && flat.length >= 4) {
      const escaped = flat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(normSourceText)) {
        return true;
      }
    }
    return false;
  };
  const isVerifiedPlayerOrTeam = (candidate) => {
    const norm = normalizePlain(candidate.replace(/\*/g, "")).replace(/^(?:los|las|el|la|de|del)\s+/, "");
    if (!norm) return true;
    if (playerTokens.has(norm) || teamTokens.has(norm) || isVerifiedCoachInSource(norm)) return true;
    for (const t of teamTokens) {
      if (t.length >= 4 && norm.includes(t)) return true;
    }
    return false;
  };
  let out = text;
  out = out.replace(/\b([Ee]l|[Ss]u)\s+(?:[Ee]ntrenador(?:\s+jefe)?|[Tt]écnico|[Pp]reparador)\s+de\s+((?:los\s+|las\s+)?[\p{L}\d\s]{2,26}?),\s*([A-ZÁÉÍÓÚÑ][\p{L}.'-]+(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}.'-]+){0,2})\s*,?/gu, (match, determiner, teamPhrase, person) => {
    if (isVerifiedPlayerOrTeam(person)) return match;
    return `${preserveCasePhrase(determiner, "el cuerpo t\xE9cnico")} de ${teamPhrase.trim()}`;
  });
  out = out.replace(/\b([Ee]l|[Ss]u)\s+(?:[Ee]ntrenador(?:\s+jefe)?|[Tt]écnico|[Pp]reparador)\s+([A-ZÁÉÍÓÚÑ][\p{L}.'-]+(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}.'-]+){0,2})/gu, (match, determiner, person) => {
    if (isVerifiedPlayerOrTeam(person)) return match;
    return preserveCasePhrase(determiner, "el cuerpo t\xE9cnico");
  });
  out = out.replace(/\b([Ll]a\s+pizarra\s+de)\s+([A-ZÁÉÍÓÚÑ][\p{L}.'-]+(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}.'-]+){0,2})/gu, (match, prefix, entity) => {
    if (isVerifiedPlayerOrTeam(entity)) return match;
    return preserveCasePhrase(prefix, "la pizarra t\xE9cnica");
  }).replace(/\b([Ee]l\s+banquillo\s+de)\s+([A-ZÁÉÍÓÚÑ][\p{L}.'-]+(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}.'-]+){0,2})/gu, (match, prefix, entity) => {
    if (isVerifiedPlayerOrTeam(entity)) return match;
    return preserveCasePhrase(prefix, "el cuerpo t\xE9cnico");
  }).replace(/\b([Ll]os\s+(?:hombres|pupilos|chicos)\s+de)\s+([A-ZÁÉÍÓÚÑ][\p{L}.'-]+(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}.'-]+){0,2})/gu, (match, prefix, entity) => {
    if (isVerifiedPlayerOrTeam(entity)) return match;
    return preserveCasePhrase(prefix, "el conjunto");
  });
  const leftBound = "(?<![\\p{L}\\p{N}])";
  const rightBound = "(?![\\p{L}\\p{N}])";
  for (const coach of KNOWN_NBA_COACH_NAMES) {
    const normCoach = normalizePlain(coach);
    if (!normCoach || playerTokens.has(normCoach) || isVerifiedCoachInSource(normCoach)) continue;
    const escaped = coach.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(?:el\\s+|su\\s+)?(?:entrenador|t\xE9cnico|preparador)(?:\\s+jefe)?\\s+${escaped}${rightBound}`, "giu"), (m) => preserveCasePhrase(m, "el cuerpo t\xE9cnico")).replace(new RegExp(`la\\s+pizarra\\s+de\\s+${escaped}${rightBound}`, "giu"), (m) => preserveCasePhrase(m, "la pizarra t\xE9cnica")).replace(new RegExp(`el\\s+banquillo\\s+de\\s+${escaped}${rightBound}`, "giu"), (m) => preserveCasePhrase(m, "el cuerpo t\xE9cnico")).replace(new RegExp(`el\\s+sistema\\s+de\\s+${escaped}${rightBound}`, "giu"), (m) => preserveCasePhrase(m, "el planteamiento t\xE1ctico")).replace(new RegExp(`bajo\\s+(?:las\\s+\xF3rdenes|la\\s+batuta|el\\s+mando|la\\s+direcci\xF3n)\\s+de\\s+${escaped}${rightBound}`, "giu"), (m) => preserveCasePhrase(m, "bajo la direcci\xF3n t\xE9cnica")).replace(new RegExp(`dirigidos\\s+por\\s+${escaped}${rightBound}`, "giu"), (m) => preserveCasePhrase(m, "desde la direcci\xF3n t\xE9cnica")).replace(new RegExp(`los\\s+(?:hombres|pupilos|chicos)\\s+de\\s+${escaped}${rightBound}`, "giu"), (m) => preserveCasePhrase(m, "el conjunto")).replace(new RegExp(`los\\s+de\\s+${escaped}${rightBound}`, "giu"), (m) => preserveCasePhrase(m, "el bloque")).replace(new RegExp(`${leftBound}${escaped}${rightBound}`, "giu"), (m) => preserveCasePhrase(m, "la direcci\xF3n t\xE9cnica"));
  }
  return sanitizeEditorialSpanishGrammar(out);
}
function normalizeClockForCompare(clockStr) {
  const parts = String(clockStr || "").trim().split(":");
  if (parts.length !== 2) return "";
  return `${Number(parts[0]) || 0}:${String(Number(parts[1]) || 0).padStart(2, "0")}`;
}
function toDiacriticInsensitivePattern(word) {
  const map = {
    a: "[aáàäâ]",
    e: "[eéèëê]",
    i: "[iíìïî]",
    o: "[oóòöô]",
    u: "[uúùüû]",
    c: "[cćčç]",
    n: "[nñ]",
    s: "[sš]",
    z: "[zž]",
  };
  return Array.from(normalizePlain(word))
    .map((ch) => map[ch] || ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("");
}
export function reconcileVerifiedFoulOutTimings(text, verifiedFoulOuts = []) {
  if (!text) return text;
  let out = String(text);

  const timingTailPattern =
    `(?:en\\s+el\\s+(?:primer|segundo|tercer|cuarto|último|[1-4]Q|OT\\d*|pr[oó]rroga(?:\\s*\\d+)?)\\s*(?:periodo|cuarto)?\\s*(?:,\\s*)?)?(?:faltando|a\\s+falta\\s+de|con|a)\\s+(\\d{1,2}:\\d{2})(?:\\s*(?:para\\s+(?:la\\s+conclusi[oó]n|el\\s+final|el\\s+cierre)|del\\s+(?:partido|cuarto|encuentro|choque|final)|por\\s+jugar))?`;

  for (const fo of verifiedFoulOuts) {
    const period = String(fo?.foulOutPeriod || "").trim();
    const clock = String(fo?.foulOutClock || "").trim();
    const normClockExpected = normalizeClockForCompare(clock);
    const fullNorm = normalizePlain(fo?.name || "");
    if (!fullNorm || !period || !normClockExpected) continue;
    const parts = fullNorm.split(/\s+/).filter((p) => p.length >= 2);
    const suffixes = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv"]);
    const nonSuffixParts = parts.filter((p) => !suffixes.has(p));
    const lastName = nonSuffixParts[nonSuffixParts.length - 1] || parts[parts.length - 1] || fullNorm;
    const escapedLast = toDiacriticInsensitivePattern(lastName);
    const clauseRx = new RegExp(
      `(${escapedLast}[^.!?\n]{0,140}?(?:expuls|seis\\s+faltas|6\\s+faltas|sexta\\s+falta|l[ií]mite\\s+de\\s+faltas)[^.!?\n]{0,100}?)(${timingTailPattern})`,
      "giu"
    );
    out = out.replace(clauseRx, (match, lead, _timingPhrase, foundClock) => {
      if (normalizeClockForCompare(foundClock) === normClockExpected) {
        return match;
      }
      return `${lead}en el ${period} faltando ${clock}`;
    });
    const preClauseRx = new RegExp(
      `((?:la\\s+expulsi[oó]n(?:\\s+por\\s+(?:seis|6)\\s+faltas)?\\s+de|expulsad[oa]\\s+por\\s+(?:seis|6)\\s+faltas[^.!?\n]{0,40})[^.!?\n]{0,90}?${escapedLast}[^.!?\n]{0,50}?)(${timingTailPattern})`,
      "giu"
    );
    out = out.replace(preClauseRx, (match, lead, _timingPhrase, foundClock) => {
      if (normalizeClockForCompare(foundClock) === normClockExpected) {
        return match;
      }
      return `${lead}en el ${period} faltando ${clock}`;
    });
  }

  out = out.replace(
    /((?:expulsad[oa]s?\s+(?:por\s+(?:seis|6)\s+faltas|por\s+acumulaci[oó]n\s+de\s+faltas)|la\s+expulsi[oó]n(?:\s+por\s+(?:seis|6)\s+faltas)?\s+de)[^.!?\n]{0,110}?)\s+(?:en\s+el\s+(?:primer|segundo|tercer|cuarto|último|[1-4]Q|OT\d*|pr[oó]rroga(?:\s*\d+)?)\s*(?:periodo|cuarto)?\s*(?:,\s*)?)?(?:faltando|a\s+falta\s+de|con|a)\s+(\d{1,2}):(\d{2})(?:\s*(?:para\s+(?:la\s+conclusi[oó]n|el\s+final|el\s+cierre)|del\s+(?:partido|cuarto|encuentro|choque|final)|por\s+jugar))?/giu,
    (full, prefix, mmStr) => {
      const mm = Number(mmStr) || 0;
      if (mm > 12) return prefix.trimEnd();
      return full;
    }
  );
  return out;
}
export function stripUnverifiedMetaDisclaimers(text) {
  if (!text) return text;
  const trimmed = String(text).trim();
  if (!trimmed || /^(?:ningun[ao]|no aplica|n\/a|none)\.?$/i.test(trimmed)) {
    return text;
  }
  return String(text)
    .replace(
      /(?:^|\s+)(?:NINGUNA|Ninguna)\s+otra\s+informaci[oó]n(?:\s+(?:sobre|acerca\s+de|respecto\s+a))?[^.!?\n]*(?:[.!?]|$)/gu,
      " "
    )
    .replace(
      /(?:^|\s+)(?:No\s+se\s+(?:ha(?:n)?|dispone\s+de|cuenta\s+con)\s+(?:verificado|confirmado|encontrado|documentado)\s+(?:ninguna\s+otra\s+informaci[oó]n|otros?\s+(?:ajustes?|detalles?|datos?|emparejamientos?)|informaci[oó]n\s+adicional)|No\s+consta(?:n)?\s+(?:otra\s+)?informaci[oó]n\s+(?:adicional\s+)?verificada|Sin\s+(?:otra|m[aá]s)\s+informaci[oó]n\s+(?:adicional\s+)?verificada|Ning[úu]n\s+otro\s+ajuste\s+(?:t[áa]ctico|defensivo|de\s+zona|de\s+blitz)[^.!?\n]*(?:ha\s+sido\s+verificad[oa]|consta\s+verificad[oa]))[^.!?\n]*(?:[.!?]|$)/giu,
      " "
    )
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function normalizeEditorialParagraphBreaks(text) {
  if (!text) return text;
  const normalized = String(text).replace(/\r\n?/g, "\n").trim();
  if (!normalized) return "";
  if (normalized.includes("\n\n")) {
    return normalized.replace(/\n{3,}/g, "\n\n").trim();
  }
  const lines = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 2) {
    return lines.join("\n\n");
  }
  return normalized;
}

export function buildGameRosterJerseyEntries(report: any) {
  const entries: Array<{ jersey: string; name: string; teamAbbr: string }> = [];
  const seen = new Set<string>();
  const addSide = (side: any) => {
    if (!side) return;
    const teamAbbr = String(side.abbr || "").toUpperCase();
    const list = [
      ...(Array.isArray(side.starters) ? side.starters : []),
      ...(Array.isArray(side.bench) ? side.bench : []),
      ...(Array.isArray(side.absencesAndDnp) ? side.absencesAndDnp : []),
    ];
    for (const p of list) {
      const jersey = String(p?.jersey ?? "").replace(/^#/, "").trim();
      const name = String(p?.name ?? "").trim();
      if (!jersey || !/^\d{1,2}$/.test(jersey) || !name) continue;
      const key = `${teamAbbr}:${jersey}:${name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({ jersey, name, teamAbbr });
    }
  };
  addSide(report?.away);
  addSide(report?.home);

  const buildTeamTerms = (side: any) => {
    const abbr = String(side?.abbr || "").toLowerCase();
    const shortName = normalizePlain(side?.shortName || "");
    const fullName = normalizePlain(side?.name || "");
    const cityName = fullName && shortName && fullName.endsWith(shortName)
      ? fullName.slice(0, fullName.length - shortName.length).trim()
      : "";
    return Array.from(new Set([abbr, shortName, fullName, cityName].filter((t) => t && t.length >= 2)));
  };

  return {
    entries,
    teamAliases: {
      awayAbbr: String(report?.away?.abbr || "").toUpperCase(),
      awayTerms: buildTeamTerms(report?.away),
      homeAbbr: String(report?.home?.abbr || "").toUpperCase(),
      homeTerms: buildTeamTerms(report?.home),
    },
  };
}

export function resolveBareJerseysInNarrative(
  text: string,
  rosterEntries: Array<{ jersey: string; name: string; teamAbbr: string }>,
  teamAliases: { awayAbbr: string; awayTerms: string[]; homeAbbr: string; homeTerms: string[] }
): string {
  if (!text || !Array.isArray(rosterEntries) || rosterEntries.length === 0) {
    return text;
  }

  const byJersey = new Map<string, Array<{ jersey: string; name: string; teamAbbr: string }>>();
  const allPlayerNameTokens = new Set<string>();
  for (const entry of rosterEntries) {
    const j = String(entry.jersey || "").trim();
    if (!j) continue;
    const list = byJersey.get(j) || [];
    list.push(entry);
    byJersey.set(j, list);
    for (const part of normalizePlain(entry.name).split(/\s+/)) {
      if (part.length >= 2) allPlayerNameTokens.add(part);
    }
  }

  const findTeamInSnippet = (snippet: string, preferClosestToEnd = false): string | null => {
    const norm = normalizePlain(snippet);
    if (!norm) return null;
    const scoreTerms = (terms: string[]) => {
      let bestPos = -1;
      let hits = 0;
      for (const term of terms) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const rx = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu");
        let m: RegExpExecArray | null;
        while ((m = rx.exec(norm)) !== null) {
          hits += 1;
          if (m.index > bestPos) bestPos = m.index;
        }
      }
      return { hits, bestPos };
    };
    const awayRes = scoreTerms(teamAliases.awayTerms);
    const homeRes = scoreTerms(teamAliases.homeTerms);
    if (awayRes.hits > 0 && homeRes.hits === 0) return teamAliases.awayAbbr;
    if (homeRes.hits > 0 && awayRes.hits === 0) return teamAliases.homeAbbr;
    if (awayRes.hits > 0 && homeRes.hits > 0) {
      if (preferClosestToEnd) {
        return awayRes.bestPos >= homeRes.bestPos ? teamAliases.awayAbbr : teamAliases.homeAbbr;
      }
      return null;
    }
    return null;
  };

  const source = String(text);
  const rx = /(^|[^\p{L}\p{N}/&#])(?:(el|al|del)\s+)?#(\d{1,2})(?![\d%])/giu;
  let result = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = rx.exec(source)) !== null) {
    const leadChar = match[1] || "";
    const article = match[2] || "";
    const jerseyNum = match[3];
    const hashPos = match.index + leadChar.length + (article ? article.length + 1 : 0);
    const afterStart = match.index + match[0].length;
    const beforeSlice = source.slice(Math.max(0, hashPos - 28), hashPos).toLowerCase();
    const afterSlice = source.slice(afterStart, Math.min(source.length, afterStart + 45));

    // Skip non-player hash tokens like "Top #1", "pick #3", "nº #2", "puesto #1"
    if (/(?:top|pick|puesto|rango|rank|n[º°]|n[úu]mero|ronda|semana|jornada|seed|momento)\s*$/iu.test(beforeSlice)) {
      continue;
    }

    // Check if already followed by a player's name (e.g., "#3 Keyonte George")
    const nextWordMatch = /^\s+(?:\*{1,2})?([\p{L}'-]{2,})/u.exec(afterSlice);
    if (nextWordMatch) {
      const nextWordNorm = normalizePlain(nextWordMatch[1]);
      if (allPlayerNameTokens.has(nextWordNorm)) {
        continue;
      }
    }

    const candidates = byJersey.get(jerseyNum) || [];
    if (candidates.length === 0) {
      continue;
    }

    let picked = candidates.length === 1 ? candidates[0] : null;
    if (!picked) {
      // 1. Check immediate clause around the bare jersey (up to comma/period)
      const prevClauseBreak = Math.max(
        source.lastIndexOf(".", hashPos),
        source.lastIndexOf(",", hashPos),
        source.lastIndexOf(";", hashPos),
        source.lastIndexOf("\n", hashPos)
      );
      const nextClauseBreakRaw = [
        source.indexOf(".", afterStart),
        source.indexOf(",", afterStart),
        source.indexOf(";", afterStart),
        source.indexOf("\n", afterStart),
      ].filter((idx) => idx !== -1);
      const nextClauseBreak = nextClauseBreakRaw.length > 0 ? Math.min(...nextClauseBreakRaw) : source.length;

      let resolvedTeam = findTeamInSnippet(source.slice(prevClauseBreak + 1, nextClauseBreak), true);
      if (!resolvedTeam) {
        // 2. Check full sentence
        const prevSentBreak = Math.max(
          source.lastIndexOf(".", hashPos),
          source.lastIndexOf("!", hashPos),
          source.lastIndexOf("?", hashPos),
          source.lastIndexOf("\n", hashPos)
        );
        const nextSentRaw = [
          source.indexOf(".", afterStart),
          source.indexOf("!", afterStart),
          source.indexOf("?", afterStart),
          source.indexOf("\n", afterStart),
        ].filter((idx) => idx !== -1);
        const nextSentBreak = nextSentRaw.length > 0 ? Math.min(...nextSentRaw) : source.length;
        resolvedTeam = findTeamInSnippet(source.slice(prevSentBreak + 1, nextSentBreak), false);
      }
      if (!resolvedTeam) {
        // 3. Fallback to most recent team mention in previous 240 chars
        resolvedTeam = findTeamInSnippet(source.slice(Math.max(0, hashPos - 240), hashPos), true);
      }
      if (resolvedTeam) {
        picked = candidates.find((c) => c.teamAbbr === resolvedTeam) || null;
      }
    }

    if (!picked) {
      continue;
    }

    let replacementArticle = "";
    if (article) {
      const lowerArt = article.toLowerCase();
      if (lowerArt === "del") replacementArticle = article.charAt(0) === "D" ? "De " : "de ";
      else if (lowerArt === "al") replacementArticle = article.charAt(0) === "A" ? "A " : "a ";
      // "el #3" -> omit "el " so it reads "#3 Keyonte George" naturally
    }

    result += source.slice(lastIndex, match.index);
    result += `${leadChar}${replacementArticle}#${picked.jersey} ${picked.name}`;
    lastIndex = afterStart;
  }

  result += source.slice(lastIndex);
  return result;
}

function formatConvertedFeetToMetersEs(feetVal: number): string {
  const meters = feetVal * 0.3048;
  if (meters >= 10) {
    return `${Math.round(meters)} metros`;
  }
  const rounded = Number(meters.toFixed(1));
  return `${Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)} metros`;
}

/**
 * Corrige traducciones literales imposibles de pies (feet/ft) a metros en crónicas NBA.
 * Una cancha NBA mide 28.65 m (94 pies) de largo y la línea de triple está a 7.24 m (23.75 pies).
 * - Cualquier distancia de 29 a 94 metros en una jugada de pista es inequívocamente una
 *   traducción literal de pies (ej. "pase de 75 metros" <- "75-foot pass" -> "pase de 23 metros").
 * - En contexto de tiro/triple/suspensión (sin mencionar campo propio), 16 a 28.9 metros es
 *   también un calco directo de pies (ej. "triple de 27 metros" <- "27-foot 3-pointer" -> "8.2 metros").
 */
export function sanitizeImperialCourtDistancesEs(text: string): string {
  if (!text || !/\b\d{2}(?:[.,]\d+)?\s*metros\b/i.test(text)) return text;

  const shotContextRx =
    /\b(?:triple|triplazo|lanzamiento(?:\s+de\s+tres|\s+exterior|\s+lejano)?|tiro(?:\s+de\s+tres|\s+exterior|\s+en\s+suspensi[oó]n|\s+lejano|\s+de\s+media\s+distancia)?|suspensi[oó]n|step-?back|pull-?up|fadeaway|flotadora|bomba|gancho|bandeja|canasta)\b/i;
  const fullCourtHintRx =
    /\b(?:propia\s+pista|propio\s+campo|media\s+cancha|medio\s+campo|cancha\s+a\s+cancha|campo\s+a\s+campo|desde\s+su\s+(?:propio\s+)?aro|desde\s+su\s+zona)\b/i;

  return String(text).replace(
    /\b(\d{2}(?:[.,]\d+)?)\s*metros\b/giu,
    (match, numStr, offset, fullStr) => {
      const val = Number(String(numStr).replace(",", "."));
      if (!Number.isFinite(val)) return match;
      // 1) Físicamente imposible en una cancha NBA de 28.65 m (94 pies): 29..94 -> convertir desde pies
      if (val >= 29 && val <= 94) {
        return formatConvertedFeetToMetersEs(val);
      }
      // 2) Tiros/triples imposibles de 16..28.9 m (calco típico de "26-foot 3-pointer" -> "triple de 26 metros")
      if (val >= 16 && val < 29) {
        const beforeCtx = fullStr.slice(Math.max(0, offset - 42), offset);
        const afterCtx = fullStr.slice(offset + match.length, Math.min(fullStr.length, offset + match.length + 36));
        const aroundCtx = `${beforeCtx} ${afterCtx}`;
        if (shotContextRx.test(beforeCtx) && !fullCourtHintRx.test(aroundCtx)) {
          return formatConvertedFeetToMetersEs(val);
        }
      }
      return match;
    }
  );
}

export function sanitizeNarrativePayloadCourtDistances<T>(payload: T): T {
  if (!payload || typeof payload !== "object") return payload;
  const root: any = payload;
  const rootSeason: string | undefined =
    typeof root.seasonLabel === "string" ? root.seasonLabel : undefined;
  const rootDate: string | undefined =
    typeof root.date === "string"
      ? root.date
      : typeof root.selectedDate === "string"
      ? root.selectedDate
      : undefined;
  const isMultiGameChronicle = Array.isArray(root.dynamicSections);
  const rootHeaderCtx = isMultiGameChronicle
    ? ""
    : [
        typeof root.pressHeadline === "string" ? root.pressHeadline : "",
        typeof root.pressLead === "string" ? root.pressLead : "",
      ]
        .filter(Boolean)
        .join(" ");

  const visit = (node: any, sectionCtx?: string): any => {
    if (typeof node === "string") {
      let next = node;
      if (/\b\d{2}(?:[.,]\d+)?\s*metros\b/i.test(next)) {
        next = sanitizeImperialCourtDistancesEs(next);
      }
      if (/\b(?:vigentes?|actuales?|defensor(?:es)?)\b/i.test(next) && /\bcampe[oó]n(?:es)?\b/i.test(next)) {
        next = sanitizeUnverifiedDefendingChampionClaims(next, {
          seasonLabel: rootSeason,
          dateIso: rootDate,
          sectionContext: sectionCtx,
        });
      }
      if (/\b(?:doble|triple)[-\s]doble\b/i.test(next)) {
        next = sanitizeFalseDoubleTripleDoubleClaims(next);
      }
      if (/(?<![\p{L}])(?:memorables?|[eé]pic[oa]s?|hist[oó]ric[oa]s?|imperial(?:es)?|monumental(?:es)?|colosal(?:es)?|antol[oó]gic[oa]s?|apote[oó]sic[oa]s?|descomunal(?:es)?|tit[aá]nic[oa]s?)(?![\p{L}])/iu.test(next)) {
        next = sanitizeUnjustifiedHyperboleEs(next, sectionCtx);
      }
      if (
        /\[[^\]]+\]|\(\s*(?:pos(?:ici[oó]n)?|equipo)\s*:/i.test(next) ||
        /\b(?:ala-p[ií]vot|p[ií]vot|alero|escolta|base|interior|exterior)\b/i.test(next)
      ) {
        next = sanitizePlayerPositionClaimsEs(next);
      }
      if (
        /\b(?:respaldad[oa]s?|secundad[oa]s?|escoltad[oa]s?|acompa[ñn]ad[oa]s?|flanquead[oa]s?|apoyad[oa]s?)\s+por\b|\bcon\s+el\s+(?:respaldo|apoyo)\s+de\b/i.test(
          next
        )
      ) {
        next = sanitizeCrossTeamTeammateConflationEs(next, undefined, sectionCtx);
      }
      if (/\b(?:AT&T\s+Center|Staples\s+Center|FTX\s+Arena|American\s?Airlines\s+Arena|Amway\s+Center|Pepsi\s+Center|Chesapeake\s+Energy\s+Arena|Vivint(?:\s+Smart\s+Home)?\s+Arena|Rocket\s+Mortgage\s+FieldHouse|Quicken\s+Loans\s+Arena|Bankers\s+Life\s+Fieldhouse|Air\s+Canada\s+Centre|Verizon\s+Center|Oracle\s+Arena|Philips\s+Arena|Talking\s+Stick\s+Resort\s+Arena)\b/i.test(next)) {
        next = sanitizeOutdatedNbaArenaNamesEs(next);
      }
      return next;
    }
    if (Array.isArray(node)) {
      let changed = false;
      const nextArr = node.map((item) => {
        const nextItem = visit(item, sectionCtx);
        if (nextItem !== item) changed = true;
        return nextItem;
      });
      return changed ? nextArr : node;
    }
    if (node && typeof node === "object") {
      const isPanoramaNode =
        typeof node.kicker === "string" && /panorama/i.test(node.kicker);
      const localSectionCtx =
        typeof node.title === "string" && typeof node.body === "string"
          ? isPanoramaNode
            ? undefined
            : `${node.title} ${node.body}`
          : sectionCtx;
      let changed = false;
      const nextObj: Record<string, any> = {};
      for (const [k, v] of Object.entries(node)) {
        if ((k === "nightQuotes" || k === "postgameQuotes") && Array.isArray(v)) {
          const filteredQuotes = v
            .filter((q: any) => q && typeof q.quoteEs === "string" && isValidDirectQuoteEs(q.quoteEs, q.speaker))
            .map((q: any) => visit(q, localSectionCtx));
          if (filteredQuotes.length !== v.length || filteredQuotes.some((item: any, idx: number) => item !== v[idx])) {
            changed = true;
          }
          nextObj[k] = filteredQuotes;
          continue;
        }
        const nextV = visit(v, localSectionCtx);
        if (nextV !== v) changed = true;
        nextObj[k] = nextV;
      }
      return changed ? nextObj : node;
    }
    return node;
  };
  return visit(payload, rootHeaderCtx || undefined) as T;
}

const SPANISH_SMALL_NUMBERS: Record<string, number> = {
  uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11,
  doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23,
  veinticuatro: 24, veinticinco: 25, treinta: 30,
};

function parseSpanishCountToken(raw: string): number | null {
  const clean = normalizePlain(raw);
  if (!clean) return null;
  if (/^\d{1,3}$/.test(clean)) return Number(clean);
  return SPANISH_SMALL_NUMBERS[clean] ?? null;
}

/**
 * Strips mathematically contradictory parenthetical scores placed immediately after
 * a peak deficit/lead statement (e.g. "llegó a perder por 11 puntos en el primer cuarto (18-27)"
 * where |18-27|=9 != 11, or "desventaja inicial de diez puntos en el primer cuarto (33-30)"
 * where |33-30|=3 != 10). Preserves matching scores like "perder por 9 puntos (18-27)".
 */
export function sanitizeInconsistentParentheticalMarginScores(text: string): string {
  if (!text) return text;
  const rx =
    /((?:desventaja(?:\s+(?:inicial|temprana|m[aá]xima|acumulada))?\s+de|ventaja(?:\s+(?:inicial|temprana|m[aá]xima|acumulada))?\s+de|(?:perder|caer|ceder|mandar|liderar|dominar|ganar)\s+por|verse(?:\s+hasta)?|abajo\s+por|arriba\s+por)\s+(?:hasta\s+)?(\d{1,2}|[a-záéíóúñ]{2,14})\s+(?:puntos|tantos)(?:\s+(?:abajo|arriba))?(?:\s+en\s+el\s+(?:primer|segundo|tercer|cuarto|[úu]ltimo|[1-4]Q)\s*(?:cuarto|periodo|parcial)?)?)\s*\(\s*(\d{1,3})\s*[-–—]\s*(\d{1,3})\s*\)/giu;
  return String(text).replace(rx, (full, leadPhrase, countToken, scoreAStr, scoreBStr) => {
    const claimedMargin = parseSpanishCountToken(countToken);
    if (claimedMargin === null || claimedMargin <= 0) return full;
    const a = Number(scoreAStr);
    const b = Number(scoreBStr);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return full;
    if (Math.abs(a - b) !== claimedMargin) {
      return leadPhrase;
    }
    return full;
  });
}

export interface DefendingChampionSanitizerContext {
  seasonLabel?: string | null;
  dateIso?: string | null;
  sectionContext?: string;
  teamAbbrsInMatch?: string[];
}

function textMentionsDefendingChampion(
  rawText: string,
  champ: DefendingChampionContext | null
): boolean {
  if (!rawText || !champ) return false;
  const norm = normalizePlain(rawText);
  if (!norm) return false;
  return champ.nbaChampionAliases.some((alias) => {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i").test(norm);
  });
}

function precedingSpanTargetsDifferentTeam(
  beforeText: string,
  champ: DefendingChampionContext | null
): boolean {
  if (!beforeText || !champ) return false;
  const tail = normalizePlain(beforeText.slice(-48));
  if (!tail) return false;
  const champAliasSet = new Set(champ.nbaChampionAliases.map((a) => normalizePlain(a)));
  if (champ.nbaChampionAliases.some((a) => tail.endsWith(normalizePlain(a)))) {
    return false;
  }
  for (const token of NBA_TEAM_SAFE_TOKENS) {
    if (token === "nba" || token.length < 3 || champAliasSet.has(token)) continue;
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])\\s*$`, "i").test(tail)) {
      return true;
    }
  }
  return false;
}

/**
 * Neutralizes MISATTRIBUTED "vigente(s) campeón(es)" / "actual(es) campeón(es)" / "campeón(es) defensor(es)"
 * epithets in NBA regular-season chronicles (e.g. calling Boston Celtics defending NBA champions in 2026-27
 * due to stale memory or conflating the Emirates NBA Cup with the NBA Championship).
 * PRESERVES those epithets when they genuinely refer to the verified defending NBA champion for that season
 * (e.g. New York Knicks in 2026-27, Oklahoma City Thunder in 2025-26, Boston Celtics in 2024-25),
 * as well as explicitly qualified titles like "vigentes campeones de la Copa NBA".
 */
export function sanitizeUnverifiedDefendingChampionClaims(
  text: string,
  ctx?: DefendingChampionSanitizerContext
): string {
  if (!text) return text;
  if (!/\bcampe[oó]n(?:es)?\b/i.test(text)) return text;

  const champ = getDefendingChampionForSeason(ctx?.seasonLabel, ctx?.dateIso);

  const preserveCase = (raw: string, replacement: string) => {
    const clean = raw.replace(/^\*\*+/, "").trimStart();
    if (/^[A-ZÁÉÍÓÚÑ]/.test(clean)) {
      return replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    return replacement;
  };

  // Negative lookahead: do NOT strip if explicitly qualified as Copa NBA / Conference / Division / Olympic / World champion
  const notQualifiedCup =
    "(?!\\s+(?:de\\s+la\\s+(?:Copa|NBA\\s+Cup|Emirates)|del\\s+(?:Este|Oeste)|de\\s+(?:conferencia|divisi[oó]n)|ol[ií]mpic|del\\s+mundo))";

  const pluralChampCore =
    "(?:(?:vigentes|actuales)\\s+campeones|campeones\\s+defensores)(?:\\s+de\\s+la\\s+NBA)?";
  const singularChampCore =
    "(?:(?:vigente|actual)\\s+campe[oó]n|campe[oó]n\\s+defensor)(?:\\s+de\\s+la\\s+NBA)?";

  const sanitizeParagraph = (para: string): string => {
    if (!/\bcampe[oó]n(?:es)?\b/i.test(para)) return para;

    let isChampAllowedHere = false;
    if (champ) {
      if (Array.isArray(ctx?.teamAbbrsInMatch) && ctx.teamAbbrsInMatch.length > 0) {
        isChampAllowedHere = ctx.teamAbbrsInMatch.some(
          (a) => String(a || "").toUpperCase() === champ.nbaChampionAbbr
        );
      } else {
        // Check paragraph itself first, then section-level context (e.g. chapter title)
        isChampAllowedHere =
          textMentionsDefendingChampion(para, champ) ||
          textMentionsDefendingChampion(ctx?.sectionContext || "", champ);
      }
    }

    let out = String(para);

    // 1. Appositions between commas: strip whenever champion is NOT allowed here OR attached directly to a different team
    const appositionReplacer = (full: string, ...args: any[]) => {
      const offset = args[args.length - 2] as number;
      const whole = args[args.length - 1] as string;
      const before = whole.slice(Math.max(0, offset - 56), offset);
      if (!isChampAllowedHere || precedingSpanTargetsDifferentTeam(before, champ)) {
        return "";
      }
      return full;
    };

    out = out.replace(
      new RegExp(`,\\s*(?:los\\s+)?(?:\\*\\*)?${pluralChampCore}(?:\\*\\*)?${notQualifiedCup}\\s*,`, "giu"),
      appositionReplacer
    );
    out = out.replace(
      new RegExp(`,\\s*(?:el\\s+)?(?:\\*\\*)?${singularChampCore}(?:\\*\\*)?${notQualifiedCup}\\s*,`, "giu"),
      appositionReplacer
    );

    // 2. City-qualified form: "los vigentes campeones de Boston" -> "los de Boston" (unless city IS the real champion)
    out = out.replace(
      new RegExp(
        `(\\*\\*)?\\b(los)\\s+${pluralChampCore}(\\*\\*)?\\s+de\\s+([A-ZÁÉÍÓÚÑ][\\p{L}'-]+(?:\\s+[A-ZÁÉÍÓÚÑ][\\p{L}'-]+)?)`,
        "giu"
      ),
      (full, s1, art, s2, city) => {
        if (champ && textMentionsDefendingChampion(city, champ)) {
          return full;
        }
        return `${s1 || ""}${preserveCase(art, "los")} de ${city}${s2 || ""}`;
      }
    );

    // If the real defending champion IS legitimately in this paragraph/game, preserve standalone references!
    if (isChampAllowedHere) {
      return out.replace(/\s{2,}/g, " ");
    }

    // 3. Standalone plural when real champion is NOT in this game/section
    out = out.replace(
      new RegExp(
        `(\\*\\*)?\\b(los|unos)\\s+${pluralChampCore}\\b(\\*\\*)?${notQualifiedCup}`,
        "giu"
      ),
      (_m, s1, art, s2) => {
        const rep = /^unos$/i.test(art) ? "unos jugadores" : "los jugadores";
        return `${s1 || ""}${preserveCase(art, rep)}${s2 || ""}`;
      }
    );

    // 4. Standalone singular when real champion is NOT in this game/section
    out = out.replace(
      new RegExp(
        `(\\*\\*)?\\b(el|al|del|un)\\s+${singularChampCore}\\b(\\*\\*)?${notQualifiedCup}`,
        "giu"
      ),
      (_m, s1, art, s2) => `${s1 || ""}${preserveCase(art, `${art.toLowerCase()} equipo`)}${s2 || ""}`
    );

    return out.replace(/\s{2,}/g, " ");
  };

  return String(text)
    .split(/(\n{2,})/)
    .map((chunk, idx) => (idx % 2 === 1 ? chunk : sanitizeParagraph(chunk)))
    .join("");
}

export function sanitizeFalseDoubleTripleDoubleClaims(text: string): string {
  if (!text || !/\b(?:doble|triple)[-\s]doble\b/i.test(text)) {
    return text;
  }

  const extractStatValues = (rawSnippet: string): number[] => {
    const cleaned = String(rawSnippet || "")
      .replace(/\b\d+\s*(?:de|\/)\s*\d+\s*(?:en\s+)?(?:tiros?(?:\s+de\s+campo|\s+libres)?|TC|T3|T2|TL|triples?|libres?|FG|3P|FT)\b/gi, " ")
      .replace(/\b\d+(?:[.,]\d+)?\s*%/g, " ")
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:minutos?|min\.?|')\b/gi, " ")
      .replace(/[+-]\d+(?:[.,]\d+)?/g, " ");

    const values: number[] = [];
    const catRegexes = [
      /\b(\d{1,3})\s*(?:puntos?|tantos?|pts\.?)\b/i,
      /\b(\d{1,2})\s*(?:rebotes?|rechaces?|capturas?|reb\.?)\b/i,
      /\b(\d{1,2})\s*(?:asistencias?|pases?\s+de\s+canasta|ast\.?)\b/i,
      /\b(\d{1,2})\s*(?:robos?|recuperaciones?|stl\.?)\b/i,
      /\b(\d{1,2})\s*(?:tapones?|gorros?|blk\.?)\b/i,
    ];
    for (const rx of catRegexes) {
      const m = rx.exec(cleaned);
      if (m) values.push(Number(m[1]));
    }
    if (values.length >= 2) return values;

    const compactPRA = /\b(\d{1,3})\s*P\s*[/,-]\s*(\d{1,2})\s*R(?:\s*[/,-]\s*(\d{1,2})\s*A)?\b/i.exec(cleaned);
    if (compactPRA) {
      const out = [Number(compactPRA[1]), Number(compactPRA[2])];
      if (compactPRA[3] !== undefined) out.push(Number(compactPRA[3]));
      return out;
    }

    if (!/\b(?:TC|T3|T2|TL|tiros?|triples?|libres?)\b/i.test(cleaned)) {
      const tripleSlash = /\b(\d{1,2})\s*[-/]\s*(\d{1,2})\s*[-/]\s*(\d{1,2})\b/.exec(cleaned);
      if (tripleSlash) {
        return [Number(tripleSlash[1]), Number(tripleSlash[2]), Number(tripleSlash[3])];
      }
    }

    return values;
  };

  const nearMissPrefixRx =
    /(?:roz[oó]|rozando|a\s+las\s+puertas|cerca|al\s+borde|sin\s+(?:llegar|alcanzar|completar|firmar|lograr)|a\s+un[ao]?\s+(?:rebote|asistencia|punto|robo|tap[oó]n)|qued[oó]\s+a\s+[^.,;\n]{1,26}|le\s+falt[oó]\s+[^.,;\n]{1,26})\s*(?:de|del|al|el|un|para)?\s*$/i;

  const hypeAdjCore =
    "(?:imperial|monumental|colosal|[eé]pico|hist[oó]rico|antol[oó]gico|descomunal|memorable|espectacular|tit[aá]nico|apote[oó]sico|brutal|salvaje|gigantesco|monstruoso)";

  const claimRx = new RegExp(
    `(\\*\\*)?(?:(${hypeAdjCore})\\s+)?\\b(doble[-\\s]doble|triple[-\\s]doble)\\b(\\*\\*)?`,
    "giu"
  );

  const singleStatCategory =
    "(?:puntos?|tantos?|rebotes?|rechaces?|asistencias?|robos?|recuperaciones?|tapones?|gorros?|triples?)";
  const singleCategoryPhraseRx = new RegExp(
    `^\\s+en\\s+${singleStatCategory}\\b(?!\\s*(?:,|\\s+y\\s+|\\s+e\\s+)\\s*${singleStatCategory}\\b)`,
    "i"
  );

  return String(text).replace(claimRx, (full, s1, _hypeAdj, kind, s2, offset, fullStr) => {
    const before = fullStr.slice(Math.max(0, offset - 52), offset);
    if (nearMissPrefixRx.test(before)) {
      return full;
    }

    const afterStart = offset + full.length;
    const afterClause = fullStr.slice(afterStart, afterStart + 115).split(/[\n.;]/)[0] || "";
    const preserveLead = (replacement: string) => {
      const lead = full.replace(/^\*\*+/, "");
      return /^[A-ZÁÉÍÓÚÑ]/.test(lead)
        ? replacement.charAt(0).toUpperCase() + replacement.slice(1)
        : replacement;
    };

    // Impossible single-category phrasing (e.g. "doble-doble en robos de Kasparas Jakučionis")
    // Valid two-category forms like "doble-doble en puntos y rebotes" are preserved.
    if (singleCategoryPhraseRx.test(afterClause)) {
      return `${s1 || ""}${preserveLead("registro")}${s2 || ""}`;
    }

    let snippet = "";
    const parenMatch = /\(([^()]{4,95})\)/.exec(afterClause);
    if (parenMatch) {
      snippet = parenMatch[1];
    } else {
      const inlineMatch = /^(?:\s+(?:de|con|en))?\s+([^,()]{6,85})/i.exec(afterClause);
      if (inlineMatch) snippet = inlineMatch[1];
    }
    if (!snippet) return full;

    const statValues = extractStatValues(snippet);
    const doubleDigitCount = statValues.filter((v) => v >= 10).length;
    const isTriple = /^triple/i.test(kind);

    if (!isTriple) {
      if ((statValues.length >= 2 && doubleDigitCount < 2) || (statValues.length === 1 && statValues[0] < 10)) {
        return `${s1 || ""}${preserveLead("registro")}${s2 || ""}`;
      }
      return full;
    }

    if (statValues.length >= 3 && doubleDigitCount < 3) {
      const rep = doubleDigitCount === 2 ? "doble-doble" : "registro";
      return `${s1 || ""}${preserveLead(rep)}${s2 || ""}`;
    }
    if ((statValues.length === 2 && doubleDigitCount < 2) || (statValues.length === 1 && statValues[0] < 10)) {
      return `${s1 || ""}${preserveLead("registro")}${s2 || ""}`;
    }
    return full;
  });
}

export function sanitizeUnjustifiedHyperboleEs(
  text: string,
  sectionContext?: string
): string {
  if (
    !text ||
    !/(?<![\p{L}])(?:memorables?|[eé]pic[oa]s?|hist[oó]ric[oa]s?|imperial(?:es)?|monumental(?:es)?|colosal(?:es)?|antol[oó]gic[oa]s?|apote[oó]sic[oa]s?|descomunal(?:es)?|tit[aá]nic[oa]s?)(?![\p{L}])/iu.test(
      text
    )
  ) {
    return text;
  }

  const preserveCase = (orig: string, rep: string) => {
    if (!orig) return rep;
    if (orig === orig.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(orig)) {
      return rep.toUpperCase();
    }
    if (/^[A-ZÁÉÍÓÚÑ]/.test(orig)) {
      return rep.charAt(0).toUpperCase() + rep.slice(1);
    }
    return rep;
  };

  const hasExtraordinaryGameTrigger = (ctxText: string): boolean => {
    if (/\b(?:buzzer\s*beater|sobre\s+la\s+bocina|game\s*winner)\b/i.test(ctxText)) return true;
    if (/\b(?:2OT|3OT|OT2|OT3|doble\s+pr[oó]rroga|triple\s+pr[oó]rroga)\b/i.test(ctxText)) return true;
    if (/\bremont(?:[oó]|ada|ando)[^.\n]{0,40}\b(?:[2-9]\d)\s*(?:puntos?|pts)\b/i.test(ctxText)) return true;
    if (/\b(?:4[5-9]|[5-9]\d)\s*(?:puntos?|tantos?|pts)\b/i.test(ctxText)) return true;
    if (/\btriple[-\s]doble\b/i.test(ctxText) && /\b(?:[3-9]\d)\s*(?:puntos?|tantos?|pts)\b/i.test(ctxText)) {
      return true;
    }
    return false;
  };

  const hasVerifiedRecordTrigger = (ctxText: string): boolean => {
    return /\b(?:career\s*high|r[eé]cord\s+(?:de\s+franquicia|de\s+la\s+nba|personal\s+de\s+carrera|hist[oó]rico)|puesto\s+hist[oó]rico|en\s+la\s+historia\s+de\s+la\s+(?:nba|franquicia|liga)|igual(?:[oó]|ando)\s+a\s+[A-ZÁÉÍÓÚÑ]|super(?:[oó]|ando)\s+a\s+[A-ZÁÉÍÓÚÑ])\b/i.test(
      ctxText
    );
  };

  const inflect4 = (orig: string, stem: string): string => {
    const low = orig.toLowerCase();
    if (low.endsWith("as")) return preserveCase(orig, `${stem}as`);
    if (low.endsWith("os")) return preserveCase(orig, `${stem}os`);
    if (low.endsWith("a")) return preserveCase(orig, `${stem}a`);
    return preserveCase(orig, `${stem}o`);
  };

  const inflect2 = (orig: string, singular: string, plural: string): string => {
    const low = orig.toLowerCase();
    return preserveCase(orig, low.endsWith("s") ? plural : singular);
  };

  const sanitizeParagraph = (para: string): string => {
    if (!para) return para;
    const combinedCtx = sectionContext ? `${sectionContext} ${para}` : para;
    const extraordinary = hasExtraordinaryGameTrigger(combinedCtx);
    const verifiedRecord = hasVerifiedRecordTrigger(combinedCtx);
    let out = para;

    if (!extraordinary) {
      out = out
        .replace(/\bimperial(?:es)?\b/giu, (m) => inflect2(m, "sobresaliente", "sobresalientes"))
        .replace(/\bmemorable(?:s)?\b/giu, (m) => inflect2(m, "notable", "notables"))
        .replace(/\bcolosal(?:es)?\b/giu, (m) => inflect2(m, "notable", "notables"))
        .replace(/\bmonumental(?:es)?\b/giu, (m) => inflect2(m, "notable", "notables"))
        .replace(/\bdescomunal(?:es)?\b/giu, (m) => inflect2(m, "sobresaliente", "sobresalientes"))
        .replace(/\bapote[oó]sic[oa]s?\b/giu, (m) => inflect2(m, "contundente", "contundentes"))
        .replace(/\btit[aá]nic[oa]s?\b/giu, (m) => inflect2(m, "exigente", "exigentes"))
        .replace(/(?<![\p{L}])antol[oó]gic[oa]s?(?![\p{L}])/giu, (m) => inflect4(m, "destacad"))
        .replace(/(?<![\p{L}])[eé]pic[oa]s?(?![\p{L}])/giu, (m) => inflect4(m, "intens"));
    }

    if (!extraordinary && !verifiedRecord) {
      out = out
        .replace(
          /\b(noche|jornada|victoria|actuaci[oó]n|exhibici[oó]n|remontada|faena|gesta)\s+(hist[oó]rica)\b/giu,
          (_m, noun, adj) => `${noun} ${preserveCase(adj, "destacada")}`
        )
        .replace(
          /\b(triunfo|partido|duelo|choque|cierre|despliegue|recital|parcial|rendimiento)\s+(hist[oó]rico)\b/giu,
          (_m, noun, adj) => `${noun} ${preserveCase(adj, "destacado")}`
        )
        .replace(
          /\b(noches|jornadas|victorias|actuaciones|exhibiciones|remontadas)\s+(hist[oó]ricas)\b/giu,
          (_m, noun, adj) => `${noun} ${preserveCase(adj, "destacadas")}`
        )
        .replace(
          /\b(triunfos|partidos|duelos|choques|cierres|despliegues|parciales)\s+(hist[oó]ricos)\b/giu,
          (_m, noun, adj) => `${noun} ${preserveCase(adj, "destacados")}`
        )
        .replace(
          /\b(hist[oó]rica)\s+(noche|jornada|victoria|actuaci[oó]n|exhibici[oó]n|remontada)\b/giu,
          (_m, adj, noun) => `${preserveCase(adj, "destacada")} ${noun}`
        )
        .replace(
          /\b(hist[oó]rico)\s+(triunfo|partido|duelo|choque|cierre|despliegue|parcial)\b/giu,
          (_m, adj, noun) => `${preserveCase(adj, "destacado")} ${noun}`
        );
    }

    return out;
  };

  return String(text)
    .split(/(\n{2,})/)
    .map((chunk, idx) => (idx % 2 === 1 ? chunk : sanitizeParagraph(chunk)))
    .join("");
}

let cachedBiosArrayRef: any[] | null = null;
let cachedOfficialPositionsByPlainName: Map<string, string> | null = null;
let cachedOfficialTeamAbbrByPlainName: Map<string, string> | null = null;

function refreshOfficialBiosCaches(): void {
  try {
    const bios = readNbaBiosSnapshotFromDisk();
    if (bios && bios === cachedBiosArrayRef && cachedOfficialPositionsByPlainName && cachedOfficialTeamAbbrByPlainName) {
      return;
    }
    const posMap = new Map<string, string>();
    const teamMap = new Map<string, string>();
    if (Array.isArray(bios)) {
      for (const b of bios) {
        const name = typeof b?.name === "string" ? b.name.trim() : "";
        if (!name) continue;
        const key = normalizePlain(name);
        if (!key) continue;
        const pos = typeof b?.position === "string" ? b.position.toUpperCase().trim() : "";
        if (pos) posMap.set(key, pos);
        const teamAbbr = typeof b?.teamAbbr === "string" ? b.teamAbbr.toUpperCase().trim() : "";
        if (teamAbbr) teamMap.set(key, teamAbbr);
      }
    }
    cachedBiosArrayRef = bios;
    cachedOfficialPositionsByPlainName = posMap;
    cachedOfficialTeamAbbrByPlainName = teamMap;
  } catch {
    if (!cachedOfficialPositionsByPlainName) cachedOfficialPositionsByPlainName = new Map<string, string>();
    if (!cachedOfficialTeamAbbrByPlainName) cachedOfficialTeamAbbrByPlainName = new Map<string, string>();
  }
}

function getOfficialPlayerPositionsByPlainName(): Map<string, string> {
  refreshOfficialBiosCaches();
  return cachedOfficialPositionsByPlainName || new Map<string, string>();
}

function getOfficialPlayerTeamAbbrByPlainName(): Map<string, string> {
  refreshOfficialBiosCaches();
  return cachedOfficialTeamAbbrByPlainName || new Map<string, string>();
}

export function formatOfficialPositionEs(pos?: string | null): string {
  const code = String(pos || "").toUpperCase().trim();
  switch (code) {
    case "PG":
      return "base (PG)";
    case "SG":
      return "escolta (SG)";
    case "G":
      return "base/escolta (G)";
    case "G-F":
      return "exterior/alero (G-F)";
    case "F-G":
      return "alero/exterior (F-G)";
    case "SF":
      return "alero (SF)";
    case "PF":
      return "ala-pívot (PF)";
    case "F":
      return "alero/ala-pívot (F)";
    case "F-C":
      return "ala-pívot/pívot (F-C)";
    case "C-F":
      return "pívot/ala-pívot (C-F)";
    case "C":
      return "pívot (C)";
    default:
      return code ? code : "";
  }
}

function getIncompatibleRoleReplacementEs(
  officialPosRaw: string,
  claimedRoleRaw: string
): string | null {
  const officialPos = String(officialPosRaw || "").toUpperCase().trim();
  const claimed = normalizePlain(claimedRoleRaw);
  if (!officialPos || !claimed) return null;

  const rules: Record<string, { incompatible: Set<string>; replacement: string }> = {
    F: { incompatible: new Set(["pivot", "base", "escolta"]), replacement: "alero" },
    SF: { incompatible: new Set(["pivot", "base", "escolta", "interior"]), replacement: "alero" },
    PF: { incompatible: new Set(["pivot", "base", "escolta", "exterior"]), replacement: "ala-pívot" },
    G: { incompatible: new Set(["pivot", "ala-pivot", "alero", "interior"]), replacement: "exterior" },
    PG: { incompatible: new Set(["pivot", "ala-pivot", "alero", "interior"]), replacement: "base" },
    SG: { incompatible: new Set(["pivot", "ala-pivot", "alero", "interior"]), replacement: "escolta" },
    "G-F": { incompatible: new Set(["pivot", "interior"]), replacement: "exterior" },
    "F-G": { incompatible: new Set(["pivot", "interior"]), replacement: "alero" },
    "F-C": { incompatible: new Set(["base", "escolta", "exterior"]), replacement: "ala-pívot" },
    "C-F": { incompatible: new Set(["base", "escolta", "exterior"]), replacement: "pívot" },
    C: { incompatible: new Set(["base", "escolta", "alero", "exterior"]), replacement: "pívot" },
  };

  const rule = rules[officialPos];
  if (!rule || !rule.incompatible.has(claimed)) return null;
  return rule.replacement;
}

function preserveRoleTokenCase(originalToken: string, replacementLower: string): string {
  if (!originalToken) return replacementLower;
  if (originalToken === originalToken.toUpperCase() && originalToken !== originalToken.toLowerCase()) {
    return replacementLower.toUpperCase();
  }
  if (/^[A-ZÁÉÍÓÚÑ]/.test(originalToken)) {
    return replacementLower.charAt(0).toUpperCase() + replacementLower.slice(1);
  }
  return replacementLower;
}

const DOSSIER_POS_ROLE_TOKEN =
  "(?:base|escolta|alero|ala-p[ií]vot|p[ií]vot|exterior|interior)(?:\\s*\\/\\s*(?:base|escolta|alero|ala-p[ií]vot|p[ií]vot|exterior|interior))?";
const DOSSIER_POS_CODE_TOKEN = "(?:PG|SG|SF|PF|G-F|F-G|F-C|C-F|G|F|C)";
const DOSSIER_POS_BRACKET_INNER = `(?:${DOSSIER_POS_ROLE_TOKEN}(?:\\s*\\(${DOSSIER_POS_CODE_TOKEN}\\))?|${DOSSIER_POS_CODE_TOKEN})`;
const DOSSIER_POS_BRACKET_RX = new RegExp(
  `[ \\t]*(?:\\*\\*\\[\\s*${DOSSIER_POS_BRACKET_INNER}\\s*\\]\\*\\*|\\[\\s*${DOSSIER_POS_BRACKET_INNER}\\s*\\])`,
  "gi"
);
const DOSSIER_POS_PAREN_RX = new RegExp(
  `[ \\t]*\\(\\s*(?:equipo\\s*:\\s*[A-Z]{2,3}(?:\\s*;\\s*(?:pos(?:ici[oó]n)?\\s*:\\s*)?(?:${DOSSIER_POS_ROLE_TOKEN}(?:\\s*\\(${DOSSIER_POS_CODE_TOKEN}\\))?|${DOSSIER_POS_CODE_TOKEN}))?|(?:pos(?:ici[oó]n)?\\s*:\\s*)?${DOSSIER_POS_ROLE_TOKEN}\\s*\\(${DOSSIER_POS_CODE_TOKEN}\\)|pos(?:ici[oó]n)?\\s*:\\s*(?:${DOSSIER_POS_ROLE_TOKEN}|${DOSSIER_POS_CODE_TOKEN}))\\s*\\)`,
  "gi"
);

export function stripDossierPositionBracketsEs(text: string): string {
  if (!text || typeof text !== "string") return text;
  if (!text.includes("[") && !/\(\s*(?:(?:pos(?:ici[oó]n)?|equipo)\s*:|(?:base|escolta|alero|ala-p[ií]vot|p[ií]vot|exterior|interior))/i.test(text)) {
    return text;
  }
  const stripped = text
    .replace(DOSSIER_POS_BRACKET_RX, "")
    .replace(DOSSIER_POS_PAREN_RX, "");
  if (stripped === text) return text;
  return stripped
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/(^|\n)[ \t]+(?=\S)/g, "$1");
}

export function sanitizePlayerPositionClaimsEs(
  text: string,
  positionsMap?: Map<string, string>
): string {
  if (!text || typeof text !== "string") return text;
  let out = stripDossierPositionBracketsEs(text);
  if (!/\b(?:ala-p[ií]vot|p[ií]vot|alero|escolta|base|interior|exterior)\b/i.test(out)) {
    return out;
  }

  const lookupMap = positionsMap ?? getOfficialPlayerPositionsByPlainName();
  if (!lookupMap || lookupMap.size === 0) return out;

  const lookupOfficialPosition = (candidateName: string): string | null => {
    const clean = normalizePlain(String(candidateName || "").replace(/\*/g, "").trim());
    if (!clean) return null;
    const exact = lookupMap.get(clean);
    if (exact) return exact;
    const tokens = clean.split(/\s+/).filter(Boolean);
    if (tokens.length >= 3) {
      const twoWord = tokens.slice(0, 2).join(" ");
      const hit2 = lookupMap.get(twoWord);
      if (hit2) return hit2;
    }
    return null;
  };

  const preAdj =
    "(?:joven|veterano|estelar|vers[aá]til|explosivo|talentoso|experimentado|titular|suplente|polivalente|habilidoso|joven\\s+y\\s+vers[aá]til)";
  const postAdj =
    "(?:estadounidense|espa[ñn]ol|franc[eé]s|serbio|canadiense|australiano|griego|esloveno|alem[aá]n|camerun[eé]s|dominicano|lituano|let[oó]n|turco|brasile[ñn]o|argentino|finland[eé]s|nigeriano|brit[aá]nico|belga|suizo|italiano|croata|montenegrino|bahame[ñn]o|titular|suplente|estrella|estelar|novato|rookie|veterano|joven)";
  const roleGroup = "(ala-p[ií]vot|p[ií]vot|alero|escolta|base|interior|exterior)";
  const nameGroup = "([A-ZÁÉÍÓÚÑ][\\p{L}.'-]+(?:\\s+[A-ZÁÉÍÓÚÑ][\\p{L}.'-]+){1,2})";
  const nonPlayerContextRx =
    /\b(?:juego|defensa|ataque|dominio|acierto|tiro|lanzamiento|volumen|eficiencia|poder[ií]o|presencia|trabajo|rendimiento|producci[oó]n|l[ií]nea|per[ií]metro)\s*$/iu;

  // `out` already initialized via stripDossierPositionBracketsEs(text) above.

  // 1) Direct form before player name: "El pívot **Cooper Flagg**", "el joven pívot estadounidense **#32 Cooper Flagg**"
  const directBeforeRx = new RegExp(
    `(\\b(?:el|al|del|un|su)\\s+)?((?:${preAdj}\\s+){0,2})\\b${roleGroup}\\b((?:\\s+${postAdj}){0,2})(\\s+(?:\\*\\*)?(?:#\\d{1,2}\\s+)?)${nameGroup}`,
    "giu"
  );
  out = out.replace(
    directBeforeRx,
    (match, det = "", pre = "", roleToken, post = "", sep = "", rawName, offset, fullStr) => {
      const beforeCtx = fullStr.slice(Math.max(0, offset - 28), offset);
      if (nonPlayerContextRx.test(beforeCtx)) return match;
      const officialPos = lookupOfficialPosition(rawName);
      if (!officialPos) return match;
      const replacement = getIncompatibleRoleReplacementEs(officialPos, roleToken);
      if (!replacement) return match;
      return `${det}${pre}${preserveRoleTokenCase(roleToken, replacement)}${post}${sep}${rawName}`;
    }
  );

  // 2) Team-qualified apposition before player name: "el pívot de los **Dallas Mavericks**, **Cooper Flagg**"
  const teamBeforeRx = new RegExp(
    `(\\b(?:el|al|del|un|su)\\s+(?:${preAdj}\\s+){0,2})\\b${roleGroup}\\b(\\s+de\\s+(?:los\\s+)?(?:\\*\\*)?[A-ZÁÉÍÓÚÑ][\\p{L}\\d\\s.-]{2,28}?(?:\\*\\*)?,\\s+(?:\\*\\*)?(?:#\\d{1,2}\\s+)?)${nameGroup}`,
    "giu"
  );
  out = out.replace(teamBeforeRx, (match, lead, roleToken, mid, rawName, offset, fullStr) => {
    const beforeCtx = fullStr.slice(Math.max(0, offset - 28), offset);
    if (nonPlayerContextRx.test(beforeCtx)) return match;
    const officialPos = lookupOfficialPosition(rawName);
    if (!officialPos) return match;
    const replacement = getIncompatibleRoleReplacementEs(officialPos, roleToken);
    if (!replacement) return match;
    return `${lead}${preserveRoleTokenCase(roleToken, replacement)}${mid}${rawName}`;
  });

  // 3) Suffix apposition after player name: "**Cooper Flagg**, pívot de los **Dallas Mavericks**"
  const suffixRoleGroup = "(ala-p[ií]vot|p[ií]vot|alero|escolta|base)";
  const afterNameRx = new RegExp(
    `((?:\\*\\*)?(?:#\\d{1,2}\\s+)?)${nameGroup}((?:\\*\\*)?,\\s+(?:(?:el|un)\\s+)?(?:${preAdj}\\s+){0,2})\\b${suffixRoleGroup}\\b(?=\\s+(?:de\\s|del\\s|${postAdj}|y\\s)|[,.;:]|$)`,
    "giu"
  );
  out = out.replace(afterNameRx, (match, leadStars, rawName, mid, roleToken) => {
    const officialPos = lookupOfficialPosition(rawName);
    if (!officialPos) return match;
    const replacement = getIncompatibleRoleReplacementEs(officialPos, roleToken);
    if (!replacement) return match;
    return `${leadStars}${rawName}${mid}${preserveRoleTokenCase(roleToken, replacement)}`;
  });

  return out;
}

const NBA_TEAM_FULL_NAME_BY_ABBR: Record<string, string> = {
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

const NBA_TEAM_ALIAS_TO_ABBR: Array<[RegExp, string]> = [
  [/\batlanta\s+hawks\b|\bhawks\b/i, "ATL"],
  [/\bboston\s+celtics\b|\bceltics\b/i, "BOS"],
  [/\bbrooklyn\s+nets\b|\bnets\b/i, "BKN"],
  [/\bcharlotte\s+hornets\b|\bhornets\b/i, "CHA"],
  [/\bchicago\s+bulls\b|\bbulls\b/i, "CHI"],
  [/\bcleveland\s+cavaliers\b|\bcavaliers\b|\bcavs\b/i, "CLE"],
  [/\bdallas\s+mavericks\b|\bmavericks\b|\bmavs\b/i, "DAL"],
  [/\bdenver\s+nuggets\b|\bnuggets\b/i, "DEN"],
  [/\bdetroit\s+pistons\b|\bpistons\b/i, "DET"],
  [/\bgolden\s+state\s+warriors\b|\bwarriors\b/i, "GSW"],
  [/\bhouston\s+rockets\b|\brockets\b/i, "HOU"],
  [/\bindiana\s+pacers\b|\bpacers\b/i, "IND"],
  [/\b(?:la|los\s+angeles)\s+clippers\b|\bclippers\b/i, "LAC"],
  [/\b(?:la|los\s+angeles)\s+lakers\b|\blakers\b/i, "LAL"],
  [/\bmemphis\s+grizzlies\b|\bgrizzlies\b/i, "MEM"],
  [/\bmiami\s+heat\b|\bheat\b/i, "MIA"],
  [/\bmilwaukee\s+bucks\b|\bbucks\b/i, "MIL"],
  [/\bminnesota\s+timberwolves\b|\btimberwolves\b|\bwolves\b/i, "MIN"],
  [/\bnew\s+orleans\s+pelicans\b|\bpelicans\b/i, "NOP"],
  [/\bnew\s+york\s+knicks\b|\bknicks\b/i, "NYK"],
  [/\boklahoma\s+city\s+thunder\b|\bthunder\b/i, "OKC"],
  [/\borlando\s+magic\b|\bmagic\b/i, "ORL"],
  [/\bphiladelphia\s+76ers\b|\b76ers\b|\bsixers\b/i, "PHI"],
  [/\bphoenix\s+suns\b|\bsuns\b/i, "PHX"],
  [/\bportland\s+trail\s+blazers\b|\btrail\s+blazers\b|\bblazers\b/i, "POR"],
  [/\bsacramento\s+kings\b|\bkings\b/i, "SAC"],
  [/\bsan\s+antonio\s+spurs\b|\bspurs\b/i, "SAS"],
  [/\btoronto\s+raptors\b|\braptors\b/i, "TOR"],
  [/\butah\s+jazz\b|\bjazz\b/i, "UTA"],
  [/\bwashington\s+wizards\b|\bwizards\b/i, "WAS"],
];

function resolveTeamAbbrFromSnippet(snippet: string): string | null {
  const clean = String(snippet || "").replace(/\*\*/g, "").trim();
  if (!clean) return null;
  for (const [rx, abbr] of NBA_TEAM_ALIAS_TO_ABBR) {
    if (rx.test(clean)) return abbr;
  }
  const upper = clean.toUpperCase();
  if (NBA_TEAM_FULL_NAME_BY_ABBR[upper]) return upper;
  return null;
}

function extractMatchupSidesFromHeaderText(rawText?: string): { awayAbbr: string; homeAbbr: string } | null {
  if (!rawText || typeof rawText !== "string") return null;
  const plain = rawText.replace(/\*\*/g, "");
  const scoreHeaderRx =
    /([A-Z][A-Za-z0-9 .'-]{2,30}?)\s+(\d{2,3})\s*[-–—]\s*(\d{2,3})\s+([A-Z][A-Za-z0-9 .'-]{2,30}?)(?=\s*(?:—|–|\.|,|\n|$))/g;
  let m: RegExpExecArray | null;
  while ((m = scoreHeaderRx.exec(plain)) !== null) {
    const awayAbbr = resolveTeamAbbrFromSnippet(m[1]);
    const homeAbbr = resolveTeamAbbrFromSnippet(m[4]);
    if (awayAbbr && homeAbbr && awayAbbr !== homeAbbr) {
      return { awayAbbr, homeAbbr };
    }
  }
  return null;
}

function extractVerifiedPlayerTeamsFromClause(
  clause: string,
  teamMap: Map<string, string>
): Array<{ plainName: string; teamAbbr: string }> {
  const cleaned = String(clause || "").replace(/\*\*/g, " ");
  const rawTokens = cleaned.match(/[\p{L}\p{N}][\p{L}\p{N}.'-]*/gu) || [];
  if (rawTokens.length < 2) return [];
  const normTokens = rawTokens.map((t) => normalizePlain(t.replace(/^\.+|\.+$/g, "")));
  const found: Array<{ plainName: string; teamAbbr: string }> = [];
  for (let i = 0; i < normTokens.length; i++) {
    let matched = false;
    for (const span of [3, 2]) {
      if (i + span > normTokens.length) continue;
      const slice = normTokens.slice(i, i + span);
      if (slice.some((tok) => !tok)) continue;
      const candidate = slice.join(" ");
      const teamAbbr = teamMap.get(candidate);
      if (teamAbbr) {
        found.push({ plainName: candidate, teamAbbr });
        i += span - 1;
        matched = true;
        break;
      }
    }
    if (matched) continue;
  }
  return found;
}

function isTrueSentencePeriod(text: string, dotIdx: number): boolean {
  const ch = text[dotIdx];
  if (ch === "!" || ch === "?" || ch === ";") return true;
  if (ch !== ".") return false;
  const prev = dotIdx > 0 ? text[dotIdx - 1] : "";
  const next = dotIdx + 1 < text.length ? text[dotIdx + 1] : "";
  if (/\d/.test(prev) && /\d/.test(next)) return false;
  const before = text.slice(Math.max(0, dotIdx - 6), dotIdx);
  if (/(?:^|\s|\*\*)(?:Jr|Sr|Dr|St|Mr|Mrs|Ms|[A-Z])$/i.test(before)) return false;
  if (next && !/[\s*"'»)\]]/.test(next)) return false;
  return true;
}

const CROSS_TEAM_SUPPORT_FAST_RX =
  /\b(?:respaldad[oa]s?|secundad[oa]s?|escoltad[oa]s?|acompa[ñn]ad[oa]s?|flanquead[oa]s?|apoyad[oa]s?)\s+por\b|\bcon\s+el\s+(?:respaldo|apoyo)\s+de\b/i;

const CROSS_TEAM_SUPPORT_CONNECTOR_RX =
  /(?:,\s*|\s+)(?:(?:muy\s+|bien\s+)?(?:respaldad[oa]s?|secundad[oa]s?|escoltad[oa]s?|acompa[ñn]ad[oa]s?|flanquead[oa]s?|apoyad[oa]s?)\s+por|con\s+el\s+(?:respaldo|apoyo)\s+de)\s+/gi;

export function sanitizeCrossTeamTeammateConflationEs(
  text: string,
  playerTeamMap?: Map<string, string>,
  sectionContext?: string
): string {
  if (!text || typeof text !== "string" || !CROSS_TEAM_SUPPORT_FAST_RX.test(text)) {
    return text;
  }
  const teamMap = playerTeamMap ?? getOfficialPlayerTeamAbbrByPlainName();
  if (!teamMap || teamMap.size === 0) return text;

  const ctxSides = extractMatchupSidesFromHeaderText(sectionContext);

  const sanitizeParagraph = (para: string): string => {
    if (!CROSS_TEAM_SUPPORT_FAST_RX.test(para)) return para;
    const paraSides = extractMatchupSidesFromHeaderText(para) || ctxSides;
    let out = para;
    let searchFrom = 0;

    for (let guard = 0; guard < 6; guard++) {
      CROSS_TEAM_SUPPORT_CONNECTOR_RX.lastIndex = searchFrom;
      const m = CROSS_TEAM_SUPPORT_CONNECTOR_RX.exec(out);
      if (!m) break;

      const connStart = m.index;
      const connEnd = m.index + m[0].length;

      let sentStart = 0;
      for (let i = connStart - 1; i >= 0; i--) {
        if (isTrueSentencePeriod(out, i)) {
          sentStart = i + 1;
          while (sentStart < connStart && /[\s*"'»)\]]/.test(out[sentStart])) sentStart++;
          break;
        }
      }

      let sentEnd = out.length;
      for (let i = connEnd; i < out.length; i++) {
        if (isTrueSentencePeriod(out, i)) {
          sentEnd = i;
          break;
        }
      }

      const leadPart = out.slice(sentStart, connStart);
      const tailPart = out.slice(connEnd, sentEnd);
      const leadPlayers = extractVerifiedPlayerTeamsFromClause(leadPart, teamMap);
      const tailPlayers = extractVerifiedPlayerTeamsFromClause(tailPart, teamMap);

      if (leadPlayers.length === 0 || tailPlayers.length === 0) {
        searchFrom = connEnd;
        continue;
      }

      const subjectTeam = leadPlayers[leadPlayers.length - 1].teamAbbr;
      const tailTeams = new Set(tailPlayers.map((p) => p.teamAbbr));
      if (tailTeams.size !== 1) {
        searchFrom = connEnd;
        continue;
      }
      const oppTeam = tailPlayers[0].teamAbbr;
      if (!oppTeam || oppTeam === subjectTeam) {
        searchFrom = connEnd;
        continue;
      }

      // Trade-safety guard: when the matchup teams are known, only rewrite if both teams belong to this game.
      if (paraSides) {
        const gameTeams = new Set([paraSides.awayAbbr, paraSides.homeAbbr]);
        if (!gameTeams.has(subjectTeam) || !gameTeams.has(oppTeam)) {
          searchFrom = connEnd;
          continue;
        }
      }

      let fixedLead = leadPart;
      if (paraSides) {
        if (subjectTeam === paraSides.awayAbbr) {
          fixedLead = fixedLead.replace(/\blocal(es)?\b/gi, (tok, plural, offset, full) => {
            const before = full.slice(Math.max(0, offset - 22), offset);
            if (/\b(?:ante|contra|frente\s+a|sobre|en\s+(?:pista|cancha|casa|territorio)|defensa)\b/i.test(before)) {
              return tok;
            }
            const repl = plural ? "visitantes" : "visitante";
            return /^[A-Z]/.test(tok) ? repl.charAt(0).toUpperCase() + repl.slice(1) : repl;
          });
        } else if (subjectTeam === paraSides.homeAbbr) {
          fixedLead = fixedLead.replace(/\bvisitante(s)?\b/gi, (tok, plural, offset, full) => {
            const before = full.slice(Math.max(0, offset - 22), offset);
            if (/\b(?:ante|contra|frente\s+a|sobre|defensa)\b/i.test(before)) {
              return tok;
            }
            const repl = plural ? "locales" : "local";
            return /^[A-Z]/.test(tok) ? repl.charAt(0).toUpperCase() + repl.slice(1) : repl;
          });
        }
      }

      const sidePhrase = paraSides
        ? oppTeam === paraSides.awayAbbr
          ? "en el bando visitante"
          : oppTeam === paraSides.homeAbbr
          ? "en el bando local"
          : "en el bando rival"
        : "en el bando rival";
      const oppFullName = NBA_TEAM_FULL_NAME_BY_ABBR[oppTeam] || oppTeam;
      const usesBold = leadPart.includes("**") || tailPart.includes("**");
      const teamParen = oppFullName ? (usesBold ? ` (**${oppFullName}**)` : ` (${oppFullName})`) : "";
      const isPluralTail = tailPlayers.length >= 2 || /^(?:los|las)\s+/i.test(tailPart.trim());
      const verb = isPluralTail ? "destacaron" : "destacó";
      const replacement = `${fixedLead}; ${sidePhrase}${teamParen}, ${verb} ${tailPart}`;

      out = out.slice(0, sentStart) + replacement + out.slice(sentEnd);
      searchFrom = sentStart + replacement.length;
    }

    return out;
  };

  return text
    .split(/(\n{2,})/)
    .map((chunk, idx) => (idx % 2 === 1 ? chunk : sanitizeParagraph(chunk)))
    .join("");
}

const OUTDATED_NBA_ARENA_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bAT&T\s+Center\b/gi, "Frost Bank Center"],
  [/\bStaples\s+Center\b/gi, "Crypto.com Arena"],
  [/\bFTX\s+Arena\b/gi, "Kaseya Center"],
  [/\bAmerican\s?Airlines\s+Arena\b/gi, "Kaseya Center"],
  [/\bAmway\s+Center\b/gi, "Kia Center"],
  [/\bPepsi\s+Center\b/gi, "Ball Arena"],
  [/\bChesapeake\s+Energy\s+Arena\b/gi, "Paycom Center"],
  [/\bVivint(?:\s+Smart\s+Home)?\s+Arena\b/gi, "Delta Center"],
  [/\bRocket\s+Mortgage\s+FieldHouse\b/gi, "Rocket Arena"],
  [/\bQuicken\s+Loans\s+Arena\b/gi, "Rocket Arena"],
  [/\bBankers\s+Life\s+Fieldhouse\b/gi, "Gainbridge Fieldhouse"],
  [/\bAir\s+Canada\s+Centre\b/gi, "Scotiabank Arena"],
  [/\bVerizon\s+Center\b/gi, "Capital One Arena"],
  [/\bOracle\s+Arena\b/gi, "Chase Center"],
  [/\bPhilips\s+Arena\b/gi, "State Farm Arena"],
  [/\bTalking\s+Stick\s+Resort\s+Arena\b/gi, "Footprint Center"],
];

const OUTDATED_NBA_ARENA_FAST_RX =
  /\b(?:AT&T\s+Center|Staples\s+Center|FTX\s+Arena|American\s?Airlines\s+Arena|Amway\s+Center|Pepsi\s+Center|Chesapeake\s+Energy\s+Arena|Vivint(?:\s+Smart\s+Home)?\s+Arena|Rocket\s+Mortgage\s+FieldHouse|Quicken\s+Loans\s+Arena|Bankers\s+Life\s+Fieldhouse|Air\s+Canada\s+Centre|Verizon\s+Center|Oracle\s+Arena|Philips\s+Arena|Talking\s+Stick\s+Resort\s+Arena)\b/i;

export function sanitizeOutdatedNbaArenaNamesEs(text: string): string {
  if (!text || typeof text !== "string" || !OUTDATED_NBA_ARENA_FAST_RX.test(text)) {
    return text;
  }
  const historicalYearRx = /\b(?:19\d{2}|20[01]\d|202[0-2])\b/;
  let out = text;
  for (const [rx, officialName] of OUTDATED_NBA_ARENA_REPLACEMENTS) {
    out = out.replace(rx, (match, offset, fullStr) => {
      const ctx = fullStr.slice(Math.max(0, offset - 45), Math.min(fullStr.length, offset + match.length + 45));
      if (historicalYearRx.test(ctx)) return match;
      return officialName;
    });
  }
  return out;
}

export function assessFocusChapterDepth(chapter?: { title?: string; body?: string } | null): {
  paragraphCount: number;
  wordCount: number;
  isUnderdeveloped: boolean;
} {
  const rawBody = String(chapter?.body || "").trim();
  if (!rawBody) {
    return { paragraphCount: 0, wordCount: 0, isUnderdeveloped: true };
  }
  const paragraphs = rawBody
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  const wordCount = rawBody.split(/\s+/).filter(Boolean).length;
  const isUnderdeveloped = paragraphs.length < 3 || wordCount < 185;
  return {
    paragraphCount: paragraphs.length,
    wordCount,
    isUnderdeveloped,
  };
}

const SP_UNITS: Record<string, number> = {
  cero: 0,
  uno: 1,
  un: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiuno: 21,
  veintiun: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
};

const SP_TENS: Record<string, number> = {
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
};

function parseSpanishCardinalEs(raw: string): number | null {
  const norm = String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!norm) return null;
  if (norm === "cien") return 100;
  if (norm === "doscientos") return 200;

  let rest = norm;
  let total = 0;
  if (rest.startsWith("ciento ")) {
    total += 100;
    rest = rest.slice(7).trim();
  } else if (rest.startsWith("doscientos ")) {
    total += 200;
    rest = rest.slice(11).trim();
  }

  if (rest in SP_UNITS) {
    return total + SP_UNITS[rest];
  }
  if (rest in SP_TENS) {
    return total + SP_TENS[rest];
  }
  const compound = /^(treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)\s+y\s+(uno|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)$/.exec(rest);
  if (compound) {
    return total + SP_TENS[compound[1]] + SP_UNITS[compound[2]];
  }
  return null;
}

const SP_SUB100_PAT =
  "(?:(?:treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)(?:\\s+y\\s+(?:uno|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve))?|veinti(?:uno|[uú]n|d[oó]s|tr[eé]s|cuatro|cinco|s[eé]is|siete|ocho|nueve)|dieci(?:s[eé]is|siete|ocho|nueve)|veinte|diez|once|doce|trece|catorce|quince|cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)";
const SP_SUB100_NO_ONE_PAT =
  "(?:(?:treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)(?:\\s+y\\s+(?:uno|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve))?|veinti(?:uno|[uú]n|d[oó]s|tr[eé]s|cuatro|cinco|s[eé]is|siete|ocho|nueve)|dieci(?:s[eé]is|siete|ocho|nueve)|veinte|diez|once|doce|trece|catorce|quince|cero|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)";
const SP_CARDINAL_PAT = `(?:(?:ciento|doscientos)\\s+(?:un|${SP_SUB100_PAT})|cien|doscientos|${SP_SUB100_PAT})`;
const SP_CARDINAL_NO_ONE_PAT = `(?:(?:ciento|doscientos)\\s+(?:un|${SP_SUB100_PAT})|cien|doscientos|${SP_SUB100_NO_ONE_PAT})`;

const BASKETBALL_COUNT_UNITS_PAT =
  "(?:puntos?|tantos?|rebotes?(?:\\s+ofensivos?|\\s+defensivos?)?|rechaces?|asistencias?|p[eé]rdidas?|robos?|tapones?|bloqueos?|triples?|tiros?\\s+libres?|lanzamientos?|canastas?|faltas?(?:\\s+personales?)?|minutos?|segundos?|d[eé]cimas?|posesiones?|cambios?\\s+de\\s+l[ií]der(?:ato)?|empates?|pr[oó]rrogas?|partidos?|victorias?|derrotas?|triunfos?|encuentros?|juegos?|jugadores?|titulares?|suplentes?)";

/**
 * Converts spelled-out Spanish basketball scores, runs, minutes, shooting splits, and stat quantities
 * into numeric digits (e.g. "veinticuatro a veintitrés" -> "24-23", "catorce a tres" -> "14-3",
 * "entre el minuto siete y el cuatro" -> "entre el minuto 7 y el 4", "tres puntos" -> "3 puntos"),
 * while leaving quarter ordinals ("primer/segundo/tercer/cuarto cuarto") and normal prose articles untouched.
 */
export function sanitizeSpelledOutBasketballNumbersEs(text: string): string {
  if (!text) return text;
  let out = String(text);

  const parseNumOrDigits = (token: string): number | null => {
    if (/^\d+$/.test(token)) return Number(token);
    return parseSpanishCardinalEs(token);
  };

  // 1. Ranges before a unit: "de dos a tres minutos" -> "de 2 a 3 minutos"
  const rangeWithUnitRx = new RegExp(
    `\\b(de\\s+)?(${SP_CARDINAL_PAT})\\s+a\\s+(${SP_CARDINAL_PAT})\\s+(${BASKETBALL_COUNT_UNITS_PAT}|d[ií]as?|semanas?|meses?|p[aá]rrafos?|frases?|l[ií]neas?)\\b`,
    "giu"
  );
  out = out.replace(rangeWithUnitRx, (m, prep, n1, n2, unit) => {
    const a = parseSpanishCardinalEs(n1);
    const b = parseSpanishCardinalEs(n2);
    if (a === null || b === null) return m;
    return `${prep || ""}${a} a ${b} ${unit}`;
  });

  // 2. Scores & runs: "veinticuatro a veintitrés" -> "24-23", "catorce a tres" -> "14-3"
  // Guard against following time/count units or prose words like "uno a uno"
  const scorePairRx = new RegExp(
    `\\b(${SP_CARDINAL_PAT})\\s+a\\s+(${SP_CARDINAL_PAT})(?!\\s+(?:${BASKETBALL_COUNT_UNITS_PAT}|d[ií]as?|semanas?|meses?|a[nñ]os?|p[aá]rrafos?|frases?|l[ií]neas?|veces?))\\b`,
    "giu"
  );
  out = out.replace(scorePairRx, (m, n1, n2) => {
    const a = parseSpanishCardinalEs(n1);
    const b = parseSpanishCardinalEs(n2);
    if (a === null || b === null) return m;
    // Keep idiomatic "uno a uno" (1-on-1)
    if (a === 1 && b === 1) return m;
    return `${a}-${b}`;
  });

  // 3. Game minutes: "entre el minuto siete y el cuatro", "del minuto diez al seis", "minuto cinco"
  const numOrWordPat = `(?:\\d+|${SP_CARDINAL_PAT})`;
  const betweenMinutesRx = new RegExp(
    `\\b(entre\\s+el\\s+minuto)\\s+(${numOrWordPat})\\s+(y\\s+el)\\s+(${numOrWordPat})\\b`,
    "giu"
  );
  out = out.replace(betweenMinutesRx, (m, p1, n1, p2, n2) => {
    const a = parseNumOrDigits(n1);
    const b = parseNumOrDigits(n2);
    return a !== null && b !== null ? `${p1} ${a} ${p2} ${b}` : m;
  });

  const fromToMinutesRx = new RegExp(
    `\\b(del\\s+minuto)\\s+(${numOrWordPat})\\s+(al)\\s+(${numOrWordPat})\\b`,
    "giu"
  );
  out = out.replace(fromToMinutesRx, (m, p1, n1, p2, n2) => {
    const a = parseNumOrDigits(n1);
    const b = parseNumOrDigits(n2);
    return a !== null && b !== null ? `${p1} ${a} ${p2} ${b}` : m;
  });

  const singleMinuteRx = new RegExp(`\\b(minuto)\\s+(${SP_CARDINAL_PAT})\\b`, "giu");
  out = out.replace(singleMinuteRx, (m, label, n1) => {
    const a = parseSpanishCardinalEs(n1);
    return a !== null ? `${label} ${a}` : m;
  });

  // 4. Shooting splits in words: "cinco de ocho en triples" -> "5 de 8 en triples"
  const shootingSplitRx = new RegExp(
    `\\b(${SP_CARDINAL_PAT})\\s+de\\s+(${SP_CARDINAL_NO_ONE_PAT})(?=\\s+(?:en\\s+(?:triples|tiros|lanzamientos)|desde\\s+(?:el\\s+triple|la\\s+l[ií]nea|el\\s+per[ií]metro)|de\\s+campo|TC|T3|TL))\\b`,
    "giu"
  );
  out = out.replace(shootingSplitRx, (m, n1, n2) => {
    const a = parseSpanishCardinalEs(n1);
    const b = parseSpanishCardinalEs(n2);
    return a !== null && b !== null ? `${a} de ${b}` : m;
  });

  // 5. Stat quantities before basketball units: "tres puntos" -> "3 puntos", "siete pérdidas" -> "7 pérdidas"
  const statCountRx = new RegExp(
    `\\b(${SP_CARDINAL_NO_ONE_PAT})\\s+(${BASKETBALL_COUNT_UNITS_PAT})\\b`,
    "giu"
  );
  out = out.replace(statCountRx, (m, n1, unit) => {
    const a = parseSpanishCardinalEs(n1);
    return a !== null ? `${a} ${unit}` : m;
  });

  // 6. Margin directions & bare margin labels: "diez abajo", "doce arriba", "ventaja de catorce", "máxima de doce"
  const marginDirRx = new RegExp(
    `\\b(${SP_CARDINAL_NO_ONE_PAT})\\s+(abajo|arriba)\\b`,
    "giu"
  );
  out = out.replace(marginDirRx, (m, n1, dir) => {
    const a = parseSpanishCardinalEs(n1);
    return a !== null ? `${a} ${dir}` : m;
  });

  const marginLabelRx = new RegExp(
    `\\b(ventaja|desventaja|renta|diferencia|margen|m[aá]xima|brecha|colch[oó]n|distancia)\\s+de\\s+(${SP_CARDINAL_NO_ONE_PAT})\\b`,
    "giu"
  );
  out = out.replace(marginLabelRx, (m, label, n1) => {
    const a = parseSpanishCardinalEs(n1);
    return a !== null ? `${label} de ${a}` : m;
  });

  // 7. Spelled-out percentages: "cincuenta por ciento" -> "50%"
  const pctRx = new RegExp(`\\b(${SP_CARDINAL_PAT})\\s+por\\s+ciento\\b`, "giu");
  out = out.replace(pctRx, (m, n1) => {
    const a = parseSpanishCardinalEs(n1);
    return a !== null ? `${a}%` : m;
  });

  return out;
}

/**
 * Repairs logically contradictory basketball prose that labels a 1Q/2Q scoring run as
 * "el quiebre definitivo / golpe definitivo / ruptura definitiva" while the same sentence or
 * paragraph clearly describes a tight game decided in the closing stretch / clutch.
 */
export function sanitizeChronologicalTurningPointContradictionsEs(text: string): string {
  if (!text) return text;
  const paragraphs = String(text).split(/\n\n+/);
  const lateGameIndicatorRx =
    /\b(?:compases?\s+finales?|tramo\s+final|minutos?\s+finales?|[uú]ltimos?\s+(?:\d+\s+)?minutos?|[uú]ltimo\s+cuarto|cuarto\s+cuarto|4Q|clutch|pr[oó]rroga|rompi[oó]\s+el\s+equilibrio|desequilibr[oó]\s+el\s+final|cambios?\s+de\s+l[ií]der(?:ato)?|m[aá]xima\s+igualdad|empates?|final\s+apretado|posesiones?\s+finales?)\b/i;
  const earlyQuarterPat =
    "(?:en\\s+el\\s+(?:primer|segundo)\\s+(?:cuarto|periodo|per[ií]odo)|en\\s+el\\s+[12]Q|durante\\s+el\\s+(?:primer|segundo)\\s+(?:cuarto|periodo|per[ií]odo))";

  const fusedEarlyLateRx = new RegExp(
    `\\b(El\\s+(?:quiebre|golpe|punto\\s+de\\s+inflexi[oó]n|punto\\s+de\\s+ruptura)\\s+definitivo|La\\s+ruptura\\s+definitiva)\\s+(lleg[oó]|naci[oó]|se\\s+produjo|se\\s+gest[oó]|vino)\\s+(?:tras|con|desde)\\s+((?:una\\s+racha|un\\s+parcial|un\\s+estir[oó]n)[^.?!\\n]{0,110}?${earlyQuarterPat})\\s+y\\s+([^.?!\\n]{8,220}?(?:compases?\\s+finales?|tramo\\s+final|minutos?\\s+finales?|[uú]ltimos?\\s+(?:\\d+\\s+)?minutos?|[uú]ltimo\\s+cuarto|cuarto\\s+cuarto|4Q|clutch|pr[oó]rroga|rompi[oó]\\s+el\\s+equilibrio|decidi[oó]\\s+el\\s+(?:choque|partido|duelo)|sell[oó]\\s+el\\s+triunfo)[^.?!\\n]*)`,
    "giu"
  );

  const downgradeEarlyDefinitiveRx = new RegExp(
    `\\b(El\\s+quiebre\\s+definitivo|el\\s+quiebre\\s+definitivo|El\\s+golpe\\s+definitivo|el\\s+golpe\\s+definitivo|La\\s+ruptura\\s+definitiva|la\\s+ruptura\\s+definitiva|El\\s+punto\\s+de\\s+inflexi[oó]n\\s+definitivo|el\\s+punto\\s+de\\s+inflexi[oó]n\\s+definitivo)([^.?!\\n]{0,110}?${earlyQuarterPat})`,
    "giu"
  );

  const cleanedParagraphs = paragraphs.map((para) => {
    let out = para.replace(
      fusedEarlyLateRx,
      (_m, subjectPhrase, verb, earlyRunClause, latePlayClause) => {
        const lowerSubj = String(subjectPhrase).charAt(0).toLowerCase() + String(subjectPhrase).slice(1);
        return `Aunque hubo ${earlyRunClause}, ${lowerSubj} ${verb} con ${latePlayClause}`;
      }
    );

    if (lateGameIndicatorRx.test(out)) {
      out = out.replace(downgradeEarlyDefinitiveRx, (_m, leadPhrase, tail) => {
        const isCap = /^[A-ZÁÉÍÓÚÑ]/.test(leadPhrase);
        const isFem = /^la\s+/i.test(leadPhrase);
        const replacement = isFem
          ? isCap ? "La primera brecha" : "la primera brecha"
          : /golpe/i.test(leadPhrase)
          ? isCap ? "El primer golpe" : "el primer golpe"
          : isCap ? "El primer estirón" : "el primer estirón";
        return `${replacement}${tail}`;
      });
    }
    return out;
  });

  return cleanedParagraphs.join("\n\n");
}

export function sanitizeEditorialSpanishGrammar(
  text,
  championCtx?: DefendingChampionSanitizerContext
) {
  if (!text) return text;
  const preserveLeadCase = (match, phrase) => {
    const cleanLead = match.replace(/^\*\*+/, "").trimStart();
    if (/^[A-ZÁÉÍÓÚÑ]/.test(cleanLead)) {
      return phrase.charAt(0).toUpperCase() + phrase.slice(1);
    }
    return phrase;
  };
  const cleaned = sanitizeChronologicalTurningPointContradictionsEs(
    sanitizeSpelledOutBasketballNumbersEs(
      sanitizeOutdatedNbaArenaNamesEs(
        sanitizeCrossTeamTeammateConflationEs(
          sanitizePlayerPositionClaimsEs(
            sanitizeUnjustifiedHyperboleEs(
              sanitizeFalseDoubleTripleDoubleClaims(
                sanitizeUnverifiedDefendingChampionClaims(
                  sanitizeInconsistentParentheticalMarginScores(
                    sanitizeImperialCourtDistancesEs(stripUnverifiedMetaDisclaimers(text))
                  ),
                  championCtx
                )
              ),
              championCtx?.sectionContext
            )
          ),
          undefined,
          championCtx?.sectionContext
        )
      )
    )
  );
  return cleaned
    .replace(/\b(de|a|ante|contra|para|por|con|sobre|entre)\s+los\s+(\*\*)?Los\s+Angeles\b/giu, (_m, prep, stars) => `${prep} ${stars || ""}Los Angeles`)
    .replace(/\b[Ll]os\s+(\*\*)?Los\s+Angeles\b/gu, (_m, stars) => `${stars || ""}Los Angeles`)
    .replace(/\btasa\s+de\s+tiros\s+libres\b/giu, "frecuencia de visitas al tiro libre")
    .replace(/\ben\s+(?:una\s+|un\s+)?(?:situaci[oó]n|condici[oó]n|contexto|escenario|jornada|noche)\s+de\s+(\*\*)?espalda\s+(?:con|contra|a)\s+espalda(\*\*)?/giu, (m, s1, s2) => `${preserveLeadCase(m, "en")} ${s1 || ""}back-to-back${s2 || ""}`)
    .replace(/\buna\s+(?:situaci[oó]n|condici[oó]n)\s+de\s+(\*\*)?espalda\s+(?:con|contra|a)\s+espalda(\*\*)?/giu, (m, s1, s2) => `${preserveLeadCase(m, "un")} ${s1 || ""}back-to-back${s2 || ""}`)
    .replace(/\b(?:situaci[oó]n|condici[oó]n|contexto|escenario)\s+de\s+(\*\*)?espalda\s+(?:con|contra|a)\s+espalda(\*\*)?/giu, (m, s1, s2) => `${s1 || ""}${preserveLeadCase(m, "back-to-back")}${s2 || ""}`)
    .replace(/\b(?:(en|de|durante|tras)\s+)?(partidos?|noches?|jornadas?|duelos?|choques?|encuentros?)\s+(?:de\s+|en\s+)?(\*\*)?espalda\s+(?:con|contra|a)\s+espalda(\*\*)?/giu, (_m, prep, noun, s1, s2) => (prep ? `${prep} ${noun} ${s1 || ""}back-to-back${s2 || ""}` : `${noun} en ${s1 || ""}back-to-back${s2 || ""}`))
    .replace(/(\*\*)?\bespalda\s+(?:con|contra|a)\s+espalda\b(\*\*)?/giu, (m, s1, s2) => `${s1 || ""}${preserveLeadCase(m, "back-to-back")}${s2 || ""}`);
}

export function cleanSectionText(raw, preserveHorizontalRules = false) {
  const withoutHeadings = preserveHorizontalRules
    ? (raw || "").replace(/^#{1,6}\s+/gm, "").replace(/^\*\*PASO B.*?\*\*$/gim, "")
    : (raw || "").replace(/^#+\s+.*$/gm, "").replace(/^\*\*PASO B.*?\*\*$/gim, "");
  const withoutRules = preserveHorizontalRules ? withoutHeadings.replace(/^(?:\s*---+\s*\n)+|(?:\n\s*---+\s*)+$/g, "") : withoutHeadings.replace(/^\s*---+\s*$/gm, "");
  return withoutRules.replace(/\n{3,}/g, "\n\n").trim();
}
function buildSectionDelimiterRegex(key: string): RegExp {
  const fuzzyKey = key
    .replace(/A/gi, "[AÁ]")
    .replace(/E/gi, "[EÉ]")
    .replace(/I/gi, "[IÍ]")
    .replace(/O/gi, "[OÓ]")
    .replace(/U/gi, "[UÚÜ]")
    .replace(/N/gi, "[NÑ]")
    .replace(/_/g, "[_\\s-]+");
  return new RegExp(`={2,}\\s*${fuzzyKey}\\s*={2,}`, "i");
}
export function parseDelimitedSections(text, keys) {
  const out = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const startRegex = buildSectionDelimiterRegex(key);
    const startMatch = startRegex.exec(text);
    if (!startMatch) continue;
    const contentStart = startMatch.index + startMatch[0].length;
    let contentEnd = text.length;
    for (let j = i + 1; j < keys.length; j++) {
      const nextRegex = buildSectionDelimiterRegex(keys[j]);
      const nextMatch = nextRegex.exec(text.slice(contentStart));
      if (nextMatch) {
        contentEnd = contentStart + nextMatch.index;
        break;
      }
    }
    out[key] = cleanSectionText(text.slice(contentStart, contentEnd), key === "CAPITULOS_DINAMICOS");
  }
  return out;
}
export function stripInlineWrapper(s) {
  return (s || "").replace(/^[-•*\d.)\s]+/, "").replace(/^\*\*|\*\*$/g, "").replace(/\*\*/g, "").trim();
}
function stripDanglingLeadingBold(text: string): string {
  return String(text || "").replace(/^\*{1,2}\s+(?=\S)/, "").trim();
}
function normalizePanoramaParagraphs(rawBody: string): string {
  const paras = String(rawBody || "")
    .replace(/([^\n])\n([^\n])/g, "$1\n\n$2")
    .split(/\n{2,}/)
    .map((p) => stripDanglingLeadingBold(p.trim()))
    .filter(Boolean);
  return paras
    .map((para) => {
      const m = /^([^\n:]{4,120}?)\s*::\s*(.+)$/s.exec(para);
      if (!m) return para;
      const prefix = stripInlineWrapper(m[1]).replace(/[.:—–-]+$/, "").trim();
      const rest = stripDanglingLeadingBold(m[2]);
      if (!prefix || !rest) return para;
      return `**${prefix}.** ${rest}`;
    })
    .join("\n\n");
}
export function parseDynamicChapters(
  raw,
  fallback,
  championCtx?: DefendingChampionSanitizerContext
) {
  if (!raw || raw.trim().length < 50) return fallback;
  const hrNormalized = raw.replace(/^\s*---+\s*$/gm, "\n---\n").trim();
  const hrChunks = hrNormalized.split(/\n\s*(?:---+\s*\n?\s*)+/).map((c) => c.trim()).filter((c) => c.length > 40);
  const rawChunks =
    hrChunks.length >= 2
      ? hrChunks
      : hrNormalized
          .replace(/\n{2,}(?=[^\n:]{4,95}\s*::\s*\S)/g, "\n---\n")
          .split(/\n\s*(?:---+\s*\n?\s*)+/)
          .map((c) => c.trim())
          .filter((c) => c.length > 40);
  const chapters = [];
  const chapterKickers = ["Foco Principal", "Segundo Foco", "Panorama de la Cartelera"];
  const defaultTitles = ["Foco principal de la jornada", "Segundo foco táctico", "Resumen del resto de la cartelera"];
  const matchupScoreTitleRx = /\b\d{2,3}\s*[-–—]\s*\d{2,3}\b/;
  for (const chunk of rawChunks.slice(0, 3)) {
    const chapterIdx = chapters.length;
    const isPanorama = chapterIdx === 2;
    let title = "";
    let body = "";
    const firstDoubleNl = chunk.indexOf("\n\n");
    const firstBlock = firstDoubleNl > 0 ? chunk.slice(0, firstDoubleNl) : chunk;
    const doubleColonIdx = firstBlock.indexOf("::");
    if (doubleColonIdx > 2 && doubleColonIdx < 140) {
      const candidateTitle = stripInlineWrapper(chunk.slice(0, doubleColonIdx));
      const candidateBody = stripDanglingLeadingBold(cleanSectionText(chunk.slice(doubleColonIdx + 2)));
      const laterParasHaveDoubleColon = /\n\s*[^\n:]{4,120}\s*::\s*\S/.test(candidateBody);
      if (isPanorama && (matchupScoreTitleRx.test(candidateTitle) || laterParasHaveDoubleColon)) {
        title = defaultTitles[2];
        body = normalizePanoramaParagraphs(cleanSectionText(chunk));
      } else {
        title = candidateTitle;
        body = isPanorama ? normalizePanoramaParagraphs(candidateBody) : candidateBody;
      }
    } else {
      const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length >= 2 && lines[0].length <= 130) {
        const candidateTitle = stripInlineWrapper(lines[0]);
        const candidateBody = stripDanglingLeadingBold(cleanSectionText(chunk.slice(chunk.indexOf(lines[0]) + lines[0].length)));
        if (isPanorama && matchupScoreTitleRx.test(candidateTitle)) {
          title = defaultTitles[2];
          body = normalizePanoramaParagraphs(`**${candidateTitle.replace(/[.:—–-]+$/, "").trim()}.** ${candidateBody}`);
        } else {
          title = candidateTitle;
          body = isPanorama ? normalizePanoramaParagraphs(candidateBody) : candidateBody;
        }
      } else if (chunk.length >= 80) {
        title = defaultTitles[chapterIdx] || "Panorama de la Cartelera";
        const cleaned = stripDanglingLeadingBold(cleanSectionText(chunk));
        body = isPanorama ? normalizePanoramaParagraphs(cleaned) : cleaned;
      }
    }
    if (title && body.length >= 45) {
      let normalizedBody = body;
      if (!isPanorama && !normalizedBody.includes("\n\n") && normalizedBody.includes("\n")) {
        const singleLines = normalizedBody
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        const avgLineLen =
          singleLines.length > 0
            ? singleLines.reduce((acc, l) => acc + l.length, 0) / singleLines.length
            : 0;
        if (singleLines.length >= 2 && avgLineLen >= 80) {
          normalizedBody = singleLines.join("\n\n");
        }
      }
      const chapterCtx = championCtx
        ? {
            ...championCtx,
            sectionContext: isPanorama ? undefined : `${title} ${normalizedBody}`,
          }
        : undefined;
      chapters.push({
        kicker: chapterKickers[chapterIdx] || "Panorama de la Cartelera",
        title: sanitizeEditorialSpanishGrammar(title, chapterCtx),
        body: sanitizeEditorialSpanishGrammar(normalizedBody, chapterCtx),
      });
    }
  }
  return chapters.length > 0 ? chapters : fallback;
}
export function parseClavesList(raw, fallback) {
  if (!raw || raw.trim().length < 25) return fallback;
  const lines = raw.split(/\n+/).map((l) => l.trim()).filter((l) => l.length > 18);
  const items = [];
  for (const line of lines.slice(0, 4)) {
    let title = "";
    let detail = "";
    const sepIdx = line.indexOf("::");
    if (sepIdx > 2 && sepIdx < 95) {
      title = stripInlineWrapper(line.slice(0, sepIdx));
      let rawDetail = line.slice(sepIdx + 2).trim();
      if (/^\*\*[^*]+\*\*$/.test(rawDetail)) {
        rawDetail = rawDetail.slice(2, -2).trim();
      }
      detail = rawDetail;
    } else {
      const boldMatch = /^\*\*([^*]{3,80})\*\*[:\s—-]*(.+)$/.exec(line.replace(/^[-•\d.)\s]+/, ""));
      if (boldMatch) {
        title = stripInlineWrapper(boldMatch[1]);
        detail = boldMatch[2].trim();
      } else {
        const colonIdx = line.indexOf(":");
        if (colonIdx > 3 && colonIdx < 75) {
          title = stripInlineWrapper(line.slice(0, colonIdx));
          detail = line.slice(colonIdx + 1).trim();
        }
      }
    }
    if (title && detail.length >= 15) {
      items.push({ title: sanitizeEditorialSpanishGrammar(title), detail: sanitizeEditorialSpanishGrammar(detail) });
    }
  }
  return items.length >= 2 ? items : fallback;
}
export function parseSpotlight(raw, fallback) {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed || /^ningun[oa]\b/i.test(trimmed) || /^no aplica\b/i.test(trimmed) || trimmed.length < 40) {
    return null;
  }
  const pipeIdx = trimmed.indexOf("||");
  const colonIdx = trimmed.indexOf("::");
  const sepIdx = pipeIdx > 2 && pipeIdx < 120 ? pipeIdx : colonIdx > 2 && colonIdx < 120 ? colonIdx : -1;
  if (sepIdx !== -1) {
    const title = stripInlineWrapper(trimmed.slice(0, sepIdx));
    const body = cleanSectionText(trimmed.slice(sepIdx + 2));
    if (title && body.length >= 40) {
      return { title: sanitizeEditorialSpanishGrammar(title), body: sanitizeEditorialSpanishGrammar(body) };
    }
  }
  const lines = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 2 && lines[0].length <= 105) {
    const title = stripInlineWrapper(lines[0]);
    const body = cleanSectionText(lines.slice(1).join("\n\n"));
    if (title && body.length >= 40) {
      return { title: sanitizeEditorialSpanishGrammar(title), body: sanitizeEditorialSpanishGrammar(body) };
    }
  }
  return fallback;
}
export function stripHtmlToPlainText(rawHtml: string, maxChars = 3200): string {
  if (!rawHtml) return "";
  const cleaned = String(rawHtml)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<(?:\/p|br|\/div|\/li|\/h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&mdash;/gi, " — ")
    .replace(/&ndash;/gi, "–")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : " ";
    })
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (cleaned.length <= maxChars) return cleaned;
  const cut = cleaned.slice(0, maxChars);
  const lastPeriod = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("\n"));
  return (lastPeriod > maxChars * 0.7 ? cut.slice(0, lastPeriod + 1) : cut).trim();
}
export function parseTacticalKeys(
  raw: string,
  fallback: Array<{ title: string; summary: string }>,
  maxItems = 3
) {
  if (!raw || raw.trim().length < 25) return fallback;
  const lines = raw
    .split(/\n+/)
    .map((l) => l.replace(/^(?:[-•*]|\d{1,2}[.)])\s+/, "").trim())
    .filter((l) => l.length > 16);
  const items: Array<{ title: string; summary: string }> = [];
  for (const line of lines.slice(0, maxItems + 2)) {
    let title = "";
    let summary = "";
    const pipeIdx = line.indexOf("||");
    const colonDoubleIdx = line.indexOf("::");
    const sepIdx =
      pipeIdx > 2 && pipeIdx < 95
        ? pipeIdx
        : colonDoubleIdx > 2 && colonDoubleIdx < 95
        ? colonDoubleIdx
        : -1;
    if (sepIdx !== -1) {
      title = stripInlineWrapper(line.slice(0, sepIdx));
      summary = line.slice(sepIdx + 2).trim();
    } else {
      const colonIdx = line.indexOf(":");
      if (colonIdx > 3 && colonIdx < 75) {
        title = stripInlineWrapper(line.slice(0, colonIdx));
        summary = line.slice(colonIdx + 1).trim();
      }
    }
    if (/^\*\*[^*]+\*\*$/.test(summary)) {
      summary = summary.slice(2, -2).trim();
    }
    if (title && summary.length >= 18) {
      items.push({
        title: sanitizeEditorialSpanishGrammar(title),
        summary: sanitizeEditorialSpanishGrammar(summary),
      });
    }
    if (items.length >= maxItems) break;
  }
  if (items.length < 2) return fallback;
  // When requesting all 4 Four Factors and the LLM only returned 2 or 3, fill missing factor(s) from deterministic fallback
  if (maxItems === 4 && items.length < 4 && fallback.length >= 4) {
    const factorDetectors: Array<{ idx: number; rx: RegExp }> = [
      { idx: 0, rx: /\b(?:efg|tiro efectivo|eficiencia(?:\s+en\s+el)?\s+tiro)\b/i },
      { idx: 1, rx: /\b(?:tov|p[eé]rdidas|cuidado\s+del\s+bal[oó]n|posesi[oó]n)\b/i },
      { idx: 2, rx: /\b(?:oreb|rebote\s+ofensivo|segunda\s+oportunidad|tableros)\b/i },
      { idx: 3, rx: /\b(?:ftr|tiros?\s+libres?|l[ií]nea\s+de\s+personal|visitas?\s+a\s+la\s+l[ií]nea)\b/i },
    ];
    const combinedText = items.map((it) => `${it.title} ${it.summary}`).join(" ");
    for (const det of factorDetectors) {
      if (items.length >= 4) break;
      if (!det.rx.test(combinedText) && fallback[det.idx]) {
        items.push(fallback[det.idx]);
      }
    }
    while (items.length < 4 && fallback[items.length]) {
      items.push(fallback[items.length]);
    }
  }
  return items.slice(0, maxItems);
}
const ENGLISH_WIRE_STOPWORDS_RE =
  /\b(?:the|and|with|for|from|after|their|they|including|overtime|scored|points|rebounds|assists|beating|victory|rallied|dominated|added|had|streak|start|finish|half|quarter|fourth|third|second|first|finished|while|against|win|wins|game|games|opened|stay|holiday|beat|led|shooting|bench|coach|said|told)\b/gi;

const SPANISH_QUOTE_MARKERS_RE =
  /\b(?:el|la|los|las|de|del|que|en|con|por|para|un|una|nos|me|mi|mis|nuestro|nuestra|hemos|estamos|sabíamos|pudimos|pude|jugamos|creo|cuando|pero|muy|más|todo|esta|este|partido|equipo|balón|victoria|defensa|ataque|cuarto|canasta|tiro|rebote|pista|vestuario|rival|compañeros|noche|siempre|nunca|así|también|porque|aunque|desde|hasta|sobre|entre|fuimos|hicimos|salimos|queríamos|tenemos|estoy|estaban|siento|intentamos)\b/gi;

const THIRD_PERSON_BOXSCORE_RECAP_RE =
  /\b(?:anot[oó]|sum[oó]|aport[oó]|a[ñn]adi[oó]|agreg[oó]|firm[oó]|registr[oó]|totaliz[oó]|complet[oó]|coloc[oó]|alcanz[oó]|acab[oó]\s+con|termin[oó]\s+con|encest[oó]|captur[oó]|reparti[oó]|lider[oó]|comand[oó]|scored|had|added|tallied|posted|finished\s+with|poured\s+in)\s+(?:otros\s+|otras\s+)?\d{1,2}\s+(?:puntos|tantos|pts|rebotes|reb|asistencias|ast|robos|tapones|triples|points|rebounds|assists|steals|blocks)\b/i;

const THIRD_PERSON_INDIRECT_REPORT_RE =
  /(?:\b(?:que\s+)?el\s+(?:t[eé]cnico|entrenador|base|escolta|alero|ala-p[ií]vot|p[ií]vot|jugador|pívot)\s+[A-ZÁÉÍÓÚÑ][A-Za-zÀ-ÿ'’.-]+(?:\s+[A-ZÁÉÍÓÚÑ][A-Za-zÀ-ÿ'’.-]+)?\s+(?:calific[oó]|describi[oó]|defini[oó]|se[ñn]al[oó]|asegur[oó]|afirm[oó]|dijo|reconoci[oó]|explic[oó]|coment[oó]|admiti[oó])\b|\ben\s+la\s+(?:impresionante|trabajada|ajustada|contundente|c[oó]moda|sufrida|ag[oó]nica|hist[oó]rica|aplastante)?\s*(?:victoria|derrota|recuperaci[oó]n|remontada)\s+de\s+los\s+[A-ZÁÉÍÓÚÑ0-9]|\b(?:tras\s+sus|de\s+nuestras)\s+(?:[uú]nicas\s+|dos\s+|tres\s+)?derrotas\s+consecutivas\s+de\s+la\s+temporada\b|^Los\s+[A-ZÁÉÍÓÚÑ][A-Za-zÀ-ÿ0-9]+\s+nos\s+(?:repusimos|recuperamos|impusimos)\s+de\s+forma\s+impresionante\b)/i;

const WIRE_SCORELINE_RESULT_RE =
  /(?:\b(?:en la victoria|al vencer|para vencer|para imponerse|doblegando|superando|derrotando|para llevarse el triunfo|beating|defeating|topping|for a)\b[^.]{0,80}\b\d{2,3}\s*[-–—]\s*\d{2,3}\b|\b\d{2,3}\s*[-–—]\s*\d{2,3}\s+(?:victory|win|sobre|ante)\b)/i;

const UNMISTAKABLE_ENGLISH_WIRE_RE =
  /\b(?:scored\s+\d+|had\s+\d+\s+points|added\s+\d+\s+points|win\s+streak|rallied\s+in\s+the|dominated\s+\w+\s+from\s+start|beating\s+the\s+|for\s+a\s+\d{2,3}\s*[-–—]\s*\d{2,3}\s+(?:victory|win)|including\s+\w+\s+in\s+overtime)\b/i;

export function isValidDirectQuoteEs(quote: string, speaker?: string): boolean {
  const clean = String(quote || "")
    .replace(/^[«"“'‘]+|[»"”'’]+$/g, "")
    .replace(/\*\*/g, "")
    .trim();
  if (!clean || clean.length < 18 || /^ningun[ao]\b/i.test(clean)) return false;

  // Reject unmistakable English wire-service recap phrases
  if (UNMISTAKABLE_ENGLISH_WIRE_RE.test(clean)) return false;

  // Reject predominantly English text (untranslated wire copy or untranslated quotes)
  const enMatches = clean.match(ENGLISH_WIRE_STOPWORDS_RE) || [];
  const esMatches = clean.match(SPANISH_QUOTE_MARKERS_RE) || [];
  if (enMatches.length >= 3 && enMatches.length >= esMatches.length) return false;
  if (enMatches.length >= 2 && esMatches.length === 0) return false;

  // Reject third-person box-score recap narration and indirect reporter speech
  if (THIRD_PERSON_BOXSCORE_RECAP_RE.test(clean)) return false;
  if (THIRD_PERSON_INDIRECT_REPORT_RE.test(clean)) return false;
  if (WIRE_SCORELINE_RESULT_RE.test(clean)) return false;

  // Reject quotes that start by narrating the speaker themselves in 3rd person ("Wembanyama had...", "Tatum anotó...")
  const speakerTokens = String(speaker || "")
    .split(/\s+/)
    .map((t) => t.replace(/[^A-Za-zÀ-ÿ'-]/g, ""))
    .filter((t) => t.length >= 4);
  for (const tok of speakerTokens) {
    const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (
      new RegExp(
        `^${escaped}\\b[^,.]{0,28}\\b(?:scored|had|added|led|finished|tallied|posted|anot[oó]|sum[oó]|aport[oó]|a[ñn]adi[oó]|agreg[oó]|firm[oó]|lider[oó]|comand[oó]|encest[oó]|captur[oó]|calific[oó]|describi[oó]|se[ñn]al[oó]|asegur[oó]|afirm[oó]|dijo|reconoci[oó]|explic[oó])\\b`,
        "i"
      ).test(clean)
    ) {
      return false;
    }
  }

  return true;
}

export function extractDirectQuotesFromRecap(storyText: string, maxQuotes = 3): string[] {
  const clean = String(storyText || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean
    .split(/(?<=[.!?]["”]?)\s+(?=[A-Z"“])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 24);
  const picked: string[] = [];
  const seen = new Set<string>();
  // Avoid matching boxscore "added 23 points" as speech attribution
  const attributionRe =
    /\b(?:said|told|noted|explained|asked|continued|laughed|smiled|recalled|admitted|remarked|acknowledged|emphasized)\b|\badded\b(?=\s*(?:that\b|,|:))/i;

  for (let i = 0; i < sentences.length; i++) {
    const cur = sentences[i];
    const quoteMatches = Array.from(cur.matchAll(/["“]([^"”]{20,260})["”]/g));
    if (quoteMatches.length === 0) continue;
    // Require at least one genuine full spoken quote (>=38 chars and >=7 words),
    // rejecting short 3-4 word scare-quotes like "a really deplorable performance" embedded in AP narration
    const substantiveQuote = quoteMatches.find((m) => {
      const inner = String(m[1] || "").trim();
      const wordCount = inner.split(/\s+/).filter(Boolean).length;
      return inner.length >= 38 && wordCount >= 7;
    });
    if (!substantiveQuote) continue;

    // Reject sentences whose unquoted text is third-person boxscore recap narration
    const outsideQuotes = cur.replace(/["“][^"”]*["”]/g, " ");
    if (THIRD_PERSON_BOXSCORE_RECAP_RE.test(outsideQuotes)) continue;

    let snippet = cur;
    if (!attributionRe.test(outsideQuotes) && i + 1 < sentences.length && attributionRe.test(sentences[i + 1])) {
      snippet = `${cur} ${sentences[i + 1]}`;
    } else if (!attributionRe.test(outsideQuotes) && i > 0 && attributionRe.test(sentences[i - 1])) {
      snippet = `${sentences[i - 1]} ${cur}`;
    }
    const snippetOutside = snippet.replace(/["“][^"”]*["”]/g, " ");
    if (!attributionRe.test(snippetOutside)) continue;
    const norm = snippet.slice(0, 80).toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    picked.push(snippet.slice(0, 320).trim());
    if (picked.length >= maxQuotes) break;
  }
  return picked;
}

export function parsePostgameQuotes(raw: string): Array<{ speaker: string; teamAbbr?: string; quoteEs: string; sourceTitle?: string }> {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (
    !trimmed ||
    /^(?:ningun[ao]|no aplica|sin declaraciones|sin citas|n\/a|none)\b/i.test(trimmed)
  ) {
    return [];
  }
  const lines = trimmed
    .split(/\n+/)
    .map((l) => l.replace(/^[-•*\d.)\s]+/, "").trim())
    .filter((l) => l.length > 20);
  const quotes: Array<{ speaker: string; teamAbbr?: string; quoteEs: string; sourceTitle?: string }> = [];
  for (const line of lines) {
    const parts = line.split("|").map((p) => p.trim());
    if (parts.length < 3) continue;
    const speaker = stripInlineWrapper(parts[0]);
    const maybeTeam = stripInlineWrapper(parts[1]).toUpperCase();
    const hasTeamAbbr = /^[A-Z]{2,4}$/.test(maybeTeam);
    const quoteRaw = hasTeamAbbr ? parts[2] : parts[1];
    const sourceRaw = hasTeamAbbr ? parts[3] || "" : parts[2] || "";
    const quoteClean = quoteRaw
      .replace(/^[«"“'‘]+|[»"”'’]+$/g, "")
      .replace(/\*\*/g, "")
      .trim();
    if (!speaker || speaker.length < 3 || /^(?:autor|jugador|nombre|protagonista|n\/a)$/i.test(speaker)) {
      continue;
    }
    if (!isValidDirectQuoteEs(quoteClean, speaker)) {
      continue;
    }
    quotes.push({
      speaker: sanitizeEditorialSpanishGrammar(speaker),
      teamAbbr: hasTeamAbbr ? maybeTeam : undefined,
      quoteEs: sanitizeEditorialSpanishGrammar(quoteClean),
      sourceTitle: sourceRaw ? stripInlineWrapper(sourceRaw).slice(0, 70) : undefined,
    });
    if (quotes.length >= 2) break;
  }
  return quotes;
}
export function extractTacticalRecapDigest(storyText: string, maxChars = 650): string {
  const clean = String(storyText || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxChars) return clean;
  const sentences = clean
    .split(/(?<=[.!?])\s+(?=[A-Z"“])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);
  if (sentences.length === 0) return clean.slice(0, maxChars).trim();
  const tacticalRe = /\b(defens\w*|zone|switch\w*|blitz\w*|double[- ]team\w*|guard\w*|paint|3-point\w*|three-point\w*|rebound\w*|turnover\w*|run|clutch|overtime|adjust\w*|fourth quarter|third quarter|first quarter|second half|halftime|comeback|rall(?:y|ied)|surg(?:e|ed)|eras(?:e|ed)|seal(?:ed|ing)|pull(?:ed|ing)? away|down the stretch|final minutes|bench|spark(?:ed)?|foul|injur\w*|streak|career[- ]high|franchise|coach|said|told|matchup\w*)\b/i;
  const picked: string[] = [];
  const used = new Set<number>();
  const tryAdd = (idx: number) => {
    if (used.has(idx) || !sentences[idx]) return;
    const candidate = sentences[idx];
    const currentLen = picked.join(" ").length;
    if (picked.length > 0 && currentLen + candidate.length + 1 > maxChars) return;
    picked.push(candidate);
    used.add(idx);
  };
  // Always keep lead sentence
  tryAdd(0);
  // Prioritize direct quotes first, then tactical/defensive sentences
  for (let i = 1; i < sentences.length; i++) {
    if (/["“][^"”]{12,}["”]/.test(sentences[i])) tryAdd(i);
  }
  for (let i = 1; i < sentences.length; i++) {
    if (tacticalRe.test(sentences[i])) tryAdd(i);
  }
  for (let i = 1; i < sentences.length; i++) {
    tryAdd(i);
  }
  const joined = picked.join(" ").trim();
  return joined.length <= maxChars ? joined : `${joined.slice(0, maxChars - 1).trim()}…`;
}
export function parseNightQuotes(
  raw: string
): Array<{ speaker: string; teamAbbr?: string; matchup?: string; quoteEs: string; sourceTitle?: string }> {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (
    !trimmed ||
    /^(?:ningun[ao]|no aplica|sin declaraciones|sin citas|n\/a|none)\b/i.test(trimmed)
  ) {
    return [];
  }
  const lines = trimmed
    .split(/\n+/)
    .map((l) => l.replace(/^[-•*\d.)\s]+/, "").trim())
    .filter((l) => l.length > 22);
  const quotes: Array<{ speaker: string; teamAbbr?: string; matchup?: string; quoteEs: string; sourceTitle?: string }> = [];
  for (const line of lines) {
    const parts = line.split("|").map((p) => p.trim());
    if (parts.length < 3) continue;
    const speaker = stripInlineWrapper(parts[0]);
    const maybeTeam = stripInlineWrapper(parts[1]).toUpperCase();
    const hasTeamAbbr = /^[A-Z]{2,4}$/.test(maybeTeam);
    let matchup: string | undefined;
    let quoteRaw = "";
    let sourceRaw = "";
    if (parts.length >= 5 && hasTeamAbbr) {
      matchup = stripInlineWrapper(parts[2]).slice(0, 28);
      quoteRaw = parts[3];
      sourceRaw = parts[4] || "";
    } else if (parts.length === 4 && hasTeamAbbr) {
      const p2Clean = stripInlineWrapper(parts[2]);
      if (/^[A-Z]{2,4}\s*(?:vs\.?|@|-|–)\s*[A-Z]{2,4}$/i.test(p2Clean)) {
        matchup = p2Clean.toUpperCase();
        quoteRaw = parts[3];
        sourceRaw = "";
      } else {
        quoteRaw = parts[2];
        sourceRaw = parts[3] || "";
      }
    } else {
      quoteRaw = hasTeamAbbr ? parts[2] : parts[1];
      sourceRaw = hasTeamAbbr ? parts[3] || "" : parts[2] || "";
    }
    const quoteClean = quoteRaw
      .replace(/^[«"“'‘]+|[»"”'’]+$/g, "")
      .replace(/\*\*/g, "")
      .trim();
    if (!speaker || speaker.length < 3 || /^(?:autor|jugador|nombre|protagonista|n\/a)$/i.test(speaker)) {
      continue;
    }
    if (!isValidDirectQuoteEs(quoteClean, speaker)) {
      continue;
    }
    quotes.push({
      speaker: sanitizeEditorialSpanishGrammar(speaker),
      teamAbbr: hasTeamAbbr ? maybeTeam : undefined,
      matchup,
      quoteEs: sanitizeEditorialSpanishGrammar(quoteClean),
      sourceTitle: sourceRaw ? stripInlineWrapper(sourceRaw).slice(0, 70) : undefined,
    });
    if (quotes.length >= 3) break;
  }
  return quotes;
}
export interface TeamSeasonFourFactors {
  efgPct: number | null;
  tovPct: number | null;
  orebPct: number | null;
  ftRate: number | null;
}

export interface LeagueSeasonFourFactorsBenchmarks {
  nbaSeasonAvg: TeamSeasonFourFactors;
  byTeamAbbr: Map<string, TeamSeasonFourFactors>;
}

export function computeSeasonFourFactorsBenchmarks(
  leagueTeams?: any[] | null
): LeagueSeasonFourFactorsBenchmarks {
  const byTeamAbbr = new Map<string, TeamSeasonFourFactors>();
  const r1 = (v: number) => Math.round(v * 10) / 10;

  let lgFgm = 0;
  let lgFg3m = 0;
  let lgFga = 0;
  let lgFtm = 0;
  let lgFta = 0;
  let lgTov = 0;
  let lgOrebSum = 0;
  let lgOrebCount = 0;

  const fallbackEfg: number[] = [];
  const fallbackTov: number[] = [];
  const fallbackOreb: number[] = [];
  const fallbackFtr: number[] = [];

  for (const tm of leagueTeams || []) {
    const abbr = String(tm?.abbreviation || tm?.abbr || "").toUpperCase();
    if (!abbr) continue;
    const games = Array.isArray(tm?.games) ? tm.games : [];

    let sumFgm = 0;
    let sumFg3m = 0;
    let sumFga = 0;
    let sumFtm = 0;
    let sumFta = 0;
    let sumTov = 0;
    let orebSum = 0;
    let orebCount = 0;

    for (const g of games) {
      const fga = Number(g?.fga || 0);
      if (fga <= 0) continue;
      const fgm = Number(g?.fgm || 0);
      const fg3m = Number(g?.fg3m || 0);
      const ftm = Number(g?.ftm || 0);
      const fta = Number(g?.fta || 0);
      const tov = Number(g?.tov || 0);
      sumFgm += fgm;
      sumFg3m += fg3m;
      sumFga += fga;
      sumFtm += ftm;
      sumFta += fta;
      sumTov += tov;
      if (typeof g?.orebPct === "number" && Number.isFinite(g.orebPct) && g.orebPct > 0) {
        orebSum += g.orebPct;
        orebCount += 1;
      }
    }

    lgFgm += sumFgm;
    lgFg3m += sumFg3m;
    lgFga += sumFga;
    lgFtm += sumFtm;
    lgFta += sumFta;
    lgTov += sumTov;
    lgOrebSum += orebSum;
    lgOrebCount += orebCount;

    const efgVal =
      sumFga > 0
        ? r1(((sumFgm + 0.5 * sumFg3m) / sumFga) * 100)
        : typeof tm?.efgPct === "number" && Number.isFinite(tm.efgPct)
        ? r1(tm.efgPct)
        : typeof tm?.advanced?.efgPct === "number" && Number.isFinite(tm.advanced.efgPct)
        ? r1(tm.advanced.efgPct)
        : null;

    const possDenom = sumFga + 0.44 * sumFta + sumTov;
    const tovVal =
      possDenom > 0
        ? r1((sumTov / possDenom) * 100)
        : typeof tm?.tovPct === "number" && Number.isFinite(tm.tovPct)
        ? r1(tm.tovPct)
        : typeof tm?.advanced?.tovPct === "number" && Number.isFinite(tm.advanced.tovPct)
        ? r1(tm.advanced.tovPct)
        : null;

    const orebVal =
      orebCount > 0
        ? r1(orebSum / orebCount)
        : typeof tm?.orebPct === "number" && Number.isFinite(tm.orebPct)
        ? r1(tm.orebPct)
        : typeof tm?.advanced?.orebPct === "number" && Number.isFinite(tm.advanced.orebPct)
        ? r1(tm.advanced.orebPct)
        : null;

    const ftrVal =
      sumFga > 0
        ? r1((sumFtm / sumFga) * 100)
        : typeof tm?.ftRate === "number" && Number.isFinite(tm.ftRate)
        ? r1(tm.ftRate)
        : null;

    byTeamAbbr.set(abbr, {
      efgPct: efgVal,
      tovPct: tovVal,
      orebPct: orebVal,
      ftRate: ftrVal,
    });

    if (efgVal !== null) fallbackEfg.push(efgVal);
    if (tovVal !== null) fallbackTov.push(tovVal);
    if (orebVal !== null) fallbackOreb.push(orebVal);
    if (ftrVal !== null) fallbackFtr.push(ftrVal);
  }

  const meanOrNull = (arr: number[]) =>
    arr.length > 0 ? r1(arr.reduce((s, n) => s + n, 0) / arr.length) : null;

  const lgPossDenom = lgFga + 0.44 * lgFta + lgTov;
  const nbaSeasonAvg: TeamSeasonFourFactors = {
    efgPct: lgFga > 0 ? r1(((lgFgm + 0.5 * lgFg3m) / lgFga) * 100) : meanOrNull(fallbackEfg),
    tovPct: lgPossDenom > 0 ? r1((lgTov / lgPossDenom) * 100) : meanOrNull(fallbackTov),
    orebPct: lgOrebCount > 0 ? r1(lgOrebSum / lgOrebCount) : meanOrNull(fallbackOreb),
    ftRate: lgFga > 0 ? r1((lgFtm / lgFga) * 100) : meanOrNull(fallbackFtr),
  };

  return { nbaSeasonAvg, byTeamAbbr };
}

export function computeSlateTacticalRadar(
  gd: any,
  matchEnrichments: Map<string, any>,
  leagueTeams?: any[] | null
) {
  type TeamSlateRow = {
    eventId: string;
    matchupLabel: string;
    teamAbbr: string;
    teamName: string;
    isWinner: boolean;
    efgPct: number;
    tovPct: number;
    orebPct: number;
    ftRate: number;
    astPct: number;
    stocks: number;
  };
  const rows: TeamSlateRow[] = [];
  const perGameTacticalLines = new Map<string, string>();
  const defensiveDuels: string[] = [];
  const seenDuels = new Set<string>();

  const buildSide = (side: any, opp: any, sideLog: any, oppLog: any, m: any): TeamSlateRow => {
    const fga = Number(sideLog?.fga || 0);
    const fgm = Number(sideLog?.fgm || 0);
    const fg3m = Number(sideLog?.fg3m ?? side.fg3m ?? 0);
    const ftm = Number(sideLog?.ftm || 0);
    const fta = Number(sideLog?.fta || 0);
    const tov = Number(sideLog?.tov ?? side.tov ?? 0);
    const oreb = Number(sideLog?.oreb ?? 0);
    const ast = Number(sideLog?.ast ?? side.ast ?? 0);
    const stl = Number(sideLog?.stl ?? 0);
    const blk = Number(sideLog?.blk ?? 0);
    const oppReb = Number(oppLog?.reb ?? opp.reb ?? 0);
    const oppOreb = Number(oppLog?.oreb ?? 0);
    const oppDreb = Math.max(0, oppReb - oppOreb);

    const efgPct =
      typeof sideLog?.efgPct === "number" && Number.isFinite(sideLog.efgPct)
        ? sideLog.efgPct
        : typeof side.efgPct === "number" && Number.isFinite(side.efgPct)
        ? side.efgPct
        : fga > 0
        ? ((fgm + 0.5 * fg3m) / fga) * 100
        : 0;
    const estPoss = fga > 0 ? fga + 0.44 * fta + tov : Math.max(80, Number(m.pace || 98));
    const tovPct = (tov / Math.max(1, estPoss)) * 100;
    const hasRawOreb = typeof sideLog?.oreb === "number" && Number.isFinite(sideLog.oreb);
    const orebPct =
      hasRawOreb && oreb + oppDreb > 0
        ? (oreb / (oreb + oppDreb)) * 100
        : typeof sideLog?.orebPct === "number" && Number.isFinite(sideLog.orebPct) && sideLog.orebPct > 0
        ? sideLog.orebPct
        : 0;
    const ftRate = fga > 0 ? (ftm / fga) * 100 : 0;
    const astPct = fgm > 0 ? (ast / fgm) * 100 : 0;

    return {
      eventId: String(m.eventId),
      matchupLabel: `${m.away.abbr} ${m.away.score}-${m.home.score} ${m.home.abbr}`,
      teamAbbr: String(side.abbr || ""),
      teamName: String(side.name || side.shortName || side.abbr || ""),
      isWinner: Boolean(side.isWinner),
      efgPct: Number(efgPct.toFixed(1)),
      tovPct: Number(tovPct.toFixed(1)),
      orebPct: Number(orebPct.toFixed(1)),
      ftRate: Number(ftRate.toFixed(1)),
      astPct: Number(astPct.toFixed(1)),
      stocks: stl + blk,
    };
  };

  for (const m of gd.matchups || []) {
    const enr = matchEnrichments.get(m.eventId);
    const awayRow = buildSide(m.away, m.home, enr?.awayLog, enr?.homeLog, m);
    const homeRow = buildSide(m.home, m.away, enr?.homeLog, enr?.awayLog, m);
    rows.push(awayRow, homeRow);

    const winRow = awayRow.isWinner ? awayRow : homeRow;
    const loseRow = awayRow.isWinner ? homeRow : awayRow;
    const factorScores = [
      { label: "Eficiencia de tiro (eFG%)", score: (winRow.efgPct - loseRow.efgPct) * 0.40 },
      { label: "Cuidado del balón (TOV%)", score: (loseRow.tovPct - winRow.tovPct) * 0.25 * 1.6 },
      { label: "Rebote ofensivo (OREB%)", score: (winRow.orebPct - loseRow.orebPct) * 0.20 },
      { label: "Viajes a la línea (FTr)", score: (winRow.ftRate - loseRow.ftRate) * 0.15 },
    ].sort((a, b) => b.score - a.score);
    const decisive = factorScores[0]?.label || "Eficiencia de tiro (eFG%)";
    perGameTacticalLines.set(
      m.eventId,
      `Four Factors (${winRow.teamAbbr} vs ${loseRow.teamAbbr}): eFG ${winRow.efgPct.toFixed(1)}% vs ${loseRow.efgPct.toFixed(1)}% | TOV% ${winRow.tovPct.toFixed(1)}% vs ${loseRow.tovPct.toFixed(1)}% | OREB% ${winRow.orebPct.toFixed(1)}% vs ${loseRow.orebPct.toFixed(1)}% | FTr ${winRow.ftRate.toFixed(1)}% vs ${loseRow.ftRate.toFixed(1)}% | ROB+TAP ${winRow.stocks} vs ${loseRow.stocks} | Factor decisivo: ${decisive}`
    );

    if (Array.isArray(enr?.pbp?.defensiveDuels)) {
      for (const duel of enr.pbp.defensiveDuels.slice(0, 2)) {
        const cleanDuel = String(duel || "").trim();
        if (!cleanDuel) continue;
        const tagged = `[${m.away.abbr} @ ${m.home.abbr}] ${cleanDuel}`;
        if (!seenDuels.has(tagged) && defensiveDuels.length < 6) {
          seenDuels.add(tagged);
          defensiveDuels.push(tagged);
        }
      }
    }
  }

  const seasonBenchmarks = computeSeasonFourFactorsBenchmarks(leagueTeams);
  const r1 = (v: number) => Math.round(v * 10) / 10;

  const avgField = (list: TeamSlateRow[], getter: (r: TeamSlateRow) => number, onlyPositive = false): number | undefined => {
    const vals = list.map(getter).filter((v) => Number.isFinite(v) && (!onlyPositive || v > 0));
    if (vals.length === 0) return undefined;
    return r1(vals.reduce((s, v) => s + v, 0) / vals.length);
  };

  const slateEfgAvg = avgField(rows, (r) => r.efgPct, true);
  const slateTovAvg = avgField(rows, (r) => r.tovPct, true);
  const slateOrebAvg = avgField(rows, (r) => r.orebPct, true);
  const slateFtrAvg = avgField(rows, (r) => r.ftRate, true);

  const extremes: Array<{
    label: string;
    teamAbbr: string;
    valueDisplay: string;
    matchupLabel: string;
    eventId: string;
    factorKey: "efg" | "tov" | "oreb" | "ftr";
    value: number;
    lowerIsBetter: boolean;
    slateAvg?: number;
    nbaSeasonAvg?: number;
    teamSeasonAvg?: number;
    deltaVsTeamSeason?: number;
  }> = [];

  const pushExtreme = (
    factorKey: "efg" | "tov" | "oreb" | "ftr",
    label: string,
    row: TeamSlateRow,
    value: number,
    lowerIsBetter: boolean,
    slateAvg: number | undefined,
    nbaSeasonAvg: number | null,
    teamSeasonAvg: number | null
  ) => {
    const cleanVal = r1(value);
    extremes.push({
      label,
      teamAbbr: row.teamAbbr,
      valueDisplay: `${cleanVal.toFixed(1)}%`,
      matchupLabel: row.matchupLabel,
      eventId: row.eventId,
      factorKey,
      value: cleanVal,
      lowerIsBetter,
      ...(slateAvg !== undefined ? { slateAvg } : {}),
      ...(nbaSeasonAvg !== null ? { nbaSeasonAvg } : {}),
      ...(teamSeasonAvg !== null
        ? {
            teamSeasonAvg,
            deltaVsTeamSeason: r1(cleanVal - teamSeasonAvg),
          }
        : {}),
    });
  };

  if (rows.length > 0) {
    const bestEfg = [...rows].sort((a, b) => b.efgPct - a.efgPct)[0];
    const bestTov = [...rows].sort((a, b) => a.tovPct - b.tovPct)[0];
    const bestOreb = [...rows].sort((a, b) => b.orebPct - a.orebPct)[0];
    const bestFtr = [...rows].sort((a, b) => b.ftRate - a.ftRate)[0];

    if (bestEfg) {
      const tmSeason = seasonBenchmarks.byTeamAbbr.get(bestEfg.teamAbbr.toUpperCase())?.efgPct ?? null;
      pushExtreme(
        "efg",
        "Techo eFG%",
        bestEfg,
        bestEfg.efgPct,
        false,
        slateEfgAvg,
        seasonBenchmarks.nbaSeasonAvg.efgPct,
        tmSeason
      );
    }
    if (bestTov) {
      const tmSeason = seasonBenchmarks.byTeamAbbr.get(bestTov.teamAbbr.toUpperCase())?.tovPct ?? null;
      pushExtreme(
        "tov",
        "Menor TOV%",
        bestTov,
        bestTov.tovPct,
        true,
        slateTovAvg,
        seasonBenchmarks.nbaSeasonAvg.tovPct,
        tmSeason
      );
    }
    if (bestOreb && bestOreb.orebPct > 0) {
      const tmSeason = seasonBenchmarks.byTeamAbbr.get(bestOreb.teamAbbr.toUpperCase())?.orebPct ?? null;
      pushExtreme(
        "oreb",
        "Dominio OREB%",
        bestOreb,
        bestOreb.orebPct,
        false,
        slateOrebAvg,
        seasonBenchmarks.nbaSeasonAvg.orebPct,
        tmSeason
      );
    }
    if (bestFtr && bestFtr.ftRate > 0) {
      const tmSeason = seasonBenchmarks.byTeamAbbr.get(bestFtr.teamAbbr.toUpperCase())?.ftRate ?? null;
      pushExtreme(
        "ftr",
        "Máximo FTr",
        bestFtr,
        bestFtr.ftRate,
        false,
        slateFtrAvg,
        seasonBenchmarks.nbaSeasonAvg.ftRate,
        tmSeason
      );
    }
  }

  const winRows = rows.filter((r) => r.isWinner);
  const loseRows = rows.filter((r) => !r.isWinner);
  const avgWinEfg = winRows.length ? winRows.reduce((s, r) => s + r.efgPct, 0) / winRows.length : 0;
  const avgLoseEfg = loseRows.length ? loseRows.reduce((s, r) => s + r.efgPct, 0) / loseRows.length : 0;
  const avgWinTov = winRows.length ? winRows.reduce((s, r) => s + r.tovPct, 0) / winRows.length : 0;
  const avgLoseTov = loseRows.length ? loseRows.reduce((s, r) => s + r.tovPct, 0) / loseRows.length : 0;
  const avgWinOreb = winRows.length ? winRows.reduce((s, r) => s + r.orebPct, 0) / winRows.length : 0;
  const avgLoseOreb = loseRows.length ? loseRows.reduce((s, r) => s + r.orebPct, 0) / loseRows.length : 0;
  const avgWinFtr = winRows.length ? winRows.reduce((s, r) => s + r.ftRate, 0) / winRows.length : 0;
  const avgLoseFtr = loseRows.length ? loseRows.reduce((s, r) => s + r.ftRate, 0) / loseRows.length : 0;

  const bestEfgRow = [...rows].sort((a, b) => b.efgPct - a.efgPct)[0];
  const bestTovRow = [...rows].sort((a, b) => a.tovPct - b.tovPct)[0];
  const bestOrebRow = [...rows].sort((a, b) => b.orebPct - a.orebPct)[0];
  const bestFtrRow = [...rows].sort((a, b) => b.ftRate - a.ftRate)[0];

  const fallbackKeys: Array<{ title: string; summary: string }> = [
    {
      title: "Eficiencia en el tiro (eFG%)",
      summary: bestEfgRow
        ? `Los ganadores promediaron ${avgWinEfg.toFixed(1)}% eFG frente al ${avgLoseEfg.toFixed(1)}% de los perdedores, con **${bestEfgRow.teamName}** fijando el techo de la noche (${bestEfgRow.efgPct.toFixed(1)}% eFG en ${bestEfgRow.matchupLabel}).`
        : `La eficacia efectiva en el tiro marcó la primera brecha entre vencedores (${avgWinEfg.toFixed(1)}%) y derrotados (${avgLoseEfg.toFixed(1)}%).`,
    },
    {
      title: "Cuidado del balón (TOV%)",
      summary: bestTovRow
        ? `Los vencedores protegieron mejor cada posesión (${avgWinTov.toFixed(1)}% TOV frente al ${avgLoseTov.toFixed(1)}% rival), liderados en pulcritud por **${bestTovRow.teamName}** con solo un ${bestTovRow.tovPct.toFixed(1)}% de pérdidas (${bestTovRow.matchupLabel}).`
        : `La economía de posesiones inclinó la balanza: ${avgWinTov.toFixed(1)}% de pérdidas en ganadores frente al ${avgLoseTov.toFixed(1)}% en los derrotados.`,
    },
    {
      title: "Rebote ofensivo (OREB%)",
      summary: bestOrebRow && bestOrebRow.orebPct > 0
        ? `En el pulso bajo el aro rival (${avgWinOreb.toFixed(1)}% OREB en ganadores frente al ${avgLoseOreb.toFixed(1)}% en perdedores), **${bestOrebRow.teamName}** marcó el techo de segundas opciones con un ${bestOrebRow.orebPct.toFixed(1)}% de rebote ofensivo (${bestOrebRow.matchupLabel}).`
        : `La lucha por el rebote ofensivo dejó un balance global de ${avgWinOreb.toFixed(1)}% para los ganadores frente al ${avgLoseOreb.toFixed(1)}% de sus rivales.`,
    },
    {
      title: "Visitas a la línea (FTr)",
      summary: bestFtrRow && bestFtrRow.ftRate > 0
        ? `La agresividad para forzar tiros libres separó el rendimiento (${avgWinFtr.toFixed(1)}% FTr en ganadores por ${avgLoseFtr.toFixed(1)}% en perdedores), con **${bestFtrRow.teamName}** liderando la noche en visitas a la personal (${bestFtrRow.ftRate.toFixed(1)}% FTr en ${bestFtrRow.matchupLabel}).`
        : `El ratio de tiros libres convertidos por lanzamiento de campo cerró en ${avgWinFtr.toFixed(1)}% para los vencedores frente al ${avgLoseFtr.toFixed(1)}% rival.`,
    },
  ];

  const dossierText = [
    `PROMEDIO 4 FOUR FACTORS GANADORES VS PERDEDORES: eFG% ${avgWinEfg.toFixed(1)}% vs ${avgLoseEfg.toFixed(1)}% | TOV% ${avgWinTov.toFixed(1)}% vs ${avgLoseTov.toFixed(1)}% | OREB% ${avgWinOreb.toFixed(1)}% vs ${avgLoseOreb.toFixed(1)}% | FTr ${avgWinFtr.toFixed(1)}% vs ${avgLoseFtr.toFixed(1)}%`,
    extremes.length > 0
      ? `EXTREMOS DE LOS 4 FOUR FACTORS DE LA NOCHE: ${extremes.map((e) => `${e.label}: ${e.teamAbbr} (${e.valueDisplay}, ${e.matchupLabel})`).join(" | ")}`
      : "",
    defensiveDuels.length > 0
      ? `DUELOS DEFENSIVOS DIRECTOS VERIFICADOS EN PLAY-BY-PLAY: ${defensiveDuels.join(" | ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    keys: fallbackKeys,
    extremes,
    defensiveDuels,
    perGameTacticalLines,
    dossierText,
    slateAvgs: {
      efgPct: slateEfgAvg,
      tovPct: slateTovAvg,
      orebPct: slateOrebAvg,
      ftRate: slateFtrAvg,
    },
    nbaSeasonAvg: seasonBenchmarks.nbaSeasonAvg,
  };
}

export function hydrateTacticalRadarBenchmarks<T>(
  payload: T,
  gd: any,
  leagueTeams?: any[] | null
): T {
  if (!payload || typeof payload !== "object") return payload;
  const p: any = payload;
  const rawExtremes = p?.tacticalRadar?.extremes;
  if (!Array.isArray(rawExtremes) || rawExtremes.length === 0) return payload;

  const needsHydration = rawExtremes.some(
    (e: any) =>
      typeof e?.slateAvg !== "number" ||
      typeof e?.nbaSeasonAvg !== "number" ||
      typeof e?.teamSeasonAvg !== "number"
  );
  if (!needsHydration) return payload;

  const teamByAbbr = new Map<string, any>();
  for (const tm of leagueTeams || []) {
    const abbr = String(tm?.abbreviation || tm?.abbr || "").toUpperCase();
    if (abbr) teamByAbbr.set(abbr, tm);
  }

  const quickEnrichments = new Map<string, any>();
  const targetDate = String(gd?.selectedDate || p?.date || "").slice(0, 10);
  for (const m of gd?.matchups || []) {
    const awayTm = teamByAbbr.get(String(m?.away?.abbr || "").toUpperCase());
    const homeTm = teamByAbbr.get(String(m?.home?.abbr || "").toUpperCase());
    const findLog = (tm: any) =>
      Array.isArray(tm?.games)
        ? tm.games.find(
            (g: any) =>
              String(g?.eventId || "") === String(m.eventId) ||
              (targetDate && String(g?.date || "").slice(0, 10) === targetDate)
          ) || null
        : null;
    quickEnrichments.set(m.eventId, {
      awayLog: findLog(awayTm),
      homeLog: findLog(homeTm),
    });
  }

  const freshRadar = computeSlateTacticalRadar(gd, quickEnrichments, leagueTeams);
  const seasonBench = computeSeasonFourFactorsBenchmarks(leagueTeams);
  const r1 = (v: number) => Math.round(v * 10) / 10;

  const inferFactorKey = (ext: any): "efg" | "tov" | "oreb" | "ftr" | null => {
    if (ext?.factorKey === "efg" || ext?.factorKey === "tov" || ext?.factorKey === "oreb" || ext?.factorKey === "ftr") {
      return ext.factorKey;
    }
    const lbl = String(ext?.label || "").toLowerCase();
    if (lbl.includes("efg")) return "efg";
    if (lbl.includes("tov")) return "tov";
    if (lbl.includes("oreb")) return "oreb";
    if (lbl.includes("ftr")) return "ftr";
    return null;
  };

  const hydratedExtremes = rawExtremes.map((ext: any) => {
    const fk = inferFactorKey(ext);
    if (!fk) return ext;
    const parsedVal =
      typeof ext?.value === "number" && Number.isFinite(ext.value)
        ? ext.value
        : Number.parseFloat(String(ext?.valueDisplay || "").replace(/[^0-9.-]/g, ""));
    const abbr = String(ext?.teamAbbr || "").toUpperCase();
    const tmSeason = seasonBench.byTeamAbbr.get(abbr);
    const slateAvg =
      fk === "efg"
        ? freshRadar.slateAvgs.efgPct
        : fk === "tov"
        ? freshRadar.slateAvgs.tovPct
        : fk === "oreb"
        ? freshRadar.slateAvgs.orebPct
        : freshRadar.slateAvgs.ftRate;
    const nbaSeasonAvg =
      fk === "efg"
        ? seasonBench.nbaSeasonAvg.efgPct
        : fk === "tov"
        ? seasonBench.nbaSeasonAvg.tovPct
        : fk === "oreb"
        ? seasonBench.nbaSeasonAvg.orebPct
        : seasonBench.nbaSeasonAvg.ftRate;
    const teamSeasonAvg =
      fk === "efg"
        ? tmSeason?.efgPct ?? null
        : fk === "tov"
        ? tmSeason?.tovPct ?? null
        : fk === "oreb"
        ? tmSeason?.orebPct ?? null
        : tmSeason?.ftRate ?? null;

    return {
      ...ext,
      factorKey: fk,
      lowerIsBetter: fk === "tov",
      ...(Number.isFinite(parsedVal) ? { value: r1(parsedVal) } : {}),
      ...(typeof ext?.slateAvg === "number"
        ? {}
        : slateAvg !== undefined
        ? { slateAvg }
        : {}),
      ...(typeof ext?.nbaSeasonAvg === "number"
        ? {}
        : nbaSeasonAvg !== null
        ? { nbaSeasonAvg }
        : {}),
      ...(typeof ext?.teamSeasonAvg === "number"
        ? {}
        : teamSeasonAvg !== null
        ? {
            teamSeasonAvg,
            ...(Number.isFinite(parsedVal)
              ? { deltaVsTeamSeason: r1(parsedVal - teamSeasonAvg) }
              : {}),
          }
        : {}),
    };
  });

  return {
    ...p,
    tacticalRadar: {
      ...p.tacticalRadar,
      extremes: hydratedExtremes,
    },
  } as T;
}
export function computeGameTacticalProfile(report: any) {
  const computeSide = (side: any, opp: any) => {
    const t = side.totals || {};
    const ot = opp.totals || {};
    const fga = Number(t.fga || 0);
    const fgm = Number(t.fgm || 0);
    const fg3a = Number(t.fg3a || 0);
    const ftm = Number(t.ftm || 0);
    const fta = Number(t.fta || 0);
    const tov = Number(t.tov || 0);
    const oreb = Number(t.oreb || 0);
    const ast = Number(t.ast || 0);
    const oppReb = Number(ot.reb || 0);
    const oppOreb = Number(ot.oreb || 0);
    const oppDreb = Math.max(0, oppReb - oppOreb);
    const efgPct = Number(
      typeof t.efgPct === "number" && Number.isFinite(t.efgPct)
        ? t.efgPct
        : fga > 0
        ? ((fgm + 0.5 * Number(t.fg3m || 0)) / fga) * 100
        : 0
    );
    const tovPct = (tov / Math.max(1, fga + 0.44 * fta + tov)) * 100;
    const orebPct = (oreb / Math.max(1, oreb + oppDreb)) * 100;
    const ftRate = (ftm / Math.max(1, fga)) * 100;
    const astPct = (ast / Math.max(1, fgm)) * 100;
    const threePointRatePct = (fg3a / Math.max(1, fga)) * 100;
    const ptsPaint = typeof t.ptsPaint === "number" && Number.isFinite(t.ptsPaint) ? t.ptsPaint : null;
    const paintSharePct = ptsPaint !== null && Number(side.score || 0) > 0 ? (ptsPaint / Number(side.score)) * 100 : null;
    return {
      abbr: String(side.abbr || ""),
      efgPct: Number(efgPct.toFixed(1)),
      tovPct: Number(tovPct.toFixed(1)),
      orebPct: Number(orebPct.toFixed(1)),
      ftRate: Number(ftRate.toFixed(1)),
      astPct: Number(astPct.toFixed(1)),
      paintSharePct: paintSharePct !== null ? Number(paintSharePct.toFixed(1)) : null,
      threePointRatePct: Number(threePointRatePct.toFixed(1)),
      ptsPaint,
      ptsFastBreak: typeof t.ptsFastBreak === "number" ? t.ptsFastBreak : null,
      ptsOffTov: typeof t.ptsOffTov === "number" ? t.ptsOffTov : null,
      ptsSecondChance: typeof t.ptsSecondChance === "number" ? t.ptsSecondChance : null,
    };
  };

  const awayMetrics = computeSide(report.away, report.home);
  const homeMetrics = computeSide(report.home, report.away);
  const winnerSide = report.away.isWinner ? awayMetrics : homeMetrics;
  const loserSide = report.away.isWinner ? homeMetrics : awayMetrics;

  const factorImpacts = [
    {
      label: "Acierto efectivo (eFG%)",
      score: (winnerSide.efgPct - loserSide.efgPct) * 0.4,
      summary: `${winnerSide.abbr} ${winnerSide.efgPct.toFixed(1)}% frente a ${loserSide.abbr} ${loserSide.efgPct.toFixed(1)}% en tiro efectivo`,
    },
    {
      label: "Cuidado del balón (TOV%)",
      score: (loserSide.tovPct - winnerSide.tovPct) * 0.25,
      summary: `${winnerSide.abbr} limitó sus pérdidas al ${winnerSide.tovPct.toFixed(1)}% de posesiones frente al ${loserSide.tovPct.toFixed(1)}% de ${loserSide.abbr}`,
    },
    {
      label: "Rebote ofensivo (OREB%)",
      score: (winnerSide.orebPct - loserSide.orebPct) * 0.2,
      summary: `${winnerSide.abbr} capturó el ${winnerSide.orebPct.toFixed(1)}% de sus rebotes en aro rival frente al ${loserSide.orebPct.toFixed(1)}% de ${loserSide.abbr}`,
    },
    {
      label: "Presión al tiro libre (FTr)",
      score: (winnerSide.ftRate - loserSide.ftRate) * 0.15,
      summary: `${winnerSide.abbr} generó un ratio de tiro libre de ${winnerSide.ftRate.toFixed(1)}% frente al ${loserSide.ftRate.toFixed(1)}% de ${loserSide.abbr}`,
    },
  ].sort((a, b) => b.score - a.score);

  const topFactor = factorImpacts[0];
  const pbpClosingAway = Array.isArray(report.pbpHighlights?.closingLineupAway) ? report.pbpHighlights.closingLineupAway : [];
  const pbpClosingHome = Array.isArray(report.pbpHighlights?.closingLineupHome) ? report.pbpHighlights.closingLineupHome : [];
  const fallbackClosing = (side: any) =>
    [...(side.starters || []), ...(side.bench || [])]
      .sort((a, b) => Number(b.minutes || 0) - Number(a.minutes || 0))
      .slice(0, 5)
      .map((p) => `#${p.jersey} ${p.name}`);

  return {
    away: awayMetrics,
    home: homeMetrics,
    decisiveFactorLabel: topFactor.label,
    decisiveFactorSummary: topFactor.summary,
    closingLineupAway: pbpClosingAway.length >= 3 ? pbpClosingAway.slice(0, 5) : fallbackClosing(report.away),
    closingLineupHome: pbpClosingHome.length >= 3 ? pbpClosingHome.slice(0, 5) : fallbackClosing(report.home),
    closingLineupVersion: report.pbpHighlights?.closingLineupVersion || 2,
    defensiveDuels: Array.isArray(report.pbpHighlights?.defensiveDuels) ? report.pbpHighlights.defensiveDuels.slice(0, 6) : [],
  };
}

function tryExtractJsonObject(raw: string): any | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const candidates = [unfenced];
  const firstBrace = unfenced.indexOf("{");
  const lastBrace = unfenced.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace && (firstBrace > 0 || lastBrace < unfenced.length - 1)) {
    candidates.push(unfenced.slice(firstBrace, lastBrace + 1));
  }
  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(cand);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // try next candidate
    }
  }
  return null;
}

/**
 * Parses a dedicated Panorama response returned as structured JSON `{ games: [{ eventId, text }] }`,
 * normalizing each entry to a single cohesive paragraph in exact matchup order with canonical
 * `**Away Score-Score Home.** ` lead-in. Transparently falls back to legacy `===PANORAMA===` text
 * if the model returned delimited plain text instead of JSON.
 */
export function parseStructuredPanoramaResponse(
  raw: string,
  panGames: Array<{
    eventId: string;
    away: { name: string; abbr?: string; score: number };
    home: { name: string; abbr?: string; score: number };
  }>
): { body: string; usedJson: boolean; matchedCount: number } {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return { body: "", usedJson: false, matchedCount: 0 };

  const json = tryExtractJsonObject(trimmed);
  const rawGames = Array.isArray(json?.games)
    ? json.games
    : Array.isArray(json?.partidos)
    ? json.partidos
    : null;

  if (rawGames && rawGames.length > 0 && Array.isArray(panGames) && panGames.length > 0) {
    const byEventId = new Map<string, string>();
    const unmatchedTexts: string[] = [];
    const expectedIds = new Set(panGames.map((g) => String(g.eventId).trim()));

    for (const item of rawGames) {
      const rawText = String(item?.text ?? item?.texto ?? item?.summary ?? "").trim();
      if (!rawText) continue;
      // Flatten accidental line breaks inside a single game mini-chronicle into clean spaces
      const cleanOnePara = rawText.replace(/\s*\n+\s*/g, " ").replace(/\s{2,}/g, " ").trim();
      const eid = String(item?.eventId ?? item?.event_id ?? item?.id ?? "").trim();
      if (eid && expectedIds.has(eid) && !byEventId.has(eid)) {
        byEventId.set(eid, cleanOnePara);
      } else {
        unmatchedTexts.push(cleanOnePara);
      }
    }

    const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const orderedParagraphs: string[] = [];
    let fallbackCursor = 0;

    for (const m of panGames) {
      const eid = String(m.eventId).trim();
      let text = byEventId.get(eid) || "";
      if (!text && fallbackCursor < unmatchedTexts.length) {
        text = unmatchedTexts[fallbackCursor++];
      }
      if (!text || text.length < 40) continue;

      const canonicalHeader = `**${m.away.name} ${m.away.score}-${m.home.score} ${m.home.name}.**`;
      const startsWithScoreHeader = new RegExp(
        `^(?:\\*\\*)?\\s*(?:${escapeRx(m.away.name)}|${escapeRx(m.home.name)}|${escapeRx(m.away.abbr || "")}|${escapeRx(m.home.abbr || "")})[^.\\n]{0,40}\\b(?:${m.away.score}\\s*[-–—]\\s*${m.home.score}|${m.home.score}\\s*[-–—]\\s*${m.away.score})\\b`,
        "i"
      ).test(text);
      if (!startsWithScoreHeader) {
        text = `${canonicalHeader} ${text}`;
      }
      orderedParagraphs.push(text);
    }

    if (orderedParagraphs.length > 0) {
      return {
        body: orderedParagraphs.join("\n\n").trim(),
        usedJson: true,
        matchedCount: orderedParagraphs.length,
      };
    }
  }

  // Fallback to legacy delimited ===PANORAMA=== text parsing
  const panParsed = parseDelimitedSections(trimmed, ["PANORAMA"]);
  const bodyRaw = (panParsed.PANORAMA || cleanSectionText(trimmed))
    .replace(/^={2,}\s*PANORAMA\s*={2,}\s*/i, "")
    .trim();
  return {
    body: bodyRaw,
    usedJson: false,
    matchedCount: bodyRaw ? bodyRaw.split(/\n{2,}/).filter(Boolean).length : 0,
  };
}

/**
 * Parses a focus-chapter expansion response returned as structured JSON `{ paragraphs: string[] }`,
 * transparently falling back to legacy `===FOCO===` delimited text if needed.
 */
export function parseStructuredFocusResponse(raw: string): { body: string; usedJson: boolean } {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return { body: "", usedJson: false };

  const json = tryExtractJsonObject(trimmed);
  const rawParas = Array.isArray(json?.paragraphs)
    ? json.paragraphs
    : Array.isArray(json?.parrafos)
    ? json.parrafos
    : null;

  if (rawParas && rawParas.length > 0) {
    const cleanParas = rawParas
      .map((p: any) =>
        String(p || "")
          .replace(/\s*\n+\s*/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim()
      )
      .filter((p: string) => p.length >= 25);
    if (cleanParas.length > 0) {
      return {
        body: cleanParas.join("\n\n"),
        usedJson: true,
      };
    }
  }

  const parsedFocus = parseDelimitedSections(trimmed, ["FOCO"]);
  let bodyRaw = (parsedFocus.FOCO || cleanSectionText(trimmed))
    .replace(/^={2,}\s*FOCO\s*={2,}\s*/i, "")
    .trim();
  if (!bodyRaw.includes("\n\n") && bodyRaw.includes("\n")) {
    const lines = bodyRaw.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 2) bodyRaw = lines.join("\n\n");
  }
  return { body: bodyRaw, usedJson: false };
}


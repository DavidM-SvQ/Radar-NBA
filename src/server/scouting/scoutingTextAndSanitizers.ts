// @ts-nocheck
import { normalizePlain, round1 } from "./scoutingConstants.ts";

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
  const visit = (node: any): any => {
    if (typeof node === "string") {
      return /\b\d{2}(?:[.,]\d+)?\s*metros\b/i.test(node)
        ? sanitizeImperialCourtDistancesEs(node)
        : node;
    }
    if (Array.isArray(node)) {
      let changed = false;
      const nextArr = node.map((item) => {
        const nextItem = visit(item);
        if (nextItem !== item) changed = true;
        return nextItem;
      });
      return changed ? nextArr : node;
    }
    if (node && typeof node === "object") {
      let changed = false;
      const nextObj: Record<string, any> = {};
      for (const [k, v] of Object.entries(node)) {
        const nextV = visit(v);
        if (nextV !== v) changed = true;
        nextObj[k] = nextV;
      }
      return changed ? nextObj : node;
    }
    return node;
  };
  return visit(payload) as T;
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

export function sanitizeEditorialSpanishGrammar(text) {
  if (!text) return text;
  const preserveLeadCase = (match, phrase) => {
    const cleanLead = match.replace(/^\*\*+/, "").trimStart();
    if (/^[A-ZÁÉÍÓÚÑ]/.test(cleanLead)) {
      return phrase.charAt(0).toUpperCase() + phrase.slice(1);
    }
    return phrase;
  };
  const cleaned = sanitizeInconsistentParentheticalMarginScores(
    sanitizeImperialCourtDistancesEs(stripUnverifiedMetaDisclaimers(text))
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
export function parseDynamicChapters(raw, fallback) {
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
      chapters.push({
        kicker: chapterKickers[chapterIdx] || "Panorama de la Cartelera",
        title: sanitizeEditorialSpanishGrammar(title),
        body: sanitizeEditorialSpanishGrammar(body),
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
    if (!quoteClean || quoteClean.length < 18 || /^ningun[ao]\b/i.test(quoteClean)) {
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
    if (!quoteClean || quoteClean.length < 18 || /^ningun[ao]\b/i.test(quoteClean)) {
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
export function computeSlateTacticalRadar(gd: any, matchEnrichments: Map<string, any>) {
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
    const orebPct = oreb + oppDreb > 0 ? (oreb / (oreb + oppDreb)) * 100 : 0;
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

  const extremes: Array<{
    label: string;
    teamAbbr: string;
    valueDisplay: string;
    matchupLabel: string;
    eventId: string;
  }> = [];

  if (rows.length > 0) {
    const bestEfg = [...rows].sort((a, b) => b.efgPct - a.efgPct)[0];
    const bestTov = [...rows].sort((a, b) => a.tovPct - b.tovPct)[0];
    const bestOreb = [...rows].sort((a, b) => b.orebPct - a.orebPct)[0];
    const bestFtr = [...rows].sort((a, b) => b.ftRate - a.ftRate)[0];

    if (bestEfg) {
      extremes.push({
        label: "Techo eFG%",
        teamAbbr: bestEfg.teamAbbr,
        valueDisplay: `${bestEfg.efgPct.toFixed(1)}%`,
        matchupLabel: bestEfg.matchupLabel,
        eventId: bestEfg.eventId,
      });
    }
    if (bestTov) {
      extremes.push({
        label: "Menor TOV%",
        teamAbbr: bestTov.teamAbbr,
        valueDisplay: `${bestTov.tovPct.toFixed(1)}%`,
        matchupLabel: bestTov.matchupLabel,
        eventId: bestTov.eventId,
      });
    }
    if (bestOreb && bestOreb.orebPct > 0) {
      extremes.push({
        label: "Dominio OREB%",
        teamAbbr: bestOreb.teamAbbr,
        valueDisplay: `${bestOreb.orebPct.toFixed(1)}%`,
        matchupLabel: bestOreb.matchupLabel,
        eventId: bestOreb.eventId,
      });
    }
    if (bestFtr && bestFtr.ftRate > 0) {
      extremes.push({
        label: "Máximo FTr",
        teamAbbr: bestFtr.teamAbbr,
        valueDisplay: `${bestFtr.ftRate.toFixed(1)}%`,
        matchupLabel: bestFtr.matchupLabel,
        eventId: bestFtr.eventId,
      });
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
  };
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

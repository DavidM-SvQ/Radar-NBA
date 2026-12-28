import { getEasternTodayIso } from "../../utils/staticSchedule.ts";

export const NBA_LIVE_HEADERS = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36", Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json" };
export const NBA_TEAM_ARENAS = { ATL: { arenaName: "State Farm Arena", arenaCity: "Atlanta" }, BOS: { arenaName: "TD Garden", arenaCity: "Boston" }, BKN: { arenaName: "Barclays Center", arenaCity: "Brooklyn" }, CHA: { arenaName: "Spectrum Center", arenaCity: "Charlotte" }, CHI: { arenaName: "United Center", arenaCity: "Chicago" }, CLE: { arenaName: "Rocket Arena", arenaCity: "Cleveland" }, DAL: { arenaName: "American Airlines Center", arenaCity: "Dallas" }, DEN: { arenaName: "Ball Arena", arenaCity: "Denver" }, DET: { arenaName: "Little Caesars Arena", arenaCity: "Detroit" }, GSW: { arenaName: "Chase Center", arenaCity: "San Francisco" }, HOU: { arenaName: "Toyota Center", arenaCity: "Houston" }, IND: { arenaName: "Gainbridge Fieldhouse", arenaCity: "Indianapolis" }, LAC: { arenaName: "Intuit Dome", arenaCity: "Inglewood" }, LAL: { arenaName: "Crypto.com Arena", arenaCity: "Los \xC1ngeles" }, MEM: { arenaName: "FedExForum", arenaCity: "Memphis" }, MIA: { arenaName: "Kaseya Center", arenaCity: "Miami" }, MIL: { arenaName: "Fiserv Forum", arenaCity: "Milwaukee" }, MIN: { arenaName: "Target Center", arenaCity: "Minneapolis" }, NOP: { arenaName: "Smoothie King Center", arenaCity: "Nueva Orleans" }, NYK: { arenaName: "Madison Square Garden", arenaCity: "Nueva York" }, OKC: { arenaName: "Paycom Center", arenaCity: "Oklahoma City" }, ORL: { arenaName: "Kia Center", arenaCity: "Orlando" }, PHI: { arenaName: "Wells Fargo Center", arenaCity: "Filadelfia" }, PHX: { arenaName: "Footprint Center", arenaCity: "Phoenix" }, POR: { arenaName: "Moda Center", arenaCity: "Portland" }, SAC: { arenaName: "Golden 1 Center", arenaCity: "Sacramento" }, SAS: { arenaName: "Frost Bank Center", arenaCity: "San Antonio" }, TOR: { arenaName: "Scotiabank Arena", arenaCity: "Toronto" }, UTA: { arenaName: "Delta Center", arenaCity: "Salt Lake City" }, WAS: { arenaName: "Capital One Arena", arenaCity: "Washington" } };
export const KNOWN_SPANISH_NBA_PLAYERS = new Set(["santi aldama", "santiago aldama", "hugo gonzalez", "usman garuba", "eli ndiaye", "eli john ndiaye", "juan nunez", "aday mara", "izan almansa", "baba miller", "great osobor", "willy hernangomez", "juancho hernangomez", "ricky rubio", "alex abrines"]);

export function round1(val: unknown): number {
  return Math.round((Number(val) || 0) * 10) / 10;
}
export function normalizePlain(str: unknown): string {
  return String(str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
export function isSpanishPlayerCheck(name: string, country?: string): boolean {
  const normCountry = normalizePlain(country || "");
  if (normCountry === "spain" || normCountry === "espana") return true;
  const normName = normalizePlain(name);
  return KNOWN_SPANISH_NBA_PLAYERS.has(normName);
}
export function formatThousandsEs(num: number): string {
  return Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
export function parseIsoMinutes(raw: unknown): { decimal: number; formatted: string } {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    let mins = Math.floor(raw);
    let secs = Math.round((raw - mins) * 60);
    if (secs >= 60) {
      mins += 1;
      secs = 0;
    }
    return { decimal: round1(raw), formatted: `${mins}:${String(secs).padStart(2, "0")}` };
  }
  const str = String(raw || "").trim();
  const isoMatch = str.match(/^PT(\d+)M(\d+(?:\.\d+)?)S$/i);
  if (isoMatch) {
    let mins = Number(isoMatch[1]) || 0;
    let secs = Math.round(Number(isoMatch[2]) || 0);
    if (secs >= 60) {
      mins += 1;
      secs = 0;
    }
    return { decimal: round1(mins + secs / 60), formatted: `${mins}:${String(secs).padStart(2, "0")}` };
  }
  const colonMatch = str.match(/^(\d+):(\d{1,2})$/);
  if (colonMatch) {
    const mins = Number(colonMatch[1]) || 0;
    const secs = Math.min(59, Number(colonMatch[2]) || 0);
    return { decimal: round1(mins + secs / 60), formatted: `${mins}:${String(secs).padStart(2, "0")}` };
  }
  const n = Number(str) || 0;
  return { decimal: round1(n), formatted: `${Math.round(n)}:00` };
}
export function buildShortPlayerName(fullName: string, firstName?: string, familyName?: string): string {
  const f = (firstName || "").trim();
  const l = (familyName || "").trim();
  if (f && l) {
    return `${f.charAt(0).toUpperCase()}. ${l}`;
  }
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName.trim() || "Jugador";
  const initial = parts[0].charAt(0).toUpperCase();
  const rest = parts.slice(1).join(" ");
  return `${initial}. ${rest}`;
}
export function sanitizeJersey(rawJersey: unknown, fallbackJersey?: unknown): string {
  const cleanA = String(rawJersey ?? "").replace(/[^0-9]/g, "").trim();
  if (cleanA.length > 0) return cleanA;
  const cleanB = String(fallbackJersey ?? "").replace(/[^0-9]/g, "").trim();
  if (cleanB.length > 0) return cleanB;
  return "0";
}
export function computeHollingerGmSc(stats: {
  points: number;
  fgm: number;
  fga: number;
  fta: number;
  ftm: number;
  oreb: number;
  dreb: number;
  stl: number;
  ast: number;
  blk: number;
  pf: number;
  tov: number;
}): number {
  return round1(stats.points + 0.4 * stats.fgm - 0.7 * stats.fga - 0.4 * (stats.fta - stats.ftm) + 0.7 * stats.oreb + 0.3 * stats.dreb + stats.stl + 0.7 * stats.ast + 0.7 * stats.blk - 0.4 * stats.pf - stats.tov);
}
export function parsePbpClockRemaining(rawClock: unknown, periodNum: number | string = 1): string {
  const maxPeriodMins = Number(periodNum) > 4 ? 5 : 12;
  const str = String(rawClock || "").trim();
  const isoMatch = str.match(/^PT(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (isoMatch && (isoMatch[1] !== undefined || isoMatch[2] !== undefined)) {
    let mins = Math.max(0, Number(isoMatch[1] || 0) || 0);
    let secs = Math.round(Math.max(0, Number(isoMatch[2] || 0) || 0));
    if (secs >= 60) {
      mins += Math.floor(secs / 60);
      secs = secs % 60;
    }
    if (mins > maxPeriodMins || (mins === maxPeriodMins && secs > 0)) return "";
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }
  const colonMatch = str.match(/^(\d{1,2}):(\d{2})(?:\.\d+)?$/);
  if (colonMatch) {
    const mins = Number(colonMatch[1]) || 0;
    const secs = Math.min(59, Number(colonMatch[2]) || 0);
    if (mins > maxPeriodMins || (mins === maxPeriodMins && secs > 0)) return "";
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }
  const secOnlyMatch = str.match(/^(\d+(?:\.\d+)?)$/);
  if (secOnlyMatch) {
    const totalSecs = Math.round(Math.max(0, Number(secOnlyMatch[1]) || 0));
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    if (mins > maxPeriodMins || (mins === maxPeriodMins && secs > 0)) return "";
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }
  return "";
}
export function formatPbpPeriodLabel(periodNum: number | string): string {
  const pNum = Number(periodNum) || 1;
  if (pNum <= 4) return `${pNum}Q`;
  return pNum === 5 ? "OT" : `OT${pNum - 4}`;
}

export function normalizeEspnTeamAbbr(raw: unknown): string {
  const up = String(raw || "").trim().toUpperCase();
  const map: Record<string, string> = { GS: "GSW", NY: "NYK", NO: "NOP", SA: "SAS", UTAH: "UTA", WSH: "WAS" };
  return map[up] || up;
}

export function isSeason2026OrLater(seasonLabel?: string, dateIso?: string): boolean {
    const m = String(seasonLabel || "").trim().match(/^(\d{4})/);
    if (m && Number(m[1]) >= 2026) return true;
    const d = String(dateIso || "").trim().slice(0, 10);
    return d >= "2026-10-01";
  }

export function utcToEasternDateIso(utcStr: string | null | undefined): string {
    if (!utcStr) return "";
    const dt = new Date(utcStr);
    if (Number.isNaN(dt.getTime())) return "";
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(dt);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    return y && m && d ? `${y}-${m}-${d}` : "";
  }
export function normalizeScheduleDateToEasternIso(estRaw: unknown, gdDateRaw?: unknown, utcRaw?: unknown): string {
    const estTrim = String(estRaw || "").trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(estTrim)) {
      return estTrim.slice(0, 10);
    }
    for (const candidate of [estTrim, String(gdDateRaw || "").trim()]) {
      const slashMatch = candidate.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
      if (slashMatch) {
        return `${slashMatch[3]}-${slashMatch[1]}-${slashMatch[2]}`;
      }
    }
    const utcTrim = String(utcRaw || "").trim();
    if (utcTrim.includes("T")) {
      const converted = utcToEasternDateIso(utcTrim);
      if (converted) return converted;
    }
    return utcTrim.slice(0, 10);
  }

export function getCurrentNbaSeasonLabel(dateIso = getEasternTodayIso()) {
    const y = Number(dateIso.slice(0, 4));
    const m = Number(dateIso.slice(5, 7));
    const startYear = m >= 9 ? y : y - 1;
    return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
  }

export interface DefendingChampionContext {
  seasonLabel: string;
  nbaChampionAbbr: string;
  nbaChampionName: string;
  nbaChampionAliases: string[];
  finalsYear: number;
  cupChampionAbbr?: string;
  cupChampionName?: string;
}

const DEFENDING_NBA_CHAMPIONS_BY_SEASON: Record<string, DefendingChampionContext> = {
  "2026-27": {
    seasonLabel: "2026-27",
    nbaChampionAbbr: "NYK",
    nbaChampionName: "New York Knicks",
    nbaChampionAliases: [
      "new york knicks",
      "new york",
      "nueva york",
      "knicks",
      "nyk",
      "madison square garden",
      "msg",
    ],
    finalsYear: 2026,
    cupChampionAbbr: "BOS",
    cupChampionName: "Boston Celtics",
  },
  "2025-26": {
    seasonLabel: "2025-26",
    nbaChampionAbbr: "OKC",
    nbaChampionName: "Oklahoma City Thunder",
    nbaChampionAliases: [
      "oklahoma city thunder",
      "oklahoma city",
      "oklahoma",
      "thunder",
      "okc",
      "paycom center",
    ],
    finalsYear: 2025,
  },
  "2024-25": {
    seasonLabel: "2024-25",
    nbaChampionAbbr: "BOS",
    nbaChampionName: "Boston Celtics",
    nbaChampionAliases: [
      "boston celtics",
      "boston",
      "celtics",
      "bos",
      "td garden",
    ],
    finalsYear: 2024,
  },
  "2023-24": {
    seasonLabel: "2023-24",
    nbaChampionAbbr: "DEN",
    nbaChampionName: "Denver Nuggets",
    nbaChampionAliases: [
      "denver nuggets",
      "denver",
      "nuggets",
      "den",
      "ball arena",
    ],
    finalsYear: 2023,
  },
  "2022-23": {
    seasonLabel: "2022-23",
    nbaChampionAbbr: "GSW",
    nbaChampionName: "Golden State Warriors",
    nbaChampionAliases: [
      "golden state warriors",
      "golden state",
      "warriors",
      "gsw",
      "chase center",
    ],
    finalsYear: 2022,
  },
};

export function getDefendingChampionForSeason(
  seasonLabel?: string | null,
  dateIso?: string | null
): DefendingChampionContext | null {
  const cleanSeason = String(seasonLabel || "").trim();
  if (cleanSeason && DEFENDING_NBA_CHAMPIONS_BY_SEASON[cleanSeason]) {
    return DEFENDING_NBA_CHAMPIONS_BY_SEASON[cleanSeason];
  }
  const cleanDate = String(dateIso || "").trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    const inferred = getCurrentNbaSeasonLabel(cleanDate);
    if (DEFENDING_NBA_CHAMPIONS_BY_SEASON[inferred]) {
      return DEFENDING_NBA_CHAMPIONS_BY_SEASON[inferred];
    }
  }
  return null;
}

export function buildDefendingChampionDossierLine(
  seasonLabel?: string | null,
  dateIso?: string | null
): string {
  const champ = getDefendingChampionForSeason(seasonLabel, dateIso);
  if (!champ) return "";
  const cupClause =
    champ.cupChampionName && champ.cupChampionAbbr
      ? ` NOTA COPA NBA: ${champ.cupChampionName} (${champ.cupChampionAbbr}) conquistaron la Emirates NBA Cup (Copa NBA), pero NO son los vigentes campeones de la liga NBA; jamás llames "vigentes campeones", "actuales campeones" ni "campeones defensores" a ${champ.cupChampionName} en partidos de liga regular.`
      : "";
  return `VIGENTE CAMPEÓN OFICIAL DE LA NBA (TEMPORADA ${champ.seasonLabel}): ${champ.nbaChampionName} (${champ.nbaChampionAbbr}, campeones de las Finales NBA ${champ.finalsYear}). SOLO ${champ.nbaChampionName} pueden ser denominados "vigentes campeones", "vigente campeón", "actuales campeones" o "campeones defensores" en partidos de liga NBA.${cupClause}`;
}

export function computeGameTimeRemaining(periodNum: number, clockStr: string): string {
    const [mStr, sStr] = (clockStr || "00:00").split(":");
    const m = Number(mStr) || 0;
    const s = Number(sStr) || 0;
    if (periodNum <= 4) {
      const totalRegSecs = (4 - periodNum) * 720 + (m * 60 + s);
      const remMins = Math.floor(totalRegSecs / 60);
      const remSecs = totalRegSecs % 60;
      return `${remMins} min y ${String(remSecs).padStart(2, "0")}s de encuentro`;
    }
    return `${m} min y ${String(s).padStart(2, "0")}s de prórroga`;
  }

export function formatSpanishScheduleDateTime(dateIso: string, dateTimeUtc?: string) {
    const monthsEs = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    const weekdaysEs = ["Dom", "Lun", "Mar", "Mi\xE9", "Jue", "Vie", "S\xE1b"];
    if (dateTimeUtc && dateTimeUtc.includes("T")) {
      const dt = new Date(dateTimeUtc);
      if (!Number.isNaN(dt.getTime())) {
        const utcHours = dt.getUTCHours();
        const utcMinutes = dt.getUTCMinutes();
        const hasRealTipoff = !(utcHours === 0 && utcMinutes === 0);
        const esDateFmt = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: hasRealTipoff ? "Europe/Madrid" : "UTC" }).format(dt);
        const cleanDate = esDateFmt.replace(/\./g, "");
        if (hasRealTipoff) {
          const esTime = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Madrid" }).format(dt);
          const etTime = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/New_York" }).format(dt);
          return { dateFormatted: cleanDate.charAt(0).toUpperCase() + cleanDate.slice(1), timeFormatted: `${esTime}h ESP (${etTime} ET)` };
        }
      }
    }
    const [y, m, d] = (dateIso || "").slice(0, 10).split("-").map(Number);
    if (y && m && d) {
      const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
      const wd = weekdaysEs[dt.getUTCDay()] || "";
      const mo = monthsEs[dt.getUTCMonth()] || "";
      return { dateFormatted: `${wd} ${d} ${mo} ${y}`, timeFormatted: "Horario NBA oficial" };
    }
    return { dateFormatted: dateIso || "Por definir", timeFormatted: "Por confirmar" };
  }
export function computeNextGameFatigue(currentDateIso: string, nextDateIso?: string | null) {
    if (!nextDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(currentDateIso) || !/^\d{4}-\d{2}-\d{2}$/.test(nextDateIso)) {
      return { restDays: null, isBackToBackNext: false, fatigueShort: "\u2014", fatigueDetail: "Sin fecha programada", fatigueTone: "slate" };
    }
    const [cy, cm, cd] = currentDateIso.split("-").map(Number);
    const [ny, nm, nd] = nextDateIso.split("-").map(Number);
    const dayDiff = Math.round((Date.UTC(ny, nm - 1, nd) - Date.UTC(cy, cm - 1, cd)) / 864e5);
    if (dayDiff <= 0) {
      return { restDays: null, isBackToBackNext: false, fatigueShort: "\u2014", fatigueDetail: "Por confirmar", fatigueTone: "slate" };
    }
    const restDays = dayDiff - 1;
    if (restDays === 0) {
      return { restDays: 0, isBackToBackNext: true, fatigueShort: "B2B \xB7 0 d\xEDas", fatigueDetail: "Back-to-Back (0 d\xEDas de descanso antes del pr\xF3ximo duelo)", fatigueTone: "rose" };
    }
    if (restDays === 1) {
      return { restDays: 1, isBackToBackNext: false, fatigueShort: "1 d\xEDa", fatigueDetail: "1 d\xEDa de descanso previo (ritmo est\xE1ndar)", fatigueTone: "slate" };
    }
    return { restDays, isBackToBackNext: false, fatigueShort: `${restDays} d\xEDas`, fatigueDetail: restDays >= 3 ? `${restDays} d\xEDas de descanso previo (plantilla descansada)` : `${restDays} d\xEDas de descanso previo`, fatigueTone: "emerald" };
  }

export function formatMadridDateTimeEs(isoString: string | number | Date): string {
    try {
      const dt = new Date(isoString);
      if (Number.isNaN(dt.getTime())) return "";
      const dateStr = new Intl.DateTimeFormat("es-ES", {
        timeZone: "Europe/Madrid",
        day: "2-digit",
        month: "2-digit",
      }).format(dt);
      const timeStr = new Intl.DateTimeFormat("es-ES", {
        timeZone: "Europe/Madrid",
        hour: "2-digit",
        minute: "2-digit",
      }).format(dt);
      return `${dateStr} a las ${timeStr} h`;
    } catch {
      return "";
    }
  }

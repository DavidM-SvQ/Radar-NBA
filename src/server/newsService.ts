import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";
import { ThinkingLevel, Type } from "@google/genai";
import type {
  BootstrapPayload,
  InjuriesRotationPayload,
  LeagueContractsPayload,
  LeagueNewsPayload,
  LeagueTransactionsPayload,
  MilestoneNotificationsPayload,
  NbaNewsCategory,
  NbaNewsItem,
  ScoreboardGame,
} from "../types/nba.ts";
import {
  buildInjuryTrackerSnapshot,
  buildNewsCatalogContext,
  buildNewsFromExpiringTradeExceptions,
  buildNewsFromInjuries,
  buildNewsFromMilestones,
  buildNewsFromNextDayPreviews,
  buildNewsFromTransactions,
  computeNewsSummary,
  isItemUntranslatedEnglish,
  looksLikeEnglishHeadlineOrText,
  mergeNewsArchive,
  parseEspnNewsArticles,
  parseExternalRssNews,
  stripHtmlTags,
  synthesizeDeterministicSpanishFromEnglish,
  type InjuryTrackerMap,
  type RawEspnNewsArticle,
} from "../utils/newsEngine.ts";
import { getEasternTodayIso } from "../utils/staticSchedule.ts";
import { executeWithCircuitBreaker } from "./circuitBreaker.ts";
import {
  fetchLiveScoreboardGames,
  getBootstrapPayload,
  getContractsPayload,
  getInjuriesReportPayload,
  getMilestoneNotificationsPayload,
} from "./nbaDataService.ts";
import { getLeagueTransactionsPayload } from "./transactionsService.ts";
import {
  getGeminiClient,
  isQuotaExhaustedError,
} from "./scouting/geminiCascade.ts";
import {
  executeUpstashCommand,
  getRedisRestConfig,
} from "./upstashRedis.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CANDIDATE_DATA_DIRS = [
  path.resolve(process.cwd(), "data"),
  path.resolve(__dirname, "../data"),
  path.resolve(__dirname, "../../data"),
];

const DATA_DIR =
  CANDIDATE_DATA_DIRS.find((p) =>
    fs.existsSync(path.join(p, "nba-news-archive.json.gz"))
  ) ||
  CANDIDATE_DATA_DIRS.find((p) => fs.existsSync(p)) ||
  path.resolve(process.cwd(), "data");

const ARCHIVE_FILE = path.join(DATA_DIR, "nba-news-archive.json.gz");
const SERVERLESS_TMP_ARCHIVE_FILE = "/tmp/radarnba-news-archive.json.gz";
const REDIS_ARCHIVE_KEY = "radarnba:news:archive:v3";
const REDIS_SUMMARY_PREFIX = "radarnba:news:summary:v2:";
const IS_SERVERLESS_RUNTIME = Boolean(process.env.VERCEL);

const ALLOWED_NEWS_HOSTS = new Set([
  "site.api.espn.com",
  "www.hoopsrumors.com",
  "www.cbssports.com",
]);

const ALLOWED_ARTICLE_EXCERPT_HOSTS = new Set([
  "www.espn.com",
  "espn.com",
  "espndeportes.espn.com",
  "www.espn.com.es",
  "www.espn.es",
  "espn.es",
  "www.espn.com.mx",
  "www.espn.com.ar",
  "www.espn.com.co",
  "www.espn.cl",
  "www.hoopsrumors.com",
  "hoopsrumors.com",
  "www.cbssports.com",
  "cbssports.com",
  "www.nba.com",
  "nba.com",
]);

const ESPN_ES_NEWS_URL =
  "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?lang=es&region=es&limit=25";
const ESPN_NEWS_URL =
  "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=25";
const HOOPS_RUMORS_RSS_URL = "https://www.hoopsrumors.com/feed";
const CBS_NBA_RSS_URL = "https://www.cbssports.com/rss/headlines/nba/";

const MEMORY_TTL_MS = 10 * 60 * 1000;
const ARCHIVE_SCHEMA_VERSION = 3;
const SEASON_LABEL = "2026-27";
const GEMINI_BATCH_SIZE = IS_SERVERLESS_RUNTIME ? 8 : 10;
const GEMINI_MAX_BATCHES_PER_REFRESH = IS_SERVERLESS_RUNTIME ? 3 : 4;
const GEMINI_ENRICH_BUDGET_MS = IS_SERVERLESS_RUNTIME ? 6_500 : 14_000;
// Central de Noticias prioritizes the high-quota secondary model (gemini-3.5-flash-lite),
// falling back to gemini-4-hydrogen ONLY if flash-lite hits temporary overload or quota cooldown.
const GEMINI_NEWS_LITE_MODEL = "gemini-3.5-flash-lite";
const GEMINI_NEWS_FALLBACK_MODEL = "gemini-4-hydrogen";

interface StoredNewsArchive {
  schemaVersion: number;
  season: string;
  updatedAt: string;
  source: string;
  items: NbaNewsItem[];
  injuryTracker?: InjuryTrackerMap;
}

export interface OnDemandNewsSummaryInput {
  id: string;
  headlineEs: string;
  summaryEs: string;
  rawHeadlineEn?: string;
  rawDescriptionEn?: string;
  sourceName: string;
  sourceUrl?: string;
  category: NbaNewsCategory;
  teamAbbrs?: string[];
  bulletsEs?: string[];
  translationSource?: "gemini_ai" | "native_es" | "deterministic_es";
}

export interface OnDemandNewsSummaryResult {
  ok: boolean;
  id: string;
  headlineEs: string;
  detailedSummaryEs: string;
  whyItMattersEs?: string;
  bulletsEs: string[];
  listTitleEs?: string;
  listItemsEs?: string[];
  source: "gemini_ai" | "cached_ai" | "fallback";
}

let memoryCache: {
  payload: LeagueNewsPayload;
  expiresAt: number;
} | null = null;
let inflightRefresh: Promise<LeagueNewsPayload> | null = null;
const onDemandSummaryCache = new Map<string, OnDemandNewsSummaryResult>();
const inflightSummaries = new Map<string, Promise<OnDemandNewsSummaryResult>>();
const newsModelCooldownUntil = new Map<string, number>();

function getThinkingLevelForNewsModel(modelName: string): ThinkingLevel {
  const low = modelName.toLowerCase();
  if (low.includes("lite")) return ThinkingLevel.MINIMAL;
  return ThinkingLevel.LOW;
}

function getAvailableNewsModels(preferredOrder: string[]): string[] {
  const now = Date.now();
  return preferredOrder.filter((m) => (newsModelCooldownUntil.get(m) || 0) <= now);
}

function isTransientOverload(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || "");
  return (
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("overloaded")
  );
}

function recordNewsModelFailure(
  modelName: string,
  err: unknown,
  contextLabel: string
): void {
  const msg = err instanceof Error ? err.message : String(err || "");
  if (isQuotaExhaustedError(err)) {
    const retryMatch = /"retryDelay"\s*:\s*"(\d+)s"/i.exec(msg);
    const retrySec = retryMatch ? Number(retryMatch[1]) : 3600;
    const cooldownMs = Math.min(
      6 * 60 * 60 * 1000,
      Math.max(15 * 60 * 1000, retrySec * 1000)
    );
    const wasAlreadyCooling = (newsModelCooldownUntil.get(modelName) || 0) > Date.now();
    newsModelCooldownUntil.set(modelName, Date.now() + cooldownMs);
    if (!wasAlreadyCooling) {
      console.info(
        `[RadarNBA News] ${contextLabel}: cuota diaria alcanzada en ${modelName}; alternando automáticamente al modelo de respaldo.`
      );
    }
    return;
  }
  // Transient 503/504/timeout: short 15s cooldown and concise info log (never dump raw JSON errors)
  newsModelCooldownUntil.set(modelName, Date.now() + 15 * 1000);
  console.info(
    `[RadarNBA News] ${contextLabel}: ${modelName} con alta demanda temporal; probando siguiente modelo.`
  );
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const base = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(base.getTime())) return isoDate;
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().slice(0, 10);
}

function readGzipJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath);
    if (!raw || raw.length === 0) return null;
    const text = filePath.endsWith(".gz")
      ? zlib.gunzipSync(raw).toString("utf8")
      : raw.toString("utf8");
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function writeGzipJsonAtomic(filePath: string, data: unknown): boolean {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(data), "utf8"), {
      level: 6,
    });
    const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, gz);
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch {
    return false;
  }
}

function readArchiveFromDisk(): StoredNewsArchive | null {
  const disk = readGzipJsonSafe<StoredNewsArchive>(ARCHIVE_FILE);
  const tmp = readGzipJsonSafe<StoredNewsArchive>(SERVERLESS_TMP_ARCHIVE_FILE);
  const pick = (a: StoredNewsArchive | null, b: StoredNewsArchive | null) => {
    const validA = a && a.schemaVersion === ARCHIVE_SCHEMA_VERSION ? a : null;
    const validB = b && b.schemaVersion === ARCHIVE_SCHEMA_VERSION ? b : null;
    if (validA && validB) {
      const aTs = Date.parse(validA.updatedAt || "") || 0;
      const bTs = Date.parse(validB.updatedAt || "") || 0;
      return bTs > aTs ? validB : validA;
    }
    return validA || validB;
  };
  return pick(disk, tmp);
}

async function readArchiveFromRedis(): Promise<StoredNewsArchive | null> {
  const cfg = getRedisRestConfig();
  if (!cfg) return null;
  try {
    const raw = await executeUpstashCommand(cfg, ["GET", REDIS_ARCHIVE_KEY], 4000);
    if (typeof raw !== "string" || !raw.trim()) return null;
    const text = raw.startsWith("gz:")
      ? zlib.gunzipSync(Buffer.from(raw.slice(3), "base64")).toString("utf8")
      : raw;
    const parsed = JSON.parse(text) as StoredNewsArchive;
    if (
      parsed &&
      parsed.schemaVersion === ARCHIVE_SCHEMA_VERSION &&
      Array.isArray(parsed.items)
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function persistArchive(
  archive: StoredNewsArchive
): Promise<"redis+disk" | "disk" | "memory"> {
  const wroteDisk =
    writeGzipJsonAtomic(ARCHIVE_FILE, archive) ||
    writeGzipJsonAtomic(SERVERLESS_TMP_ARCHIVE_FILE, archive);

  let wroteRedis = false;
  const cfg = getRedisRestConfig();
  if (cfg) {
    try {
      const gzB64 = zlib
        .gzipSync(Buffer.from(JSON.stringify(archive), "utf8"), { level: 6 })
        .toString("base64");
      if (gzB64.length < 900_000) {
        await executeUpstashCommand(
          cfg,
          ["SET", REDIS_ARCHIVE_KEY, `gz:${gzB64}`, "EX", String(60 * 60 * 24 * 14)],
          5000
        );
        wroteRedis = true;
      }
    } catch {
      wroteRedis = false;
    }
  }

  if (wroteRedis && wroteDisk) return "redis+disk";
  if (wroteDisk) return "disk";
  return "memory";
}

async function fetchAllowedExternal(
  urlStr: string,
  provider: "espn_api" | "general",
  timeoutMs = 7500
): Promise<string | null> {
  const parsed = new URL(urlStr);
  if (parsed.protocol !== "https:" || !ALLOWED_NEWS_HOSTS.has(parsed.hostname)) {
    throw new Error(`Blocked news host: ${parsed.hostname}`);
  }

  return executeWithCircuitBreaker(provider, async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(parsed.toString(), {
        method: "GET",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; RadarNBA/2.0)",
          Accept:
            "application/json, application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${parsed.hostname}`);
      }
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  });
}

async function fetchEspnNewsRaw(url = ESPN_NEWS_URL, label = "ESPN NBA"): Promise<RawEspnNewsArticle[]> {
  try {
    const text = await fetchAllowedExternal(
      url,
      "espn_api",
      IS_SERVERLESS_RUNTIME ? 5000 : 8500
    );
    if (!text) return [];
    const parsed = JSON.parse(text) as { articles?: RawEspnNewsArticle[] };
    return Array.isArray(parsed?.articles) ? parsed.articles : [];
  } catch (err) {
    console.warn(
      `[RadarNBA News] ${label} fetch degraded:`,
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

async function fetchHoopsRumorsRssRaw(): Promise<string> {
  try {
    return (
      (await fetchAllowedExternal(
        HOOPS_RUMORS_RSS_URL,
        "general",
        IS_SERVERLESS_RUNTIME ? 4500 : 7000
      )) || ""
    );
  } catch (err) {
    console.warn(
      "[RadarNBA News] Hoops Rumors RSS degraded:",
      err instanceof Error ? err.message : err
    );
    return "";
  }
}

async function fetchCbsNbaRssRaw(): Promise<string> {
  try {
    return (
      (await fetchAllowedExternal(
        CBS_NBA_RSS_URL,
        "general",
        IS_SERVERLESS_RUNTIME ? 4500 : 7000
      )) || ""
    );
  } catch (err) {
    console.warn(
      "[RadarNBA News] CBS Sports RSS degraded:",
      err instanceof Error ? err.message : err
    );
    return "";
  }
}

/**
 * Resolves upcoming scheduled NBA games even when NBA CDN's todaysScoreboard
 * is still showing yesterday's completed games before midday ET rollover.
 */
async function resolveUpcomingPreviewGames(
  bootstrapScoreboard: ScoreboardGame[]
): Promise<ScoreboardGame[]> {
  const fromBootstrap = (bootstrapScoreboard || []).filter((g) => !g.isCompleted);
  if (fromBootstrap.length > 0) {
    return fromBootstrap;
  }

  const todayEt = getEasternTodayIso();
  const candidateDates = IS_SERVERLESS_RUNTIME
    ? [todayEt, addDaysIso(todayEt, 1)]
    : [todayEt, addDaysIso(todayEt, 1), addDaysIso(todayEt, 2)];

  const deadlineAt = Date.now() + (IS_SERVERLESS_RUNTIME ? 1500 : 5000);
  for (const dateIso of candidateDates) {
    const remaining = deadlineAt - Date.now();
    if (remaining <= 400) break;
    try {
      const games = await Promise.race([
        fetchLiveScoreboardGames(dateIso, false),
        new Promise<ScoreboardGame[]>((resolve) =>
          setTimeout(() => resolve([]), remaining)
        ),
      ]);
      const upcoming = (games || []).filter((g) => !g.isCompleted);
      if (upcoming.length > 0) {
        return upcoming;
      }
    } catch {
      // Try next date
    }
  }
  return [];
}

async function translateNewsBatchWithGemini(
  candidates: NbaNewsItem[],
  deadlineAt: number
): Promise<
  Map<
    string,
    {
      headlineEs: string;
      summaryEs: string;
      bulletsEs?: string[];
    }
  >
> {
  const out = new Map<
    string,
    { headlineEs: string; summaryEs: string; bulletsEs?: string[] }
  >();
  if (candidates.length === 0) return out;
  if (deadlineAt - Date.now() < 1500) return out;

  const perCallTimeoutMs = Math.max(
    2200,
    Math.min(IS_SERVERLESS_RUNTIME ? 5800 : 11_000, deadlineAt - Date.now())
  );
  const ai = getGeminiClient(perCallTimeoutMs);
  if (!ai) return out;

  const compactInput = candidates.map((it) => ({
    id: it.id,
    source: it.sourceName,
    category: it.category,
    headlineEn: it.rawHeadlineEn || it.headlineEs,
    descriptionEn: (it.rawDescriptionEn || it.summaryEs || "").slice(0, 320),
  }));

  const prompt = [
    "Eres el redactor jefe de RadarNBA en español (España). Traduce con fidelidad absoluta al español periodístico natural cada noticia NBA de la lista.",
    "Reglas estrictas:",
    "- TODO el texto devuelto (headlineEs, summaryEs y bulletsEs) debe estar 100% en español natural (conserva nombres propios de jugadores, equipos, premios NBA o términos como Play-In, All-Star, Draft, Two-Way, Trade Deadline).",
    "- FIDELIDAD ESTRICTA EN headlineEs: traduce directamente y con precisión el significado exacto de `headlineEn`. PROHIBIDO añadir nombres de jugadores, equipos, lesiones o tramas que NO figuren explícitamente en `headlineEn` (por ejemplo, si `headlineEn` habla de Anthony Davis y Warriors, JAMÁS añadas a Stephen Curry ni a otra estrella del equipo aunque aparezca en `descriptionEn`).",
    "- Jamás uses titulares genéricos como 'Actualidad sobre X' ni dejes texto en inglés. Si el original es una lista o clasificación (ej. líderes históricos de triples-dobles, Power Rankings, Trade Grades), reflejalo exactamente en headlineEs.",
    "- NO inventes datos, cifras ni lesiones que no figuren en headlineEn/descriptionEn.",
    "- headlineEs: traducción fiel y periodística de headlineEn (máx 125 caracteres).",
    "- summaryEs: resumen ejecutivo fiel en 2-3 frases completas en español (máx 360 caracteres).",
    "- bulletsEs: 2 claves breves en español basadas estrictamente en los hechos proporcionados.",
    `Noticias a traducir:\n${JSON.stringify(compactInput)}`,
  ].join("\n");

  const modelsToTry = getAvailableNewsModels([
    GEMINI_NEWS_LITE_MODEL,
    GEMINI_NEWS_FALLBACK_MODEL,
  ]);
  for (const modelName of modelsToTry) {
    const remainingMs = deadlineAt - Date.now();
    if (remainingMs < 1500) break;

    const controller = new AbortController();
    const attemptTimeoutMs = Math.min(perCallTimeoutMs, remainingMs);
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error(`Timeout ${attemptTimeoutMs}ms translating news batch`));
        }, attemptTimeoutMs);
      });

      const genPromise = ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          abortSignal: controller.signal,
          thinkingConfig: { thinkingLevel: getThinkingLevelForNewsModel(modelName) },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    headlineEs: { type: Type.STRING },
                    summaryEs: { type: Type.STRING },
                    bulletsEs: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: ["id", "headlineEs", "summaryEs"],
                },
              },
            },
            required: ["translations"],
          },
        },
      });

      const response = await Promise.race([genPromise, timeoutPromise]);
      const text = response.text?.trim();
      if (!text) continue;
      const parsed = JSON.parse(text) as {
        translations?: Array<{
          id: string;
          headlineEs: string;
          summaryEs: string;
          bulletsEs?: string[];
        }>;
      };
      for (const t of parsed.translations || []) {
        const cleanH = String(t?.headlineEs || "").trim();
        const cleanS = String(t?.summaryEs || "").trim();
        if (
          t?.id &&
          cleanH &&
          cleanS &&
          !looksLikeEnglishHeadlineOrText(cleanH)
        ) {
          out.set(t.id, {
            headlineEs: cleanH,
            summaryEs: cleanS,
            bulletsEs: Array.isArray(t.bulletsEs)
              ? t.bulletsEs.filter((b) => !looksLikeEnglishHeadlineOrText(String(b || "")))
              : undefined,
          });
        }
      }
      if (out.size > 0) return out;
    } catch (err) {
      recordNewsModelFailure(modelName, err, "Batch translation");
      if (deadlineAt - Date.now() < 1800) break;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return out;
}

/**
 * Batch-translates the top untranslated English NBA news items into natural Spanish journalism
 * within a strict serverless-safe latency budget so /api/nba/news NEVER times out on Vercel.
 * Any remaining untranslated items immediately get deterministic Spanish synthesis (< 1ms).
 */
async function enrichNewsWithGeminiSpanish(items: NbaNewsItem[]): Promise<NbaNewsItem[]> {
  const ai = getGeminiClient(IS_SERVERLESS_RUNTIME ? 5_800 : 11_000);
  const byId = new Map<
    string,
    { headlineEs: string; summaryEs: string; bulletsEs?: string[] }
  >();

  if (ai) {
    const deadlineAt = Date.now() + GEMINI_ENRICH_BUDGET_MS;
    // Prioritize newest & highest-impact untranslated items so the entire visible front page gets real Spanish headlines
    const candidates = items
      .filter((it) => isItemUntranslatedEnglish(it) && Boolean(it.rawHeadlineEn || it.headlineEs))
      .sort((a, b) => {
        const tsDiff = (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0);
        if (Math.abs(tsDiff) <= 24 * 60 * 60 * 1000 && b.impactScore !== a.impactScore) {
          return b.impactScore - a.impactScore;
        }
        return tsDiff;
      })
      .slice(0, GEMINI_BATCH_SIZE * GEMINI_MAX_BATCHES_PER_REFRESH);

    if (candidates.length > 0) {
      const chunks: NbaNewsItem[][] = [];
      for (let i = 0; i < candidates.length; i += GEMINI_BATCH_SIZE) {
        chunks.push(candidates.slice(i, i + GEMINI_BATCH_SIZE));
      }

      // Run a single parallel wave bounded strictly by deadlineAt
      const waveMaps = await Promise.all(
        chunks.map((chunk) => translateNewsBatchWithGemini(chunk, deadlineAt))
      );
      for (const map of waveMaps) {
        for (const [k, v] of map.entries()) {
          byId.set(k, v);
        }
      }
    }
  }

  return items.map((it) => {
    const tr = byId.get(it.id);
    if (tr) {
      const cleanBullets = Array.isArray(tr.bulletsEs)
        ? tr.bulletsEs.map((b) => String(b || "").trim()).filter(Boolean).slice(0, 3)
        : undefined;
      return {
        ...it,
        headlineEs: tr.headlineEs.trim(),
        summaryEs: tr.summaryEs.trim(),
        bulletsEs: cleanBullets && cleanBullets.length > 0 ? cleanBullets : it.bulletsEs,
        translationSource: "gemini_ai",
      };
    }

    // Final hard guarantee: never expose an untranslated English headline or summary
    if (looksLikeEnglishHeadlineOrText(it.headlineEs) || looksLikeEnglishHeadlineOrText(it.summaryEs)) {
      const rawEn = it.rawHeadlineEn || it.headlineEs;
      const rawDescEn = it.rawDescriptionEn || it.summaryEs;
      const synth = synthesizeDeterministicSpanishFromEnglish(
        rawEn,
        rawDescEn,
        it.category,
        it.sourceName,
        it.entities || []
      );
      return {
        ...it,
        headlineEs: looksLikeEnglishHeadlineOrText(it.headlineEs) ? synth.headlineEs : it.headlineEs,
        summaryEs: looksLikeEnglishHeadlineOrText(it.summaryEs) ? synth.summaryEs : it.summaryEs,
        rawHeadlineEn: rawEn,
        rawDescriptionEn: rawDescEn,
        translationSource: "deterministic_es",
      };
    }
    return it;
  });
}

function isGenericPlaceholderHeadline(headline: string): boolean {
  const h = String(headline || "").trim();
  if (!h) return true;
  return /^(?:Actualidad(?:\s+NBA|\s+de|\s+en)|Mercado\s+NBA:\s+[uú]ltimos|Rumores\s+NBA:\s+(?:escenario|movimiento|seguimiento|[uú]ltimos)|R[eé]cord\s+NBA:\s+(?:marca|hito)|Liga\s+NBA:\s+(?:novedad|actualidad))\b/i.test(
    h
  );
}

async function readResponseTextBounded(
  res: Response,
  maxBytes = 420_000
): Promise<string> {
  if (!res.body || typeof res.body.getReader !== "function") {
    const full = await res.text();
    return full.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks).toString("utf8");
}

function extractStructuredArticleTextFromHtml(html: string): string {
  if (!html) return "";
  // Focus on primary article/main region if available to reduce nav/sidebar noise
  const articleMatch =
    html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) ||
    html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const scope =
    articleMatch && articleMatch[1].length >= 500 ? articleMatch[1] : html;

  const cleanedHtml = scope
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside\b[\s\S]*?<\/aside>/gi, " ")
    .replace(/<form\b[\s\S]*?<\/form>/gi, " ");

  const blocks: string[] = [];
  const seen = new Set<string>();
  const noiseRegex =
    /cookie|privacy policy|subscribe|sign up|terms of use|all rights reserved|newsletter|download the espn app|advertisement|watch on espn/i;

  // Capture headings, paragraphs, list items, and table rows IN DOCUMENT ORDER
  // so rankings, all-time leaderboards (e.g. triple-doubles), and trade tables are preserved!
  const blockRegex = /<(h2|h3|h4|p|li|tr)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRegex.exec(cleanedHtml)) !== null && blocks.length < 55) {
    const tag = m[1].toLowerCase();
    let text = "";

    if (tag === "tr") {
      const cells: string[] = [];
      const cellRegex = /<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = cellRegex.exec(m[2])) !== null) {
        const cellText = stripHtmlTags(cm[1]).replace(/\s+/g, " ").trim();
        if (cellText) cells.push(cellText);
      }
      if (cells.length >= 2) {
        text = cells.join(" | ");
      }
    } else {
      text = stripHtmlTags(m[2]).replace(/\s+/g, " ").trim();
    }

    if (!text || noiseRegex.test(text)) continue;

    // Preserve short numbered ranking lines, headings, list items, and table rows
    const hasNumericOrRankSignal = /\d/.test(text);
    if (tag === "p" && text.length < 32 && !hasNumericOrRankSignal) continue;
    if (tag === "li" && text.length < 10) continue;
    if ((tag === "h2" || tag === "h3" || tag === "h4") && text.length < 6) continue;
    if (text.length > 700) text = `${text.slice(0, 697)}...`;

    const dedupeKey = text.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    if (tag === "h2" || tag === "h3" || tag === "h4") {
      blocks.push(`## ${text}`);
    } else if (tag === "li" || tag === "tr") {
      blocks.push(`- ${text}`);
    } else {
      blocks.push(text);
    }
  }

  return blocks.join("\n").slice(0, 5600);
}

async function fetchSafeArticleExcerpt(urlStr?: string): Promise<string> {
  if (!urlStr) return "";
  try {
    const parsed = new URL(urlStr);
    if (
      parsed.protocol !== "https:" ||
      !ALLOWED_ARTICLE_EXCERPT_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      return "";
    }
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      IS_SERVERLESS_RUNTIME ? 2600 : 3500
    );
    try {
      const res = await fetch(parsed.toString(), {
        method: "GET",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; RadarNBA/2.0)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
      });
      if (!res.ok) return "";
      const html = await readResponseTextBounded(res, 420_000);
      return extractStructuredArticleTextFromHtml(html);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return "";
  }
}

export async function summarizeNewsItemOnDemand(
  input: OnDemandNewsSummaryInput
): Promise<OnDemandNewsSummaryResult> {
  const cachedMem = onDemandSummaryCache.get(input.id);
  if (cachedMem) {
    return { ...cachedMem, source: "cached_ai" };
  }

  const existingInflight = inflightSummaries.get(input.id);
  if (existingInflight) {
    return existingInflight;
  }

  const runPromise = (async (): Promise<OnDemandNewsSummaryResult> => {
    const redisCfg = getRedisRestConfig();
    if (redisCfg) {
      try {
        const raw = await executeUpstashCommand(
          redisCfg,
          ["GET", `${REDIS_SUMMARY_PREFIX}${input.id}`],
          1100
        );
        if (typeof raw === "string" && raw.trim()) {
          const parsed = JSON.parse(raw) as OnDemandNewsSummaryResult;
          if (parsed?.ok && parsed?.detailedSummaryEs) {
            onDemandSummaryCache.set(input.id, parsed);
            return { ...parsed, source: "cached_ai" };
          }
        }
      } catch {
        // Continue to Gemini generation
      }
    }

    const ai = getGeminiClient(IS_SERVERLESS_RUNTIME ? 9_500 : 20_000);
    if (!ai) {
      return {
        ok: true,
        id: input.id,
        headlineEs: input.headlineEs,
        detailedSummaryEs: input.summaryEs,
        bulletsEs: input.bulletsEs || [],
        source: "fallback",
      };
    }

    const modelsToTry = getAvailableNewsModels([
      GEMINI_NEWS_LITE_MODEL,
      GEMINI_NEWS_FALLBACK_MODEL,
    ]);
    if (modelsToTry.length === 0) {
      return {
        ok: true,
        id: input.id,
        headlineEs: input.headlineEs,
        detailedSummaryEs: input.summaryEs,
        bulletsEs: input.bulletsEs || [],
        source: "fallback",
      };
    }

    const articleExcerpt = await fetchSafeArticleExcerpt(input.sourceUrl);
    const keepExistingHeadline =
      (input.translationSource === "native_es" ||
        input.translationSource === "gemini_ai") &&
      !looksLikeEnglishHeadlineOrText(input.headlineEs) &&
      !isGenericPlaceholderHeadline(input.headlineEs);

    const prompt = [
      "Eres el redactor jefe de RadarNBA en español (España). Elabora un informe periodístico completo, fiel y 100% en español para el panel de lectura de esta noticia NBA.",
      "Reglas estrictas:",
      "- Redacta TODO en español natural (España). Jamás dejes frases en inglés.",
      "- NO inventes datos, cifras, jugadores, clasificaciones ni partes médicos que no figuren en el material proporcionado.",
      keepExistingHeadline
        ? `- COHERENCIA DE TITULAR: conserva el enfoque y protagonistas exactos de '${input.headlineEs}' (o refínalo mínimamente solo si corrige un error claro respecto al texto). PROHIBIDO añadir jugadores o equipos que no sean protagonistas reales del artículo.`
        : "- headlineEs: titular fiel, concreto e informativo en español basado en el tema real del artículo y en el titular original (máx 125 caracteres). PROHIBIDO usar títulos genéricos ('Actualidad sobre...') y PROHIBIDO añadir jugadores que no sean protagonistas de la noticia.",
      "- detailedSummaryEs: resumen editorial completo en 2 o 3 párrafos bien desarrollados separados por doble salto de línea (aprox. 110-210 palabras), explicando con claridad todos los hechos, cifras relevantes, declaraciones clave y contexto NBA del artículo.",
      "- CLASIFICACIONES, RANKINGS, LISTAS Y DESGLOSES (MUY IMPORTANTE): si el extracto del artículo contiene una clasificación (ej. líderes históricos de triples-dobles, Power Rankings, Top 10), una lista numerada de jugadores/equipos o el desglose completo de un traspaso (piezas que recibe cada equipo), DEBES extraerla fielmente en `listTitleEs` (título descriptivo breve en español) y `listItemsEs` (array ordenado con cada posición/entrada y sus cifras exactas tal y como aparecen en el artículo, hasta 15 filas). Si el artículo NO contiene una clasificación, lista ni desglose tabular, devuelve `listItemsEs: []`.",
      "- whyItMattersEs: 1 frase concreta explicando por qué importa esta noticia en la liga o para la franquicia implicada.",
      "- bulletsEs: exactamente 3 claves concisas en español.",
      `Fuente: ${input.sourceName}`,
      `Categoría: ${input.category}`,
      `Equipos implicados: ${(input.teamAbbrs || []).join(", ") || "NBA"}`,
      `Titular actual: ${input.headlineEs}`,
      input.rawHeadlineEn ? `Titular original (EN): ${input.rawHeadlineEn}` : "",
      `Resumen base: ${input.summaryEs}`,
      input.rawDescriptionEn ? `Descripción original (EN): ${input.rawDescriptionEn}` : "",
      articleExcerpt ? `Contenido extraído del artículo original (incluye tablas y listas):\n${articleExcerpt}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const perAttemptTimeoutMs = IS_SERVERLESS_RUNTIME ? 8_500 : 18_000;

    for (const modelName of modelsToTry) {
      const maxAttempts = IS_SERVERLESS_RUNTIME ? 1 : 2;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), perAttemptTimeoutMs);
        try {
          const genPromise = ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: {
              abortSignal: controller.signal,
              thinkingConfig: { thinkingLevel: getThinkingLevelForNewsModel(modelName) },
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  headlineEs: { type: Type.STRING },
                  detailedSummaryEs: { type: Type.STRING },
                  whyItMattersEs: { type: Type.STRING },
                  bulletsEs: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  listTitleEs: { type: Type.STRING },
                  listItemsEs: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ["headlineEs", "detailedSummaryEs", "bulletsEs"],
              },
            },
          });

          const timeoutPromise = new Promise<never>((_, reject) => {
            controller.signal.addEventListener("abort", () =>
              reject(new Error(`Timeout ${perAttemptTimeoutMs}ms summarizing news item`))
            );
          });

          const response = await Promise.race([genPromise, timeoutPromise]);
          const text = response.text?.trim();
          if (!text) break;
          const parsed = JSON.parse(text) as {
            headlineEs?: string;
            detailedSummaryEs?: string;
            whyItMattersEs?: string;
            bulletsEs?: string[];
            listTitleEs?: string;
            listItemsEs?: string[];
          };

          if (parsed?.detailedSummaryEs) {
            const cleanListItems = Array.isArray(parsed.listItemsEs)
              ? parsed.listItemsEs
                  .map((row) => String(row || "").trim())
                  .filter(Boolean)
                  .slice(0, 15)
              : [];
            const cleanListTitle =
              cleanListItems.length > 0 && parsed.listTitleEs
                ? String(parsed.listTitleEs).trim()
                : undefined;

            const result: OnDemandNewsSummaryResult = {
              ok: true,
              id: input.id,
              headlineEs: String(parsed.headlineEs || input.headlineEs).trim(),
              detailedSummaryEs: String(parsed.detailedSummaryEs).trim(),
              whyItMattersEs: parsed.whyItMattersEs
                ? String(parsed.whyItMattersEs).trim()
                : undefined,
              bulletsEs: Array.isArray(parsed.bulletsEs)
                ? parsed.bulletsEs.map((b) => String(b || "").trim()).filter(Boolean).slice(0, 4)
                : input.bulletsEs || [],
              listTitleEs: cleanListTitle,
              listItemsEs: cleanListItems.length > 0 ? cleanListItems : undefined,
              source: "gemini_ai",
            };

            onDemandSummaryCache.set(input.id, result);

            // Also upgrade matching item in memoryCache so feed shows coherent headline & data immediately
            if (memoryCache?.payload?.items) {
              const target = memoryCache.payload.items.find((it) => it.id === input.id);
              if (target) {
                target.headlineEs = result.headlineEs;
                target.detailedSummaryEs = result.detailedSummaryEs;
                target.whyItMattersEs = result.whyItMattersEs;
                target.listTitleEs = result.listTitleEs;
                target.listItemsEs = result.listItemsEs;
                if (result.bulletsEs.length > 0) target.bulletsEs = result.bulletsEs;
                if (target.translationSource === "deterministic_es") {
                  target.translationSource = "gemini_ai";
                }
              }
            }

            if (redisCfg) {
              await executeUpstashCommand(
                redisCfg,
                [
                  "SET",
                  `${REDIS_SUMMARY_PREFIX}${input.id}`,
                  JSON.stringify(result),
                  "EX",
                  String(60 * 60 * 24 * 7),
                ],
                900
              ).catch(() => {});
            }
            return result;
          }
          break;
        } catch (err) {
          if (attempt < maxAttempts && isTransientOverload(err)) {
            await new Promise((resolve) => setTimeout(resolve, 900));
            continue;
          }
          recordNewsModelFailure(modelName, err, "On-demand summary");
          break;
        } finally {
          clearTimeout(timer);
        }
      }
    }

    return {
      ok: true,
      id: input.id,
      headlineEs: input.headlineEs,
      detailedSummaryEs: input.summaryEs,
      bulletsEs: input.bulletsEs || [],
      source: "fallback",
    };
  })().finally(() => {
    inflightSummaries.delete(input.id);
  });

  inflightSummaries.set(input.id, runPromise);
  return runPromise;
}

async function buildFreshNewsPayload(): Promise<LeagueNewsPayload> {
  const nowIso = new Date().toISOString();

  // Load persisted archive + external feeds + internal RadarNBA streams in parallel
  const [
    redisArchive,
    espnEsArticles,
    espnEnArticles,
    hoopsRumorsXml,
    cbsXml,
    bootstrapResult,
    transactionsResult,
    injuriesResult,
    milestonesResult,
    contractsResult,
  ] = await Promise.all([
    readArchiveFromRedis(),
    fetchEspnNewsRaw(ESPN_ES_NEWS_URL, "ESPN Deportes NBA"),
    fetchEspnNewsRaw(ESPN_NEWS_URL, "ESPN NBA"),
    fetchHoopsRumorsRssRaw(),
    fetchCbsNbaRssRaw(),
    getBootstrapPayload("continuous", false).catch(() => null as BootstrapPayload | null),
    getLeagueTransactionsPayload(false).catch(() => null as LeagueTransactionsPayload | null),
    getInjuriesReportPayload(false).catch(() => null as InjuriesRotationPayload | null),
    getMilestoneNotificationsPayload(false).catch(() => null as MilestoneNotificationsPayload | null),
    getContractsPayload(false).catch(() => null as LeagueContractsPayload | null),
  ]);

  const diskArchive = readArchiveFromDisk();
  const baseArchive =
    redisArchive && diskArchive
      ? (Date.parse(redisArchive.updatedAt || "") || 0) >=
        (Date.parse(diskArchive.updatedAt || "") || 0)
        ? redisArchive
        : diskArchive
      : redisArchive || diskArchive;

  const players = bootstrapResult?.players || [];
  const teams = bootstrapResult?.teams || [];
  const upcomingGames = await resolveUpcomingPreviewGames(
    bootstrapResult?.scoreboard || []
  );
  const catalog = buildNewsCatalogContext(players, teams);

  // Build all unified streams (native-Spanish ESPN Deportes + ESPN EN + Hoops Rumors + CBS + RadarNBA engines)
  const espnEsItems = parseEspnNewsArticles(espnEsArticles, catalog, nowIso, "es");
  const espnEnItems = parseEspnNewsArticles(espnEnArticles, catalog, nowIso, "en");
  const hoopsItems = parseExternalRssNews(
    hoopsRumorsXml,
    "hoops_rumors",
    "Hoops Rumors",
    catalog,
    nowIso,
    20
  );
  const cbsItems = parseExternalRssNews(
    cbsXml,
    "cbs_sports",
    "CBS Sports NBA",
    catalog,
    nowIso,
    20
  );
  const txItems = buildNewsFromTransactions(transactionsResult, catalog, 21);
  const tpeAlertItems = buildNewsFromExpiringTradeExceptions(
    contractsResult,
    catalog,
    nowIso
  );

  // Injury Diff Engine: only brand-new injuries, DTD/status changes & medical clearances
  const prevInjuryTracker = baseArchive?.injuryTracker || null;
  const injuryItems = buildNewsFromInjuries(
    injuriesResult,
    catalog,
    nowIso,
    prevInjuryTracker
  );
  const nextInjuryTracker = buildInjuryTrackerSnapshot(
    injuriesResult,
    nowIso,
    prevInjuryTracker
  );

  const milestoneItems = buildNewsFromMilestones(
    milestonesResult?.notifications || [],
    catalog,
    nowIso
  );
  const previewItems = buildNewsFromNextDayPreviews(upcomingGames, catalog, nowIso);

  const freshCombined: NbaNewsItem[] = [
    ...espnEsItems,
    ...espnEnItems,
    ...hoopsItems,
    ...cbsItems,
    ...txItems,
    ...tpeAlertItems,
    ...injuryItems,
    ...milestoneItems,
    ...previewItems,
  ];

  const merged = mergeNewsArchive(baseArchive?.items || [], freshCombined, 30);
  const enriched = await enrichNewsWithGeminiSpanish(merged);

  const archiveToStore: StoredNewsArchive = {
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    season: SEASON_LABEL,
    updatedAt: nowIso,
    source: "espn_news+hoops_rumors+cbs_sports+radarnba_unified",
    items: enriched,
    injuryTracker: nextInjuryTracker,
  };

  const archiveStorage = await persistArchive(archiveToStore);
  const summary = computeNewsSummary(enriched);
  const aiTranslatedCount = enriched.filter(
    (i) => i.translationSource === "gemini_ai"
  ).length;

  return {
    season: SEASON_LABEL,
    generatedAt: nowIso,
    source: archiveToStore.source,
    archiveStorage,
    aiTranslatedCount,
    summary,
    items: enriched,
  };
}

function buildPayloadFromStoredArchive(
  archive: StoredNewsArchive,
  archiveStorage: "redis+disk" | "disk" | "memory"
): LeagueNewsPayload {
  const items = Array.isArray(archive.items) ? archive.items : [];
  const summary = computeNewsSummary(items);
  const aiTranslatedCount = items.filter(
    (i) => i.translationSource === "gemini_ai"
  ).length;
  return {
    season: archive.season || SEASON_LABEL,
    generatedAt: archive.updatedAt || new Date().toISOString(),
    source: archive.source || "radarnba_archive_fallback",
    archiveStorage,
    aiTranslatedCount,
    summary,
    items,
  };
}

export async function getLeagueNewsPayload(
  forceRefresh = false
): Promise<LeagueNewsPayload> {
  if (
    !forceRefresh &&
    memoryCache &&
    memoryCache.expiresAt > Date.now() &&
    memoryCache.payload.items.length > 0
  ) {
    return memoryCache.payload;
  }

  if (inflightRefresh) {
    return inflightRefresh;
  }

  inflightRefresh = buildFreshNewsPayload()
    .then(async (payload) => {
      if (payload.items.length === 0) {
        const fallbackArchive = readArchiveFromDisk() || (await readArchiveFromRedis());
        if (fallbackArchive && fallbackArchive.items.length > 0) {
          return buildPayloadFromStoredArchive(fallbackArchive, "disk");
        }
      }
      if (payload.items.length > 0) {
        memoryCache = {
          payload,
          expiresAt: Date.now() + MEMORY_TTL_MS,
        };
      }
      return payload;
    })
    .catch(async (err) => {
      console.error("[RadarNBA News] Fresh build failed, attempting archive fallback:", err);
      const fallbackArchive = readArchiveFromDisk() || (await readArchiveFromRedis());
      if (fallbackArchive && fallbackArchive.items.length > 0) {
        const fallbackPayload = buildPayloadFromStoredArchive(fallbackArchive, "disk");
        memoryCache = {
          payload: fallbackPayload,
          expiresAt: Date.now() + 2 * 60 * 1000,
        };
        return fallbackPayload;
      }
      throw err;
    })
    .finally(() => {
      inflightRefresh = null;
    });

  return inflightRefresh;
}

import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";
import { ThinkingLevel, Type } from "@google/genai";
import type {
  FutureDraftPicksPayload,
  LeagueContractsPayload,
  LeagueTransactionsPayload,
  NbaTransactionItem,
  TransactionTradeAsset,
} from "../types/nba.ts";
import {
  buildTransactionsCatalogContext,
  buildTransactionsFromFeeds,
  computeTransactionsSummary,
  mergeTransactionsArchive,
  parseWikipediaSeasonTrades,
  recomputeTradeBreakdownTotals,
  resolveTeamAbbr,
  type RawEspnTransactionRow,
  type RawNbaMovementRow,
  type WikiTradePickEntry,
} from "../utils/transactionsEngine.ts";
import { executeWithCircuitBreaker } from "./circuitBreaker.ts";
import { getContractsPayload, getFutureDraftPicksPayload } from "./nbaDataService.ts";
import { getGeminiClient } from "./scouting/geminiCascade.ts";
import {
  executeUpstashCommand,
  getRedisRestConfig,
} from "./upstashRedis.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR =
  [
    path.resolve(process.cwd(), "data"),
    path.resolve(__dirname, "../data"),
    path.resolve(__dirname, "../../data"),
  ].find((p) => fs.existsSync(p)) || path.resolve(process.cwd(), "data");

const ARCHIVE_FILE = path.join(DATA_DIR, "nba-transactions-archive.json.gz");
const SERVERLESS_TMP_ARCHIVE_FILE = "/tmp/radarnba-transactions-archive.json.gz";
const CONTRACTS_SNAPSHOT_FILE = path.join(DATA_DIR, "nba-contracts-snapshot.json.gz");
const BIOS_SNAPSHOT_FILE = path.join(DATA_DIR, "nba-bios.json.gz");

const REDIS_ARCHIVE_KEY = "radarnba:transactions:archive:v3";
const ALLOWED_NBA_HOST = "stats.nba.com";
const ALLOWED_ESPN_HOST = "site.api.espn.com";
const ALLOWED_WIKI_HOST = "en.wikipedia.org";

const MEMORY_TTL_MS = 10 * 60 * 1000;
const ARCHIVE_SCHEMA_VERSION = 3;
const SEASON_LABEL = "2026-27";
const SEASON_MIN_DATE_ISO = "2026-06-20";
const GEMINI_BATCH_LIMIT = 14;
const GEMINI_CHUNK_SIZE = 7;
const GEMINI_PICK_RESOLVE_LIMIT = 5;
// Mercado y Traspasos uses exclusively the secondary model (gemini-3.5-flash-lite)
// so 100% of gemini-4-hydrogen's quota stays reserved for Analizador de Jornadas.
const GEMINI_TRANSACTIONS_LITE_MODEL = "gemini-3.5-flash-lite";

interface StoredTransactionsArchive {
  schemaVersion: number;
  season: string;
  updatedAt: string;
  source: string;
  transactions: NbaTransactionItem[];
}

let memoryCache: {
  payload: LeagueTransactionsPayload;
  expiresAt: number;
} | null = null;
let inflightRefresh: Promise<LeagueTransactionsPayload> | null = null;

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

function readArchiveFromDisk(): StoredTransactionsArchive | null {
  const disk = readGzipJsonSafe<StoredTransactionsArchive>(ARCHIVE_FILE);
  const tmp = readGzipJsonSafe<StoredTransactionsArchive>(SERVERLESS_TMP_ARCHIVE_FILE);
  if (disk && tmp) {
    const diskTs = Date.parse(disk.updatedAt || "") || 0;
    const tmpTs = Date.parse(tmp.updatedAt || "") || 0;
    return tmpTs > diskTs ? tmp : disk;
  }
  return disk || tmp;
}

async function readArchiveFromRedis(): Promise<StoredTransactionsArchive | null> {
  const cfg = getRedisRestConfig();
  if (!cfg) return null;
  try {
    const raw = await executeUpstashCommand(cfg, ["GET", REDIS_ARCHIVE_KEY], 4000);
    if (typeof raw !== "string" || !raw.trim()) return null;
    if (raw.startsWith("gz:")) {
      const buf = Buffer.from(raw.slice(3), "base64");
      const json = zlib.gunzipSync(buf).toString("utf8");
      return JSON.parse(json) as StoredTransactionsArchive;
    }
    return JSON.parse(raw) as StoredTransactionsArchive;
  } catch {
    return null;
  }
}

async function saveArchiveToDiskAndRedis(
  archive: StoredTransactionsArchive
): Promise<"redis+disk" | "disk" | "memory"> {
  const wroteDisk =
    writeGzipJsonAtomic(ARCHIVE_FILE, archive) ||
    writeGzipJsonAtomic(SERVERLESS_TMP_ARCHIVE_FILE, archive);

  const cfg = getRedisRestConfig();
  if (cfg) {
    try {
      const gzB64 = zlib
        .gzipSync(Buffer.from(JSON.stringify(archive), "utf8"), { level: 6 })
        .toString("base64");
      await executeUpstashCommand(cfg, ["SET", REDIS_ARCHIVE_KEY, `gz:${gzB64}`], 5000);
      return wroteDisk ? "redis+disk" : "redis+disk";
    } catch {
      return wroteDisk ? "disk" : "memory";
    }
  }
  return wroteDisk ? "disk" : "memory";
}

async function loadCatalogAndPicksContext() {
  const [contractsPayload, futurePicksPayload] = await Promise.all([
    getContractsPayload(false).catch(() => null) as Promise<LeagueContractsPayload | null>,
    getFutureDraftPicksPayload(false).catch(() => null) as Promise<FutureDraftPicksPayload | null>,
  ]);

  const rawContractsDisk = readGzipJsonSafe<{
    teamsByAbbr?: Record<
      string,
      Array<{
        nbaPlayerId?: string | number | null;
        name?: string;
        salary?: number;
        hasOfficialContract?: boolean;
        espnId?: string;
        position?: string;
        yearsRemaining?: number;
      }>
    >;
  }>(CONTRACTS_SNAPSHOT_FILE);

  const biosRaw = readGzipJsonSafe<{ bios?: Record<string, any> } | Record<string, any>>(
    BIOS_SNAPSHOT_FILE
  );
  const biosMap =
    biosRaw && typeof biosRaw === "object" && "bios" in biosRaw && biosRaw.bios
      ? (biosRaw.bios as Record<string, any>)
      : (biosRaw as Record<string, any> | null);

  const catalog = buildTransactionsCatalogContext({
    contractsData: contractsPayload,
    rawContractsTeamsByAbbr: rawContractsDisk?.teamsByAbbr || null,
    biosMap,
  });

  return {
    catalog,
    futurePicksTeams: futurePicksPayload?.teams || null,
  };
}

async function fetchNbaMovementFeed(): Promise<RawNbaMovementRow[]> {
  const url = new URL(
    `https://${ALLOWED_NBA_HOST}/js/data/playermovement/NBA_Player_Movement.json`
  );
  if (url.hostname !== ALLOWED_NBA_HOST || url.protocol !== "https:") {
    throw new Error("Disallowed NBA transactions host");
  }

  return executeWithCircuitBreaker<RawNbaMovementRow[]>(
    "nba_stats",
    async () => {
      const res = await fetch(url.toString(), {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
          Referer: "https://www.nba.com/",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        throw new Error(`NBA Player Movement HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        NBA_Player_Movement?: { rows?: RawNbaMovementRow[] };
      };
      return Array.isArray(data?.NBA_Player_Movement?.rows)
        ? data.NBA_Player_Movement!.rows!
        : [];
    },
    () => []
  );
}

async function fetchEspnTransactionsFeed(): Promise<RawEspnTransactionRow[]> {
  const fetchPage = async (page: number): Promise<{
    rows: RawEspnTransactionRow[];
    pageCount: number;
  }> => {
    const url = new URL(
      `https://${ALLOWED_ESPN_HOST}/apis/site/v2/sports/basketball/nba/transactions`
    );
    url.searchParams.set("limit", "250");
    if (page > 1) url.searchParams.set("page", String(page));
    if (url.hostname !== ALLOWED_ESPN_HOST || url.protocol !== "https:") {
      throw new Error("Disallowed ESPN transactions host");
    }

    const res = await fetch(url.toString(), {
      headers: {
        "User-Agent": "RadarNBA/2.0",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(9_000),
    });
    if (!res.ok) {
      throw new Error(`ESPN Transactions HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      transactions?: RawEspnTransactionRow[];
      pageCount?: number;
    };
    return {
      rows: Array.isArray(data?.transactions) ? data.transactions : [],
      pageCount: Number(data?.pageCount) || 1,
    };
  };

  return executeWithCircuitBreaker<RawEspnTransactionRow[]>(
    "espn_api",
    async () => {
      const first = await fetchPage(1);
      const all = [...first.rows];
      // Fetch page 2 when needed to cover full 2026 offseason + 2026-27 season
      if (first.pageCount > 1 && all.length >= 200) {
        const lastDate = String(all[all.length - 1]?.date || "").slice(0, 10);
        if (!lastDate || lastDate >= SEASON_MIN_DATE_ISO) {
          try {
            const second = await fetchPage(2);
            all.push(...second.rows);
          } catch {
            // Keep page 1 safely
          }
        }
      }
      return all;
    },
    () => []
  );
}

async function fetchWikipediaSeasonTrades(): Promise<WikiTradePickEntry[]> {
  const url = new URL(`https://${ALLOWED_WIKI_HOST}/w/api.php`);
  url.searchParams.set("action", "query");
  url.searchParams.set("titles", "List_of_2026–27_NBA_season_transactions");
  url.searchParams.set("prop", "revisions");
  url.searchParams.set("rvprop", "content");
  url.searchParams.set("format", "json");

  if (url.hostname !== ALLOWED_WIKI_HOST || url.protocol !== "https:") {
    throw new Error("Disallowed Wikipedia transactions host");
  }

  return executeWithCircuitBreaker<WikiTradePickEntry[]>(
    "general",
    async () => {
      const res = await fetch(url.toString(), {
        headers: {
          "User-Agent": "RadarNBA/2.0 (NBA Analytics App)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(9_000),
      });
      if (!res.ok) {
        throw new Error(`Wikipedia Transactions HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            { revisions?: Array<{ "*"?: string; slots?: { main?: { "*"?: string } } }> }
          >;
        };
      };
      const pages = data?.query?.pages || {};
      const firstPage = Object.values(pages)[0];
      const wikitext =
        firstPage?.revisions?.[0]?.["*"] ||
        firstPage?.revisions?.[0]?.slots?.main?.["*"] ||
        "";
      if (!wikitext) return [];
      return parseWikipediaSeasonTrades(wikitext, 2026);
    },
    () => []
  );
}

async function enrichTransactionChunkWithGemini(
  ai: NonNullable<ReturnType<typeof getGeminiClient>>,
  chunk: NbaTransactionItem[]
): Promise<Map<string, { headlineEs: string; summaryEs: string }>> {
  const compactInput = chunk.map((tx) => ({
    id: tx.id,
    date: tx.date,
    category: tx.categoryLabelEs,
    teams: tx.teamsInvolved,
    players: tx.players.map((p) => ({
      name: p.name,
      salary2026_27: p.salary2026_27,
    })),
    raw: tx.rawDescriptions.slice(0, 2),
    tradeSides: tx.tradeBreakdown?.sides.map((s) => ({
      team: s.teamAbbr,
      received: s.received.map((a) => a.label),
      netSalaryDelta: s.netSalaryDelta,
      preTier: s.preCbaTier,
      postTier: s.postCbaTier,
    })),
  }));

  const prompt =
    "Redacta un titular breve en español (máximo 90 caracteres) y una síntesis editorial analítica en español (1-2 frases, máximo 220 caracteres) para cada movimiento NBA del siguiente listado JSON. No inventes cifras, años ni rondas que no estén en los datos.\n\n" +
    JSON.stringify(compactInput);

  const schema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING },
        headlineEs: { type: Type.STRING },
        summaryEs: { type: Type.STRING },
      },
      required: ["id", "headlineEs", "summaryEs"],
    },
  };

  // Use the fast secondary model (gemini-3.5-flash-lite) for market summaries to preserve
  // gemini-4-hydrogen's daily quota for Analizador de Jornadas chronicles.
  const modelsToTry: Array<{ model: string; level: ThinkingLevel }> = [
    { model: GEMINI_TRANSACTIONS_LITE_MODEL, level: ThinkingLevel.MINIMAL },
  ];

  const byId = new Map<string, { headlineEs: string; summaryEs: string }>();

  for (const attempt of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: prompt,
        config: {
          systemInstruction:
            "Eres redactor senior de mercado NBA y convenio CBA para RadarNBA en español de España. Estilo editorial sobrio, preciso y periodístico. Nunca inventes cifras salariales ni protecciones no indicadas en los datos.",
          thinkingConfig: { thinkingLevel: attempt.level },
          responseMimeType: "application/json",
          responseSchema: schema,
        },
      });

      const rawText = (response.text ?? "[]").trim();
      const parsed = JSON.parse(rawText) as Array<{
        id?: string;
        headlineEs?: string;
        summaryEs?: string;
      }>;

      if (!Array.isArray(parsed) || parsed.length === 0) continue;

      for (const row of parsed) {
        const id = String(row?.id || "").trim();
        const headlineEs = String(row?.headlineEs || "").trim().slice(0, 120);
        const summaryEs = String(row?.summaryEs || "").trim().slice(0, 320);
        if (id && headlineEs.length >= 8 && summaryEs.length >= 16) {
          byId.set(id, { headlineEs, summaryEs });
        }
      }

      if (byId.size > 0) return byId;
    } catch {
      // Try next fallback model silently before falling back to deterministic copy
    }
  }

  return byId;
}

async function enrichNewTransactionsWithGeminiBatch(
  items: NbaTransactionItem[]
): Promise<NbaTransactionItem[]> {
  const ai = getGeminiClient(26_000);
  if (!ai) return items;

  // Select top priority items that don't yet have a cached Gemini editorial summary
  const candidates = items
    .filter(
      (tx) =>
        tx.summaryOrigin !== "gemini" &&
        (tx.category === "trade" ||
          tx.category === "extension" ||
          tx.importanceScore >= 40)
    )
    .slice(0, GEMINI_BATCH_LIMIT);

  if (candidates.length === 0) return items;

  const chunks: NbaTransactionItem[][] = [];
  for (let i = 0; i < candidates.length; i += GEMINI_CHUNK_SIZE) {
    chunks.push(candidates.slice(i, i + GEMINI_CHUNK_SIZE));
  }

  const settled = await Promise.allSettled(
    chunks.map((chunk) => enrichTransactionChunkWithGemini(ai, chunk))
  );

  const byId = new Map<string, { headlineEs: string; summaryEs: string }>();
  for (const res of settled) {
    if (res.status === "fulfilled") {
      for (const [k, v] of res.value.entries()) {
        byId.set(k, v);
      }
    }
  }

  if (byId.size === 0) return items;

  return items.map((tx) => {
    const enriched = byId.get(tx.id);
    if (!enriched) return tx;
    return {
      ...tx,
      headlineEs: enriched.headlineEs,
      summaryEs: enriched.summaryEs,
      summaryOrigin: "gemini",
    };
  });
}

async function enrichGenericTradePicksWithGeminiSearch(
  items: NbaTransactionItem[]
): Promise<NbaTransactionItem[]> {
  const ai = getGeminiClient(24_000);
  if (!ai) return items;

  const targets = items
    .filter(
      (tx) =>
        tx.category === "trade" &&
        tx.tradeBreakdown &&
        tx.picksEnrichedOrigin === "generic" &&
        tx.tradeBreakdown.sides.some((s) =>
          s.received.some((a) => a.kind === "pick" && a.label === "Consideración de Draft")
        )
    )
    .slice(0, GEMINI_PICK_RESOLVE_LIMIT);

  if (targets.length === 0) return items;

  const updatedById = new Map<string, NbaTransactionItem>();

  for (const tx of targets) {
    const tb = tx.tradeBreakdown!;
    const playerNames = tx.players.map((p) => p.name).join(", ");
    const teamCodes = tx.teamsInvolved.join(", ");
    const prompt = [
      `Busca en fuentes oficiales NBA/ESPN/RealGM los detalles exactos de las rondas de Draft intercambiadas en este traspaso NBA del ${tx.date} entre ${teamCodes} (jugadores implicados: ${playerNames}).`,
      `Descripciones oficiales: ${tx.rawDescriptions.slice(0, 4).join(" | ")}`,
      `Devuelve EXCLUSIVAMENTE un array JSON (sin markdown ni texto extra) con cada ronda o swap de Draft verificada en el traspaso:`,
      `[{"toTeamAbbr":"NOP","fromTeamAbbr":"BKN","year":2027,"round":1,"isSwap":false,"originAbbr":"NYK","protectionEs":"Prot. Top-16","labelEs":"1ª Ronda 2027 (vía NYK · Prot. Top-16)"}]`,
      `Reglas estrictas: usa abreviaturas NBA de 3 letras (${teamCodes}). Incluye solo rondas verificadas con año (2026-2034) y ronda (1 o 2). Si una ronda no tiene protección especial, pon protectionEs: null. Si no encuentras datos verificados fiables, devuelve [].`,
    ].join("\n");

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_TRANSACTIONS_LITE_MODEL,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      const rawText = (response.text || "").trim();
      const jsonMatch = rawText.match(/\[[\s\S]*\]/);
      if (!jsonMatch) continue;
      const parsed = JSON.parse(jsonMatch[0]) as Array<{
        toTeamAbbr?: string;
        fromTeamAbbr?: string;
        year?: number;
        round?: number;
        isSwap?: boolean;
        originAbbr?: string | null;
        protectionEs?: string | null;
        labelEs?: string;
      }>;

      if (!Array.isArray(parsed) || parsed.length === 0) continue;

      const validPicksByReceiver = new Map<string, TransactionTradeAsset[]>();
      const validPicksBySender = new Map<string, TransactionTradeAsset[]>();

      for (const row of parsed) {
        const toAbbr = resolveTeamAbbr({ abbr: row.toTeamAbbr });
        const fromAbbr = resolveTeamAbbr({ abbr: row.fromTeamAbbr });
        const year = Number(row.year);
        const round = Number(row.round) === 2 ? 2 : Number(row.round) === 1 ? 1 : null;
        if (!toAbbr || !tx.teamsInvolved.includes(toAbbr) || !round) continue;
        if (!Number.isFinite(year) || year < 2026 || year > 2035) continue;

        const isSwap = Boolean(row.isSwap);
        const protectionEs =
          typeof row.protectionEs === "string" && row.protectionEs.trim()
            ? row.protectionEs.trim().slice(0, 60)
            : null;
        const originAbbr = row.originAbbr ? resolveTeamAbbr({ abbr: row.originAbbr }) : null;
        const fallbackLabel = `${isSwap ? "Swap de " : ""}${round === 1 ? "1ª Ronda" : "2ª Ronda"} ${year}${
          originAbbr && originAbbr !== fromAbbr ? ` (vía ${originAbbr})` : ""
        }${protectionEs ? ` · ${protectionEs}` : ""}`;
        const label =
          typeof row.labelEs === "string" && row.labelEs.trim().length >= 8
            ? row.labelEs.trim().slice(0, 95)
            : fallbackLabel;

        const asset: TransactionTradeAsset = {
          kind: "pick",
          label,
          fromTeamAbbr: fromAbbr && tx.teamsInvolved.includes(fromAbbr) ? fromAbbr : null,
          toTeamAbbr: toAbbr,
          pickYear: year,
          pickRound: round,
          protectionEs,
          isSwap,
          pickResolvedSource: "gemini_search",
        };

        const recList = validPicksByReceiver.get(toAbbr) || [];
        if (!recList.some((a) => a.label.toLowerCase() === asset.label.toLowerCase())) {
          recList.push(asset);
          validPicksByReceiver.set(toAbbr, recList);
        }
        if (asset.fromTeamAbbr) {
          const sentList = validPicksBySender.get(asset.fromTeamAbbr) || [];
          if (!sentList.some((a) => a.label.toLowerCase() === asset.label.toLowerCase())) {
            sentList.push(asset);
            validPicksBySender.set(asset.fromTeamAbbr, sentList);
          }
        }
      }

      if (validPicksByReceiver.size === 0) continue;

      const updatedSides = tb.sides.map((side) => {
        const addedRec = validPicksByReceiver.get(side.teamAbbr) || [];
        const addedSent = validPicksBySender.get(side.teamAbbr) || [];
        const received =
          addedRec.length > 0
            ? [
                ...side.received.filter(
                  (a) => !(a.kind === "pick" && a.label === "Consideración de Draft")
                ),
                ...addedRec,
              ]
            : side.received;
        const sent =
          addedSent.length > 0
            ? [
                ...side.sent.filter(
                  (a) => !(a.kind === "pick" && a.label === "Consideración de Draft")
                ),
                ...addedSent,
              ]
            : side.sent;
        return { ...side, received, sent };
      });

      const rebuiltBreakdown = recomputeTradeBreakdownTotals({
        ...tb,
        sides: updatedSides,
      });

      // Mark summaryOrigin back to deterministic so the batch Gemini writer rewrites summary with the exact picks
      updatedById.set(tx.id, {
        ...tx,
        tradeBreakdown: rebuiltBreakdown,
        picksEnrichedOrigin: "gemini_search",
        summaryOrigin: "deterministic",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || "");
      console.info(
        `[RadarNBA Transactions] Búsqueda de rondas omitida para ${tx.id}: ${msg.slice(0, 90)}`
      );
    }
  }

  if (updatedById.size === 0) return items;
  return items.map((tx) => updatedById.get(tx.id) || tx);
}

async function refreshTransactionsPipeline(): Promise<LeagueTransactionsPayload> {
  const [diskArchive, redisArchive, nbaRows, espnRows, wikiTrades, { catalog, futurePicksTeams }] =
    await Promise.all([
      Promise.resolve(readArchiveFromDisk()),
      readArchiveFromRedis(),
      fetchNbaMovementFeed(),
      fetchEspnTransactionsFeed(),
      fetchWikipediaSeasonTrades(),
      loadCatalogAndPicksContext(),
    ]);

  // Combine existing archived items (Redis + Disk) before merging fresh feed items
  const baseArchived = mergeTransactionsArchive(
    diskArchive?.transactions || [],
    redisArchive?.transactions || []
  );

  const hasLiveFeeds = nbaRows.length > 0 || espnRows.length > 0;

  let mergedTransactions: NbaTransactionItem[];
  let sourceLabel: string;

  if (hasLiveFeeds) {
    const freshItems = buildTransactionsFromFeeds({
      nbaRows,
      espnRows,
      catalog,
      futurePicksTeams,
      wikiTrades,
      minDateIso: SEASON_MIN_DATE_ISO,
      seasonLabel: SEASON_LABEL,
    });
    mergedTransactions = mergeTransactionsArchive(baseArchived, freshItems);
    mergedTransactions = await enrichGenericTradePicksWithGeminiSearch(mergedTransactions);
    mergedTransactions = await enrichNewTransactionsWithGeminiBatch(mergedTransactions);

    if (nbaRows.length > 0 && espnRows.length > 0) {
      sourceLabel = "NBA.com Player Movement + ESPN Transactions (Archivo Diario)";
    } else if (nbaRows.length > 0) {
      sourceLabel = "NBA.com Player Movement (Archivo Diario)";
    } else {
      sourceLabel = "ESPN NBA Transactions (Archivo Diario)";
    }
  } else {
    mergedTransactions = baseArchived;
    sourceLabel =
      baseArchived.length > 0
        ? "Archivo Diario Local/Redis (Modo Offline-Safe)"
        : "Sin conexión a feeds externos";
  }

  const generatedAt = new Date().toISOString();
  let archiveStorage: "redis+disk" | "disk" | "memory" = "memory";

  if (mergedTransactions.length > 0 && hasLiveFeeds) {
    archiveStorage = await saveArchiveToDiskAndRedis({
      schemaVersion: ARCHIVE_SCHEMA_VERSION,
      season: SEASON_LABEL,
      updatedAt: generatedAt,
      source: sourceLabel,
      transactions: mergedTransactions,
    });
  } else if (redisArchive && diskArchive) {
    archiveStorage = "redis+disk";
  } else if (diskArchive) {
    archiveStorage = "disk";
  }

  const aiSummariesCount = mergedTransactions.filter(
    (t) => t.summaryOrigin === "gemini"
  ).length;

  const payload: LeagueTransactionsPayload = {
    season: SEASON_LABEL,
    generatedAt,
    source: sourceLabel,
    archiveStorage,
    aiSummariesCount,
    summary: computeTransactionsSummary(mergedTransactions),
    transactions: mergedTransactions,
  };

  memoryCache = {
    payload,
    expiresAt: Date.now() + MEMORY_TTL_MS,
  };

  return payload;
}

export async function getLeagueTransactionsPayload(
  forceRefresh = false
): Promise<LeagueTransactionsPayload> {
  if (!forceRefresh && memoryCache && memoryCache.expiresAt > Date.now()) {
    return memoryCache.payload;
  }

  if (inflightRefresh) {
    return inflightRefresh;
  }

  inflightRefresh = refreshTransactionsPipeline().finally(() => {
    inflightRefresh = null;
  });

  return inflightRefresh;
}

export async function syncTransactionsArchiveToDisk(): Promise<{
  totalTransactions: number;
  tradesCount: number;
  extensionsCount: number;
  aiSummariesCount: number;
  filePath: string;
}> {
  const payload = await getLeagueTransactionsPayload(true);
  return {
    totalTransactions: payload.summary.totalTransactions,
    tradesCount: payload.summary.tradesCount,
    extensionsCount: payload.summary.extensionsCount,
    aiSummariesCount: payload.aiSummariesCount,
    filePath: ARCHIVE_FILE,
  };
}

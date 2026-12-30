import { GoogleGenAI, ThinkingLevel } from "@google/genai";
export function getGeminiClient(timeoutMs = 2e4) {
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ""
  ).trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({ apiKey, httpOptions: { timeout: timeoutMs, headers: { "User-Agent": "aistudio-build" } } });
}

export function extractGroundingSources(
  response: any,
  seedSources: Array<{ uri: string; title: string }> = []
): Array<{ uri: string; title: string }> {
  const seen = new Set<string>();
  const links: Array<{ uri: string; title: string }> = [];
  const pushLink = (uri: string, title: string) => {
    const cleanUri = (uri || "").trim();
    if (!cleanUri || !/^https?:\/\//i.test(cleanUri) || seen.has(cleanUri)) return;
    seen.add(cleanUri);
    links.push({ uri: cleanUri, title: (title || "").trim() || "Fuente actualidad NBA" });
  };
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  let webCount = 0;
  if (Array.isArray(chunks)) {
    for (const ch of chunks) {
      const uri = String(ch?.web?.uri || "").trim();
      if (!uri) continue;
      const prevLen = links.length;
      pushLink(uri, String(ch?.web?.title || ""));
      if (links.length > prevLen) webCount++;
      if (webCount >= 4) break;
    }
  }
  for (const s of seedSources) {
    pushLink(s.uri, s.title);
    if (links.length >= 8) break;
  }
  return links;
}
export function hasLiveGroundingChunks(response: any): boolean {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  return Array.isArray(chunks) && chunks.some((ch: any) => Boolean(String(ch?.web?.uri || "").trim()));
}
const modelCooldownMap = new Map<string, number>();
const searchGroundingCooldownMap = new Map<string, number>();
const deprecatedModelsSet = new Set<string>();
const MODEL_DISCOVERY_TTL_MS = 6 * 60 * 60 * 1000;
let discoveredModelsCache: { models: string[]; expiresAt: number } = { models: [], expiresAt: 0 };
let discoveryInflight: Promise<string[]> | null = null;

export function isQuotaExhaustedError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || "");
  return (
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("Quota exceeded")
  );
}

export function isTransientOverloadError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || "");
  return (
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("504") ||
    msg.includes("high demand") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("SERVICE_UNAVAILABLE") ||
    msg.includes("BAD_GATEWAY") ||
    msg.includes("overloaded")
  );
}

function isAuthOrKeyError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || "");
  return (
    msg.includes("403") ||
    msg.includes("401") ||
    msg.includes("PERMISSION_DENIED") ||
    msg.includes("API_KEY_INVALID") ||
    msg.includes("API key not valid")
  );
}

function isModelDeprecatedError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || "");
  return (
    msg.includes("404") ||
    msg.includes("NOT_FOUND") ||
    msg.includes("no longer available") ||
    msg.includes("is not found")
  );
}

function isSuitableAutoTextModel(modelId: string, supportedActions?: string[]): boolean {
  const low = modelId.toLowerCase();
  if (!low.startsWith("gemini-")) return false;
  if (Array.isArray(supportedActions) && supportedActions.length > 0) {
    const supportsGen = supportedActions.some((a) => String(a).toLowerCase() === "generatecontent");
    if (!supportsGen) return false;
  }
  // Exclude non-text modalities, deprecated legacy generations (1.x, 2.x), and paid-only tiers
  if (/(?:image|nano-banana|tts|live|transcribe|translate|audio|speech|embedding|aqa|omni|robotics|computer-use|deep-research|customtools|decision|genie|lyria)/i.test(low)) {
    return false;
  }
  if (/^gemini-(?:1\.|2\.0|3\.8|pro$|pro-vision)/i.test(low)) {
    return false;
  }
  if (/(?:-argon|-carbon|-neon|-ultra|-pro(?:$|-))/i.test(low)) {
    return false;
  }
  return true;
}

function scoreDiscoveredGeminiModel(modelId: string): number {
  const low = modelId.toLowerCase();
  const verMatch = /^gemini-(\d+)(?:\.(\d+))?/i.exec(low);
  const major = verMatch ? Number(verMatch[1]) || 0 : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) || 0 : 0;
  let score = major * 100 + minor * 10;

  if (low.includes("hydrogen") || (low.includes("flash") && !low.includes("lite"))) {
    score += 40;
  } else if (low.includes("lite")) {
    score += 25;
  } else {
    score += 10;
  }

  if (low.includes("-exp")) {
    score -= 15;
  } else if (low.includes("-preview") || /-\d{3,4}$/.test(low)) {
    score += 5;
  } else {
    score += 18;
  }

  return score;
}

async function discoverLiveGeminiTextModels(ai: GoogleGenAI, forceRefresh = false): Promise<string[]> {
  const now = Date.now();
  if (!forceRefresh && discoveredModelsCache.models.length > 0 && discoveredModelsCache.expiresAt > now) {
    return discoveredModelsCache.models;
  }
  if (discoveryInflight) {
    return discoveryInflight;
  }

  discoveryInflight = (async () => {
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("models.list timeout")), 2500)
      );
      const listPromise = (async () => {
        const pager = await ai.models.list({ config: { pageSize: 100 } });
        const collected: string[] = [];
        for await (const m of pager) {
          const rawName = String(m?.name || "").replace(/^models\//, "").trim();
          if (rawName && !deprecatedModelsSet.has(rawName) && isSuitableAutoTextModel(rawName, m?.supportedActions)) {
            collected.push(rawName);
          }
          if (collected.length >= 40) break;
        }
        return collected;
      })();

      const candidates = await Promise.race([listPromise, timeoutPromise]);
      const ranked = [...new Set(candidates)]
        .sort((a, b) => scoreDiscoveredGeminiModel(b) - scoreDiscoveredGeminiModel(a))
        .slice(0, 6);

      if (ranked.length > 0) {
        discoveredModelsCache = { models: ranked, expiresAt: Date.now() + MODEL_DISCOVERY_TTL_MS };
        console.info(`[RadarNBA] Modelos Gemini vigentes detectados automáticamente: ${ranked.join(", ")}`);
      }
      return ranked;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || "");
      console.info(`[RadarNBA] Auto-descubrimiento models.list omitido: ${msg.slice(0, 100)}`);
      return discoveredModelsCache.models;
    } finally {
      discoveryInflight = null;
    }
  })();

  return discoveryInflight;
}

export async function generateWithGeminiCascade(params: {
  systemInstruction: string;
  contents: string;
  seedSources?: Array<{ uri: string; title: string }>;
  isServerless?: boolean;
  budgetMs?: number;
  enableGoogleSearch?: boolean;
  searchTimeoutMs?: number;
  temperature?: number;
  responseMimeType?: string;
  responseJsonSchema?: Record<string, any>;
}) {
  const totalBudgetMs = Math.max(10000, params.budgetMs ?? 54000);
  const deadlineAt = Date.now() + totalBudgetMs;
  const isServerless = Boolean(params.isServerless);

  const ai = getGeminiClient(Math.max(40000, totalBudgetMs));
  if (!ai) {
    throw new Error("GEMINI_API_KEY unavailable");
  }

  // Stick strictly to active, low-latency free-tier text models (no deprecated 1.x / 2.0 or overloaded preview discovery)
  const seedNames = [
    process.env.GEMINI_MODEL_PRIMARY,
    process.env.GEMINI_MODEL_SECONDARY,
    process.env.GEMINI_MODEL_TERTIARY,
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
  ].filter((n): n is string => Boolean(n && n.trim()));

  const getPreferredModelCapMs = (modelName: string, isRetryPass = false): number => {
    const low = modelName.toLowerCase();
    if (low.includes("lite")) {
      if (isServerless) return isRetryPass ? 24000 : 28000;
      return isRetryPass ? 28000 : 32000;
    }
    if (low.includes("hydrogen")) {
      if (isServerless) return isRetryPass ? 22000 : 25000;
      return isRetryPass ? 26000 : 28000;
    }
    if (isServerless) return isRetryPass ? 20000 : 24000;
    return isRetryPass ? 24000 : 28000;
  };

  const buildOrderedQueue = (
    names: string[],
    excludeSet: Set<string>,
    isRetryPass = false
  ): Array<{ name: string; capMs: number }> => {
    const unique: Array<{ name: string; capMs: number }> = [];
    const seen = new Set<string>();
    for (const rawName of names) {
      const name = rawName.trim();
      if (name && !seen.has(name) && !excludeSet.has(name) && !deprecatedModelsSet.has(name)) {
        seen.add(name);
        unique.push({ name, capMs: getPreferredModelCapMs(name, isRetryPass) });
      }
    }
    const now = Date.now();
    const active = unique.filter((m) => (modelCooldownMap.get(m.name) || 0) < now);
    return active.length > 0 ? active : unique;
  };

  const triedNames = new Set<string>();
  const transientFailedModels = new Set<string>();
  const timedOutModels = new Map<string, number>();
  const attemptErrors: string[] = [];
  let lastErr: unknown = null;
  let sawDeprecatedError = false;
  let sawAuthError = false;

  // Optional Pass 0: Google Search Grounding (used by Game & Daily Chronicles v2_tactical).
  // Search grounding has its own cooldown map so search 429/timeout NEVER blacklists standard non-search generation.
  if (params.enableGoogleSearch) {
    const nowForSearch = Date.now();
    const searchCandidates = buildOrderedQueue(
      seedNames.filter((n) => !n.toLowerCase().includes("lite")),
      new Set(),
      false
    ).filter((m) => (searchGroundingCooldownMap.get(m.name) || 0) < nowForSearch);
    const primarySearchModel = searchCandidates[0]?.name || "";
    const remainingForSearch = deadlineAt - Date.now();
    if (primarySearchModel && remainingForSearch >= 16000) {
      // Cap search grounding to <=32% of total budget (max 16s, or custom searchTimeoutMs in batch mode)
      const defaultCap = Math.min(16000, Math.floor(remainingForSearch * 0.32));
      const searchTimeoutMs =
        typeof params.searchTimeoutMs === "number" && params.searchTimeoutMs > 0
          ? Math.min(defaultCap, Math.max(4000, params.searchTimeoutMs))
          : defaultCap;
      const searchController = new AbortController();
      let searchTimer: ReturnType<typeof setTimeout> | null = null;
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          searchTimer = setTimeout(() => {
            searchController.abort();
            reject(new Error(`Timeout ${searchTimeoutMs}ms en búsqueda web (${primarySearchModel})`));
          }, searchTimeoutMs);
        });
        const lowModel = primarySearchModel.toLowerCase();
        const searchConfig: Record<string, any> = {
          systemInstruction: params.systemInstruction,
          abortSignal: searchController.signal,
          tools: [{ googleSearch: {} }],
        };
        if (
          typeof params.temperature === "number" &&
          !/^gemini-(?:4|helium)(?:[.-]|$)/i.test(lowModel)
        ) {
          searchConfig.temperature = params.temperature;
        }
        if (/^gemini-(?:3|4)(?:[.-]|$)/i.test(lowModel)) {
          searchConfig.thinkingConfig = {
            thinkingLevel: ThinkingLevel.LOW,
          };
        }
        const searchCall = ai.models.generateContent({
          model: primarySearchModel,
          contents: params.contents,
          config: searchConfig,
        });
        const searchResp = (await Promise.race([searchCall, timeoutPromise])) as any;
        const searchText = (searchResp?.text || "").trim();
        if (searchText && searchText.length > 80) {
          modelCooldownMap.delete(primarySearchModel);
          searchGroundingCooldownMap.delete(primarySearchModel);
          return {
            text: searchText,
            model: primarySearchModel,
            sources: extractGroundingSources(searchResp, params.seedSources),
            groundingUsed: hasLiveGroundingChunks(searchResp) || true,
          };
        }
        attemptErrors.push(`${primarySearchModel}+search: empty_or_short_response`);
      } catch (err) {
        lastErr = err;
        if (isAuthOrKeyError(err)) {
          sawAuthError = true;
          attemptErrors.push(`${primarySearchModel}+search: clave_o_permiso_invalido`);
        } else {
          const rawMsg = err instanceof Error ? err.message : String(err || "");
          const isQuota = isQuotaExhaustedError(err);
          const isOverload = isTransientOverloadError(err);
          const isTimeout = rawMsg.toLowerCase().includes("timeout") || rawMsg.toLowerCase().includes("abort");
          if (isQuota) {
            // Only cool down Google Search Grounding; keep the model eligible for non-search generation in Pass 1!
            searchGroundingCooldownMap.set(primarySearchModel, Date.now() + 5 * 60 * 1000);
          } else if (isOverload || isTimeout) {
            searchGroundingCooldownMap.set(primarySearchModel, Date.now() + 30 * 1000);
          }
          const tag = isQuota
            ? "cuota_agotada_429"
            : isOverload
            ? "alta_demanda_503"
            : isTimeout
            ? "timeout_busqueda_web"
            : "busqueda_web_no_disponible";
          attemptErrors.push(`${primarySearchModel}+search: ${tag}`);
          console.info(`[RadarNBA] Grounding web (${primarySearchModel}) -> ${tag}; continuando con dossier táctico + AP/ESPN`);
        }
      } finally {
        if (searchTimer) clearTimeout(searchTimer);
      }
    }
  }

  const tryQueue = async (
    queue: Array<{ name: string; capMs: number }>,
    options: { isRetryPass?: boolean } = {}
  ) => {
    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
      const { name: model, capMs } = queue[qIdx];
      if (sawAuthError) break;
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs < 3500) {
        attemptErrors.push(`budget_exhausted_before_${model}`);
        break;
      }
      // Guarantee ample time for the fallback model, while giving the final model in queue generous breathing room
      const hasNextModel = qIdx < queue.length - 1;
      const reserveForNext = hasNextModel ? (isServerless ? 18000 : 22000) : 0;
      const maxAllowedThisAttempt = hasNextModel ? Math.max(14000, remainingMs - reserveForNext) : remainingMs;
      const effectiveCapMs = hasNextModel ? capMs : Math.max(capMs, isServerless ? 28000 : 34000);
      const timeoutMs = Math.min(effectiveCapMs, maxAllowedThisAttempt, remainingMs);
      triedNames.add(model);

      const attemptController = new AbortController();
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => {
            attemptController.abort();
            reject(new Error(`Timeout ${timeoutMs}ms for ${model}`));
          }, timeoutMs);
        });

        const lowModel = model.toLowerCase();
        const genConfig: Record<string, any> = {
          systemInstruction: params.systemInstruction,
          abortSignal: attemptController.signal,
        };
        if (
          typeof params.temperature === "number" &&
          !/^gemini-(?:4|helium)(?:[.-]|$)/i.test(lowModel)
        ) {
          genConfig.temperature = params.temperature;
        }
        if (params.responseMimeType) {
          genConfig.responseMimeType = params.responseMimeType;
        }
        if (params.responseJsonSchema) {
          genConfig.responseJsonSchema = params.responseJsonSchema;
        }
        // Fast ThinkingLevel.LOW on Gemini 4 / Gemini 3 non-lite; ThinkingLevel.MINIMAL on flash-lite to eliminate thinking stalls
        if (/^gemini-3\.1-flash-lite/i.test(lowModel) || (lowModel.startsWith("gemini-3") && lowModel.includes("lite"))) {
          genConfig.thinkingConfig = {
            thinkingLevel: ThinkingLevel.MINIMAL,
          };
        } else if (/^gemini-(?:3|4)(?:[.-]|$)/i.test(lowModel)) {
          genConfig.thinkingConfig = {
            thinkingLevel: ThinkingLevel.LOW,
          };
        }

        const runGenerate = async (cfg: Record<string, any>) => {
          const callPromise = ai.models.generateContent({
            model,
            contents: params.contents,
            config: cfg,
          });
          return (await Promise.race([callPromise, timeoutPromise])) as any;
        };

        let response: any;
        try {
          response = await runGenerate(genConfig);
        } catch (schemaErr) {
          const errStr = String(schemaErr instanceof Error ? schemaErr.message : schemaErr || "");
          const isSchemaReject =
            Boolean(genConfig.responseJsonSchema) &&
            /400|INVALID_ARGUMENT|responseJsonSchema|response_json_schema|schema/i.test(errStr) &&
            !attemptController.signal.aborted;
          if (!isSchemaReject) throw schemaErr;
          // Graceful fallback: retry same model with responseMimeType only (no strict schema)
          const fallbackCfg = { ...genConfig };
          delete fallbackCfg.responseJsonSchema;
          console.info(`[RadarNBA] ${model} rechazó responseJsonSchema; reintentando con JSON libre`);
          response = await runGenerate(fallbackCfg);
        }

        const text = (response?.text || "").trim();
        if (text && text.length > 80) {
          modelCooldownMap.delete(model);
          return {
            text,
            model,
            sources: extractGroundingSources(response, params.seedSources),
            groundingUsed: false,
          };
        }
        attemptErrors.push(`${model}: empty_or_short_response`);
        transientFailedModels.add(model);
      } catch (err) {
        lastErr = err;
        let reasonTag = "fallo_llamada";
        if (isAuthOrKeyError(err)) {
          sawAuthError = true;
          reasonTag = "clave_o_permiso_invalido";
        } else if (isModelDeprecatedError(err)) {
          deprecatedModelsSet.add(model);
          sawDeprecatedError = true;
          reasonTag = "modelo_no_disponible_404";
        } else if (isQuotaExhaustedError(err)) {
          modelCooldownMap.set(model, Date.now() + 5 * 60 * 1000);
          reasonTag = "cuota_agotada_429";
        } else if (isTransientOverloadError(err)) {
          transientFailedModels.add(model);
          modelCooldownMap.set(model, Date.now() + 8 * 1000);
          reasonTag = "alta_demanda_503";
        } else {
          const rawMsg = err instanceof Error ? err.message : String(err || "");
          const isAbort =
            (err instanceof Error && err.name === "AbortError") ||
            attemptController.signal.aborted ||
            rawMsg.toLowerCase().includes("timeout") ||
            rawMsg.toLowerCase().includes("aborted");
          if (isAbort) {
            timedOutModels.set(model, timeoutMs);
            reasonTag = "timeout";
          } else {
            transientFailedModels.add(model);
            reasonTag = "error_transitorio";
          }
        }
        attemptErrors.push(`${model}: ${reasonTag}`);
        console.info(`[RadarNBA] Transición de modelo ${model} -> ${reasonTag}`);
        if (sawAuthError) break;
      } finally {
        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
        }
      }
    }
    return null;
  };

  const initialQueue = buildOrderedQueue(seedNames, triedNames, false);
  const firstResult = await tryQueue(initialQueue, { isRetryPass: false });
  if (firstResult) {
    return firstResult;
  }

  if (!sawAuthError) {
    let liveDiscovered: string[] = [];
    let discoveryTried = false;

    // If a seed model returned 404/NOT_FOUND, discover active replacement models right away
    if (sawDeprecatedError && deadlineAt - Date.now() >= 8000) {
      discoveryTried = true;
      liveDiscovered = await discoverLiveGeminiTextModels(ai, true);
      const unseenDiscoveredQueue = buildOrderedQueue(liveDiscovered, triedNames, true).slice(0, 2);
      if (unseenDiscoveredQueue.length > 0 && deadlineAt - Date.now() >= 6000) {
        const discoveredResult = await tryQueue(unseenDiscoveredQueue, { isRetryPass: true });
        if (discoveredResult) {
          return discoveredResult;
        }
      }
    }

    // Exponential backoff with jitter for transient 503/error_transitorio spikes (2.2s -> 5s -> 8.5s).
    // Timed-out models are ONLY retried if the remaining budget exceeds their previous timeout (+4s),
    // preventing pointless consecutive short-timeout loops.
    const maxBackoffRounds = isServerless ? 2 : 3;
    const baseDelaysMs = [2200, 5000, 8500];
    for (let round = 1; round <= maxBackoffRounds; round++) {
      if (sawAuthError) break;
      const remainingBeforeWait = deadlineAt - Date.now();
      if (remainingBeforeWait < 8000) break;

      const retryCandidates = [
        ...new Set([
          ...seedNames.filter((m) => {
            if (deprecatedModelsSet.has(m)) return false;
            if (transientFailedModels.has(m)) return true;
            const prevTimeout = timedOutModels.get(m);
            return typeof prevTimeout === "number" && round === 1 && remainingBeforeWait >= Math.max(26000, prevTimeout + 4000);
          }),
          ...liveDiscovered.filter((m) => !deprecatedModelsSet.has(m) && !timedOutModels.has(m)),
        ]),
      ].filter((m) => {
        const cooldownUntil = modelCooldownMap.get(m) || 0;
        return cooldownUntil <= Date.now() + 20 * 1000;
      });

      if (retryCandidates.length > 0) {
        const baseDelay = baseDelaysMs[round - 1] ?? 5000;
        const jitter = Math.floor(Math.random() * 600);
        const waitMs = Math.min(baseDelay + jitter, remainingBeforeWait - 6000);
        if (waitMs > 200) {
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }

        for (const m of retryCandidates) {
          if ((modelCooldownMap.get(m) || 0) <= Date.now() + 20 * 1000) {
            modelCooldownMap.delete(m);
          }
        }

        const retryQueue = buildOrderedQueue(retryCandidates, new Set(), true);
        const retryResult = await tryQueue(retryQueue, { isRetryPass: true });
        if (retryResult) {
          return retryResult;
        }
      }

      // After Round 1 backoff still fails (e.g., all seed models returned 429 or persistent 503), try up to 2 discovered models once
      if (round === 1 && !discoveryTried && deadlineAt - Date.now() >= 10000) {
        discoveryTried = true;
        liveDiscovered = await discoverLiveGeminiTextModels(ai, false);
        const unseenDiscoveredQueue = buildOrderedQueue(liveDiscovered, triedNames, true).slice(0, 2);
        if (unseenDiscoveredQueue.length > 0 && deadlineAt - Date.now() >= 6000) {
          const discoveredResult = await tryQueue(unseenDiscoveredQueue, { isRetryPass: true });
          if (discoveredResult) {
            return discoveredResult;
          }
        }
      }

      if (retryCandidates.length === 0 && !discoveryTried) break;
    }
  }

  if (attemptErrors.length > 0) {
    throw new Error(`Cascada IA sin disponibilidad (${attemptErrors.join(" | ")})`);
  }
  throw lastErr || new Error("Ningun modelo de la cascada Gemini pudo responder");
}

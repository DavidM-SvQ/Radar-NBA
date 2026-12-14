export interface UpstashRedisConfig {
  url: string;
  token: string;
  source: string;
}

function stripEnvQuotes(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let clean = raw.trim();
  if ((clean.startsWith('"') && clean.endsWith('"')) || (clean.startsWith("'") && clean.endsWith("'"))) {
    clean = clean.slice(1, -1).trim();
  }
  return clean;
}

function getRedisRestConfig(): UpstashRedisConfig | null {
  const explicitPairs: Array<[string, string | undefined, string | undefined]> = [
    ["UPSTASH_REDIS_REST_URL", process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN],
    ["KV_REST_API_URL", process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
    ["REDIS_REST_URL", process.env.REDIS_REST_URL, process.env.REDIS_REST_TOKEN],
    ["FANTASY_REDIS_REST_URL", process.env.FANTASY_REDIS_REST_URL, process.env.FANTASY_REDIS_REST_TOKEN]
  ];
  for (const [sourceKey, rawUrl, rawToken] of explicitPairs) {
    const cleanUrl = stripEnvQuotes(rawUrl);
    const cleanToken = stripEnvQuotes(rawToken);
    if (cleanUrl.startsWith("https://") && cleanToken) {
      return {
        url: cleanUrl.replace(/\/+$/, ""),
        token: cleanToken,
        source: sourceKey
      };
    }
  }
  for (const [key, val] of Object.entries(process.env)) {
    const cleanUrl = stripEnvQuotes(val);
    if (!cleanUrl.startsWith("https://")) continue;
    if (key.endsWith("_REDIS_REST_URL")) {
      const prefix = key.slice(0, -"_REDIS_REST_URL".length);
      const tok = stripEnvQuotes(process.env[`${prefix}_REDIS_REST_TOKEN`]);
      if (tok) {
        return { url: cleanUrl.replace(/\/+$/, ""), token: tok, source: key };
      }
    }
    if (key.endsWith("_KV_REST_API_URL")) {
      const prefix = key.slice(0, -"_KV_REST_API_URL".length);
      const tok = stripEnvQuotes(process.env[`${prefix}_KV_REST_API_TOKEN`]);
      if (tok) {
        return { url: cleanUrl.replace(/\/+$/, ""), token: tok, source: key };
      }
    }
  }
  return null;
}
function isUpstashRedisConfigured() {
  return getRedisRestConfig() !== null;
}
async function executeUpstashCommand(
  redisCfg: UpstashRedisConfig,
  commandArgs: Array<string | number>,
  timeoutMs = 5e3
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(redisCfg.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisCfg.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(commandArgs),
      cache: "no-store",
      signal: controller.signal
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Upstash HTTP ${res.status}: ${errText.slice(0, 160)}`);
    }
    const payload = await res.json();
    if (payload && payload.error) {
      throw new Error(`Upstash Redis error: ${String(payload.error)}`);
    }
    return payload ? payload.result : null;
  } finally {
    clearTimeout(timer);
  }
}
async function executeUpstashPipeline(
  redisCfg: UpstashRedisConfig,
  commandsList: Array<Array<string | number>>,
  timeoutMs = 5e3
): Promise<any[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${redisCfg.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisCfg.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(commandsList),
      cache: "no-store",
      signal: controller.signal
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Upstash Pipeline HTTP ${res.status}: ${errText.slice(0, 160)}`);
    }
    const payload = await res.json();
    if (!Array.isArray(payload)) {
      throw new Error("Upstash Pipeline malformed response");
    }
    return payload.map((item) => {
      if (item && item.error) {
        throw new Error(`Upstash Redis pipeline item error: ${String(item.error)}`);
      }
      return item ? item.result : null;
    });
  } finally {
    clearTimeout(timer);
  }
}
export {
  executeUpstashCommand,
  executeUpstashPipeline,
  getRedisRestConfig,
  isUpstashRedisConfigured
};

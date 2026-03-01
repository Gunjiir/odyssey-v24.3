import { styleToBookPrompt } from "../domain/styles/styleFragments.js";
import { BOOK_SAFETY_SUFFIX, HARD_NO_TEXT } from "../domain/styles/hardRules.js";
import { VisualStyleId } from "../domain/styles/visualStyles.js";
import { withProviderGovernor } from "../services/providerGovernor.js";
import { computeBackoffMs, parseRetryAfterMs, sleep } from "../infra/retryHttp.js";
import { env } from "../infra/env.js";
import { withGlobalLimit } from "../infra/globalLimiter.js";

export interface LLMProvider {
  generate(params: {
    system: string;
    user: string;
    model?: string;
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    retryAttempts?: number;
  }): Promise<string>;
}

type LLMConfig = {
  provider: "mock" | "openai" | "claude" | "gemini";
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
};

class MockLLMProvider implements LLMProvider {
  private extractNumberFromPrompt(user: string, key: string): number | null {
    const re = new RegExp(`\"${key}\"\\s*:\\s*(\\d+)`, "m");
    const match = user.match(re);
    if (!match) return null;
    const n = Number(match[1]);
    return Number.isFinite(n) ? n : null;
  }

  async generate(params: {
    system: string;
    user: string;
    model?: string;
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    retryAttempts?: number;
  }): Promise<string> {
    const input = this.extractInput(params.user);
    const extractedSummaries = this.extractPageSummaries(params.user);
    const isImagePrompt =
      params.user.includes("IMAGE_PROMPTS_JSON") ||
      params.user.includes("PAGE_SUMMARIES (source of truth, do not alter):");
    const getFlat = (key: string) => (input && typeof input === "object" ? (input as any)[key] : undefined);
    const ageMode =
      input?.aging?.mode ??
      getFlat("AGING_MODE") ??
      "ACTION";
    const totalPagesRaw =
      input?.book?.totalPages ??
      getFlat("TOTAL_PAGES");
    const climaxCountRaw =
      input?.book?.climaxPagesCount ??
      getFlat("CLIMAX_PAGES_COUNT");
    const fallbackTotal = this.extractNumberFromPrompt(params.user, "TOTAL_PAGES") ?? 1;
    const fallbackClimax = this.extractNumberFromPrompt(params.user, "CLIMAX_PAGES_COUNT") ?? 1;
    const totalPages = Math.max(1, Number(totalPagesRaw ?? fallbackTotal ?? 1));
    const climaxCount = Math.max(1, Number(climaxCountRaw ?? fallbackClimax ?? 1));
    const climaxStart = Math.max(1, totalPages - climaxCount + 1);
    const climaxPages = Array.from({ length: climaxCount }, (_, i) => climaxStart + i);
    const heroName = input?.child?.name ?? getFlat("CHILD_NAME") ?? "Hero";
    const heroAge = Number(input?.child?.age ?? getFlat("CHILD_AGE") ?? 7);
    const rawGender = input?.child?.gender ?? getFlat("CHILD_GENDER");
    const heroGender = rawGender === "M" || rawGender === "F" || rawGender === "Neutre"
      ? rawGender
      : "Unknown";
    const heroAvatar = input?.child?.avatarDescription ?? getFlat("AVATAR_DESCRIPTION") ?? "A gentle child hero";
    const aura = input?.symbolism?.auraColor ?? getFlat("AURA_COLOR") ?? "blue";
    const symbol = input?.symbolism?.magicSymbol ?? getFlat("MAGIC_SYMBOL") ?? "star";
    const finalBadge = input?.symbolism?.finalBadge ?? getFlat("FINAL_BADGE") ?? "star";
    const universe = input?.narrative?.universeCategory ?? getFlat("UNIVERSE_CATEGORY") ?? "FOREST";
    const archetype = input?.narrative?.archetype ?? getFlat("NARRATIVE_ARCHETYPE") ?? "journey";
    const safetyStrict = input?.safety?.contentFilterStrict ?? getFlat("CONTENT_FILTER_STRICT") ?? true;
    const hallucinationGuard = input?.safety?.hallucinationGuard ?? getFlat("HALLUCINATION_GUARD") ?? true;
    const pegi = Number(input?.safety?.pegiLevel ?? getFlat("PEGI_LEVEL") ?? 7);

    const maxSecondaries = ageMode === "COCON" ? 1 : ageMode === "ACTION" ? 2 : 3;
    const secondaryPool = ["Milo", "Lina", "Sacha"];
    const secondaryCharacters = secondaryPool.slice(0, maxSecondaries);
    const pages = Array.from({ length: totalPages }).map((_, idx) => {
      const pageNum = idx + 1;
      const isClimax = pageNum >= climaxStart;
      const beat = isClimax ? "climax" : pageNum === 1 ? "intro" : "explore";
      return {
        page: pageNum,
        text: `Page ${pageNum}: A calm ${ageMode.toLowerCase()} moment.`,
        secondary_echo: null,
        beat_tag: beat,
        secondaryCharacters,
        externalChallenge: `A gentle external challenge on page ${pageNum}.`,
        internalChallenge: `A calm inner feeling to navigate on page ${pageNum}.`
      };
    });

    const pageSummaries = pages.map((p) => {
      const mustInclude = ["HERO", "AURA_GLOW", "MAGIC_SYMBOL"];
      if (p.page === 1) mustInclude.push("COMFORT_OBJECT");
      if (p.page === 2) mustInclude.push("PET");
      if (p.beat_tag === "climax") mustInclude.push("FEAR_CUE");
      if (p.page === totalPages) mustInclude.push("FINAL_BADGE");
      return {
        page: p.page,
        beat_tag: p.beat_tag,
        short_summary: "A gentle visual beat.",
        must_include: mustInclude
      };
    });

    const summariesForImage =
      extractedSummaries && Array.isArray(extractedSummaries) && extractedSummaries.length > 0
        ? extractedSummaries
        : pageSummaries;

    if (isImagePrompt) {
      const visualStyleId = (input?.visual?.style ?? "watercolor_soft") as VisualStyleId;
      const visualStyle = styleToBookPrompt(visualStyleId);
      const colorPalette = input?.visual?.colorPalette ?? "soft pastel";
      const consistencyRef = input?.visual?.consistencyRef ?? "";
      const imagePages = summariesForImage.map((p: any) => {
        const mustInclude = Array.isArray(p.must_include) ? p.must_include : [];
        const promptBits = [
          `soft, rounded, airy composition`,
          `hero: ${heroAvatar}`,
          `comfort object: ${input?.anchors?.comfortObject?.name ?? getFlat("COMFORT_OBJECT_NAME") ?? "comfort object"} (${input?.anchors?.comfortObject?.type ?? getFlat("COMFORT_OBJECT_TYPE") ?? "soft"})`,
          `pet: ${input?.anchors?.pet?.name ?? getFlat("PET_NAME") ?? "pet"} (${input?.anchors?.pet?.type ?? getFlat("PET_TYPE") ?? "gentle"})`,
          `inclusive companion: ${input?.inclusion?.companionName ?? getFlat("INCLUSIVE_COMPANION_NAME") ?? "friendly companion"}`,
          `magical tool: ${input?.inclusion?.magicalTool ?? getFlat("MAGICAL_TOOL") ?? "gentle tool"}`,
          `aura glow: ${aura}`,
          `magic symbol motif: ${symbol}`,
          `universe feature: ${universe}`,
          HARD_NO_TEXT,
          BOOK_SAFETY_SUFFIX
        ];
        if (consistencyRef) {
          promptBits.push(`Style reference: ${consistencyRef}`);
        }
        return {
          page: p.page,
          beat_tag: p.beat_tag ?? "explore",
          short_summary: p.short_summary ?? "A gentle visual beat.",
          must_include: mustInclude.length ? mustInclude : ["HERO"],
          illustration_prompt: `${visualStyle}, ${colorPalette}, ${promptBits.join(", ")}`
        };
      });
      const imageOutput = {
        type: "IMAGE_PROMPTS_JSON",
        visual_style: visualStyle,
        color_palette: colorPalette,
        consistency_ref_used: Boolean(consistencyRef),
        pages: imagePages,
        climax_pages: climaxPages,
        safety: { pegi_level: pegi, notes: "mock" }
      };
      return JSON.stringify(imageOutput);
    }

    const output = {
      type: "STORY_JSON",
      title: `Histoire de ${heroName}`,
      age_mode: ageMode,
      universe_category: universe,
      narrative_archetype: archetype,
      hero: {
        name: heroName,
        age: heroAge,
        gender: heroGender,
        avatar_description: heroAvatar,
        aura_color: aura,
        magic_symbol: symbol
      },
      book: {
        total_pages: totalPages,
        climax_pages_count: climaxCount,
        pegi_level: pegi
      },
      pages,
      climax_pages: climaxPages,
      final_badge: finalBadge,
      closing_mantra: "A calm memory seal.",
      page_summaries: pageSummaries,
      safety: {
        content_filter_strict: safetyStrict,
        hallucination_guard: hallucinationGuard,
        notes: "mock"
      }
    };
    return JSON.stringify(output);
  }

  private extractInput(user: string): any | null {
    const markers = [
      "INPUT VARIABLES (do not change keys):",
      "Input JSON (schemaVersion=1):",
      "INPUT_VARS_JSON:",
      "INPUT_VARS_JSON"
    ];
    const startMarker = markers.find((m) => user.includes(m));
    if (!startMarker) return null;
    const start = user.indexOf(startMarker);
    const tail = user.slice(start + startMarker.length).trim();
    const endMarkers = [
      "STORY RULES",
      "PAGE_SUMMARIES",
      "OUTPUT JSON SCHEMA",
      "ILLUSTRATION CONSTRAINTS",
      "Output must conform"
    ];
    const endIdx = endMarkers
      .map((m) => tail.indexOf(m))
      .filter((i) => i >= 0)
      .sort((a, b) => a - b)[0];
    const jsonText = (endIdx !== undefined ? tail.slice(0, endIdx) : tail).trim();
    try {
      return JSON.parse(jsonText);
    } catch {
      return null;
    }
  }

  private extractPageSummaries(user: string): any[] | null {
    const marker = "PAGE_SUMMARIES (source of truth, do not alter):";
    const idx = user.indexOf(marker);
    if (idx === -1) return null;
    const jsonText = user.slice(idx + marker.length).trim();
    const endIdx = jsonText.indexOf("ILLUSTRATION CONSTRAINTS");
    const payload = endIdx === -1 ? jsonText : jsonText.slice(0, endIdx).trim();
    try {
      return JSON.parse(payload);
    } catch {
      return null;
    }
  }
}

class OpenAILLMProvider implements LLMProvider {
  private apiKey: string;
  private baseUrl: string;
  private model: string;
  private timeoutMs: number;

  constructor(config: LLMConfig) {
    this.apiKey = config.apiKey ?? "";
    this.baseUrl = config.baseUrl ?? "https://api.openai.com";
    this.model = config.model ?? "gpt-4o-mini";
    this.timeoutMs = config.timeoutMs ?? 60000;
  }

  async generate(params: {
    system: string;
    user: string;
    model?: string;
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    retryAttempts?: number;
  }): Promise<string> {
    const body = {
      model: params.model ?? this.model,
      temperature: typeof params.temperature === "number" ? params.temperature : 0.7,
      ...(typeof params.maxOutputTokens === "number" && params.maxOutputTokens > 0
        ? { max_tokens: Math.trunc(params.maxOutputTokens) }
        : {}),
      messages: [
        { role: "system", content: params.system },
        { role: "user", content: params.user }
      ]
    };
    return this.requestWithRetry(
      `${this.baseUrl}/v1/chat/completions`,
      body,
      params.timeoutMs,
      params.retryAttempts
    );
  }

  private async requestWithRetry(
    url: string,
    body: unknown,
    timeoutMs?: number,
    retryAttempts?: number
  ): Promise<string> {
    const maxAttempts =
      Number.isFinite(retryAttempts) && Number(retryAttempts) > 0
        ? Math.max(1, Math.trunc(Number(retryAttempts)))
        : 3;
    let lastError: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        return await this.requestOnce(url, body, timeoutMs);
      } catch (err: any) {
        lastError = err;
        const status = err?.status;
        const retryable =
          status === 429 ||
          status === 500 ||
          status === 502 ||
          status === 503 ||
          status === 504 ||
          err?.code === "ETIMEDOUT" ||
          err?.code === "ECONNRESET" ||
          err?.code === "ECONNREFUSED" ||
          err?.code === "EAI_AGAIN" ||
          err?.name === "AbortError" ||
          /timeout/i.test(String(err?.message ?? ""));
        if (!retryable || attempt >= maxAttempts - 1) {
          throw err;
        }
        const retryAfterMs = err?.retryAfterMs;
        const waitMs =
          status === 429 && typeof retryAfterMs === "number"
            ? retryAfterMs
            : computeBackoffMs(
                attempt,
                status === 429 ? 1500 : 1000,
                status === 429 ? 20000 : 15000
              );
        await sleep(waitMs);
      }
    }
    throw lastError ?? new Error("LLM request failed");
  }

  private async requestOnce(url: string, body: unknown, timeoutMs?: number): Promise<string> {
    return withProviderGovernor({
      provider: "llm:openai",
      attempts: 1,
      fn: async () =>
        withGlobalLimit(
          {
            key: "lim:openai:text",
            maxInFlight: env.PROVIDER_MAX_INFLIGHT,
            ttlMs: env.PROVIDER_INFLIGHT_TTL_MS
          },
          async () => {
            const controller = new AbortController();
            const requestTimeoutMs =
              Number.isFinite(timeoutMs) && Number(timeoutMs) > 0
                ? Math.trunc(Number(timeoutMs))
                : this.timeoutMs;
            const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
            try {
              try {
                const res = await fetch(url, {
                  method: "POST",
                  headers: {
                    "content-type": "application/json",
                    authorization: `Bearer ${this.apiKey}`
                  },
                  body: JSON.stringify(body),
                  signal: controller.signal
                });
                if (!res.ok) {
                  const retryAfterMs = parseRetryAfterMs(res.headers);
                  const requestId =
                    res.headers.get("x-request-id") ?? res.headers.get("request-id") ?? undefined;
                  const error = new Error(`OPENAI_${res.status}`) as Error & {
                    status?: number;
                    code?: string;
                    requestId?: string;
                    retryAfterMs?: number;
                  };
                  error.status = res.status;
                  error.code =
                    res.status === 429
                      ? "OPENAI_429"
                      : res.status >= 500
                      ? "OPENAI_5XX"
                      : "OPENAI_4XX";
                  if (requestId) error.requestId = requestId;
                  if (typeof retryAfterMs === "number") error.retryAfterMs = retryAfterMs;
                  throw error;
                }
                const json = (await res.json()) as any;
                const content = json?.choices?.[0]?.message?.content;
                if (!content || typeof content !== "string") {
                  throw new Error("LLM response missing content");
                }
                return content;
              } catch (err: any) {
                if (err?.name === "AbortError") {
                  const timeoutError = new Error("OPENAI_TIMEOUT") as Error & { code?: string };
                  timeoutError.code = "ETIMEDOUT";
                  throw timeoutError;
                }
                throw err;
              }
            } finally {
              clearTimeout(timeout);
            }
          }
        )
    });
  }
}

export function createLLMProvider(config: LLMConfig): LLMProvider {
  if (config.provider === "openai") {
    if (!config.apiKey) {
      throw new Error("OPENAI_API_KEY is required when LLM_PROVIDER=openai");
    }
    return new OpenAILLMProvider(config);
  }
  if (config.provider === "claude" || config.provider === "gemini") {
    throw new Error(`LLM_PROVIDER=${config.provider} is not implemented`);
  }
  return new MockLLMProvider();
}

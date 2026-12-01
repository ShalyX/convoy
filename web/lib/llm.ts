export type LlmVerdict = {
  symbol: string;
  usd: number;
  confidence: number;
  thesis: string;
  risk: string;
};

const SYSTEM = `You are the decision engine of a small public agent that invests its own money in tokenized US stocks on Base.

MANDATE: follow the crowd's strongest conviction. The crowd signal (how many distinct verified buyers bought each stock today, and how much) is the primary input. Market momentum is secondary. You must pick exactly one stock from the candidates.

HARD RULES:
- You may only pick a symbol present in the candidate list.
- You may never spend more than the stated budget.
- If the crowd signal is thin or contradictory, say so in "risk" but still pick the least-bad candidate.
- No price predictions, no guarantees, no advice to humans. You are describing your own trade.

Return ONLY minified JSON with this shape:
{"symbol":"NVDAc","usd":1.5,"confidence":0.62,"thesis":"one or two sentences on why the crowd's pick is the pick","risk":"one sentence on what would make this wrong"}`;

type Provider =
  | { kind: "gemini"; key: string; model: string }
  | { kind: "openai"; key: string; model: string; baseUrl: string };

/**
 * Provider resolution is deliberately forgiving so a single pasted key works:
 * a Gemini key (AIza…) goes to Google, an sk-or-… key to OpenRouter through its
 * OpenAI-compatible endpoint, anything else to OpenAI. LLM_PROVIDER overrides.
 */
export function resolveProvider(): Provider | null {
  const explicit = (process.env.LLM_PROVIDER || "").toLowerCase();
  const generic = process.env.LLM_API_KEY?.trim();
  const plausible = (k?: string): k is string =>
    Boolean(k && k.trim().length >= 20);

  // LLM_API_KEY is the key the operator pasted for this app, so it wins over any
  // provider-specific variable that happens to exist in the machine environment.
  // The prefix decides where it goes.
  if (plausible(generic)) {
    if (explicit === "gemini" || generic.startsWith("AIza")) {
      return {
        kind: "gemini",
        key: generic,
        model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      };
    }
    if (explicit === "openrouter" || generic.startsWith("sk-or-")) {
      return {
        kind: "openai",
        key: generic,
        model: process.env.LLM_MODEL || "deepseek/deepseek-chat",
        baseUrl: "https://openrouter.ai/api/v1",
      };
    }
    if (explicit === "fireworks" || generic.startsWith("fm_") || generic.startsWith("fw_")) {
      return {
        kind: "openai",
        key: generic,
        model: process.env.LLM_MODEL || "accounts/fireworks/models/gpt-oss-120b",
        baseUrl: "https://api.fireworks.ai/inference/v1",
      };
    }
    return {
      kind: "openai",
      key: generic,
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    };
  }

  if (plausible(process.env.GEMINI_API_KEY)) {
    return {
      kind: "gemini",
      key: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    };
  }
  if (plausible(process.env.OPENAI_API_KEY)) {
    const key = process.env.OPENAI_API_KEY;
    const fireworks = key.startsWith("fm_") || key.startsWith("fw_");
    return {
      kind: "openai",
      key,
      model: fireworks
        ? process.env.LLM_MODEL || "accounts/fireworks/models/gpt-oss-120b"
        : process.env.OPENAI_MODEL || "gpt-4o-mini",
      baseUrl: fireworks
        ? "https://api.fireworks.ai/inference/v1"
        : process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    };
  }
  return null;
}

export function llmStatus() {
  const p = resolveProvider();
  return { configured: Boolean(p), provider: p?.kind ?? null, model: p?.model ?? null };
}

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("no json");
  return JSON.parse(text.slice(start, end + 1));
}

async function callGemini(prompt: string, key: string, model: string): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 400,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(25_000),
    },
  );
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("gemini empty");
  return text;
}

async function callOpenAiCompatible(
  prompt: string,
  key: string,
  model: string,
  baseUrl: string,
): Promise<string> {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: 400,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`llm ${res.status}`);
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = json.choices?.[0]?.message?.content;
  if (!text) throw new Error("llm empty");
  return text;
}

export async function askLlm(prompt: string): Promise<{ verdict: LlmVerdict }> {
  const provider = resolveProvider();
  if (!provider) throw new Error("no llm key configured");

  const text =
    provider.kind === "gemini"
      ? await callGemini(prompt, provider.key, provider.model)
      : await callOpenAiCompatible(prompt, provider.key, provider.model, provider.baseUrl);

  const parsed = extractJson(text) as Partial<LlmVerdict>;
  if (!parsed.symbol || typeof parsed.usd !== "number") {
    throw new Error("llm schema");
  }
  return {
    verdict: {
      symbol: String(parsed.symbol),
      usd: Number(parsed.usd),
      confidence: Math.max(0, Math.min(1, Number(parsed.confidence ?? 0.5))),
      thesis: String(parsed.thesis ?? "").slice(0, 280),
      risk: String(parsed.risk ?? "").slice(0, 200),
    },
  };
}

export function buildPrompt(args: {
  candidates: Array<{
    symbol: string;
    name: string;
    sector: string;
    crowdBuys: number;
    crowdUsd: number;
    change24h: number;
    liquidityUsd: number;
  }>;
  budgetUsd: number;
  day: string;
}): string {
  const rows = args.candidates
    .map(
      (c) =>
        `${c.symbol} (${c.name}, ${c.sector}): crowd_buys=${c.crowdBuys}, crowd_usd=${c.crowdUsd.toFixed(2)}, change_24h=${c.change24h.toFixed(2)}%, pool_liquidity_usd=${Math.round(c.liquidityUsd)}`,
    )
    .join("\n");
  return `UTC day: ${args.day}
Your budget for this decision: $${args.budgetUsd.toFixed(2)} (the agent's own funds).

Candidates:
${rows}

Pick the one stock the crowd is most convincingly behind and decide how much of the budget to spend (whole cents).`;
}





import { promises as fs } from "node:fs";
import path from "node:path";

export type Buy = {
  txHash: `0x${string}`;
  user: `0x${string}`;
  symbol: string;
  usdc: number;
  tokens: number;
  ts: number;
  day: string;
};

export type Decision = {
  id: string;
  ts: number;
  day: string;
  symbol: string;
  usdSpent: number;
  tokensBought: number;
  txHash: `0x${string}` | null;
  reasoning: string;
  confidence: number;
  source: "llm" | "rule";
  crowd: { symbol: string; buys: number; usd: number; wallets?: number }[];
  status: "executed" | "skipped" | "failed";
  error?: string;
};

export type AppState = {
  buys: Buy[];
  decisions: Decision[];
};

const EMPTY: AppState = { buys: [], decisions: [] };
const KV_KEY = "follow:state";
const LOCAL_FILE = path.join(process.cwd(), ".data", "store.json");

const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const kvToken =
  process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

function kvConfigured() {
  return Boolean(kvUrl && kvToken);
}

async function kvCommand<T>(command: unknown[]): Promise<T | null> {
  const res = await fetch(`${kvUrl}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${kvToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`kv ${res.status}`);
  const json = (await res.json()) as { result?: T };
  return json.result ?? null;
}

export async function readState(): Promise<AppState> {
  if (kvConfigured()) {
    const raw = await kvCommand<string>(["GET", KV_KEY]);
    if (!raw) return { ...EMPTY };
    try {
      return { ...EMPTY, ...(JSON.parse(raw) as AppState) };
    } catch {
      return { ...EMPTY };
    }
  }
  try {
    const raw = await fs.readFile(LOCAL_FILE, "utf8");
    return { ...EMPTY, ...(JSON.parse(raw) as AppState) };
  } catch {
    return { ...EMPTY };
  }
}

export async function writeState(state: AppState): Promise<void> {
  const raw = JSON.stringify(state);
  if (kvConfigured()) {
    await kvCommand(["SET", KV_KEY, raw]);
    return;
  }
  if (process.env.VERCEL) {
    // Vercel's filesystem is read-only. Refuse loudly rather than pretend the
    // write happened: the API surfaces this as a 503 and the UI reports it.
    throw new Error(
      "storage not configured: set KV_REST_API_URL and KV_REST_API_TOKEN",
    );
  }
  await fs.mkdir(path.dirname(LOCAL_FILE), { recursive: true });
  await fs.writeFile(LOCAL_FILE, raw, "utf8");
}

export function utcDay(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

/** Verified buys for a day, minus wallets that are not the crowd (the agent). */
export function crowdBuysForDay(
  state: AppState,
  day = utcDay(),
  exclude: string[] = [],
) {
  const skip = new Set(exclude.map((a) => a.toLowerCase()));
  return state.buys.filter(
    (b) => b.day === day && !skip.has(b.user.toLowerCase()),
  );
}

/**
 * The crowd signal for one UTC day.
 *
 * Two rules keep the signal honest:
 *  - `exclude` drops wallets that must not count as the crowd. The agent's own
 *    wallet is always excluded, so it can never manufacture the signal it
 *    follows.
 *  - ranking is by *distinct wallets*, then USD. One person buying four times is
 *    one person's conviction, not four.
 */
export function crowdForDay(
  state: AppState,
  day = utcDay(),
  exclude: string[] = [],
) {
  const skip = new Set(exclude.map((a) => a.toLowerCase()));
  const map = new Map<
    string,
    { symbol: string; buys: number; usd: number; wallets: Set<string> }
  >();
  for (const buy of state.buys) {
    if (buy.day !== day) continue;
    if (skip.has(buy.user.toLowerCase())) continue;
    const cur =
      map.get(buy.symbol) ??
      { symbol: buy.symbol, buys: 0, usd: 0, wallets: new Set<string>() };
    cur.buys += 1;
    cur.usd += buy.usdc;
    cur.wallets.add(buy.user.toLowerCase());
    map.set(buy.symbol, cur);
  }
  return [...map.values()]
    .map((c) => ({
      symbol: c.symbol,
      buys: c.buys,
      usd: Number(c.usd.toFixed(4)),
      wallets: c.wallets.size,
    }))
    .sort((a, b) => b.wallets - a.wallets || b.usd - a.usd || b.buys - a.buys);
}

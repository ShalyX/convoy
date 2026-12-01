import { STOCKS } from "./tokens";

export type MarketPrice = {
  symbol: string;
  priceUsd: number;
  change24h: number;
  liquidityUsd: number;
  volume24h: number;
  fetchedAt: number;
};

type Cache = { at: number; data: Map<string, MarketPrice> };
const cache: Cache = { at: 0, data: new Map() };
const TTL_MS = 30_000;

/**
 * DexScreener is used for display prices and liquidity, not for settlement.
 * Settlement always happens against the onchain pool. If this source fails,
 * the UI must say "price unavailable" rather than show a stale number.
 */
export async function getMarket(): Promise<Map<string, MarketPrice>> {
  const now = Date.now();
  if (now - cache.at < TTL_MS && cache.data.size > 0) return cache.data;

  const pools = STOCKS.map((s) => s.pool).join(",");
  const res = await fetch(
    `https://api.dexscreener.com/latest/dex/pairs/base/${pools}`,
    { cache: "no-store", signal: AbortSignal.timeout(10_000) },
  );
  if (!res.ok) throw new Error(`market source ${res.status}`);

  const json = (await res.json()) as {
    pairs?: Array<{
      pairAddress: string;
      priceUsd?: string;
      priceChange?: { h24?: number };
      liquidity?: { usd?: number };
      volume?: { h24?: number };
    }>;
  };

  const byPool = new Map<string, MarketPrice>();
  for (const pair of json.pairs ?? []) {
    const stock = STOCKS.find(
      (s) => s.pool.toLowerCase() === pair.pairAddress.toLowerCase(),
    );
    if (!stock) continue;
    const price = Number(pair.priceUsd);
    if (!Number.isFinite(price) || price <= 0) continue;
    byPool.set(stock.symbol, {
      symbol: stock.symbol,
      priceUsd: price,
      change24h: Number(pair.priceChange?.h24 ?? 0),
      liquidityUsd: Number(pair.liquidity?.usd ?? 0),
      volume24h: Number(pair.volume?.h24 ?? 0),
      fetchedAt: now,
    });
  }

  if (byPool.size > 0) {
    cache.at = now;
    cache.data = byPool;
  }
  return byPool;
}

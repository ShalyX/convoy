import { NextResponse } from "next/server";
import { getMarket } from "@/lib/prices";
import { crowdForDay, readState, utcDay } from "@/lib/store";
import { STOCKS } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export async function GET() {
  const [state, market] = await Promise.all([
    readState(),
    getMarket().catch(() => new Map()),
  ]);
  const day = utcDay();
  const crowd = crowdForDay(state, day);

  const stocks = STOCKS.map((s) => {
    const m = market.get(s.symbol);
    const c = crowd.find((x) => x.symbol === s.symbol);
    return {
      symbol: s.symbol,
      name: s.name,
      sector: s.sector,
      thesis: s.thesis,
      address: s.address,
      decimals: s.decimals,
      priceUsd: m?.priceUsd ?? null,
      change24h: m?.change24h ?? null,
      liquidityUsd: m?.liquidityUsd ?? null,
      crowdBuys: c?.buys ?? 0,
      crowdUsd: Number((c?.usd ?? 0).toFixed(2)),
    };
  });

  return NextResponse.json({
    day,
    stocks,
    pricesAvailable: market.size > 0,
  });
}

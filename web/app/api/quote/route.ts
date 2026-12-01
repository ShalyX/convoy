import { NextResponse } from "next/server";
import { STOCK_BY_SYMBOL } from "@/lib/tokens";
import { quoteUsdcToStock } from "@/lib/swap";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const symbol = url.searchParams.get("symbol") || "";
  const usdc = Number(url.searchParams.get("usdc") || "0");

  const stock = STOCK_BY_SYMBOL.get(symbol);
  if (!stock) {
    return NextResponse.json({ error: "unknown symbol" }, { status: 400 });
  }
  if (!Number.isFinite(usdc) || usdc < 0.5 || usdc > 500) {
    return NextResponse.json({ error: "amount out of range" }, { status: 400 });
  }

  try {
    const quote = await quoteUsdcToStock(stock, usdc);
    return NextResponse.json({
      symbol: stock.symbol,
      usdc,
      spotOut: quote.spotOutFormatted,
      amountIn: quote.amountIn.toString(),
      quoteSource: "onchain pool spot price",
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message.slice(0, 160) },
      { status: 502 },
    );
  }
}

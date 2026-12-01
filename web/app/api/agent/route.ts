import { NextResponse } from "next/server";
import { agentAddress } from "@/lib/agent";
import { llmStatus } from "@/lib/llm";
import { readState } from "@/lib/store";
import { STOCKS } from "@/lib/tokens";
import { agentUsdcBalance } from "@/lib/verify";
import { publicClient } from "@/lib/chain";
import { ERC20_ABI } from "@/lib/chain";

export const dynamic = "force-dynamic";

export async function GET() {
  const state = await readState();
  const address = agentAddress();
  const usdcBalance = address
    ? await agentUsdcBalance(address).catch(() => null)
    : null;

  const holdings = address
    ? await Promise.all(
        STOCKS.map(async (s) => {
          try {
            const raw = await publicClient.readContract({
              address: s.address,
              abi: ERC20_ABI,
              functionName: "balanceOf",
              args: [address],
            });
            return { symbol: s.symbol, amount: Number(raw) / 10 ** s.decimals };
          } catch {
            return { symbol: s.symbol, amount: 0 };
          }
        }),
      ).then((rows) => rows.filter((r) => r.amount > 0))
    : [];

  return NextResponse.json({
    address,
    usdcBalance,
    holdings,
    llm: llmStatus(),
    decisions: [...state.decisions].reverse().slice(0, 25),
    universe: STOCKS.map((s) => ({ symbol: s.symbol, name: s.name })),
  });
}

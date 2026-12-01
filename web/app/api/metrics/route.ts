import { NextResponse } from "next/server";
import { readState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const state = await readState();
  const wallets = new Set(state.buys.map((b) => b.user.toLowerCase()));
  const volume = state.buys.reduce((sum, b) => sum + b.usdc, 0);
  const agentBuys = state.decisions.filter((d) => d.status === "executed");
  const agentVolume = agentBuys.reduce((sum, d) => sum + d.usdSpent, 0);

  return NextResponse.json({
    wallets: wallets.size,
    buys: state.buys.length,
    volumeUsd: Number(volume.toFixed(2)),
    agentBuys: agentBuys.length,
    agentVolumeUsd: Number(agentVolume.toFixed(2)),
    decisions: state.decisions.length,
  });
}

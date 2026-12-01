import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { readState, utcDay, writeState } from "@/lib/store";
import { verifyBuy } from "@/lib/verify";
import { clientKey, rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const limit = rateLimit(clientKey(request, "buys"), 30, 60 * 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "too many attempts, try again later" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  let body: { txHash?: string; user?: string; symbol?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const { txHash, user, symbol } = body;
  if (!txHash || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    return NextResponse.json({ error: "invalid tx hash" }, { status: 400 });
  }
  if (!user || !isAddress(user)) {
    return NextResponse.json({ error: "invalid wallet" }, { status: 400 });
  }
  if (!symbol) {
    return NextResponse.json({ error: "missing symbol" }, { status: 400 });
  }

  const state = await readState();
  if (state.buys.some((b) => b.txHash.toLowerCase() === txHash.toLowerCase())) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  try {
    const verified = await verifyBuy({
      txHash: txHash as `0x${string}`,
      user: user as `0x${string}`,
      symbol,
    });

    const buy = {
      txHash: txHash as `0x${string}`,
      user: user as `0x${string}`,
      symbol: verified.symbol,
      usdc: Number(verified.usdc.toFixed(4)),
      tokens: Number(verified.tokens.toFixed(8)),
      ts: verified.ts,
      day: utcDay(verified.ts),
    };
    state.buys.push(buy);
    state.buys = state.buys.slice(-5000);
    await writeState(state);

    return NextResponse.json({ ok: true, buy });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message.slice(0, 200) },
      { status: 422 },
    );
  }
}

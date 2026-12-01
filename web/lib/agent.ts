import { createWalletClient, http, parseUnits, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import {
  ERC20_ABI,
  SWAPPER_ABI,
  publicClient,
} from "./chain";
import { askLlm, buildPrompt } from "./llm";
import { getMarket } from "./prices";
import { crowdForDay, readState, utcDay, writeState, type Decision } from "./store";
import { buildSwapArgs, minOutWithSlippage, quoteUsdcToStock } from "./swap";
import {
  STOCKS,
  STOCK_BY_SYMBOL,
  SWAPPER,
  USDC_ADDRESS,
  USDC_DECIMALS,
} from "./tokens";
import { agentUsdcBalance } from "./verify";

const MAX_SPEND_USD = Number(process.env.AGENT_MAX_SPEND_USD || "3");
const MIN_LIQUIDITY_USD = 50_000;

export function agentKey(): `0x${string}` | null {
  const key = process.env.AGENT_PRIVATE_KEY;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) return null;
  return key as `0x${string}`;
}

export function agentAddress(): Address | null {
  const key = agentKey();
  return key ? privateKeyToAccount(key).address : null;
}

type Candidate = {
  symbol: string;
  name: string;
  sector: string;
  crowdBuys: number;
  crowdUsd: number;
  change24h: number;
  liquidityUsd: number;
};

export async function runAgent(trigger: "cron" | "manual"): Promise<Decision> {
  const state = await readState();
  // The scheduled run fires at 00:00 UTC, the exact moment a new day starts, so it
  // must judge the day that just closed. A manual run judges the current day, so a
  // demo does not have to wait for midnight.
  const day =
    trigger === "cron" ? utcDay(Date.now() - 86_400_000) : utcDay();
  const me = agentAddress();
  // The agent's own wallet is never part of the crowd it follows.
  const crowd = crowdForDay(state, day, me ? [me] : []);
  const market = await getMarket().catch(() => new Map());

  const baseDecision = {
    id: `${day}-${Date.now()}`,
    ts: Date.now(),
    day,
    crowd: crowd.slice(0, 6),
    source: "rule" as const,
    status: "skipped" as const,
  };

  // Kill switch: one environment variable stops all spending without a deploy.
  if (process.env.AGENT_ENABLED === "false") {
    const decision: Decision = {
      ...baseDecision,
      symbol: "—",
      usdSpent: 0,
      tokensBought: 0,
      txHash: null,
      confidence: 0,
      reasoning:
        "Trading is disabled by the operator (AGENT_ENABLED=false). No funds moved.",
    };
    await persist(state, decision);
    return decision;
  }

  // One trade per UTC day. A retried or duplicated cron call must not double-spend.
  const already = state.decisions.find(
    (d) => d.day === day && d.status === "executed" && d.txHash,
  );
  if (already) {
    const decision: Decision = {
      ...baseDecision,
      id: `${day}-${Date.now()}-noop`,
      symbol: already.symbol,
      usdSpent: 0,
      tokensBought: 0,
      txHash: null,
      confidence: already.confidence,
      reasoning: `Already acted today: bought ${already.symbol} at ${new Date(
        already.ts,
      )
        .toISOString()
        .slice(11, 16)} UTC. The agent trades once a day and will not chase the same signal twice.`,
    };
    await persist(state, decision);
    return decision;
  }

  const candidates: Candidate[] = STOCKS.filter(
    (s) => (market.get(s.symbol)?.liquidityUsd ?? 0) >= MIN_LIQUIDITY_USD,
  ).map((s) => {
    const c = crowd.find((x) => x.symbol === s.symbol);
    const m = market.get(s.symbol);
    return {
      symbol: s.symbol,
      name: s.name,
      sector: s.sector,
      crowdBuys: c?.buys ?? 0,
      crowdUsd: c?.usd ?? 0,
      change24h: m?.change24h ?? 0,
      liquidityUsd: m?.liquidityUsd ?? 0,
    };
  });

  if (crowd.length === 0) {
    const decision: Decision = {
      ...baseDecision,
      symbol: "—",
      usdSpent: 0,
      tokensBought: 0,
      txHash: null,
      confidence: 0,
      reasoning: `No verified crowd buys on ${day}, the day this decision covers. The agent does not move without a signal.`,
    };
    await persist(state, decision);
    return decision;
  }

  const budget = Math.min(
    MAX_SPEND_USD,
    Number(process.env.AGENT_DAILY_BUDGET_USD || "3"),
  );

  let verdict = {
    symbol: crowd[0].symbol,
    usd: Math.min(budget, Math.max(1, Math.round((crowd[0].usd / 4) * 100) / 100)),
    confidence: 0.5,
    thesis: `Rule fallback: ${crowd[0].buys} verified buyers put ${crowd[0].usd.toFixed(2)} USDC into ${crowd[0].symbol} today.`,
    risk: "Deterministic rule used because the language model was unavailable.",
  };
  let source: "llm" | "rule" = "rule";

  try {
    const llm = await askLlm(
      buildPrompt({ candidates, budgetUsd: budget, day }),
    );
    verdict = llm.verdict;
    source = "llm";
  } catch (err) {
    console.error("agent llm fallback:", (err as Error).message);
  }

  const stock = STOCK_BY_SYMBOL.get(verdict.symbol);
  const marketRow = stock ? market.get(stock.symbol) : undefined;
  const spendUsd = Math.min(
    Math.max(0.5, verdict.usd),
    budget,
    Math.max(0, (marketRow?.liquidityUsd ?? 0) * 0.001),
  );

  if (!stock || !marketRow || spendUsd < 0.5) {
    const decision: Decision = {
      ...baseDecision,
      symbol: stock?.symbol ?? verdict.symbol,
      usdSpent: 0,
      tokensBought: 0,
      txHash: null,
      confidence: verdict.confidence,
      reasoning: verdict.thesis,
      source,
    };
    await persist(state, decision);
    return decision;
  }

  const account = agentKey() ? privateKeyToAccount(agentKey()!) : null;
  if (!account) {
    const decision: Decision = {
      ...baseDecision,
      symbol: stock.symbol,
      usdSpent: 0,
      tokensBought: 0,
      txHash: null,
      confidence: verdict.confidence,
      reasoning: verdict.thesis,
      source,
      error: "Agent wallet is not configured (AGENT_PRIVATE_KEY missing).",
    };
    await persist(state, decision);
    return decision;
  }

  try {
    const balance = await agentUsdcBalance(account.address);
    const spendable = Math.min(spendUsd, Math.max(0, balance - 0.05));
    if (spendable < 0.5) {
      throw new Error(
        `Agent wallet has ${balance.toFixed(2)} USDC, not enough to trade after gas reserve.`,
      );
    }

    const amountIn = parseUnits(
      spendable.toFixed(USDC_DECIMALS),
      USDC_DECIMALS,
    );
    const { spotOut } = await quoteUsdcToStock(stock, spendable);
    const minOut = minOutWithSlippage(spotOut);

    const wallet = createWalletClient({
      account,
      chain: base,
      transport: http(process.env.BASE_RPC_URL || "https://mainnet.base.org"),
    });

    const allowance = await publicClient.readContract({
      address: USDC_ADDRESS,
      abi: ERC20_ABI,
      functionName: "allowance",
      args: [account.address, SWAPPER],
    });
    if (allowance < amountIn) {
      const approveHash = await wallet.writeContract({
        address: USDC_ADDRESS,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [SWAPPER, parseUnits("100", USDC_DECIMALS)],
      });
      await publicClient.waitForTransactionReceipt({ hash: approveHash });
    }

    const swapArgs = buildSwapArgs({
      stock,
      amountIn,
      minOut,
      recipient: account.address,
      note: `${verdict.thesis} Risk: ${verdict.risk}`,
    });

    const { request } = await publicClient.simulateContract({
      account,
      address: SWAPPER,
      abi: SWAPPER_ABI,
      functionName: "swapExactUsdcIn",
      args: swapArgs,
    });

    const hash = await wallet.writeContract(request);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });

    const tokenLogs = receipt.logs.filter(
      (l) => l.address.toLowerCase() === stock.address.toLowerCase(),
    );
    const tokensBoughtRaw = tokenLogs
      .filter(
        (l) =>
          l.topics.length >= 3 &&
          l.topics[2]?.slice(-40).toLowerCase() ===
            account.address.slice(2).toLowerCase(),
      )
      .reduce((sum, l) => sum + BigInt(l.data), 0n);
    const tokensBought = Number(tokensBoughtRaw) / 10 ** stock.decimals;

    const decision: Decision = {
      id: `${day}-${Date.now()}`,
      ts: Date.now(),
      day,
      symbol: stock.symbol,
      usdSpent: spendable,
      tokensBought,
      txHash: hash,
      confidence: verdict.confidence,
      reasoning: verdict.thesis,
      source,
      crowd: crowd.slice(0, 6),
      status: "executed",
    };
    await persist(state, decision);
    return decision;
  } catch (err) {
    const decision: Decision = {
      ...baseDecision,
      symbol: stock.symbol,
      usdSpent: 0,
      tokensBought: 0,
      txHash: null,
      confidence: verdict.confidence,
      reasoning: verdict.thesis,
      source,
      status: "failed",
      error: (err as Error).message.slice(0, 300),
    };
    await persist(state, decision);
    return decision;
  }
}

async function persist(state: Awaited<ReturnType<typeof readState>>, d: Decision) {
  state.decisions.push(d);
  state.decisions = state.decisions.slice(-200);
  await writeState(state);
}

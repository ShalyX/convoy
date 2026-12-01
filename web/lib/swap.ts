import { formatUnits, parseUnits } from "viem";
import { publicClient, POOL_ABI } from "./chain";
import { USDC_DECIMALS, SWAPPER, type Stock } from "./tokens";

/**
 * Spot output from the pool's current sqrtPriceX96.
 *
 * sqrtPriceX96 encodes the raw-unit price, so the result is already in the
 * output token's own decimals. No extra decimal scaling — scaling here was the
 * bug that once made a $2 quote read as 1.27 NVDA instead of 0.0127.
 *
 * Display/slippage helper only: the onchain swap is the source of truth.
 */
export function spotOutFromSqrtPrice(
  sqrtPriceX96: bigint,
  amountIn: bigint,
): bigint {
  const ratioX128 = (sqrtPriceX96 * sqrtPriceX96) >> 96n;
  return (amountIn * ratioX128) >> 96n;
}

export const QUOTE_POOL_ABI = POOL_ABI;

export async function quoteUsdcToStock(stock: Stock, usdcAmount: number) {
  const { result } = await publicClient.simulateContract({
    address: stock.pool,
    abi: POOL_ABI,
    functionName: "slot0",
    args: [],
  });
  const sqrtPriceX96 = result[0];
  const amountIn = parseUnits(usdcAmount.toFixed(USDC_DECIMALS), USDC_DECIMALS);
  const spotOut = spotOutFromSqrtPrice(sqrtPriceX96, amountIn);
  return {
    amountIn,
    spotOut,
    spotOutFormatted: formatUnits(spotOut, stock.decimals),
  };
}

/** Slippage the agent will tolerate on its own trade. */
export const AGENT_SLIPPAGE_BPS = 150n;

export function minOutWithSlippage(spotOut: bigint, bps = AGENT_SLIPPAGE_BPS) {
  return (spotOut * (10_000n - bps)) / 10_000n;
}

export function buildSwapArgs(args: {
  stock: Stock;
  amountIn: bigint;
  minOut: bigint;
  recipient: `0x${string}`;
  note?: string;
}) {
  const { stock, amountIn, minOut, recipient, note = "" } = args;
  const encoder = new TextEncoder();
  let memo = note;
  // The contract caps the memo at 280 bytes, not characters. Cut on a whole
  // character boundary so a multi-byte character can never split, and prefer the
  // last full word so the onchain note never ends mid-word.
  while (encoder.encode(memo).length > 280) {
    const cut = memo.lastIndexOf(" ", memo.length - 1);
    memo = cut > 40 ? `${memo.slice(0, cut)}…` : memo.slice(0, -1);
    if (encoder.encode(memo).length > 280) memo = memo.slice(0, -1);
  }
  return [
    stock.pool,
    stock.address,
    amountIn,
    minOut,
    recipient,
    memo,
  ] as const;
}

export { SWAPPER };

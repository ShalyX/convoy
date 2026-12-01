import { parseUnits } from "viem";
import { STOCK_BY_ADDRESS, STOCK_BY_SYMBOL, USDC_ADDRESS, USDC_DECIMALS } from "./tokens";
import { publicClient, ERC20_ABI } from "./chain";

export async function verifyBuy(args: {
  txHash: `0x${string}`;
  user: `0x${string}`;
  symbol: string;
}) {
  const stock = STOCK_BY_SYMBOL.get(args.symbol);
  if (!stock) throw new Error("unknown stock");

  const receipt = await publicClient.getTransactionReceipt({
    hash: args.txHash,
  });
  if (receipt.status !== "success") throw new Error("tx reverted");

  const tx = await publicClient.getTransaction({ hash: args.txHash });
  if (tx.from.toLowerCase() !== args.user.toLowerCase()) {
    throw new Error("tx sender does not match connected wallet");
  }

  const tokenAddress = stock.address.toLowerCase();
  let usdcIn = 0n;
  let tokensOut = 0n;

  for (const log of receipt.logs) {
    if (log.address.toLowerCase() === USDC_ADDRESS.toLowerCase()) {
      const parsed = decodeTransfer(log.data, log.topics);
      if (!parsed) continue;
      if (parsed.from.toLowerCase() === args.user.toLowerCase()) {
        usdcIn += parsed.value;
      }
    } else if (log.address.toLowerCase() === tokenAddress) {
      const parsed = decodeTransfer(log.data, log.topics);
      if (!parsed) continue;
      if (parsed.to.toLowerCase() === args.user.toLowerCase()) {
        tokensOut += parsed.value;
      }
    }
  }

  if (usdcIn === 0n) throw new Error("no USDC paid in this transaction");
  if (tokensOut === 0n) throw new Error("no stock received in this transaction");

  // The buy's time is the block time, not the moment the API happened to index
  // it. A late index must not move a trade into the wrong day.
  const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });

  return {
    symbol: stock.symbol,
    usdc: Number(usdcIn) / 10 ** USDC_DECIMALS,
    tokens: Number(tokensOut) / 10 ** stock.decimals,
    blockNumber: Number(receipt.blockNumber),
    ts: Number(block.timestamp) * 1000,
  };
}

/** Decode a standard ERC-20 Transfer log without an ABI dependency. */
function decodeTransfer(
  data: `0x${string}`,
  topics: readonly `0x${string}`[],
): { from: string; to: string; value: bigint } | null {
  const TRANSFER_TOPIC =
    "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  if (topics[0]?.toLowerCase() !== TRANSFER_TOPIC) return null;
  if (topics.length < 3) return null;
  const from = `0x${topics[1].slice(26)}`;
  const to = `0x${topics[2].slice(26)}`;
  const value = BigInt(data);
  return { from, to, value };
}

export async function agentUsdcBalance(address: `0x${string}`) {
  const raw = await publicClient.readContract({
    address: USDC_ADDRESS,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [address],
  });
  return Number(raw) / 10 ** USDC_DECIMALS;
}

export function tokenFromAddress(address: string) {
  return STOCK_BY_ADDRESS.get(address.toLowerCase());
}

export { parseUnits };

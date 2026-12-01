// Live mainnet proof: approve + one real USDC -> NVDAc swap through the
// ConvoySwapper, including the onchain note. Run from web/:
//   node scripts/swap-test.mjs
import { createPublicClient, createWalletClient, http, parseUnits, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
for (const line of readFileSync(path.join(here, "..", "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const RPC = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const SWAPPER = "0x32460024EA134C5304a3B5556f91b32C8A73f995";
const NVDA = { symbol: "NVDAc", address: "0xb20000000000000000000078ee7ce2fE4908108C", pool: "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC", decimals: 8 };
const USDC_IN = process.argv[2] || "1";
const NOTE = "probe: verifying ConvoySwapper v2 event and note";

const erc20 = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "v", type: "uint256" }], outputs: [{ type: "bool" }] },
];

const swapper = [
  {
    type: "function", name: "swapExactUsdcIn", stateMutability: "nonpayable",
    inputs: [
      { name: "pool", type: "address" }, { name: "tokenOut", type: "address" },
      { name: "amountIn", type: "uint256" }, { name: "minOut", type: "uint256" },
      { name: "recipient", type: "address" }, { name: "note", type: "string" },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
  {
    type: "event", name: "StockBought",
    inputs: [
      { name: "buyer", type: "address", indexed: true },
      { name: "token", type: "address", indexed: true },
      { name: "recipient", type: "address", indexed: true },
      { name: "usdcIn", type: "uint256", indexed: false },
      { name: "tokensOut", type: "uint256", indexed: false },
      { name: "note", type: "string", indexed: false },
    ],
  },
];

const account = privateKeyToAccount(process.env.AGENT_PRIVATE_KEY);
const pub = createPublicClient({ chain: base, transport: http(RPC) });
const wallet = createWalletClient({ account, chain: base, transport: http(RPC) });

const amountIn = parseUnits(USDC_IN, 6);
const minOut = parseUnits("0.0060", NVDA.decimals); // conservative floor for a $1 buy

console.log(`agent ${account.address}`);
console.log(`usdc before ${formatUnits(await pub.readContract({ address: USDC, abi: erc20, functionName: "balanceOf", args: [account.address] }), 6)}`);

const allowance = await pub.readContract({ address: USDC, abi: erc20, functionName: "allowance", args: [account.address, SWAPPER] });
if (allowance < amountIn) {
  const h = await wallet.writeContract({ address: USDC, abi: erc20, functionName: "approve", args: [SWAPPER, parseUnits("50", 6)] });
  await pub.waitForTransactionReceipt({ hash: h });
  console.log(`approve ${h}`);
}

const { result } = await pub.simulateContract({
  account, address: SWAPPER, abi: swapper, functionName: "swapExactUsdcIn",
  args: [NVDA.pool, NVDA.address, amountIn, minOut, account.address, NOTE],
});
console.log(`simulated out ${formatUnits(result, NVDA.decimals)} NVDAc`);

const hash = await wallet.writeContract({
  address: SWAPPER, abi: swapper, functionName: "swapExactUsdcIn",
  args: [NVDA.pool, NVDA.address, amountIn, minOut, account.address, NOTE],
});
const rc = await pub.waitForTransactionReceipt({ hash });
const parsed = rc.logs
  .filter((l) => l.address.toLowerCase() === SWAPPER.toLowerCase())
  .map((l) => {
    try { return pub.decodeEventLog({ abi: swapper, data: l.data, topics: l.topics }); } catch { return null; }
  })
  .filter(Boolean);

console.log(JSON.stringify({
  tx: hash,
  status: rc.status,
  gasUsed: Number(rc.gasUsed),
  event: parsed.map((p) => ({ buyer: p.args.buyer, token: p.args.token, usdcIn: String(p.args.usdcIn), tokensOut: String(p.args.tokensOut), note: p.args.note })),
  usdcAfter: formatUnits(await pub.readContract({ address: USDC, abi: erc20, functionName: "balanceOf", args: [account.address] }), 6),
}, null, 2));

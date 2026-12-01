// Mainnet spike: proves USDC -> B20 tokenized stock works through the
// Aerodrome Slipstream router, before any UI is built on top of it.
//
//   node scripts/spike.mjs           # quote + simulate every stock
//   node scripts/spike.mjs --execute # also send one real swap
//
// Reads secrets from ../.env.local. Never prints the private key.

import { createPublicClient, createWalletClient, http, parseUnits, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(here, "..", "..", ".env.local");

for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const RPC = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const ROUTER = "0xBE6D8f0d05cC4be24d5167a3eF062215bE6D18a5";

const STOCKS = [
  { symbol: "NVDAc", address: "0xb20000000000000000000078ee7ce2fE4908108C", pool: "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC", tickSpacing: 10, decimals: 8 },
  { symbol: "TSLAc", address: "0xb2000000000000000000001e800a7f5189430cD0", pool: "0x7A33000372f3F028f074182CCb9d16cBEEfBF920", tickSpacing: 10, decimals: 8 },
  { symbol: "AAPLc", address: "0xb200000000000000000000C2e324d24d7eEcd1fb", pool: "0xF5FCB9CDAFcE67d50AfEf298F88E709d2B946BA6", tickSpacing: 10, decimals: 8 },
  { symbol: "SPCXc", address: "0xb2000000000000000000007b9fcbd005511aCBd5", pool: "0x880dB7Dda4407D99508574E680d067D1164B3cFE", tickSpacing: 10, decimals: 8 },
  { symbol: "METAc", address: "0xb2000000000000000000008bC8786B856E61707C", pool: "0xd072410fa13D242e1d53721Bcf7AF02e3455DC96", tickSpacing: 10, decimals: 8 },
];

const ERC20_ABI = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "v", type: "uint256" }], outputs: [{ type: "bool" }] },
];

const POOL_ABI = [
  {
    type: "function", name: "slot0", stateMutability: "view", inputs: [],
    outputs: [
      { name: "sqrtPriceX96", type: "uint160" }, { name: "tick", type: "int24" },
      { name: "a", type: "uint16" }, { name: "b", type: "uint16" }, { name: "c", type: "uint16" }, { name: "unlocked", type: "bool" },
    ],
  },
];

const ROUTER_ABI = [
  {
    type: "function", name: "exactInputSingle", stateMutability: "payable",
    inputs: [{
      name: "params", type: "tuple", components: [
        { name: "tokenIn", type: "address" }, { name: "tokenOut", type: "address" },
        { name: "tickSpacing", type: "int24" }, { name: "recipient", type: "address" },
        { name: "deadline", type: "uint256" }, { name: "amountIn", type: "uint256" },
        { name: "amountOutMinimum", type: "uint256" }, { name: "sqrtPriceLimitX96", type: "uint160" },
      ],
    }],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
];

const key = process.env.AGENT_PRIVATE_KEY;
if (!/^0x[0-9a-fA-F]{64}$/.test(key || "")) {
  console.error("AGENT_PRIVATE_KEY missing or malformed in .env.local");
  process.exit(1);
}

const account = privateKeyToAccount(key);
const pub = createPublicClient({ chain: base, transport: http(RPC) });
const wallet = createWalletClient({ account, chain: base, transport: http(RPC) });

const usdcBalance = await pub.readContract({ address: USDC, abi: ERC20_ABI, functionName: "balanceOf", args: [account.address] });
const ethBalance = await pub.getBalance({ address: account.address });
console.log(`agent: ${account.address}`);
console.log(`usdc:  ${formatUnits(usdcBalance, 6)}`);
console.log(`eth:   ${formatUnits(ethBalance, 18)}`);

const amountIn = parseUnits("2", 6);
const allowance = await pub.readContract({ address: USDC, abi: ERC20_ABI, functionName: "allowance", args: [account.address, ROUTER] });
console.log(`allowance to router: ${formatUnits(allowance, 6)}`);

if (allowance < amountIn) {
  console.log("approving router...");
  const hash = await wallet.writeContract({ address: USDC, abi: ERC20_ABI, functionName: "approve", args: [ROUTER, parseUnits("100", 6)] });
  const rc = await pub.waitForTransactionReceipt({ hash });
  console.log(`approve tx: ${hash} status=${rc.status}`);
}

const deadline = BigInt(Math.floor(Date.now() / 1000) + 900);
const results = [];

for (const stock of STOCKS) {
  const slot0 = await pub.readContract({ address: stock.pool, abi: POOL_ABI, functionName: "slot0" });
  const sqrtPriceX96 = slot0[0];
  const ratioX128 = (sqrtPriceX96 * sqrtPriceX96) >> 96n;
  const rawOut = (amountIn * ratioX128) >> 96n; // 6 decimals -> 8 decimals handled below
  const spotOut = rawOut * 10n ** BigInt(stock.decimals - 6);
  const minOut = (spotOut * 9850n) / 10000n;

  const params = {
    tokenIn: USDC,
    tokenOut: stock.address,
    tickSpacing: stock.tickSpacing,
    recipient: account.address,
    deadline,
    amountIn,
    amountOutMinimum: minOut,
    sqrtPriceLimitX96: 0n,
  };

  let simulated = null;
  let error = null;
  try {
    const { result } = await pub.simulateContract({ account, address: ROUTER, abi: ROUTER_ABI, functionName: "exactInputSingle", args: [params] });
    simulated = formatUnits(result, stock.decimals);
  } catch (err) {
    error = (err.shortMessage || err.message || String(err)).slice(0, 160);
  }

  results.push({ symbol: stock.symbol, spotOut: formatUnits(spotOut, stock.decimals), minOut: formatUnits(minOut, stock.decimals), simulated, error });
}

console.table(results);

if (process.argv.includes("--execute")) {
  const pick = results.find((r) => r.simulated && r.symbol === "NVDAc") ?? results.find((r) => r.simulated);
  if (!pick) {
    console.error("no simulatable route; not executing");
    process.exit(1);
  }
  const stock = STOCKS.find((s) => s.symbol === pick.symbol);
  const minOut = parseUnits(pick.minOut, stock.decimals);
  const hash = await wallet.writeContract({
    address: ROUTER, abi: ROUTER_ABI, functionName: "exactInputSingle",
    args: [{ tokenIn: USDC, tokenOut: stock.address, tickSpacing: stock.tickSpacing, recipient: account.address, deadline, amountIn, amountOutMinimum: minOut, sqrtPriceLimitX96: 0n }],
    gas: 900000n,
  });
  const rc = await pub.waitForTransactionReceipt({ hash });
  const tokenLog = rc.logs.find((l) => l.address.toLowerCase() === stock.address.toLowerCase());
  console.log(`EXECUTED ${pick.symbol} tx=${hash} status=${rc.status} received=${tokenLog ? formatUnits(BigInt(tokenLog.data), stock.decimals) : "?"}`);
}

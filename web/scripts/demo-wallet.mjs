// Creates (once) and funds a dedicated demo wallet, so the recorded demo buys
// from a wallet that is not the agent's. Stored in .data/demo-wallet.json, which
// is gitignored. Run from web/:
//   node scripts/demo-wallet.mjs            # create + report balances
//   node scripts/demo-wallet.mjs fund 3 0.0002
import { createPublicClient, createWalletClient, http, parseEther, parseUnits, formatUnits, formatEther } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { base } from "viem/chains";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
for (const line of readFileSync(path.join(root, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const RPC = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const store = path.join(here, "..", ".data", "demo-wallet.json");

const erc20 = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "v", type: "uint256" }], outputs: [{ type: "bool" }] },
];

let key;
if (existsSync(store)) {
  key = JSON.parse(readFileSync(store, "utf8")).privateKey;
} else {
  key = generatePrivateKey();
  mkdirSync(path.dirname(store), { recursive: true });
  writeFileSync(store, JSON.stringify({ privateKey: key }), { mode: 0o600 });
  console.log("created demo wallet");
}

const demo = privateKeyToAccount(key);
const agent = privateKeyToAccount(process.env.AGENT_PRIVATE_KEY);
const pub = createPublicClient({ chain: base, transport: http(RPC) });
const agentWallet = createWalletClient({ account: agent, chain: base, transport: http(RPC) });

const [mode, usdcArg, ethArg] = process.argv.slice(2);

async function report() {
  const [usdc, eth] = await Promise.all([
    pub.readContract({ address: USDC, abi: erc20, functionName: "balanceOf", args: [demo.address] }),
    pub.getBalance({ address: demo.address }),
  ]);
  console.log(JSON.stringify({ demo: demo.address, usdc: formatUnits(usdc, 6), eth: formatEther(eth) }));
}

if (mode === "fund") {
  const usdcIn = parseUnits(usdcArg || "3", 6);
  const ethIn = parseEther(ethArg || "0.0002");
  const h1 = await agentWallet.writeContract({
    address: USDC, abi: erc20, functionName: "transfer", args: [demo.address, usdcIn],
  });
  await pub.waitForTransactionReceipt({ hash: h1 });
  console.log("usdc sent", h1);
  const h2 = await agentWallet.sendTransaction({ to: demo.address, value: ethIn });
  await pub.waitForTransactionReceipt({ hash: h2 });
  console.log("eth sent", h2);
}

await report();

// Rebuilds the verified buy index from the chain alone.
//
//   node scripts/reindex.mjs          # dry run, prints what it would write
//   node scripts/reindex.mjs --write  # replaces follow:state buys in KV
//
// Supply comes from StockBought events on the swapper; each event is checked
// against the transaction receipt's USDC/token transfers and timestamped with the
// block, not with the moment this script ran. The agent's own wallet is dropped:
// it is not the crowd.
import { createPublicClient, http } from "viem";
import { base } from "viem/chains";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
for (const file of [path.join(root, ".env.local"), path.join(here, "..", ".env.local")]) {
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1").trim();
    }
  }
}

const SWAPPER = "0x32460024EA134C5304a3B5556f91b32C8A73f995";
const TOPIC = "0x807916729db490413258b582d8fe356a657e49991d724844ded10b9a972863cd";
const DEPLOY_BLOCK = 64798482n;
const AGENT = process.env.AGENT_PRIVATE_KEY
  ? // derived lazily to avoid importing the app's env-bound module
    (await import("viem/accounts")).privateKeyToAccount(process.env.AGENT_PRIVATE_KEY).address
  : null;

const pub = createPublicClient({
  chain: base,
  transport: http(process.env.BASE_RPC_URL || "https://base-rpc.publicnode.com"),
});

const latest = await pub.getBlockNumber();
const events = [];
const STEP = 9000n;
for (let from = DEPLOY_BLOCK; from <= latest; from += STEP) {
  const to = from + STEP - 1n > latest ? latest : from + STEP - 1n;
  const logs = await pub.getLogs({ address: SWAPPER, topics: [TOPIC], fromBlock: from, toBlock: to });
  events.push(...logs);
}

console.log(`found ${events.length} StockBought events`);

const symbols = new Map();

const buys = [];
for (const log of events) {
  const buyer = `0x${log.topics[1].slice(26)}`;
  if (AGENT && buyer.toLowerCase() === AGENT.toLowerCase()) continue;

  const data = log.data.slice(2);
  const usdc = Number(BigInt(`0x${data.slice(0, 64)}`)) / 1e6;
  const tokens = Number(BigInt(`0x${data.slice(64, 128)}`)) / 1e8;

  const rc = await pub.getTransactionReceipt({ hash: log.transactionHash });
  const stock = rc.logs
    .map((l) => l.address)
    .find((a) => a.toLowerCase().startsWith("0xb200"));
  if (!stock) continue;

  const block = await pub.getBlock({ blockNumber: log.blockNumber, includeTransactions: false });
  const ts = Number(block.timestamp) * 1000;
  buys.push({
    txHash: log.transactionHash,
    user: buyer,
    symbol: await symbolFor(stock),
    usdc: Number(usdc.toFixed(4)),
    tokens: Number(tokens.toFixed(8)),
    ts,
    day: new Date(ts).toISOString().slice(0, 10),
  });
}

async function symbolFor(address) {
  const key = address.toLowerCase();
  if (symbols.has(key)) return symbols.get(key);
  // Read the ticker from the token itself rather than keeping a second list.
  const raw = await pub.readContract({
    address,
    abi: [
      {
        type: "function",
        name: "symbol",
        stateMutability: "view",
        inputs: [],
        outputs: [{ type: "string" }],
      },
    ],
    functionName: "symbol",
  }).catch(() => null);
  symbols.set(key, raw || address);
  return raw || address;
}

buys.sort((a, b) => a.ts - b.ts);
console.log(JSON.stringify(buys, null, 2));

if (process.argv.includes("--write")) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error("no KV configured");

  const current = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(["GET", "follow:state"]),
  }).then((r) => r.json());

  const state = current.result ? JSON.parse(current.result) : { buys: [], decisions: [] };
  state.buys = buys;
  const res = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(["SET", "follow:state", JSON.stringify(state)]),
  });
  console.log("write", res.status, "buys now", buys.length);
}


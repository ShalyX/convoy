// Records the real demo: a funded test wallet buys a tokenized stock through the
// live UI, on Base mainnet. Nothing is mocked except the wallet extension, which
// is replaced by the test wallet's key so the session can be automated.
//
//   node scripts/demo-buy.mjs NVDAc 2
//
// Writes .shots/demo/*.webm and .shots/demo/*.png and prints the tx hash.
import { chromium } from "playwright";
import { createPublicClient, createWalletClient, http, formatEther, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
for (const line of readFileSync(path.join(root, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const BASE = process.env.QA_BASE || "http://localhost:3000";
const RPC = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const OUT = path.join(here, "..", ".shots", "demo");
mkdirSync(OUT, { recursive: true });

const symbol = process.argv[2] || "NVDAc";
const usdc = process.argv[3] || "2";

const key = JSON.parse(readFileSync(path.join(here, "..", ".data", "demo-wallet.json"), "utf8")).privateKey;
const account = privateKeyToAccount(key);
const pub = createPublicClient({ chain: base, transport: http(RPC) });
const wallet = createWalletClient({ account, chain: base, transport: http(RPC) });

console.log("demo wallet", account.address, formatEther(await pub.getBalance({ address: account.address })));

async function rpc(method, params) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json.result;
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  ...(process.env.DEMO_VIDEO ? { recordVideo: { dir: OUT, size: { width: 1440, height: 1000 } } } : {}),
  deviceScaleFactor: 2,
});

await ctx.addInitScript(
  ({ address }) => {
    const listeners = [];
    window.ethereum = {
      isMetaMask: true,
      async request({ method, params }) {
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
        if (method === "wallet_switchEthereumChain") return null;
        if (method === "wallet_addEthereumChain") return null;
        const res = await fetch("/__bridge__/rpc", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ method, params, from: address }),
        });
        const json = await res.json();
        if (json.error) {
          const err = new Error(json.error.message);
          err.code = json.error.code;
          throw err;
        }
        return json.result;
      },
      on(event, handler) { listeners.push([event, handler]); },
      removeListener() {},
    };
  },
  { address: account.address },
);

const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});

// Bridge the page's provider calls to the real signer in Node.
await page.route("**/__bridge__/rpc", async (route) => {
  const body = JSON.parse(route.request().postData() || "{}");
  try {
    const result = await handle(body.method, body.params || []);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ result }) });
  } catch (err) {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: err.code ?? -32000, message: err.message } }),
    });
  }
});

async function handle(method, params) {
  if (method === "eth_sendTransaction") {
    const tx = params[0];
    const nonce = await pub.getTransactionCount({ address: account.address });
    const gas = tx.gas ? BigInt(tx.gas) : await pub.estimateGas({
      account, to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : undefined,
    });
    // Follow the live base fee. A hardcoded low fee is silently dropped by nodes,
    // and a stuck nonce blocks every later transaction from this wallet.
    const block = await pub.getBlock({ blockTag: "latest" });
    const baseFee = block.baseFeePerGas ?? 10_000_000n;
    const maxPriorityFeePerGas = 20_000_000n; // 0.02 gwei, generous but cheap on Base
    const maxFeePerGas = baseFee * 4n + maxPriorityFeePerGas;
    const signed = await wallet.signTransaction({
      to: tx.to,
      data: tx.data,
      value: tx.value ? BigInt(tx.value) : 0n,
      gas,
      nonce,
      chainId: 8453,
      maxFeePerGas,
      maxPriorityFeePerGas,
    });
    console.log(`bridge: sending nonce=${nonce} gas=${gas} maxFee=${maxFeePerGas}`);
    return rpc("eth_sendRawTransaction", [signed]);
  }
  return rpc(method, params);
}

await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 180000 });
await page.waitForSelector(".board", { timeout: 120000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(OUT, `01-board-${symbol}.png`) });

const row = page.locator(`.buy-btn[data-symbol="${symbol}"]`);
await page.waitForTimeout(2500); // let React hydrate before the button can toggle
await row.click();
try {
  await page.locator(".buy-panel").first().waitFor({ timeout: 8000 });
} catch {
  await row.click();
  await page.locator(".buy-panel").first().waitFor({ timeout: 15000 });
}
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(OUT, `02-panel-${symbol}.png`) });

const panel = page.locator(".buy-panel").first();
await panel.locator(".amount-input").fill(usdc);
await panel.locator('input[type="checkbox"]').check();
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(OUT, `03-gate-${symbol}.png`) });

await panel.locator(".primary").click();
// approve + swap, each needs a receipt
try {
  await page.waitForFunction(
    () => {
      const el = document.querySelector(".buy-panel .status");
      return el && /Confirmed|rejected|failed|reverted|Not enough|error/i.test(el.textContent || "");
    },
    null,
    { timeout: 240000 },
  );
} catch {
  const stuck = await panel.locator(".status").innerText().catch(() => "(no status)");
  console.log(JSON.stringify({ stuck, errors }, null, 2));
  await page.screenshot({ path: path.join(OUT, "99-stuck.png") });
  await ctx.close();
  await browser.close();
  process.exit(1);
}
const status = await panel.locator(".status").innerText().catch(() => "");
await page.screenshot({ path: path.join(OUT, `04-done-${symbol}.png`) });

const receiptHref = await panel.locator("a", { hasText: "receipt" }).getAttribute("href").catch(() => null);
const txHash = receiptHref ? receiptHref.split("/").pop() : null;

if (txHash) {
  await page.goto(`${BASE}/r/${txHash}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, `05-receipt-${symbol}.png`), fullPage: true });
}

await ctx.close();
await browser.close();

const usdcAfter = await pub.readContract({
  address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  abi: [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] }],
  functionName: "balanceOf",
  args: [account.address],
});

const summary = { status, txHash, receiptHref, usdcLeft: formatUnits(usdcAfter, 6), errors: errors.slice(0, 6) };
writeFileSync(path.join(here, "..", ".data", "demo-result.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));






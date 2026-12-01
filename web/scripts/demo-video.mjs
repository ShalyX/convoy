// Records the demo walkthrough on the live site with a real wallet.
//   node scripts/demo-video.mjs
// Output: .shots/video/raw.webm plus the tx hashes involved.
import { chromium } from "playwright";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
for (const line of readFileSync(path.join(root, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) {
    process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1").trim();
  }
}

const BASE = (process.env.QA_BASE || "https://convoy-amber.vercel.app").trim();
const RPC = process.env.BASE_RPC_URL || "https://base-rpc.publicnode.com";
const OUT = path.join(here, "..", ".shots", "video");
mkdirSync(OUT, { recursive: true });

const FOLLOWED_TX = process.env.FOLLOWED_TX || "0xce73b7f47ceba3aec2963f574a27e140c20510918f226670efa1b047472c88f9";
const symbol = process.argv[2] || "MSFTc";
const usdc = process.argv[3] || "1";

const key = JSON.parse(readFileSync(path.join(here, "..", ".data", "demo-wallet.json"), "utf8")).privateKey;
const account = privateKeyToAccount(key);
const pub = createPublicClient({ chain: base, transport: http(RPC) });
const wallet = createWalletClient({ account, chain: base, transport: http(RPC) });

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
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: OUT, size: { width: 1440, height: 900 } },
  deviceScaleFactor: 1,
});

await ctx.addInitScript(
  ({ address }) => {
    window.ethereum = {
      isMetaMask: true,
      async request({ method, params }) {
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
        if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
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
      on() {},
      removeListener() {},
    };
  },
  { address: account.address },
);

const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("pageerror", e.message));

await page.route("**/__bridge__/rpc", async (route) => {
  const body = JSON.parse(route.request().postData() || "{}");
  try {
    let result;
    if (body.method === "eth_sendTransaction") {
      const tx = body.params[0];
      const nonce = await pub.getTransactionCount({ address: account.address });
      const gas = tx.gas
        ? BigInt(tx.gas)
        : await pub.estimateGas({
            account,
            to: tx.to,
            data: tx.data,
            value: tx.value ? BigInt(tx.value) : undefined,
          });
      const block = await pub.getBlock({ blockTag: "latest" });
      const baseFee = block.baseFeePerGas ?? 10_000_000n;
      const maxPriorityFeePerGas = 20_000_000n;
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
      result = await rpc("eth_sendRawTransaction", [signed]);
    } else {
      result = await rpc(body.method, body.params);
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ result }) });
  } catch (err) {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: err.code ?? -32000, message: err.message } }),
    });
  }
});

const wait = (ms) => page.waitForTimeout(ms);

// 1. Front page
await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForSelector(".board");
const buy = page.locator(`.buy-btn[data-symbol="${symbol}"]`);
await buy.waitFor({ state: "visible" });
for (let i = 0; i < 40 && !(await buy.isEnabled()); i++) await wait(250);
await wait(1200);
await page.screenshot({ path: path.join(OUT, "01-home.png") });
await wait(2200);

// 2. Slow scroll over the board
await page.mouse.wheel(0, 380);
await wait(1500);
await page.mouse.wheel(0, -300);
await wait(900);

// 3. Buy flow
await buy.click();
await page.locator(".buy-panel").first().waitFor();
await wait(1400);
const panel = page.locator(".buy-panel").first();
await panel.locator(".amount-input").fill(usdc);
await wait(900);
await panel.locator('input[type="checkbox"]').check();
await wait(1100);
await page.screenshot({ path: path.join(OUT, "02-gate.png") });
await panel.locator(".primary").click();

// 4. Wait for the confirmed state
await page
  .waitForFunction(
    () => {
      const el = document.querySelector(".buy-panel .status");
      return el && /Confirmed|rejected|failed|reverted|Not enough|error/i.test(el.textContent || "");
    },
    null,
    { timeout: 240000 },
  )
  .catch(() => {});
const status = await panel.locator(".status").innerText().catch(() => "");
await wait(1800);
await page.screenshot({ path: path.join(OUT, "03-confirmed.png") });

const href = await panel.locator("a", { hasText: "receipt" }).getAttribute("href").catch(() => null);
const txHash = href ? href.split("/").pop() : null;

// 5. The follow receipt (already onchain from the first run)
await page.goto(`${BASE}/r/${FOLLOWED_TX}`, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForSelector(".receipt");
await wait(2600);
await page.screenshot({ path: path.join(OUT, "04-followed.png"), fullPage: true });
await wait(2600);

// 6. Treasury + decision log
await page.goto(`${BASE}/agent`, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForSelector(".board, table");
await wait(2600);
await page.screenshot({ path: path.join(OUT, "05-agent.png"), fullPage: true });
await page.mouse.wheel(0, 420);
await wait(2600);

await ctx.close();
await browser.close();

const summary = { status, txHash, followed: FOLLOWED_TX, base: BASE };
writeFileSync(path.join(here, "..", ".data", "video-run.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));

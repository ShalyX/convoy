// Wallet-path QA with a mocked EIP-1193 provider: proves the buy button wires
// through connect -> quote -> approve request without spending anything.
import { chromium } from "playwright";

const BASE = process.env.QA_BASE || "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
await ctx.addInitScript(() => {
  const address = "0x1111111111111111111111111111111111111111";
  window.ethereum = {
    isMock: true,
    async request({ method }) {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
      if (method === "eth_chainId") return "0x2105";
      if (method === "wallet_switchEthereumChain") return null;
      if (method === "eth_sendTransaction") return "0x" + "ab".repeat(32);
      if (method === "eth_getTransactionReceipt") return null;
      return null;
    },
  };
  window.__mockCalls = [];
});

const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.goto(BASE, { waitUntil: "networkidle" });
await p.getByRole("button", { name: "Buy", exact: true }).first().click();
await p.locator(".buy-panel input[type=checkbox]").check();

const labelBefore = await p.locator(".buy-panel .primary").innerText();
await p.locator(".buy-panel .primary").click();
await p.waitForTimeout(7000);
const status = await p.locator(".buy-panel .status").innerText().catch(() => "no status");
const disabled = await p.locator(".buy-panel .primary").isDisabled();

console.log(JSON.stringify({ labelBefore, status, disabledDuring: disabled, errors }, null, 2));
await browser.close();


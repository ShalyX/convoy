// Production QA: real page loads, real clicks, no mocks. Screenshots land in
// .shots/prod/. Run from web/:
//   node scripts/qa-prod.mjs
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.QA_BASE || "https://convoy-amber.vercel.app";
const OUT = ".shots/prod";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const results = [];
const errors = [];

async function page(width, height, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    ...opts,
  });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${p.url()} :: ${e.message}`));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(`${p.url()} :: ${m.text()}`);
  });
  return p;
}

// Desktop home
{
  const p = await page(1440, 1100);
  await p.goto(BASE, { waitUntil: "domcontentloaded" });
  await p.waitForSelector(".board");
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}/home-desktop.png`, fullPage: true });

  await p.locator('.buy-btn[data-symbol="NVDAc"]').click();
  await p.locator(".buy-panel").first().waitFor();
  const disabledNoAck = await p.locator(".buy-panel .primary").first().isDisabled();
  await p.locator(".buy-panel input[type=checkbox]").first().check();
  const enabledAfterAck = await p.locator(".buy-panel .primary").first().isEnabled();
  await p.screenshot({ path: `${OUT}/buy-panel.png` });
  results.push({ view: "buy-panel", disabledNoAck, enabledAfterAck });
}

// Mobile home
{
  const p = await page(390, 844);
  await p.goto(BASE, { waitUntil: "domcontentloaded" });
  await p.waitForSelector(".board");
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}/home-mobile.png`, fullPage: true });
  const overflow = await p.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  results.push({ view: "mobile", overflow });
}

// Receipt with the follow stamp
{
  const p = await page(1200, 1000);
  const hash = process.env.RECEIPT_TX || "0xce73b7f47ceba3aec2963f574a27e140c20510918f226670efa1b047472c88f9";
  const res = await p.goto(`${BASE}/r/${hash}`, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(1200);
  const stamp = await p.locator(".stamp").count();
  const h1 = await p.locator("h1").innerText();
  await p.screenshot({ path: `${OUT}/receipt.png`, fullPage: true });
  results.push({ view: "receipt", status: res.status(), stamp, h1 });
}

// Agent log / treasury
{
  const p = await page(1200, 1400);
  const res = await p.goto(`${BASE}/agent`, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(1200);
  const rows = await p.locator(".record tr, table.board tbody tr").count();
  await p.screenshot({ path: `${OUT}/agent.png`, fullPage: true });
  results.push({ view: "agent", status: res.status(), rows });
}

await browser.close();
console.log(JSON.stringify({ results, errors }, null, 2));

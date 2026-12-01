// UI QA harness: drives the real Chrome install, no bundled browser download.
//   node scripts/qa.mjs
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.QA_BASE || "http://localhost:3000";
const OUT = ".shots";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const results = [];
const errors = [];

async function page(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(`${p.url()} :: ${m.text()}`);
  });
  p.on("pageerror", (e) => errors.push(`${p.url()} :: pageerror ${e.message}`));
  return p;
}

// 1. Desktop home + open a buy panel
{
  const p = await page(1440, 1200);
  await p.goto(BASE, { waitUntil: "networkidle" });
  await p.screenshot({ path: `${OUT}/qa-home.png`, fullPage: true });

  await p.getByRole("button", { name: "Buy", exact: true }).first().click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/qa-buy-panel.png`, fullPage: false });

  const panel = await p.locator(".buy-panel").innerText();
  const buyDisabled = await p.locator(".buy-panel .primary").isDisabled();
  results.push({ view: "buy-panel", text: panel.slice(0, 200), buyDisabledWithoutAck: buyDisabled });

  // eligibility gate must enable the button
  await p.locator(".buy-panel input[type=checkbox]").check();
  const enabledAfterAck = await p.locator(".buy-panel .primary").isEnabled();
  results.push({ view: "gate", enabledAfterAck });

  await p.screenshot({ path: `${OUT}/qa-buy-acked.png` });
}

// 2. Mobile
{
  const p = await page(390, 844);
  await p.goto(BASE, { waitUntil: "networkidle" });
  await p.screenshot({ path: `${OUT}/qa-mobile.png`, fullPage: true });
  const overflow = await p.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  results.push({ view: "mobile", horizontalOverflowPx: overflow });
}

// 3. Agent log
{
  const p = await page(1200, 900);
  const res = await p.goto(`${BASE}/agent`, { waitUntil: "networkidle" });
  results.push({ view: "agent-log", status: res.status() });
  await p.screenshot({ path: `${OUT}/qa-agent.png`, fullPage: true });
}

// 4. Receipt (uses the indexed probe? if absent, expect 404 page)
{
  const p = await page(1200, 900);
  const res = await p.goto(`${BASE}/r/0xdeadbeef`, { waitUntil: "networkidle" });
  results.push({ view: "receipt-404", status: res.status() });
}

await browser.close();
console.log(JSON.stringify({ results, errors }, null, 2));

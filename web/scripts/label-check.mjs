import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
await p.goto("https://convoy-amber.vercel.app", { waitUntil: "domcontentloaded" });
await p.waitForSelector(".board");
const btn = p.locator('.buy-btn[data-symbol="NVDAc"]');
await btn.waitFor({ state: "visible" });
for (let i = 0; i < 20; i++) {
  if (await btn.isEnabled()) break;
  await p.waitForTimeout(250);
}
await btn.click();
await p.locator(".buy-panel").first().waitFor({ timeout: 20000 });
const before = await p.locator(".buy-panel .primary").innerText();
const d1 = await p.locator(".buy-panel .primary").isDisabled();
await p.locator(".buy-panel input[type=checkbox]").check();
await p.waitForTimeout(300);
const after = await p.locator(".buy-panel .primary").innerText();
const d2 = await p.locator(".buy-panel .primary").isDisabled();
console.log(JSON.stringify({ before, d1, after, d2 }));
await b.close();

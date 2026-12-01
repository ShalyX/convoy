import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1200, height: 940 }, deviceScaleFactor: 2 });
await p.goto("https://convoy-amber.vercel.app/r/0xce73b7f47ceba3aec2963f574a27e140c20510918f226670efa1b047472c88f9", { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForSelector(".receipt");
await p.waitForTimeout(2000);
await p.screenshot({ path: ".shots/prod/receipt.png", fullPage: true });
console.log("receipt shot", await p.locator(".sub").innerText());
await b.close();

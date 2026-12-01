import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
mkdirSync(".shots/proof", { recursive: true });
const b = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
const shots = [
  ["agent-tx", "https://basescan.org/tx/0x3e088373ffe732fab1f8d3f1e7cc025f3d8851b15389e5e68a15aa881e124442"],
  ["buy-tx", "https://basescan.org/tx/0xce73b7f47ceba3aec2963f574a27e140c20510918f226670efa1b047472c88f9"],
];
for (const [name, url] of shots) {
  try {
    await p.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
    await p.waitForTimeout(6000);
    await p.screenshot({ path: `.shots/proof/${name}.png` });
    console.log(name, "ok", (await p.title()).slice(0, 60));
  } catch (e) {
    console.log(name, "fail", e.message.slice(0, 100));
  }
}
await b.close();

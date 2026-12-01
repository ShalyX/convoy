import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto("https://convoy-amber.vercel.app", { waitUntil: "domcontentloaded" });
await p.waitForSelector(".board");
await p.waitForTimeout(1500);
const info = await p.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  const bad = [];
  for (const el of document.querySelectorAll("body *")) {
    if (el.closest(".ticker")) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.right > vw + 1) bad.push({ tag: el.tagName, cls: String(el.className).slice(0, 44), right: Math.round(r.right), w: Math.round(r.width) });
  }
  return { vw, sw: document.documentElement.scrollWidth, bad: bad.slice(0, 10) };
});
console.log(JSON.stringify(info, null, 2));
await b.close();

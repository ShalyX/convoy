import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto("http://localhost:3000", { waitUntil: "networkidle" });
const info = await p.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  const bad = [];
  for (const el of document.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (r.right > vw + 1 || r.left < -1)) {
      bad.push({ tag: el.tagName, cls: el.className?.toString().slice(0, 40), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) });
    }
  }
  return { vw, bad: bad.slice(0, 14) };
});
console.log(JSON.stringify(info, null, 2));
await b.close();

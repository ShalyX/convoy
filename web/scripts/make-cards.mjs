// Renders demo cards from live chain data: the StockBought event for a buy and
// for the agent's follow, plus a title and an end card. Nothing is mocked; the
// event fields come from eth_getTransactionReceipt.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const RPC = "https://base-rpc.publicnode.com";
const SWAPPER = "0x32460024EA134C5304a3B5556f91b32C8A73f995";
const TOPIC = "0x807916729db490413258b582d8fe356a657e49991d724844ded10b9a972863cd";
const OUT = ".shots/cards";
mkdirSync(OUT, { recursive: true });

const TXS = {
  buy: {
    hash: "0xce73b7f47ceba3aec2963f574a27e140c20510918f226670efa1b047472c88f9",
    label: "A wallet buys $2.00 of NVDAc",
  },
  follow: {
    hash: "0x3e088373ffe732fab1f8d3f1e7cc025f3d8851b15389e5e68a15aa881e124442",
    label: "The agent spends its own $2.00 on NVDAc",
  },
};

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

function decodeString(hex) {
  // Static words 0 and 1 are usdcIn and tokensOut, word 2 is the offset to the
  // dynamic string, word 3 is its byte length, then the bytes.
  const body = hex.slice(2);
  // Word 3 holds the byte length (word 0 is usdcIn, 1 is tokensOut, 2 is the
  // offset). Each byte is two hex characters, so content starts at char 256.
  const len = parseInt(body.slice(192, 256), 16);
  const data = body.slice(256, 256 + len * 2);
  return Buffer.from(data, "hex").toString("utf8");
}

function addr(topic) {
  return "0x" + topic.slice(26);
}

async function event(tx) {
  const rc = await rpc("eth_getTransactionReceipt", [tx.hash]);
  const log = rc.logs.find(
    (l) => l.address.toLowerCase() === SWAPPER.toLowerCase() && l.topics[0] === TOPIC,
  );
  if (!log) throw new Error(`no StockBought in ${tx.hash}`);
  const data = log.data.slice(2);
  return {
    ...tx,
    block: parseInt(rc.blockNumber, 16),
    status: rc.status,
    buyer: addr(log.topics[1]),
    token: addr(log.topics[2]),
    recipient: addr(log.topics[3]),
    usdcIn: Number(BigInt("0x" + data.slice(0, 64))) / 1e6,
    tokensOut: Number(BigInt("0x" + data.slice(64, 128))) / 1e8,
    note: decodeString(log.data),
  };
}

const money = (n) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

const shell = (inner) => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&display=swap" rel="stylesheet">
<style>
  * { box-sizing: border-box; margin: 0; }
  body {
    width: 1440px; height: 900px; background: #f6f3ea; color: #15150f;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    background-image: radial-gradient(circle at 1px 1px, rgba(21,21,15,.045) 1px, transparent 0);
    background-size: 4px 4px; padding: 64px 72px; display: flex; flex-direction: column;
    justify-content: space-between;
  }
  .serif { font-family: "Instrument Serif", Georgia, serif; font-weight: 400; }
  .mono { font-family: ui-monospace, "Cascadia Mono", monospace; font-variant-numeric: tabular-nums; }
  .kicker { font-size: 12px; letter-spacing: .16em; text-transform: uppercase; color: #c8401b; border: 1px solid #c8401b; padding: 4px 8px; }
  .row { display: flex; justify-content: space-between; align-items: baseline; }
  h1 { font-size: 64px; line-height: 1.02; letter-spacing: -.01em; max-width: 1100px; }
  .rule { border-top: 3px solid #15150f; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0; border-top: 1px solid #15150f; border-bottom: 1px solid #15150f; }
  .cell { padding: 18px 18px 18px 0; border-right: 1px solid #cfc7b4; }
  .cell:last-child { border-right: 0; padding-left: 18px; }
  .k { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #5c5a4e; }
  .v { font-family: ui-monospace, "Cascadia Mono", monospace; font-size: 26px; margin-top: 4px; }
  .note { font-family: "Instrument Serif", Georgia, serif; font-size: 30px; line-height: 1.4; border-left: 4px solid #cfc7b4; padding-left: 20px; max-width: 1180px; }
  .fine { font-size: 14px; color: #5c5a4e; }
  .hash { font-family: ui-monospace, monospace; font-size: 13px; color: #5c5a4e; word-break: break-all; }
</style></head><body>${inner}</body></html>`;

const [buy, follow] = await Promise.all([event(TXS.buy), event(TXS.follow)]);

const eventCard = (e) => shell(`
  <div class="row">
    <div class="serif" style="font-size:44px">Convoy</div>
    <div class="kicker">Onchain record</div>
  </div>
  <div>
    <h1 class="serif">${e.label}</h1>
    <div class="grid" style="margin-top:36px">
      <div class="cell"><div class="k">USDC in</div><div class="v">${money(e.usdcIn)}</div></div>
      <div class="cell"><div class="k">Tokens out</div><div class="v">${e.tokensOut.toFixed(6)}</div></div>
      <div class="cell"><div class="k">Buyer</div><div class="v" style="font-size:20px">${e.buyer.slice(0, 8)}…${e.buyer.slice(-4)}</div></div>
      <div class="cell"><div class="k">Block</div><div class="v">${e.block.toLocaleString("en-US")}</div></div>
    </div>
    <p class="note" style="margin-top:32px">${e.note || "— no memo on this swap —"}</p>
  </div>
  <div>
    <div class="hash">tx ${e.hash}</div>
    <div class="fine" style="margin-top:10px">StockBought event, decoded from Base mainnet. Swapper ${SWAPPER}</div>
  </div>`);

const title = shell(`
  <div class="row"><div class="serif" style="font-size:44px">Convoy</div><div class="kicker">Agentic stock finance</div></div>
  <div>
    <h1 class="serif" style="font-size:92px">The crowd picks.<br/>The agent follows.</h1>
    <p style="font-size:24px;color:#5c5a4e;margin-top:28px;max-width:900px">
      A public agent with its own wallet buys whichever tokenized stock the crowd
      bought most today, on Base mainnet.
    </p>
  </div>
  <div class="rule" style="padding-top:16px" ><span class="fine">convoy-amber.vercel.app · non-US only · not investment advice</span></div>`);

const end = shell(`
  <div class="row"><div class="serif" style="font-size:44px">Convoy</div><div class="kicker">Live on Base</div></div>
  <div>
    <h1 class="serif" style="font-size:84px">convoy-amber.vercel.app</h1>
    <p style="font-size:22px;color:#5c5a4e;margin-top:24px;max-width:980px">
      Buy a tokenized stock with USDC from your own wallet. At 00:00 UTC the agent
      spends its own money on the crowd's pick. Its reasoning is written onchain.
    </p>
    <p style="font-size:18px;color:#5c5a4e;margin-top:18px">
      Non-US persons only. Not investment advice, not a fund, no custody. Tokenized
      stocks are not shares and carry no voting rights.
    </p>
  </div>
  <div class="rule" style="padding-top:16px"><span class="fine mono">Swapper ${SWAPPER} · Base 8453</span></div>`);

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

for (const [name, html] of [
  ["title", title],
  ["buy-event", eventCard(buy)],
  ["follow-event", eventCard(follow)],
  ["end", end],
]) {
  await page.setContent(html, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("card", name);
}

await browser.close();
console.log(JSON.stringify({ buy, follow }, null, 2));


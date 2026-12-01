const url = "https://base-rpc.publicnode.com";
async function rpc(m, p) { const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }) }); const j = await r.json(); return j.result ?? j.error; }
const kvUrl = (await (await fetch("http://localhost:3000/api/market")).json()).stocks.length;
return { stocks: kvUrl };

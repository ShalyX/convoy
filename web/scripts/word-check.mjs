const RPC = "https://base-rpc.publicnode.com";
const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionReceipt", params: ["0x3e088373ffe732fab1f8d3f1e7cc025f3d8851b15389e5e68a15aa881e124442"] }) });
const j = await res.json();
const log = j.result.logs.find((l) => l.address.toLowerCase() === "0x32460024ea134c5304a3b5556f91b32c8a73f995");
const body = log.data.slice(2);
for (let i = 0; i < 5; i++) console.log(i, body.slice(i*64, i*64+64));
console.log("len at w3:", parseInt(body.slice(192, 256), 16));

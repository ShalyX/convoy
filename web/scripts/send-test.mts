import { createPublicClient, createWalletClient, http, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { readFileSync } from "node:fs";
const key = JSON.parse(readFileSync(".data/demo-wallet.json", "utf8")).privateKey;
const account = privateKeyToAccount(key);
const rpcUrl = "https://mainnet.base.org";
const pub = createPublicClient({ chain: base, transport: http(rpcUrl) });
const wallet = createWalletClient({ account, chain: base, transport: http(rpcUrl) });
const block = await pub.getBlock({ blockTag: "latest" });
const nonce = await pub.getTransactionCount({ address: account.address });
const gas = 60000n;
const maxPriorityFeePerGas = 1_000_000n;
const maxFeePerGas = (block.baseFeePerGas ?? 10_000_000n) * 3n + maxPriorityFeePerGas;
const signed = await wallet.signTransaction({
  to: "0x32460024EA134C5304a3B5556f91b32C8A73f995",
  data: "0x",
  value: 0n, gas, nonce, chainId: 8453, maxFeePerGas, maxPriorityFeePerGas,
});
console.log("signed type", typeof signed, "len", signed.length, signed.slice(0, 20));
const res = await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: [signed] }) });
console.log("status", res.status, JSON.stringify(await res.json()).slice(0, 300));

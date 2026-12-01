import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { readFileSync } from "node:fs";
const key = JSON.parse(readFileSync(".data/demo-wallet.json", "utf8")).privateKey;
const account = privateKeyToAccount(key);
const rpcUrl = "https://mainnet.base.org";
const pub = createPublicClient({ chain: base, transport: http(rpcUrl) });
const wallet = createWalletClient({ account, chain: base, transport: http(rpcUrl) });
const block = await pub.getBlock({ blockTag: "latest" });
const maxPriorityFeePerGas = 10_000_000n; // 0.01 gwei, 10x the stuck tx
const maxFeePerGas = (block.baseFeePerGas ?? 10_000_000n) * 4n + maxPriorityFeePerGas;
const signed = await wallet.signTransaction({
  to: account.address, value: 0n, gas: 21000n, nonce: 0, chainId: 8453, maxFeePerGas, maxPriorityFeePerGas,
});
const res = await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: [signed] }) });
const j: any = await res.json();
console.log(JSON.stringify(j).slice(0, 240));
if (j.result) {
  const rc = await pub.waitForTransactionReceipt({ hash: j.result });
  console.log("mined", rc.status, "block", Number(rc.blockNumber));
}
console.log("nonce now", await pub.getTransactionCount({ address: account.address }));

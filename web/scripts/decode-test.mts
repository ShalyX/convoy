import { createPublicClient, http, decodeEventLog } from "viem";
import { base } from "viem/chains";
import { SWAPPER_ABI } from "../lib/chain.ts";
const pub = createPublicClient({ chain: base, transport: http("https://base-rpc.publicnode.com") });
const rc = await pub.getTransactionReceipt({ hash: "0x869d9548f67cda1176bdbc407bf2f77134f0165e3d017edb7c73a2f605897d28" });
for (const l of rc.logs) {
  if (l.address.toLowerCase() !== "0x32460024EA134C5304a3B5556f91b32C8A73f995".toLowerCase()) continue;
  try {
    const d = decodeEventLog({ abi: SWAPPER_ABI, data: l.data, topics: l.topics });
    console.log(JSON.stringify({ eventName: d.eventName, args: d.args }, (k, v) => typeof v === "bigint" ? v.toString() : v, 2));
  } catch (e) { console.log("DECODE ERR", e.shortMessage || e.message); }
}

// Copies the local verified record into the production KV so the live site shows
// the same real buys and decisions. Run from web/.
import { readFileSync } from "node:fs";
const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^"(.*)"$/, "$1").trim();
}
const url = env.KV_REST_API_URL;
const token = env.KV_REST_API_TOKEN;
if (!url || !token) throw new Error("no kv");
const state = JSON.parse(readFileSync(".data/store.json", "utf8"));
const res = await fetch(url, {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify(["SET", "follow:state", JSON.stringify(state)]),
});
console.log("set", res.status, JSON.stringify(await res.json()).slice(0, 120));
console.log("buys", state.buys.length, "decisions", state.decisions.length);

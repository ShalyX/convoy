import { readFileSync } from "node:fs";
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1").trim();
}
const { runAgent } = await import("../lib/agent.ts");
const d = await runAgent("cron");
console.log(JSON.stringify({ trigger: "cron", day: d.day, status: d.status, symbol: d.symbol, reasoning: d.reasoning }, null, 2));
const m = await runAgent("manual");
console.log(JSON.stringify({ trigger: "manual", day: m.day, status: m.status, reasoning: m.reasoning.slice(0, 90) }, null, 2));

import { readFileSync } from "node:fs";
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const { askLlm, buildPrompt, llmStatus } = await import("../lib/llm.ts");
console.log("status", JSON.stringify(llmStatus()));
const prompt = buildPrompt({
  candidates: [
    { symbol: "NVDAc", name: "NVIDIA", sector: "Semiconductors", crowdBuys: 3, crowdUsd: 14.5, change24h: 1.8, liquidityUsd: 92000 },
    { symbol: "AAPLc", name: "Apple", sector: "Hardware", crowdBuys: 1, crowdUsd: 5, change24h: -0.4, liquidityUsd: 61000 },
    { symbol: "TSLAc", name: "Tesla", sector: "Autos", crowdBuys: 0, crowdUsd: 0, change24h: 3.1, liquidityUsd: 40000 },
  ],
  budgetUsd: 2,
  day: "2026-12-01",
});
const t0 = Date.now();
try {
  const r = await askLlm(prompt);
  console.log("ms", Date.now() - t0);
  console.log(JSON.stringify(r.verdict, null, 2));
} catch (e) {
  console.log("FAIL", (e as Error).message);
}

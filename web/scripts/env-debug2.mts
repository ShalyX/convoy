import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
console.log("key", process.env.LLM_API_KEY?.slice(0, 10), "provider env", process.env.LLM_PROVIDER, "gemini", process.env.GEMINI_API_KEY?.length, "openai", process.env.OPENAI_API_KEY?.length);
const mod = await import("../lib/llm.ts");
console.log("status", JSON.stringify(mod.llmStatus()));
console.log("resolve", JSON.stringify(mod.resolveProvider()));

import { readFileSync } from "node:fs";
const raw = readFileSync(".env.local", "utf8");
const line = raw.split(/\r?\n/).find((l) => l.startsWith("LLM_API_KEY="));
console.log("line json:", JSON.stringify(line?.slice(0, 24)));
console.log("env before:", JSON.stringify(process.env.LLM_API_KEY?.slice(0, 12)));
for (const l of raw.split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
console.log("env after:", JSON.stringify(process.env.LLM_API_KEY?.slice(0, 12)), "len", process.env.LLM_API_KEY?.length);
console.log("startsWith sk-or-:", process.env.LLM_API_KEY?.startsWith("sk-or-"));

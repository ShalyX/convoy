import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
async function tryOpenRouter(model: string, maxTokens: number) {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.LLM_API_KEY}` },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      temperature: 0.4,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: 'Return ONLY minified JSON: {"symbol":"NVDAc","usd":1.5,"confidence":0.6,"thesis":"...","risk":"..."}' },
        { role: "user", content: "Crowd: NVDAc 3 buys $14, AAPLc 1 buy $5. Budget $2. Pick one." },
      ],
    }),
  });
  const j: any = await res.json();
  return { model, maxTokens, status: res.status, content: j?.choices?.[0]?.message?.content?.slice(0, 220) ?? null, err: j?.error?.message?.slice(0, 160) ?? null, usage: j?.usage };
}
console.log(JSON.stringify(await tryOpenRouter("openai/gpt-5-mini", 1500), null, 2));
console.log(JSON.stringify(await tryOpenRouter("deepseek/deepseek-chat", 500), null, 2));
async function tryFireworks(model: string) {
  const res = await fetch("https://api.fireworks.ai/inference/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model, max_tokens: 300, messages: [{ role: "user", content: "Say OK" }] }),
  });
  const j: any = await res.json();
  return { model, status: res.status, content: j?.choices?.[0]?.message?.content?.slice(0, 80) ?? null, err: j?.error?.message?.slice(0, 160) ?? null };
}
console.log(JSON.stringify(await tryFireworks("accounts/fireworks/models/gpt-oss-120b"), null, 2));

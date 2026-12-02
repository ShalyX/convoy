#!/usr/bin/env node
/**
 * Wires a Reown (WalletConnect Cloud) project ID into the app.
 *
 *   node scripts/set-wc-project-id.mjs <project-id>
 *
 * Writes it to .env.local for local dev, pushes it to Vercel production, and
 * redeploys. The ID is a public build-time value (NEXT_PUBLIC_*), not a secret:
 * it only names the relay project the browser talks to.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const KEY = "NEXT_PUBLIC_WC_PROJECT_ID";

const id = (process.argv[2] || "").trim();
if (!/^[a-f0-9]{32}$/i.test(id)) {
  console.error(
    `Expected a 32-character hex project ID, got: ${id || "(nothing)"}\n` +
      "Get one at https://cloud.reown.com → Create project → copy the Project ID.",
  );
  process.exit(1);
}

// Local dev
const envPath = join(root, ".env.local");
const current = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
const next = current.match(new RegExp(`^${KEY}=.*$`, "m"))
  ? current.replace(new RegExp(`^${KEY}=.*$`, "m"), `${KEY}=${id}`)
  : `${current.replace(/\s*$/, "")}\n${KEY}=${id}\n`;
writeFileSync(envPath, next);
console.log(`.env.local updated`);
console.log(`${KEY}=${id}`);

// Vercel production. `env rm` fails when the var is absent; that is fine.
const vercel = (args) => {
  try {
    return execFileSync("npx", ["vercel", ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      shell: true,
    });
  } catch (err) {
    return `${err.stdout || ""}${err.stderr || ""}`;
  }
};

console.log(vercel(["env", "rm", KEY, "production", "--yes"]).trim());
const add = execFileSync(
  "npx",
  ["vercel", "env", "add", KEY, "production"],
  { cwd: root, input: `${id}\n`, encoding: "utf8", shell: true },
);
console.log(add.trim());

console.log("\nNow redeploy so the value is inlined into the client bundle:");
console.log("  npx vercel --prod --yes");

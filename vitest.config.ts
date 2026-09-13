import { defineConfig } from "vitest/config";
import path from "path";
import { existsSync, readFileSync } from "fs";

function loadEnvLocal(): Record<string, string> {
  const file = path.resolve(__dirname, ".env.local");
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
  return out;
}

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Mainnet read-only checks need the local env (RPC key, platform id).
    env: loadEnvLocal(),
  },
  resolve: {
    alias: { "@": path.resolve(__dirname) },
  },
});

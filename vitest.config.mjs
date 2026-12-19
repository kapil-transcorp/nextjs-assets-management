import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const __dirname = dirname(fileURLToPath(import.meta.url));

function wasmModulePlugin() {
  return {
    name: "prisma-wasm-module",
    enforce: "pre",
    load(id) {
      if (!id.endsWith(".wasm?module")) return null;
      const filePath = id.slice(0, -"?module".length);
      // Verify file exists and return a compiled WebAssembly.Module for Node Vitest
      readFileSync(filePath);
      return `import { readFileSync } from "node:fs";
export default new WebAssembly.Module(readFileSync(${JSON.stringify(filePath)}));`;
    },
  };
}

export default defineConfig({
  plugins: [wasmModulePlugin()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    setupFiles: ["dotenv/config"],
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});

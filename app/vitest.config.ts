import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const rootDir = import.meta.dirname;

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      react: path.resolve(rootDir, "node_modules/react"),
      "react-dom": path.resolve(rootDir, "node_modules/react-dom"),
      "react-aria-components": path.resolve(
        rootDir,
        "node_modules/react-aria-components",
      ),
    },
  },
  test: {
    include: ["app/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    css: false,
    setupFiles: ["./vitest.setup.ts"],
  },
});

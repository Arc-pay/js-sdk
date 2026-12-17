import { defineConfig } from "tsup";

const cdn = process.env.BUILD === "cdn";

export default defineConfig(
  cdn
    ? {
        entry: { arcpay: "src/index.ts", "arcpay.fields": "src/fields.ts" },
        format: ["iife"],
        globalName: "ArcPay",
        outDir: "dist/cdn",
        clean: true,
        minify: true,
        sourcemap: true,
        treeshake: true,
        target: "es2018",
      }
    : {
        entry: [
          "src/index.ts",
          "src/react/index.ts",
          "src/server/index.ts",
          "src/server/browser.ts",
        ],
        format: ["esm", "cjs"],
        // The .d.ts bundle runs on TypeScript 6 (the `typescript` alias; 7.0 has no JS API).
        // tsup 8 always passes the deprecated `baseUrl` to it, which TypeScript 6 rejects.
        dts: { compilerOptions: { ignoreDeprecations: "6.0" } },
        clean: true,
        sourcemap: true,
        treeshake: true,
        splitting: false,
        target: "es2018",
        minify: true,
        external: ["react"],
        outExtension({ format }) {
          return { js: format === "esm" ? ".mjs" : ".cjs" };
        },
      },
);

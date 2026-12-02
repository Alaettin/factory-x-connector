import { readFileSync } from "node:fs";
import { build } from "esbuild";

const { version } = JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8"));

/**
 * Der Server wird gebuendelt: ein Einstiegspunkt, kein tsc-Ausgabebaum im Abbild.
 * Fastify bleibt extern, weil es Plugins dynamisch nachlaedt.
 */
await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outfile: "dist/index.js",
  sourcemap: true,
  define: { __APP_VERSION__: JSON.stringify(version) },
  external: ["fastify", "@fastify/*"],
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
});

console.log("Server gebaut: dist/index.js");

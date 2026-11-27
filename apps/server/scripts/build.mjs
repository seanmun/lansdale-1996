// Bundles the server and the workspace packages it uses into dist/index.js.
// npm dependencies stay external and are loaded from node_modules at runtime.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

await build({
  entryPoints: [here("../src/index.ts")],
  outfile: here("../dist/index.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  alias: {
    "@lansdale/shared": here("../../../packages/shared/src/index.ts"),
    "@lansdale/world": here("../../../packages/world/src/index.ts"),
  },
  logLevel: "info",
});

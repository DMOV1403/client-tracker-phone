import { defineConfig, type Plugin } from "vite";
import preact from "@preact/preset-vite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// The built app talks to one place only: GitHub's API, for the optional automatic
// backup (encrypted on the phone first). Every other network request is forbidden. Added to the built page only,
// because the dev server needs its own live-reload connection.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; " +
  "connect-src https://api.github.com; font-src 'self'; manifest-src 'self'; worker-src 'self'; " +
  "object-src 'none'; base-uri 'none'; form-action 'none'";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const ICONS = ["icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];

/** Writes sw.js with the exact list of built files and a version taken from their content. */
function serviceWorker(): Plugin {
  return {
    name: "service-worker",
    apply: "build",
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith(".map") && f !== "index.html").sort();
      const assets = [...files, "manifest.webmanifest", ...ICONS].map((f) => `./${f}`);
      const hash = createHash("sha256");
      for (const f of Object.keys(bundle).sort()) {
        const b = bundle[f];
        hash.update(f);
        hash.update(b.type === "chunk" ? b.code : typeof b.source === "string" ? b.source : Buffer.from(b.source));
      }
      hash.update(readFileSync("sw.template.js"));
      for (const f of ["manifest.webmanifest", ...ICONS]) hash.update(readFileSync(`public/${f}`));
      const version = hash.digest("hex").slice(0, 10);
      const sw = readFileSync("sw.template.js", "utf8").replace("__VERSION__", version).replace("__ASSETS__", JSON.stringify(assets));
      this.emitFile({ type: "asset", fileName: "sw.js", source: sw });
    },
  };
}

export default defineConfig({
  base: "./", // works from any folder, e.g. a GitHub Pages sub-path
  clearScreen: false,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5180, strictPort: true },
  preview: { port: 5181, strictPort: true },
  build: { target: "safari16", outDir: "dist", assetsInlineLimit: 0 },
  plugins: [
    preact(),
    serviceWorker(),
    {
      name: "csp-on-build",
      apply: "build",
      transformIndexHtml: (html) =>
        html.replace("<head>", `<head>\n  <meta http-equiv="Content-Security-Policy" content="${CSP}">`),
    },
  ],
});

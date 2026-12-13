import { defineConfig } from "vite";

// The built app talks to nobody: this policy forbids every network request
// from the page and allows only its own files. Added to the built page only,
// because the dev server needs its own live-reload connection.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; " +
  "connect-src 'none'; font-src 'self'; manifest-src 'self'; worker-src 'self'; " +
  "object-src 'none'; base-uri 'none'; form-action 'none'";

export default defineConfig({
  base: "./", // works from any folder, e.g. a GitHub Pages sub-path
  clearScreen: false,
  server: { port: 5180, strictPort: true },
  build: { target: "safari16", outDir: "dist" },
  plugins: [
    {
      name: "csp-on-build",
      apply: "build",
      transformIndexHtml: (html) =>
        html.replace("<head>", `<head>\n  <meta http-equiv="Content-Security-Policy" content="${CSP}">`),
    },
  ],
});

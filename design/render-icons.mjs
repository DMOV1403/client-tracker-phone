import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
await p.goto(new URL("./icon.html", import.meta.url).href);
for (const [name, size] of [["icon-512", 512], ["icon-192", 192], ["apple-touch-icon", 180]]) {
  await p.setViewportSize({ width: size, height: size });
  await p.evaluate((s) => { const i = document.getElementById("i"); i.setAttribute("width", s); i.setAttribute("height", s); }, size);
  await p.screenshot({ path: fileURLToPath(new URL(`../public/icons/${name}.png`, import.meta.url)), omitBackground: false });
}
await b.close();

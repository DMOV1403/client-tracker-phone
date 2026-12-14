declare const process: { argv: string[] };
import { webkit, devices } from "@playwright/test";
import { seedData } from "./seed";
const URL = "http://127.0.0.1:5181/";
const scheme = (process.argv[2] as "light" | "dark") ?? "light";
const b = await webkit.launch();
const ctx = await b.newContext({ ...devices["iPhone 15"], colorScheme: scheme });
const p = await ctx.newPage();
const errs: string[] = [];
p.on("pageerror", (e) => errs.push(String(e)));
p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 30) + JSON.stringify(m.location())));
await p.goto(URL);
await p.waitForSelector(".page");
const data = seedData();
await p.evaluate(async (d) => {
  const db: IDBDatabase = await new Promise((ok) => { const r = indexedDB.open("client-tracker", 2); r.onsuccess = () => ok(r.result); });
  const tx = db.transaction(["clients", "trips"], "readwrite");
  d.clients.forEach((c) => tx.objectStore("clients").put(c));
  d.trips.forEach((t) => tx.objectStore("trips").put(t));
  await new Promise((ok) => (tx.oncomplete = ok));
  db.close();
}, data);
await p.reload();
await p.waitForSelector(".page");
console.log("before shots", errs.length);
for (const [name, hash] of [["today", "#/"], ["trips", "#/trips"], ["trip", "#/trip/t-lisbon-000001"], ["clients", "#/clients"], ["client", "#/client/c-anna-weber-01"], ["more", "#/more"]]) {
  await p.evaluate((h) => (location.hash = h), hash);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `shots/${scheme}-${name}.png`, caret: "initial" });
  console.log(name, "errors so far", errs.length);
  if (name === "trip") {
    for (const n of [2, 3, 4]) {
      await p.evaluate(() => document.querySelector(".screen")!.scrollBy(0, 640));
      await p.waitForTimeout(300);
      await p.screenshot({ path: `shots/${scheme}-trip-${n}.png`, caret: "initial" });
    }
  }
}
await p.evaluate(() => (location.hash = "#/"));
await p.waitForTimeout(500);
await p.getByRole("button", { name: "New trip" }).first().click();
await p.waitForTimeout(500);
await p.screenshot({ path: `shots/${scheme}-new.png`, caret: "initial" });
console.log("errors:", errs.length ? errs : "none");
await b.close();

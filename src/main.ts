import * as db from "./db";
import type { Client, Task } from "./db";

const app = document.querySelector<HTMLDivElement>("#app")!;

// ---------------------------------------------------------------- helpers

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Booking numbers match with or without spaces and dashes: "VT 482913" = "vt-482913". */
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function age(iso: string): string {
  const d = Math.floor((+new Date(new Date().toDateString()) - +new Date(new Date(iso).toDateString())) / 86_400_000);
  return isNaN(d) ? "" : d <= 0 ? "today" : `${d}d`;
}

let toastTimer = 0;
function toast(msg: string) {
  const t = document.querySelector<HTMLDivElement>("#toast")!;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove("show"), 2400);
}

const openCount = (c: Client) => c.tasks.filter((t) => !t.done).length;

function go(hash: string) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

let askedToKeep = false;
async function saveClient(c: Client) {
  await db.save(c);
  if (!askedToKeep) {
    askedToKeep = true;
    db.keepData();
  }
}

// ---------------------------------------------------------------- list

function listView() {
  document.title = "Clients";
  const clients = db.list().sort((a, b) => b.updated.localeCompare(a.updated));
  app.innerHTML = `
  <header class="bar">
    <h1>Clients</h1>
    <a class="bar-btn" href="#/backup">Backup</a>
  </header>
  <main class="page with-footer">
    <search>
      <label class="visually-hidden" for="q">Search clients</label>
      <input type="search" id="q" placeholder="Search name, booking or destination" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">
    </search>
    <ul class="clients" id="list"></ul>
  </main>
  <footer class="footer"><a class="primary block" href="#/new">New client</a></footer>`;
  const q = document.querySelector<HTMLInputElement>("#q")!;
  const ul = document.querySelector<HTMLUListElement>("#list")!;
  const draw = () => {
    const term = squash(q.value);
    const rows = term ? clients.filter((c) => [c.name, c.booking, c.destination].some((f) => squash(f).includes(term))) : clients;
    ul.innerHTML = rows.length
      ? rows
          .map((c) => {
            const n = openCount(c);
            return `<li><a class="client-row" href="#/c/${encodeURIComponent(c.id)}">
              <span class="row-top"><span class="name">${esc(c.name || "Unnamed client")}</span>${c.booking ? `<span class="code" translate="no">${esc(c.booking)}</span>` : ""}</span>
              <span class="row-sub"><span>${esc(c.destination || "No destination yet")}</span><span class="count">${n ? `${n} open` : "All done"}</span></span>
            </a></li>`;
          })
          .join("")
      : `<li class="empty">${clients.length ? "No client matches" : "No clients yet. Tap New client to add the first one."}</li>`;
  };
  q.oninput = draw;
  draw();
}

// ---------------------------------------------------------------- client

function clientView(id: string) {
  const c = db.get(id);
  if (!c) return go("#/");
  document.title = c.name || "Client";
  app.innerHTML = `
  <header class="bar">
    <a class="bar-btn back" href="#/" aria-label="Back to clients">Clients</a>
    <a class="bar-btn" href="#/c/${encodeURIComponent(c.id)}/edit">Edit</a>
  </header>
  <main class="page">
    <section class="ticket" aria-label="Client">
      <div class="ticket-main">
        <div class="label">Client</div>
        <h1>${esc(c.name || "Unnamed client")}</h1>
        <div class="label">Destination</div>
        <div class="dest">${esc(c.destination || "Not set")}</div>
      </div>
      <div class="ticket-stub">
        <div class="label">Booking</div>
        <div class="code big" translate="no">${c.booking ? esc(c.booking) : `<span class="none">None yet</span>`}</div>
      </div>
    </section>

    <h2 id="tasks-h">Tasks <span class="count" id="task-count"></span></h2>
    <form class="add" id="add-task" aria-labelledby="tasks-h">
      <label class="visually-hidden" for="task-text">New task</label>
      <input type="text" id="task-text" name="text" placeholder="Add a task" autocomplete="off" enterkeyhint="done" maxlength="500">
      <button type="submit">Add</button>
    </form>
    <ul class="tasks" id="open-tasks"></ul>
    <details class="done-tasks" id="done-wrap"><summary id="done-sum"></summary><ul class="tasks" id="done-tasks"></ul></details>

    <h2><label for="notes">Notes and questions</label></h2>
    <textarea id="notes" rows="8" placeholder="Anything to remember, or to ask the client" maxlength="100000">${esc(c.notes)}</textarea>
    <p class="saved" id="saved" aria-live="polite"></p>
  </main>`;

  const drawTasks = () => {
    const open = c.tasks.filter((t) => !t.done);
    const done = c.tasks.filter((t) => t.done).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
    const row = (t: Task) => `<li>
      <label class="check"><input type="checkbox" data-task="${esc(t.id)}" ${t.done ? "checked" : ""}><span class="text">${esc(t.text)}</span></label>
      <span class="age">${esc(age(t.created))}</span>
      <button type="button" class="icon" data-remove="${esc(t.id)}" aria-label="Remove task: ${esc(t.text)}"><span aria-hidden="true">✕</span></button>
    </li>`;
    document.querySelector("#open-tasks")!.innerHTML = open.length ? open.map(row).join("") : `<li class="empty">Nothing to do</li>`;
    document.querySelector("#done-tasks")!.innerHTML = done.map(row).join("");
    document.querySelector("#task-count")!.textContent = open.length ? String(open.length) : "";
    const wrap = document.querySelector<HTMLDetailsElement>("#done-wrap")!;
    wrap.hidden = !done.length;
    document.querySelector("#done-sum")!.textContent = `Done (${done.length})`;
  };
  drawTasks();

  const form = document.querySelector<HTMLFormElement>("#add-task")!;
  const input = document.querySelector<HTMLInputElement>("#task-text")!;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return input.focus();
    c.tasks.push(db.newTask(text));
    input.value = "";
    await saveClient(c);
    drawTasks();
    input.focus(); // ready for the next one
  };

  const main = document.querySelector("main")!;
  main.addEventListener("change", async (e) => {
    const box = e.target as HTMLInputElement;
    if (!box.dataset.task) return;
    const t = c.tasks.find((x) => x.id === box.dataset.task);
    if (!t) return;
    t.done = box.checked;
    t.doneAt = t.done ? new Date().toISOString() : null;
    await saveClient(c);
    drawTasks();
    toast(t.done ? "Task done" : "Task reopened");
  });
  main.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-remove]");
    if (!b) return;
    const t = c.tasks.find((x) => x.id === b.dataset.remove);
    if (!t || !confirm(`Remove the task “${t.text}”?`)) return;
    c.tasks = c.tasks.filter((x) => x !== t);
    await saveClient(c);
    drawTasks();
  });

  // Notes save by themselves while typing, and again when leaving the field.
  const notes = document.querySelector<HTMLTextAreaElement>("#notes")!;
  const saved = document.querySelector<HTMLParagraphElement>("#saved")!;
  let timer = 0;
  const flush = async () => {
    clearTimeout(timer);
    if (notes.value === c.notes) return;
    c.notes = notes.value;
    await saveClient(c);
    saved.textContent = "Saved";
  };
  notes.oninput = () => {
    saved.textContent = "";
    clearTimeout(timer);
    timer = window.setTimeout(flush, 600);
  };
  notes.onblur = flush;
  pendingFlush = flush;
}

/** Save typed notes before leaving the page or when the app goes to the background. */
let pendingFlush: (() => Promise<void>) | null = null;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") pendingFlush?.();
});

// ---------------------------------------------------------------- edit / new

function editView(id: string | null) {
  const existing = id ? db.get(id) : undefined;
  if (id && !existing) return go("#/");
  const c = existing ?? db.blank();
  const isNew = !existing;
  document.title = isNew ? "New client" : "Edit client";
  app.innerHTML = `
  <header class="bar">
    <a class="bar-btn back" href="${isNew ? "#/" : `#/c/${encodeURIComponent(c.id)}`}">Cancel</a>
    <h1>${isNew ? "New client" : "Edit client"}</h1>
    <span class="bar-btn" aria-hidden="true"></span>
  </header>
  <main class="page">
    <form id="f" class="fields" aria-label="${isNew ? "New client" : "Edit client"}">
      <div class="field">
        <label for="f-name">Name <span class="req">required</span></label>
        <input type="text" id="f-name" name="name" required maxlength="200" autocomplete="off" enterkeyhint="next" value="${esc(c.name)}">
      </div>
      <div class="field">
        <label for="f-booking">Booking number</label>
        <input type="text" id="f-booking" name="booking" maxlength="100" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="next" value="${esc(c.booking)}">
      </div>
      <div class="field">
        <label for="f-dest">Destination</label>
        <input type="text" id="f-dest" name="destination" maxlength="200" autocomplete="off" enterkeyhint="done" value="${esc(c.destination)}">
      </div>
      <button class="primary block" type="submit">${isNew ? "Add client" : "Save changes"}</button>
    </form>
    ${isNew ? "" : `<button type="button" class="danger block" id="del">Delete client</button>`}
  </main>`;
  const f = document.querySelector<HTMLFormElement>("#f")!;
  const name = document.querySelector<HTMLInputElement>("#f-name")!;
  name.oninvalid = () => name.setCustomValidity("Type the client's name");
  name.oninput = () => name.setCustomValidity("");
  if (isNew) name.focus();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector<HTMLButtonElement>("button[type=submit]")!;
    if (btn.disabled) return;
    btn.disabled = true;
    const fd = new FormData(f);
    c.name = String(fd.get("name")).trim();
    c.booking = String(fd.get("booking")).trim();
    c.destination = String(fd.get("destination")).trim();
    await saveClient(c);
    toast(isNew ? "Client added" : "Saved");
    go(`#/c/${encodeURIComponent(c.id)}`);
  };
  document.querySelector<HTMLButtonElement>("#del")?.addEventListener("click", async () => {
    if (!confirm(`Delete ${c.name || "this client"} with all tasks and notes? This cannot be undone.`)) return;
    await db.remove(c.id);
    toast("Client deleted");
    go("#/");
  });
}

// ---------------------------------------------------------------- backup

function backupView() {
  document.title = "Backup";
  const n = db.list().length;
  app.innerHTML = `
  <header class="bar">
    <a class="bar-btn back" href="#/">Clients</a>
    <h1>Backup</h1>
    <span class="bar-btn" aria-hidden="true"></span>
  </header>
  <main class="page">
    <p class="lede">Everything is stored only on this phone. Nothing is sent anywhere. Save a backup file now and then, so a lost or new phone does not mean lost notes.</p>
    <button type="button" class="primary block" id="export" ${n ? "" : "disabled"}>Save backup file (${n} ${n === 1 ? "client" : "clients"})</button>
    <p class="hint">The file is not locked. Keep it somewhere private, like your own iCloud Drive.</p>
    <h2><label for="import">Restore from a backup file</label></h2>
    <input type="file" id="import" accept="application/json,.json">
    <p class="hint">Adds the clients from the file. A client in both keeps the newest version.</p>
    <h2>Remove everything</h2>
    <button type="button" class="danger block" id="wipe" ${n ? "" : "disabled"}>Delete all clients from this phone</button>
  </main>`;
  document.querySelector<HTMLButtonElement>("#export")!.onclick = async () => {
    const name = `clients-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([JSON.stringify(db.backup(), null, 1)], name, { type: "application/json" });
    // On iPhone the share sheet offers "Save to Files"; elsewhere fall back to a download.
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Client Tracker backup" });
        return;
      } catch (e) {
        if ((e as DOMException).name === "AbortError") return;
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  document.querySelector<HTMLInputElement>("#import")!.onchange = async (e) => {
    const inp = e.target as HTMLInputElement;
    const file = inp.files?.[0];
    if (!file) return;
    try {
      const changed = await db.restore(JSON.parse(await file.text()));
      toast(changed ? `Restored ${changed} ${changed === 1 ? "client" : "clients"}` : "Nothing new in that file");
      backupView();
    } catch (x) {
      toast(x instanceof SyntaxError ? "That file could not be read" : String((x as Error).message ?? x));
      inp.value = "";
    }
  };
  document.querySelector<HTMLButtonElement>("#wipe")!.onclick = async () => {
    if (!confirm("Delete every client, task and note from this phone? Save a backup first if you may need them. This cannot be undone.")) return;
    await db.removeAll();
    toast("Everything deleted");
    go("#/");
  };
}

// ---------------------------------------------------------------- router

async function render() {
  await pendingFlush?.();
  pendingFlush = null;
  window.scrollTo(0, 0);
  const h = location.hash || "#/";
  let m: RegExpMatchArray | null;
  if (h === "#/new") editView(null);
  else if (h === "#/backup") backupView();
  else if ((m = h.match(/^#\/c\/([^/]+)\/edit$/))) editView(decodeURIComponent(m[1]));
  else if ((m = h.match(/^#\/c\/([^/]+)$/))) clientView(decodeURIComponent(m[1]));
  else listView();
}

window.addEventListener("hashchange", render);

(async () => {
  try {
    await db.open();
  } catch {
    app.innerHTML = `<main class="page"><p class="lede">This browser blocked storage, so the app cannot keep clients. In Safari, turn off Private Browsing and open it again.</p></main>`;
    return;
  }
  render();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("./sw.js");
})();

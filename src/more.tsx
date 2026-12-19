import { useRef, useState } from "preact/hooks";
import { NeedsPassword, NotABackup, WrongPassword, encrypt, fileName, merge, parse, toJson, type Data, Damaged } from "./backup";
import { replaceAll, setMeta, setSync, state, toast, useStore, wipeAll } from "./store";
import { backupNow, connect, SyncError } from "./sync";
import { Confirm, Icon, Page, Row, Section, Sheet, Toggle } from "./ui";
import { NUDGE_CHOICES, setPrefs, usePrefs } from "./prefs";

const CURRENCIES = ["EUR", "CHF", "GBP", "USD", "SEK", "NOK", "DKK", "PLN", "CZK", "TRY", "AED"];

export function MoreScreen() {
  const s = useStore();
  const [exportOpen, setExportOpen] = useState(false);
  const [pending, setPending] = useState<{ text: string; name: string } | null>(null);
  const [wipe, setWipe] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);
  const [stopAuto, setStopAuto] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const age = s.lastBackup ? Math.floor((Date.now() - Date.parse(s.lastBackup)) / 86400000) : null;

  const importText = async (text: string, password?: string) => {
    let data: Data;
    try {
      data = await parse(text, password);
    } catch (e) {
      if (e instanceof NeedsPassword) return "password";
      if (e instanceof WrongPassword) return "wrong";
      if (e instanceof NotABackup) {
        toast("That file is not a Client Tracker backup");
        return "done";
      }
      if (e instanceof Damaged) {
        toast("That backup file is damaged");
        return "done";
      }
      throw e;
    }
    const m = merge({ clients: state.clients, trips: state.trips }, data);
    await replaceAll(m.data.clients, m.data.trips);
    if (data.currency && data.currency !== state.currency) await setMeta("currency", data.currency);
    toast(m.added + m.updated ? `Restored: ${m.added} new, ${m.updated} updated` : "Nothing new in that backup");
    return "done";
  };

  return (
    <Page title="More">
      <Section
        title="Automatic backup"
        footer={
          s.sync
            ? `Encrypted on this iPhone, then saved to ${s.sync.repo} on GitHub a few seconds after each change. Old backups are never deleted. On a new phone, turn this on with the same details to get everything back.`
            : "Saves an encrypted copy to your own private GitHub repository after every change, with nothing to remember. Free."
        }
      >
        {s.sync ? (
          <>
            <Row
              lead={<Icon name={s.syncError ? "shield" : "check"} />}
              title={s.syncError ? "Not backed up" : s.syncAt ? `Backed up ${ago(s.syncAt)}` : "Waiting for the first backup"}
              detail={s.syncError || undefined}
              tone={s.syncError ? "danger" : undefined}
            />
            <Row
              onClick={async () => {
                if (busy) return;
                setBusy(true);
                await backupNow();
                setBusy(false);
                toast(state.syncError ? "Backup failed" : "Backed up");
              }}
              lead={<Icon name="upload" />}
              title={busy ? "Backing up…" : "Back up now"}
            />
            <Row onClick={() => setStopAuto(true)} lead={<Icon name="x" />} title="Turn off" />
          </>
        ) : (
          <Row onClick={() => setAutoOpen(true)} lead={<Icon name="shield" />} title="Turn on automatic backup" chevron tone="accent" />
        )}
      </Section>

      <Section
        title="Backup file"
        footer={
          age === null
            ? "Your data lives only on this iPhone. If the phone is lost or the app is removed, a backup is the only copy."
            : `Last backup ${age === 0 ? "today" : `${age} day${age === 1 ? "" : "s"} ago`}. Keep one in Files or iCloud Drive, and make a new one every few weeks.`
        }
      >
        <Row onClick={() => setExportOpen(true)} lead={<Icon name="download" />} title="Save a backup" detail={`${s.clients.length} clients, ${s.trips.length} trips`} chevron />
        <Row onClick={() => file.current?.click()} lead={<Icon name="upload" />} title="Restore from a backup" detail="Adds missing items; keeps your newer changes" chevron />
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (!f) return;
            if (f.size > 20_000_000) return toast("That file is too large");
            const text = await f.text();
            if ((await importText(text)) === "password") setPending({ text, name: f.name });
          }}
        />
      </Section>

      <Reminders />

      <Section title="Settings">
        <label class="field">
          <span class="field-label">Currency</span>
          <select value={s.currency} onChange={(e) => void setMeta("currency", e.currentTarget.value)}>
            {CURRENCIES.map((c) => <option value={c}>{c}</option>)}
          </select>
        </label>
      </Section>

      <Section
        title="Privacy"
        footer={
          s.sync
            ? "The app has no account and no server of its own. The only thing it sends is the encrypted backup, and only to your GitHub repository; without the backup password nobody can read it, not even GitHub."
            : "The app has no account and no server. Nothing leaves this iPhone unless you turn on automatic backup."
        }
      >
        <Row lead={<Icon name="lock" />} title={s.sync ? "Stored on this iPhone, encrypted copy on GitHub" : "Stored only on this iPhone"} />
        <Row lead={<Icon name="shield" />} title={s.persisted ? "Protected from automatic clean-up" : "Add to Home Screen to protect your data"} detail={s.persisted ? undefined : "Safari may clear data of sites in tabs; installed apps keep it"} />
      </Section>

      <Section>
        <Row onClick={() => setWipe(true)} tone="danger" lead={<Icon name="trash" />} title="Delete all data" />
      </Section>

      <p class="version">Client Tracker · version {__APP_VERSION__}</p>

      <ExportSheet open={exportOpen} onClose={() => setExportOpen(false)} />
      <AutoBackupSheet open={autoOpen} onClose={() => setAutoOpen(false)} />
      <Confirm
        open={stopAuto}
        title="Turn off automatic backup?"
        body="New changes are no longer saved to GitHub. The backups already there stay where they are."
        action="Turn off"
        onClose={() => setStopAuto(false)}
        onConfirm={() => {
          void setSync(null);
          toast("Automatic backup is off");
        }}
      />
      <PasswordSheet
        pending={pending}
        onClose={() => setPending(null)}
        onTry={async (pw) => {
          const r = await importText(pending!.text, pw);
          if (r === "done") setPending(null);
          return r !== "wrong";
        }}
      />
      <Confirm
        open={wipe}
        title="Delete all data?"
        body={`All ${s.clients.length} clients and ${s.trips.length} trips are removed from this iPhone. This cannot be undone. Save a backup first if you may need them.`}
        action="Delete everything"
        onClose={() => setWipe(false)}
        onConfirm={async () => {
          await wipeAll();
          toast("All data deleted");
        }}
      />
    </Page>
  );
}

// Sharing must start straight from a tap. Encrypting takes a moment, so with a
// password the file is prepared first and a second tap shares it.
function shareFile(f: File, done: () => void, fail: () => void) {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [f] })) {
    navigator.share({ files: [f], title: f.name }).then(done, (e: Error) => {
      if (e.name !== "AbortError") fail();
    });
  } else {
    const url = URL.createObjectURL(f);
    Object.assign(document.createElement("a"), { href: url, download: f.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    done();
  }
}

function ExportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<File | null>(null);
  // Bumped on close, so a lock that finishes after Cancel is thrown away.
  const run = useRef(0);
  const mismatch = pw.length > 0 && pw2.length > 0 && pw !== pw2;
  const weak = pw.length > 0 && pw.length < 8;
  const close = () => {
    run.current++;
    setPw("");
    setPw2("");
    setBusy(false);
    setReady(null);
    onClose();
  };
  const finished = async () => {
    await setMeta("lastBackup", new Date().toISOString());
    toast("Backup saved");
    close();
  };
  const failed = () => toast("The backup could not be saved");
  const makeFile = (text: string) => new File([text], fileName(), { type: "application/json" });
  return (
    <Sheet
      open={open}
      title="Save a backup"
      onClose={close}
      doneLabel={busy ? "Locking…" : pw ? "Lock" : "Save"}
      doneDisabled={busy || mismatch || weak || (pw.length > 0 && pw !== pw2)}
      onDone={ready ? undefined : async () => {
        const json = toJson({ clients: state.clients, trips: state.trips, currency: state.currency });
        if (!pw) return shareFile(makeFile(json), () => void finished(), failed);
        setBusy(true);
        const mine = ++run.current;
        try {
          const file = makeFile(await encrypt(json, pw));
          if (mine === run.current) setReady(file);
        } catch {
          if (mine === run.current) failed();
        }
        if (mine === run.current) setBusy(false);
      }}
    >
      {ready ? (
        <>
          <p class="sheet-text">The backup is encrypted and ready.</p>
          <button type="button" class="btn primary wide" onClick={() => shareFile(ready, () => void finished(), failed)}>
            <Icon name="download" /> Save to Files
          </button>
        </>
      ) : (
        <>
          <p class="sheet-text">
            The share sheet opens: pick <strong>Save to Files</strong>. The file holds names, contact details and trip details.
          </p>
          <div class="group">
            <label class="field">
              <span class="field-label">Password (recommended)</span>
              <input type="password" value={pw} autoComplete="new-password" onInput={(e) => setPw(e.currentTarget.value)} />
            </label>
            {pw && (
              <label class="field">
                <span class="field-label">Repeat password</span>
                <input type="password" value={pw2} autoComplete="new-password" onInput={(e) => setPw2(e.currentTarget.value)} />
              </label>
            )}
          </div>
          <p class={`sheet-hint${mismatch || weak ? " warn" : ""}`}>
            {weak
              ? "Use at least 8 characters."
              : mismatch
                ? "The passwords are different."
                : pw
                  ? "Encrypted. Without this password the backup cannot be opened, not even by you."
                  : "Without a password anyone who gets the file can read it."}
          </p>
        </>
      )}
    </Sheet>
  );
}

function PasswordSheet({ pending, onClose, onTry }: { pending: { name: string } | null; onClose: () => void; onTry: (pw: string) => Promise<boolean> }) {
  const [pw, setPw] = useState("");
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setPw("");
    setWrong(false);
    setBusy(false);
    onClose();
  };
  return (
    <Sheet
      open={!!pending}
      title="Backup password"
      onClose={close}
      doneLabel={busy ? "Opening…" : "Open"}
      doneDisabled={!pw || busy}
      onDone={async () => {
        setBusy(true);
        const ok = await onTry(pw);
        setBusy(false);
        if (ok) close();
        else setWrong(true);
      }}
    >
      <p class="sheet-text">{pending?.name} is encrypted.</p>
      <div class="group">
        <label class="field">
          <span class="field-label">Password</span>
          <input type="password" value={pw} autoComplete="current-password" onInput={(e) => { setPw(e.currentTarget.value); setWrong(false); }} />
        </label>
      </div>
      <p class={`sheet-hint${wrong ? " warn" : ""}`} role={wrong ? "alert" : undefined}>{wrong ? "Wrong password." : " "}</p>
    </Sheet>
  );
}

function ago(iso: string): string {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

function AutoBackupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [repo, setRepo] = useState("");
  const [token, setToken] = useState("");
  const [pw, setPw] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => {
    setToken("");
    setPw("");
    setError("");
    setBusy(false);
    onClose();
  };
  return (
    <Sheet
      open={open}
      title="Automatic backup"
      onClose={close}
      doneLabel={busy ? "Connecting…" : "Turn on"}
      doneDisabled={!repo || !token || !pw || busy}
      onDone={async () => {
        setBusy(true);
        setError("");
        try {
          const r = await connect({ repo, token, password: pw });
          close();
          toast(r.added + r.updated ? `Turned on. Got back ${r.added} new, ${r.updated} updated` : "Automatic backup is on");
        } catch (e) {
          setBusy(false);
          setError(e instanceof SyncError ? e.message : e instanceof NotABackup || e instanceof Damaged ? "The newest file in that repository is not a Client Tracker backup." : "Could not connect. Try again.");
        }
      }}
    >
      <p class="sheet-text">Set this up once. On a new phone, use the same three details to get everything back.</p>
      <div class="group">
        <label class="field">
          <span class="field-label">Repository</span>
          <input value={repo} placeholder="owner/name" autoCapitalize="none" autoCorrect="off" spellcheck={false} enterKeyHint="next" maxLength={140} onInput={(e) => setRepo(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="field-label">Access token</span>
          <input type="password" value={token} placeholder="github_pat_…" autoCapitalize="none" autoCorrect="off" spellcheck={false} autoComplete="off" enterKeyHint="next" maxLength={400} onInput={(e) => setToken(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="field-label">Backup password</span>
          <input type="password" value={pw} autoComplete="new-password" enterKeyHint="done" maxLength={200} onInput={(e) => setPw(e.currentTarget.value)} />
        </label>
      </div>
      <p class={`sheet-hint${error ? " warn" : ""}`} role={error ? "alert" : undefined}>
        {error || "Write the password down somewhere safe. Without it the backups cannot be opened, not even by you."}
      </p>
    </Sheet>
  );
}

function Reminders() {
  const p = usePrefs();
  const hours = Array.from({ length: 25 }, (_, h) => h);
  const label = (h: number) => (h === 24 ? "midnight" : new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));
  return (
    <Section title="Reminders" footer="Reminders show while the app is open. For an alert when it is closed, open a task and tap Add alert to Calendar.">
      <Toggle label="Unfinished tasks" detail="When a task you started is still not done" checked={p.nudgeHours > 0} onChange={(v) => setPrefs({ nudgeHours: v ? 2 : 0 })} />
      {p.nudgeHours > 0 && (
        <label class="field">
          <span class="field-label">Remind after</span>
          <select value={p.nudgeHours} onChange={(e) => setPrefs({ nudgeHours: Number(e.currentTarget.value) })}>
            {NUDGE_CHOICES.filter(Boolean).map((h) => <option value={h}>{h === 1 ? "1 hour" : `${h} hours`}</option>)}
          </select>
        </label>
      )}
      <Toggle label="Drink water" detail="Once an hour" checked={p.water} onChange={(v) => setPrefs({ water: v })} />
      <Toggle label="I love you" detail="When you open the app" checked={p.love} onChange={(v) => setPrefs({ love: v })} />
      <label class="field">
        <span class="field-label">Quiet before</span>
        <select value={p.from} onChange={(e) => setPrefs({ from: Number(e.currentTarget.value) })}>
          {hours.slice(0, 24).map((h) => <option value={h}>{label(h)}</option>)}
        </select>
      </label>
      <label class="field">
        <span class="field-label">Quiet after</span>
        <select value={p.until} onChange={(e) => setPrefs({ until: Number(e.currentTarget.value) })}>
          {hours.filter((h) => h > p.from).map((h) => <option value={h}>{label(h)}</option>)}
        </select>
      </label>
    </Section>
  );
}

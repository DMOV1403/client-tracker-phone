import { useRef, useState } from "preact/hooks";
import { NeedsPassword, NotABackup, WrongPassword, encrypt, fileName, merge, parse, toJson, type Data, Damaged } from "./backup";
import { replaceAll, setMeta, state, toast, useStore, wipeAll } from "./store";
import { Confirm, Icon, Page, Row, Section, Sheet } from "./ui";

const CURRENCIES = ["EUR", "CHF", "GBP", "USD", "SEK", "NOK", "DKK", "PLN", "CZK", "TRY", "AED"];

export function MoreScreen() {
  const s = useStore();
  const [exportOpen, setExportOpen] = useState(false);
  const [pending, setPending] = useState<{ text: string; name: string } | null>(null);
  const [wipe, setWipe] = useState(false);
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
        title="Backup"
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

      <Section title="Settings">
        <label class="field">
          <span class="field-label">Currency</span>
          <select value={s.currency} onChange={(e) => void setMeta("currency", e.currentTarget.value)}>
            {CURRENCIES.map((c) => <option value={c}>{c}</option>)}
          </select>
        </label>
      </Section>

      <Section title="Privacy" footer="The app has no account and no server. It cannot send anything anywhere: the page itself forbids network requests.">
        <Row lead={<Icon name="lock" />} title="Stored only on this iPhone" />
        <Row lead={<Icon name="shield" />} title={s.persisted ? "Protected from automatic clean-up" : "Add to Home Screen to protect your data"} detail={s.persisted ? undefined : "Safari may clear data of sites in tabs; installed apps keep it"} />
      </Section>

      <Section>
        <Row onClick={() => setWipe(true)} tone="danger" lead={<Icon name="trash" />} title="Delete all data" />
      </Section>

      <p class="version">Client Tracker · version {__APP_VERSION__}</p>

      <ExportSheet open={exportOpen} onClose={() => setExportOpen(false)} />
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

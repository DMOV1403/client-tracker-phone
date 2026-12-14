import { MAX } from "./normalize";
// "New trip" sheet: the fast path. Client, destination and booking number on one screen.

import { useEffect, useRef, useState } from "preact/hooks";
import { blankClient, blankTrip, fold, uid, type Status } from "./model";
import { clientById, saveClient, saveNew, state } from "./store";
import { go } from "./router";
import { Avatar, DateInput, Icon, Segmented, Sheet } from "./ui";

export function NewTripSheet({ open, clientId, onClose }: { open: boolean; clientId: string; onClose: () => void }) {
  const [who, setWho] = useState(""); // typed name
  const [picked, setPicked] = useState(clientId);
  const [dest, setDest] = useState("");
  const [ref, setRef] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [status, setStatus] = useState<Status>("booked");
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const destRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setWho("");
    setPicked(clientId);
    setDest("");
    setRef("");
    setStart("");
    setEnd("");
    setStatus("booked");
    setBusy(false);
    requestAnimationFrame(() => (clientId ? destRef : nameRef).current?.focus());
  }, [open, clientId]);

  const pickedClient = picked ? clientById(picked) : undefined;
  const needle = fold(who);
  const matches = !pickedClient && needle ? state.clients.filter((c) => fold(c.name).includes(needle)).slice(0, 4) : [];
  const canSave = !busy && (!!pickedClient || who.trim().length > 0);

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    const c = pickedClient ?? blankClient(who.trim());
    const t = blankTrip(c.id);
    t.destination = dest.trim();
    t.start = start;
    t.end = end && start && end < start ? "" : end;
    t.status = status;
    if (ref.trim()) t.bookings.push({ id: uid(), type: "package", supplier: "", ref: ref.trim() });
    const saved = await saveNew(c, t);
    onClose();
    go(`#/trip/${saved.id}`);
  };

  return (
    <Sheet open={open} title="New trip" onClose={onClose} onDone={save} doneLabel="Add" doneDisabled={!canSave}>
      <div class="group">
        {pickedClient ? (
          <div class="field picked">
            <span class="field-label">Client</span>
            <span class="picked-name">
              <Avatar name={pickedClient.name} />
              {pickedClient.name}
            </span>
            <button type="button" class="link-btn" onClick={() => { setPicked(""); requestAnimationFrame(() => nameRef.current?.focus()); }}>Change</button>
          </div>
        ) : (
          <label class="field">
            <span class="field-label">Client</span>
            <input ref={nameRef} type="text" maxLength={MAX.short} value={who} placeholder="Name" autoCapitalize="words" autoComplete="off" enterKeyHint="next" required onInput={(e) => setWho(e.currentTarget.value)} />
          </label>
        )}
        {matches.map((c) => (
          <button type="button" class="row tappable suggestion" onClick={() => { setPicked(c.id); setWho(""); requestAnimationFrame(() => destRef.current?.focus()); }}>
            <span class="row-lead"><Avatar name={c.name} /></span>
            <span class="row-main"><span class="row-title">{c.name}</span><span class="row-detail">Existing client</span></span>
          </button>
        ))}
        <label class="field">
          <span class="field-label">Destination</span>
          <input ref={destRef} type="text" maxLength={MAX.short} value={dest} placeholder="Mallorca, Lisbon, Norway cruise…" autoCapitalize="words" enterKeyHint="next" onInput={(e) => setDest(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="field-label">Booking number</span>
          <input class="mono" type="text" maxLength={MAX.short} value={ref} placeholder="Optional" autoCapitalize="characters" autoCorrect="off" spellcheck={false} autoComplete="off" enterKeyHint="next" onInput={(e) => setRef(e.currentTarget.value)} />
        </label>
      </div>
      <div class="group sheet-gap">
        <div class="field">
          <span class="field-label">Departure</span>
          <span class="date-wrap"><DateInput label="Departure" value={start} onChange={setStart} placeholder="Optional" /></span>
        </div>
        <div class="field">
          <span class="field-label">Return</span>
          <span class="date-wrap"><DateInput label="Return" value={end} min={start || undefined} onChange={setEnd} placeholder="Optional" /></span>
        </div>
      </div>
      <div class="sheet-gap">
        <Segmented<Status> label="Status" value={status} onChange={setStatus} options={[["inquiry", "Inquiry"], ["quoted", "Quote sent"], ["booked", "Booked"]]} />
      </div>
      <p class="sheet-hint"><Icon name="lock" /> Saved only on this iPhone.</p>
    </Sheet>
  );
}

export function NewClientSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setName("");
    setPhone("");
    setEmail("");
    requestAnimationFrame(() => ref.current?.focus());
  }, [open]);
  const dup = name.trim() && state.clients.find((c) => fold(c.name) === fold(name));
  return (
    <Sheet
      open={open}
      title="New client"
      onClose={onClose}
      doneLabel="Add"
      doneDisabled={!name.trim()}
      onDone={async () => {
        const c = blankClient(name.trim());
        c.phone = phone.trim();
        c.email = email.trim();
        const saved = await saveClient(c);
        onClose();
        go(`#/client/${saved.id}`);
      }}
    >
      <div class="group">
        <label class="field">
          <span class="field-label">Name</span>
          <input ref={ref} type="text" maxLength={MAX.short} value={name} autoCapitalize="words" autoComplete="off" enterKeyHint="next" onInput={(e) => setName(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="field-label">Phone</span>
          <input type="tel" inputMode="tel" maxLength={MAX.short} value={phone} autoComplete="off" enterKeyHint="next" onInput={(e) => setPhone(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="field-label">Email</span>
          <input type="email" inputMode="email" maxLength={MAX.short} value={email} autoCapitalize="none" autoCorrect="off" spellcheck={false} autoComplete="off" enterKeyHint="done" onInput={(e) => setEmail(e.currentTarget.value)} />
        </label>
      </div>
      {dup && (
        <p class="sheet-hint warn">
          There is already a client called <a href={`#/client/${dup.id}`} onClick={onClose}>{dup.name}</a>.
        </p>
      )}
    </Sheet>
  );
}

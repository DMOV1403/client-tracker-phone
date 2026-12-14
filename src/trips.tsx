import { MAX } from "./normalize";
import { useMemo, useRef, useState } from "preact/hooks";
import {
  BOOKING_LABEL, BOOKING_TYPES, STATUS_LABEL, balanceAmount, balanceDue, daysBetween, fold, isDay, moneyInput, newTask, parseMoney, phase,
  relDay, showDay, showMoney, showRange, today, uid, blankClient, type Booking, type BookingType, type Status, type Trip,
} from "./model";
import { clientById, deleteTrip, saveClient, saveTrip, state, toast, tripById, useStore } from "./store";
import { patchTrip, setTaskDone } from "./actions";
import { back, go } from "./router";
import { Avatar, Confirm, DateField, Empty, Icon, NoteField, Page, Row, SearchBox, Section, Segmented, Sheet, TextField, Toggle } from "./ui";

// ---------------------------------------------------------------- list

type Filter = "upcoming" | "open" | "past";

export function TripsScreen({ onNew }: { onNew: () => void }) {
  const s = useStore();
  const [filter, setFilter] = useState<Filter>("upcoming");
  const [q, setQ] = useState("");
  const now = today();
  const shown = useMemo(() => {
    const needle = fold(q);
    let list = s.trips.filter((t) => {
      if (needle) {
        const c = clientById(t.clientId);
        const hay = fold([t.destination, c?.name ?? "", ...t.travellers.map((id) => clientById(id)?.name ?? ""), ...t.bookings.flatMap((b) => [b.ref, b.supplier])].join(" "));
        return hay.includes(needle);
      }
      const p = phase(t, now);
      if (filter === "open") return t.status === "inquiry" || t.status === "quoted";
      if (filter === "past") return p === "back" || t.status === "done" || t.status === "lost";
      return t.status === "booked" && p !== "back";
    });
    const key = (t: Trip) => t.start || "9999";
    list = list.sort((a, b) => (filter === "past" && !needle ? key(b).localeCompare(key(a)) : key(a).localeCompare(key(b))));
    return list;
  }, [s.trips, s.clients, filter, q, now]);

  return (
    <Page
      title="Trips"
      action={
        <button type="button" class="bar-btn icon-btn" aria-label="New trip" onClick={onNew}>
          <Icon name="plus" />
        </button>
      }
    >
      <SearchBox value={q} onInput={setQ} placeholder="Search client, place or booking no." />
      {!q && (
        <Segmented<Filter>
          label="Show trips"
          value={filter}
          onChange={setFilter}
          options={[["upcoming", "Booked"], ["open", "Inquiries"], ["past", "Past"]]}
        />
      )}
      {shown.length ? (
        <ul class="tickets">
          {shown.map((t) => <li><TicketCard t={t} now={now} /></li>)}
        </ul>
      ) : q ? (
        <Empty icon="search" title="No trip matches">
          <p>Searched names, destinations, suppliers and booking numbers.</p>
        </Empty>
      ) : (
        <Empty icon="trips" title={filter === "open" ? "No open inquiries" : filter === "past" ? "No past trips yet" : "No booked trips"}>
          {filter === "upcoming" && <button type="button" class="btn primary" onClick={onNew}>New trip</button>}
        </Empty>
      )}
    </Page>
  );
}

function countdown(t: Trip, now: string): string {
  const p = phase(t, now);
  if (p === "travelling") return "Away";
  if (!isDay(t.start) || t.status === "lost" || t.status === "done" || p === "back") return "";
  const n = daysBetween(now, t.start);
  return n === 0 ? "Today" : n === 1 ? "1 day" : `${n} days`;
}

function TicketCard({ t, now }: { t: Trip; now: string }) {
  const c = clientById(t.clientId);
  const ref = t.bookings.find((b) => b.ref)?.ref;
  const p = phase(t, now);
  const cd = countdown(t, now);
  return (
    <a class="ticket" href={`#/trip/${t.id}`}>
      <span class="ticket-main">
        <span class="ticket-dest">{t.destination || "No destination yet"}</span>
        <span class="ticket-who">
          {c?.name ?? "Client"}
          {t.travellers.length > 0 && ` +${t.travellers.length}`}
        </span>
        <span class="ticket-meta">
          <span class={`status ${p}`}>{p === "travelling" ? "Travelling" : p === "back" ? "Back home" : STATUS_LABEL[t.status]}</span>
          {isDay(t.start) && <span>{showRange(t.start, t.end, now)}</span>}
        </span>
      </span>
      <span class="ticket-stub">
        {cd && <span class="stub-count">{cd}</span>}
        {ref && <span class="stub-ref">{ref}</span>}
      </span>
    </a>
  );
}

// ---------------------------------------------------------------- detail

export function TripScreen({ id }: { id: string }) {
  useStore();
  const t = tripById(id);
  if (!t) {
    return (
      <Page title="Trip" back="Trips">
        <Empty icon="trips" title="This trip was deleted" />
      </Page>
    );
  }
  return <TripDetail t={t} />;
}

const set = (id: string, fn: (t: Trip) => void) =>
  patchTrip(id, (t) => {
    fn(t);
    return t;
  });

function TripDetail({ t }: { t: Trip }) {
  const now = today();
  const c = clientById(t.clientId);
  const [bookingSheet, setBookingSheet] = useState<Booking | null>(null);
  const [travellerSheet, setTravellerSheet] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const p = phase(t, now);
  const cd = countdown(t, now);
  const firstRef = t.bookings.find((b) => b.ref)?.ref;

  return (
    <Page title={t.destination || "Trip"} back="Back">
      {/* The ticket: who, where, when; the stub carries the first booking number. */}
      <div class="hero-ticket">
        <div class="hero-main">
          <span class="hero-label">Passenger</span>
          <a class="hero-name" href={c ? `#/client/${c.id}` : undefined}>{c?.name ?? "Client"}</a>
          {t.travellers.length > 0 && <span class="hero-plus">+ {t.travellers.map((x) => clientById(x)?.name).filter(Boolean).join(", ")}</span>}
          <span class="hero-label">Dates</span>
          <span class="hero-dates">{isDay(t.start) ? showRange(t.start, t.end, now) : "Not set"}</span>
        </div>
        <div class="hero-stub">
          <span class="hero-label">Booking</span>
          <span class="hero-ref">{firstRef || "—"}</span>
          {cd && <span class="hero-count">{cd}</span>}
          {!cd && p !== t.status && <span class="hero-count small">{p === "back" ? "Back" : ""}</span>}
        </div>
      </div>

      <div class="status-strip">
        <Segmented<Status>
          label="Trip status"
          value={t.status}
          onChange={(v) => void set(t.id, (x) => (x.status = v))}
          options={[["inquiry", "Inquiry"], ["quoted", "Quote"], ["booked", "Booked"], ["done", "Done"], ["lost", "Lost"]]}
        />
      </div>

      <Section title="Trip">
        <TextField label="Destination" value={t.destination} autoCap="words" onSave={(v) => void set(t.id, (x) => (x.destination = v))} />
        <DateField label="Departure" value={t.start} onSave={(v) => void set(t.id, (x) => {
          x.start = v;
          if (x.end && v && x.end < v) x.end = "";
        })} />
        <DateField label="Return" value={t.end} min={t.start || undefined} onSave={(v) => void set(t.id, (x) => (x.end = v && x.start && v < x.start ? x.end : v))} />
      </Section>

      <Section
        title="Bookings"
        action={<button type="button" class="link-btn" onClick={() => setBookingSheet({ id: uid(), type: "package", supplier: "", ref: "" })}>Add</button>}
      >
        {t.bookings.length ? (
          t.bookings.map((b) => (
            <Row
              onClick={() => setBookingSheet(b)}
              title={<span class="mono">{b.ref || "No number yet"}</span>}
              detail={[BOOKING_LABEL[b.type], b.supplier].filter(Boolean).join(" · ")}
              chevron
            />
          ))
        ) : (
          <Row onClick={() => setBookingSheet({ id: uid(), type: "package", supplier: "", ref: "" })} title="Add booking number" tone="accent" lead={<Icon name="plus" />} />
        )}
      </Section>

      <Section title="Travellers" footer="Passport and ID dates of everyone here are checked against the trip dates.">
        <Row href={c ? `#/client/${c.id}` : undefined} lead={<Avatar name={c?.name ?? "?"} />} title={c?.name ?? "Client"} detail="Main contact" chevron />
        {t.travellers.map((tid) => {
          const p2 = clientById(tid);
          return p2 ? <Row href={`#/client/${tid}`} lead={<Avatar name={p2.name} />} title={p2.name} chevron /> : null;
        })}
        <Row onClick={() => setTravellerSheet(true)} title="Add traveller" tone="accent" lead={<Icon name="plus" />} />
      </Section>

      <Money t={t} now={now} />

      <Tasks t={t} now={now} />

      <Section title="Notes and questions">
        <NoteField
          label="Notes and questions"
          hideLabel
          value={t.notes}
          placeholder="Wishes, open questions, what was promised…"
          onSave={(v) => void set(t.id, (x) => (x.notes = v))}
          rows={6}
        />
      </Section>

      <Section>
        <Row onClick={() => setConfirmDelete(true)} title="Delete trip" tone="danger" lead={<Icon name="trash" />} />
      </Section>

      <BookingSheet tripId={t.id} booking={bookingSheet} onClose={() => setBookingSheet(null)} />
      <TravellerSheet t={t} open={travellerSheet} onClose={() => setTravellerSheet(false)} />
      <Confirm
        open={confirmDelete}
        title="Delete this trip?"
        body={`${t.destination || "This trip"} for ${c?.name ?? "this client"}, with its bookings, payments, tasks and notes. The client stays.`}
        action="Delete trip"
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          const copy = structuredClone(t);
          await deleteTrip(t.id);
          back();
          toast("Trip deleted", () => void saveTrip(copy));
        }}
      />
    </Page>
  );
}

function MoneyField({ label, value, onSave, placeholder }: { label: string; value: number | null; onSave: (v: number | null) => void; placeholder?: string }) {
  return (
    <TextField
      label={label}
      value={moneyInput(value)}
      display={value === null ? undefined : showMoney(value)}
      inputMode="decimal"
      autoCap="none"
      placeholder={placeholder ?? "Add amount"}
      onSave={(v) => {
        const cents = v ? parseMoney(v) : null;
        if (v && cents === null) toast("That is not an amount");
        else onSave(cents);
      }}
    />
  );
}

function Money({ t, now }: { t: Trip; now: string }) {
  const due = balanceDue(t);
  const bal = balanceAmount(t);
  const paid = (t.deposit.paid ? t.deposit.amount ?? 0 : 0) + (t.balance.paid ? bal ?? 0 : 0);
  const summary =
    t.total === null
      ? null
      : t.deposit.paid && t.balance.paid
        ? "Fully paid"
        : `${showMoney(paid)} of ${showMoney(t.total)} paid`;
  return (
    <>
      <Section title="Payments" footer={summary}>
        <MoneyField label="Trip price" value={t.total} onSave={(v) => void set(t.id, (x) => (x.total = v))} />
      </Section>
      <Section title="Deposit (Anzahlung)">
        <MoneyField label="Amount" value={t.deposit.amount} onSave={(v) => void set(t.id, (x) => (x.deposit.amount = v))} />
        <DateField label="Due" value={t.deposit.due} onSave={(v) => void set(t.id, (x) => (x.deposit.due = v))} />
        <Toggle label="Deposit paid" checked={t.deposit.paid} onChange={(v) => void set(t.id, (x) => (x.deposit.paid = v))} />
      </Section>
      <Section
        title="Final payment (Restzahlung)"
        footer={[
          t.balance.amount === null && bal !== null ? "Amount is the price minus the deposit unless you type one." : "",
          !t.balance.due && due ? `Due ${showDay(due, now)} (${relDay(due, now)}), 30 days before departure. Pick a date to change it.` : "",
        ].filter(Boolean).join(" ") || undefined}
      >
        <MoneyField label="Amount" placeholder={bal !== null ? showMoney(bal) : undefined} value={t.balance.amount} onSave={(v) => void set(t.id, (x) => (x.balance.amount = v))} />
        <DateField label="Due" value={t.balance.due} onSave={(v) => void set(t.id, (x) => (x.balance.due = v))} />
        <Toggle label="Final payment paid" checked={t.balance.paid} onChange={(v) => void set(t.id, (x) => (x.balance.paid = v))} />
      </Section>
      <Section title="Paperwork">
        <Toggle label="Sicherungsschein given" detail="Insolvency certificate, before any payment" checked={t.sicherungsschein} onChange={(v) => void set(t.id, (x) => (x.sicherungsschein = v))} />
        <label class="field">
          <span class="field-label">Travel insurance</span>
          <select value={t.insurance} onChange={(e) => void set(t.id, (x) => (x.insurance = e.currentTarget.value as Trip["insurance"]))}>
            <option value="">Not discussed</option>
            <option value="offered">Offered</option>
            <option value="taken">Taken</option>
            <option value="declined">Declined</option>
          </select>
        </label>
      </Section>
      <Section title="Commission">
        <MoneyField label="Expected" value={t.commission} onSave={(v) => void set(t.id, (x) => (x.commission = v))} />
        <Toggle label="Commission received" checked={t.commissionReceived} onChange={(v) => void set(t.id, (x) => (x.commissionReceived = v))} />
      </Section>
    </>
  );
}

function Tasks({ t, now }: { t: Trip; now: string }) {
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const open = t.tasks.filter((x) => !x.done).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || a.created.localeCompare(b.created));
  const done = t.tasks.filter((x) => x.done).sort((a, b) => b.doneAt.localeCompare(a.doneAt));
  const add = async () => {
    const v = text.trim();
    if (!v) return;
    setText("");
    setDue("");
    input.current?.focus();
    await set(t.id, (x) => void (x.tasks.length < MAX.tasks && x.tasks.push(newTask(v, due))));
  };
  return (
    <Section title={<>To do{open.length > 0 && <span class="count-chip">{open.length}</span>}</>}>
      <form
        class="task-add"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          ref={input}
          type="text"
          maxLength={MAX.task}
          value={text}
          placeholder="Add a task"
          aria-label="New task"
          enterKeyHint="done"
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <span class={`task-date${due ? " set" : ""}`}>
          <span aria-hidden="true">{due ? showDay(due, now) : <Icon name="today" />}</span>
          <input type="date" aria-label="Due date (optional)" value={due} onChange={(e) => setDue(e.currentTarget.value)} />
        </span>
        <button type="submit" class="btn small" disabled={!text.trim()}>Add</button>
      </form>
      {open.map((task) => (
        <div class="task">
          <button type="button" class="check" role="checkbox" aria-checked="false" aria-label={`Done: ${task.text}`} onClick={() => void setTaskDone(t.id, task.id, true)} />
          <span class="task-text">{task.text}</span>
          {task.due && <span class={`task-due${task.due < now ? " late-text" : ""}`}>{relDay(task.due, now)}</span>}
          <button
            type="button"
            class="icon-only"
            aria-label={`Delete task: ${task.text}`}
            onClick={async () => {
              const copy = structuredClone(task);
              await set(t.id, (x) => (x.tasks = x.tasks.filter((y) => y.id !== task.id)));
              toast("Task deleted", () => void set(t.id, (x) => x.tasks.push(copy)));
            }}
          >
            <Icon name="x" />
          </button>
        </div>
      ))}
      {done.length > 0 && (
        <details class="done-list">
          <summary>Done ({done.length})</summary>
          {done.map((task) => (
            <div class="task done">
              <button type="button" class="check on" role="checkbox" aria-checked="true" aria-label={`Not done: ${task.text}`} onClick={() => void setTaskDone(t.id, task.id, false)}>
                <Icon name="check" />
              </button>
              <span class="task-text">{task.text}</span>
            </div>
          ))}
        </details>
      )}
    </Section>
  );
}

function BookingSheet({ tripId, booking, onClose }: { tripId: string; booking: Booking | null; onClose: () => void }) {
  const [b, setB] = useState<Booking | null>(booking);
  const [last, setLast] = useState(booking);
  if (booking !== last) {
    setLast(booking);
    setB(booking);
  }
  const exists = !!booking && !!tripById(tripId)?.bookings.some((x) => x.id === booking.id);
  return (
    <Sheet
      open={!!booking}
      title={exists ? "Booking" : "New booking"}
      onClose={onClose}
      doneDisabled={!b || (!b.ref.trim() && !b.supplier.trim())}
      onDone={async () => {
        if (!b) return;
        const clean = { ...b, ref: b.ref.trim(), supplier: b.supplier.trim() };
        await set(tripId, (x) => {
          const i = x.bookings.findIndex((y) => y.id === clean.id);
          if (i >= 0) x.bookings[i] = clean;
          else if (x.bookings.length < MAX.bookings) x.bookings.push(clean);
        });
        onClose();
      }}
    >
      {b && (
        <>
          <div class="group">
            <label class="field">
              <span class="field-label">Booking number</span>
              <input class="mono" type="text" maxLength={MAX.short} value={b.ref} autoCapitalize="characters" autoCorrect="off" spellcheck={false} autoComplete="off" onInput={(e) => setB({ ...b, ref: e.currentTarget.value })} />
            </label>
            <label class="field">
              <span class="field-label">Supplier</span>
              <input type="text" maxLength={MAX.short} value={b.supplier} placeholder="TUI, Lufthansa, Hotel name…" autoCapitalize="words" onInput={(e) => setB({ ...b, supplier: e.currentTarget.value })} />
            </label>
            <label class="field">
              <span class="field-label">Type</span>
              <select value={b.type} onChange={(e) => setB({ ...b, type: e.currentTarget.value as BookingType })}>
                {BOOKING_TYPES.map((k) => <option value={k}>{BOOKING_LABEL[k]}</option>)}
              </select>
            </label>
          </div>
          {exists && (
            <div class="group sheet-gap">
              <Row
                tone="danger"
                title="Remove booking"
                onClick={async () => {
                  await set(tripId, (x) => (x.bookings = x.bookings.filter((y) => y.id !== b.id)));
                  onClose();
                }}
              />
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

function TravellerSheet({ t, open, onClose }: { t: Trip; open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const taken = new Set([t.clientId, ...t.travellers]);
  const needle = fold(q);
  const options = state.clients
    .filter((c) => !taken.has(c.id) && (!needle || fold(c.name).includes(needle)))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 50);
  const close = () => {
    setQ("");
    onClose();
  };
  const addExisting = async (id: string) => {
    await set(t.id, (x) => void (x.travellers.length < MAX.travellers && x.travellers.push(id)));
    close();
  };
  return (
    <Sheet open={open} title="Add traveller" onClose={close}>
      <SearchBox value={q} onInput={setQ} placeholder="Name" />
      <div class="group">
        {q.trim() && !state.clients.some((c) => fold(c.name) === needle) && (
          <Row
            tone="accent"
            lead={<Icon name="plus" />}
            title={`New client “${q.trim()}”`}
            onClick={async () => {
              const c = await saveClient(blankClient(q.trim()));
              await addExisting(c.id);
            }}
          />
        )}
        {options.map((c) => <Row lead={<Avatar name={c.name} />} title={c.name} onClick={() => void addExisting(c.id)} />)}
        {t.travellers.map((id) => {
          const c = clientById(id);
          return c ? (
            <Row
              lead={<Avatar name={c.name} />}
              title={c.name}
              detail="On this trip"
              trail={<span class="link-btn danger">Remove</span>}
              onClick={async () => {
                await set(t.id, (x) => (x.travellers = x.travellers.filter((y) => y !== id)));
              }}
            />
          ) : null;
        })}
      </div>
    </Sheet>
  );
}

export function openTrip(id: string) {
  go(`#/trip/${id}`);
}

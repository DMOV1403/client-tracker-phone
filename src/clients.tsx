import { useMemo, useState } from "preact/hooks";
import { STATUS_LABEL, addMonths, ageOn, fold, isDay, nextBirthday, phase, showDay, showRange, today, type Client } from "./model";
import { clientById, deleteClient, saveClient, saveTrip, toast, tripsOf, useStore } from "./store";
import { back } from "./router";
import { Avatar, Confirm, DateField, Empty, Icon, NoteField, Page, Row, SearchBox, Section, TextField } from "./ui";

export function ClientsScreen({ onNewClient }: { onNewClient: () => void }) {
  const s = useStore();
  const [q, setQ] = useState("");
  const now = today();
  const groups = useMemo(() => {
    const needle = fold(q);
    const list = s.clients
      .filter((c) => !needle || fold(`${c.name} ${c.phone} ${c.email}`).includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    const out = new Map<string, Client[]>();
    for (const c of list) {
      const letter = (c.name.normalize("NFD")[0] ?? "#").toUpperCase();
      const k = /\p{L}/u.test(letter) ? letter : "#";
      if (!out.has(k)) out.set(k, []);
      out.get(k)!.push(c);
    }
    return [...out.entries()];
  }, [s.clients, q]);

  return (
    <Page
      title="Clients"
      action={
        <button type="button" class="bar-btn icon-btn" aria-label="New client" onClick={onNewClient}>
          <Icon name="plus" />
        </button>
      }
    >
      <SearchBox value={q} onInput={setQ} placeholder="Search name, phone or email" />
      {groups.length ? (
        groups.map(([letter, list]) => (
          <Section title={letter}>
            {list.map((c) => {
              const next = tripsOf(c.id)
                .filter((t) => t.status !== "lost" && t.status !== "done" && phase(t, now) !== "back")
                .sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999"))[0];
              return (
                <Row
                  href={`#/client/${c.id}`}
                  lead={<Avatar name={c.name} />}
                  title={c.name}
                  detail={next ? [next.destination, isDay(next.start) ? showDay(next.start, now) : STATUS_LABEL[next.status]].filter(Boolean).join(" · ") : c.phone || c.email || undefined}
                  chevron
                />
              );
            })}
          </Section>
        ))
      ) : q ? (
        <Empty icon="search" title="No client matches" />
      ) : (
        <Empty icon="clients" title="No clients yet">
          <button type="button" class="btn primary" onClick={onNewClient}>New client</button>
        </Empty>
      )}
    </Page>
  );
}

const set = (c: Client, fn: (c: Client) => void) => {
  const fresh = clientById(c.id);
  if (!fresh) return;
  const next = structuredClone(fresh);
  fn(next);
  return saveClient(next);
};

export function ClientScreen({ id, onNewTrip }: { id: string; onNewTrip: (clientId: string) => void }) {
  useStore();
  const c = clientById(id);
  const [confirm, setConfirm] = useState(false);
  if (!c) {
    return (
      <Page title="Client" back="Clients">
        <Empty icon="clients" title="This client was deleted" />
      </Page>
    );
  }
  const now = today();
  const trips = tripsOf(c.id).sort((a, b) => (b.start || "9999").localeCompare(a.start || "9999"));
  const upcoming = trips.filter((t) => isDay(t.start) && t.start >= now && t.status !== "lost").map((t) => (isDay(t.end) ? t.end : t.start));
  const lastNeeded = upcoming.sort().at(-1);
  const docWarn = (exp: string) => {
    if (!isDay(exp)) return undefined;
    if (exp < now) return "Expired";
    if (lastNeeded && exp < addMonths(lastNeeded, 6)) return "Not valid 6 months after the next trip";
    return undefined;
  };
  const tel = c.phone.replace(/[^\d+]/g, "");
  const led = trips.filter((t) => t.clientId === c.id).length;

  return (
    <Page title={c.name} back="Back">
      <div class="person-head">
        <Avatar name={c.name} />
        <div class="quick">
          <a class={`quick-btn${tel ? "" : " off"}`} href={tel ? `tel:${tel}` : undefined} aria-disabled={!tel}>
            <Icon name="phone" />
            <span>Call</span>
          </a>
          <a class={`quick-btn${c.email ? "" : " off"}`} href={c.email ? `mailto:${encodeURIComponent(c.email)}` : undefined} aria-disabled={!c.email}>
            <Icon name="mail" />
            <span>Email</span>
          </a>
          <button type="button" class="quick-btn" onClick={() => onNewTrip(c.id)}>
            <Icon name="plus" />
            <span>Trip</span>
          </button>
        </div>
      </div>

      <Section title="Trips">
        {trips.length ? (
          trips.map((t) => {
            const p = phase(t, now);
            return (
              <Row
                href={`#/trip/${t.id}`}
                lead={<span class="kind depart"><Icon name="plane" /></span>}
                title={t.destination || "Trip"}
                detail={[isDay(t.start) ? showRange(t.start, t.end, now) : "", t.clientId !== c.id ? `with ${clientById(t.clientId)?.name ?? ""}` : ""].filter(Boolean).join(" · ") || undefined}
                trail={<span class={`status ${p}`}>{p === "travelling" ? "Travelling" : p === "back" ? "Back" : STATUS_LABEL[t.status]}</span>}
                chevron
              />
            );
          })
        ) : (
          <Row onClick={() => onNewTrip(c.id)} tone="accent" lead={<Icon name="plus" />} title="New trip" />
        )}
      </Section>

      <Section title="Contact">
        <TextField label="Name" required value={c.name} autoCap="words" onSave={(v) => void set(c, (x) => (x.name = v))} />
        <TextField label="Phone" type="tel" inputMode="tel" autoCap="none" value={c.phone} onSave={(v) => void set(c, (x) => (x.phone = v))} />
        <TextField label="Email" type="email" inputMode="email" autoCap="none" value={c.email} onSave={(v) => void set(c, (x) => (x.email = v))} />
      </Section>

      <Section title="Documents" footer="Many countries need a passport valid 6 months after you leave. Upcoming trips are checked against these dates.">
        <DateField label="Passport expires" value={c.passportExpiry} onSave={(v) => void set(c, (x) => (x.passportExpiry = v))} />
        {docWarn(c.passportExpiry) && <p class="field-warn">{docWarn(c.passportExpiry)}</p>}
        <DateField label="ID card expires" value={c.idExpiry} onSave={(v) => void set(c, (x) => (x.idExpiry = v))} />
        {docWarn(c.idExpiry) && <p class="field-warn">{docWarn(c.idExpiry)}</p>}
      </Section>

      <Section
        title="Birthday"
        footer={isDay(c.birthday) ? `Next: ${showDay(nextBirthday(c.birthday, now), now)}, turns ${ageOn(c.birthday, nextBirthday(c.birthday, now))}` : undefined}
      >
        <DateField label="Birthday" value={c.birthday} onSave={(v) => void set(c, (x) => (x.birthday = v))} />
      </Section>

      <Section title="Preferences">
        <NoteField label="Preferences" hideLabel rows={3} value={c.prefs} placeholder="Window seat, vegetarian, loves small hotels, budget…" onSave={(v) => void set(c, (x) => (x.prefs = v))} />
      </Section>

      <Section title="Notes">
        <NoteField label="Private notes" hideLabel value={c.notes} onSave={(v) => void set(c, (x) => (x.notes = v))} />
      </Section>

      <Section>
        <Row onClick={() => setConfirm(true)} tone="danger" lead={<Icon name="trash" />} title="Delete client" />
      </Section>

      <Confirm
        open={confirm}
        title={`Delete ${c.name}?`}
        body={led ? `This also deletes ${led === 1 ? "their trip" : `their ${led} trips`} with all payments, tasks and notes.` : "Their details and notes are deleted."}
        action="Delete"
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          const copy = structuredClone(c);
          const tripsCopy = structuredClone(tripsOf(c.id));
          await deleteClient(c.id);
          back();
          toast("Client deleted", async () => {
            await saveClient(copy);
            for (const t of tripsCopy) await saveTrip(t);
          });
        }}
      />
    </Page>
  );
}

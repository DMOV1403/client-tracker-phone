import { InstallHint } from "./install";
import { daysBetween, relDay, showDay, showRange, today, isDay, type Trip } from "./model";
import { reminders, travellingNow, unfinished, AHEAD, type Reminder, type Kind, type Unfinished } from "./reminders";
import { prefs, usePrefs } from "./prefs";
import { showDuration } from "./stats";
import { clientById, dismiss, toast, undismiss, useStore } from "./store";
import { setPaid, setTaskDone, snoozeTask } from "./actions";
import { Empty, Icon, Page, Row, Section, useTick } from "./ui";

const KIND_ICON: Record<Kind, string> = {
  task: "task",
  deposit: "money",
  balance: "money",
  depart: "plane",
  passport: "passport",
  idcard: "passport",
  birthday: "cake",
  followup: "chat",
  welcome: "home",
};

export function TodayScreen({ onNew }: { onNew: () => void }) {
  const s = useStore();
  const now = today();
  const list = reminders(s.clients, s.trips, now, s.dismissed);
  const overdue = list.filter((r) => r.date < now);
  const due = list.filter((r) => r.date === now);
  const soon = list.filter((r) => r.date > now);
  const away = travellingNow(s.trips, now);
  usePrefs();
  const nowMs = useTick();
  const stuck = unfinished(s.clients, s.trips, nowMs, prefs().nudgeHours);
  const nextTrip = s.trips
    .filter((t) => t.status === "booked" && isDay(t.start) && t.start > now)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const backupAge = s.lastBackup ? Math.floor((Date.now() - Date.parse(s.lastBackup)) / 86400000) : null;
  // With automatic backup on, only a failing backup needs her attention.
  const needsBackup = s.clients.length > 0 && (s.sync ? !!s.syncError : backupAge === null || backupAge >= 30);

  const dateLine = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <Page
      title="Today"
      sub={dateLine}
      action={
        <button type="button" class="bar-btn icon-btn" aria-label="New trip" onClick={onNew}>
          <Icon name="plus" />
        </button>
      }
    >
      <InstallHint />
      {needsBackup && (
        <a class="banner" href="#/more">
          <Icon name="shield" />
          <span>
            <strong>{s.sync ? "Automatic backup is not working" : backupAge === null ? "No backup yet" : `Last backup ${backupAge} days ago`}</strong>
            <span>{s.sync ? s.syncError : "Your clients live only on this phone. Turn on automatic backup."}</span>
          </span>
          <Icon name="chevron" />
        </a>
      )}

      {stuck.length > 0 && (
        <Section title={<span class="overdue-head">Started, not finished</span>} footer="Tick it when it's done, or snooze the reminder for an hour.">
          {stuck.map((u) => <StuckRow u={u} />)}
        </Section>
      )}

      {away.length > 0 && (
        <Section title="Travelling now">
          {away.map((t) => <AwayRow t={t} now={now} />)}
        </Section>
      )}

      {overdue.length > 0 && (
        <Section title={<span class="overdue-head">Overdue</span>}>
          {overdue.map((r) => <ReminderRow r={r} now={now} />)}
        </Section>
      )}
      {due.length > 0 && <Section title="Today">{due.map((r) => <ReminderRow r={r} now={now} />)}</Section>}
      {soon.length > 0 && <Section title={`Next ${AHEAD} days`}>{soon.map((r) => <ReminderRow r={r} now={now} />)}</Section>}

      {!list.length && !away.length && !stuck.length && (
        s.clients.length ? (
          <Empty icon="today" title="Nothing due">
            <p>No payments, tasks or departures in the next {AHEAD} days.</p>
            {nextTrip && (
              <p>
                Next departure: <a href={`#/trip/${nextTrip.id}`}>{nextTrip.destination || clientById(nextTrip.clientId)?.name}</a>, {showDay(nextTrip.start, now)}.
              </p>
            )}
          </Empty>
        ) : (
          <Empty icon="trips" title="Add your first trip">
            <p>Client, destination and booking number are enough to start. Payment dates, tasks and reminders can follow.</p>
            <button type="button" class="btn primary" onClick={onNew}>New trip</button>
          </Empty>
        )
      )}
    </Page>
  );
}

function StuckRow({ u }: { u: Unfinished }) {
  return (
    <div class="reminder late">
      <a class="reminder-main" href="#/tasks">
        <span class="kind task"><Icon name="bell" /></span>
        <span class="row-main">
          <span class="row-title">{u.text}</span>
          <span class="row-detail">{u.detail} · started {showDuration(Date.now() - Date.parse(u.startedAt))} ago</span>
        </span>
      </a>
      <button type="button" class="pill-btn" aria-label={`Snooze 1 hour: ${u.text}`} onClick={async () => { await snoozeTask(u.tripId, u.taskId, Date.now() + 3600_000); toast("Reminder in 1 hour"); }}>
        Snooze
      </button>
      <button type="button" class="tick" aria-label={`Mark done: ${u.text}`} onClick={() => void setTaskDone(u.tripId, u.taskId, true)}>
        <Icon name="check" />
      </button>
    </div>
  );
}

function AwayRow({ t, now }: { t: Trip; now: string }) {
  const c = clientById(t.clientId);
  const end = isDay(t.end) ? t.end : t.start;
  const left = daysBetween(now, end);
  return (
    <Row
      href={`#/trip/${t.id}`}
      lead={<span class="kind away"><Icon name="plane" /></span>}
      title={`${c?.name ?? "Client"} in ${t.destination || "trip"}`}
      detail={showRange(t.start, t.end, now)}
      trail={<span class="count">{left === 0 ? "back today" : `${left}d left`}</span>}
      chevron
    />
  );
}

function ReminderRow({ r, now }: { r: Reminder; now: string }) {
  const href = r.tripId ? `#/trip/${r.tripId}` : r.clientId ? `#/client/${r.clientId}` : undefined;
  const late = r.date < now;
  let action = null;
  if (r.kind === "task" && r.tripId && r.taskId) {
    const tripId = r.tripId;
    const taskId = r.taskId;
    action = (
      <button type="button" class="tick" aria-label={`Mark done: ${r.title}`} onClick={() => void setTaskDone(tripId, taskId, true)}>
        <Icon name="check" />
      </button>
    );
  } else if ((r.kind === "deposit" || r.kind === "balance") && r.tripId) {
    const tripId = r.tripId;
    const which = r.kind;
    action = (
      <button type="button" class="pill-btn" aria-label={`Mark paid: ${r.title}, ${r.detail}`} onClick={() => void setPaid(tripId, which, true)}>
        Paid
      </button>
    );
  } else if (r.dismissable) {
    action = (
      <button
        type="button"
        class="tick"
        aria-label={`Done: ${r.title}`}
        onClick={async () => {
          await dismiss(r.key);
          toast("Done", () => void undismiss(r.key));
        }}
      >
        <Icon name="check" />
      </button>
    );
  }
  return (
    <div class={`reminder${late ? " late" : ""}`}>
      <a class="reminder-main" href={href}>
        <span class={`kind ${r.kind}`}><Icon name={KIND_ICON[r.kind]} /></span>
        <span class="row-main">
          <span class="row-title">{r.title}</span>
          <span class="row-detail">
            {r.detail}
            {r.detail && " · "}
            <span class={late ? "late-text" : ""}>{relDay(r.date, now)}</span>
          </span>
        </span>
      </a>
      {action}
    </div>
  );
}

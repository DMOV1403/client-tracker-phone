// Tasks tab: every to-do from every trip in one list, with start/pause, an editor,
// a way to add a task to any trip, and the to-do numbers.

import { useEffect, useRef, useState } from "preact/hooks";
import { addDays, fold, newTask, relDay, showDay, today, type Task, type Trip } from "./model";
import { MAX } from "./normalize";
import { clientById, saveTrip, state, toast, tripById, useStore } from "./store";
import { pauseTask, patchTask, patchTrip, setTaskDone, snoozeTask, startTask } from "./actions";
import { go } from "./router";
import { taskStats, showDuration, worked } from "./stats";
import { DateInput, Empty, Icon, Page, Section, Segmented, Sheet, useTick } from "./ui";
import { downloadIcs } from "./ics";

export interface TaskRef { tripId: string; taskId: string }

const tripLabel = (t: Trip) => {
  const who = clientById(t.clientId)?.name ?? "Client";
  return t.destination ? `${who} · ${t.destination}` : who;
};

export function TasksScreen() {
  const s = useStore();
  const nowMs = useTick();
  const now = today(new Date(nowMs));
  const [view, setView] = useState<"open" | "done">("open");
  const [editing, setEditing] = useState<TaskRef | null>(null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");

  const live = s.trips.filter((t) => t.status !== "lost");
  const rows = live.flatMap((t) => t.tasks.map((task) => ({ t, task })));
  const needle = fold(q.trim());
  const match = (r: { t: Trip; task: Task }) => !needle || fold(r.task.text).includes(needle) || fold(tripLabel(r.t)).includes(needle);
  const open = rows.filter((r) => !r.task.done && match(r));
  const byDue = (a: { task: Task }, b: { task: Task }) => (a.task.due || "9999").localeCompare(b.task.due || "9999") || a.task.created.localeCompare(b.task.created);
  const groups: [string, typeof open][] = [
    ["In progress", open.filter((r) => r.task.startedAt).sort((a, b) => a.task.startedAt.localeCompare(b.task.startedAt))],
    ["Overdue", open.filter((r) => !r.task.startedAt && r.task.due && r.task.due < now).sort(byDue)],
    ["Today", open.filter((r) => !r.task.startedAt && r.task.due === now)],
    ["Upcoming", open.filter((r) => !r.task.startedAt && r.task.due > now).sort(byDue)],
    ["No date", open.filter((r) => !r.task.startedAt && !r.task.due).sort(byDue)],
  ];
  const done = rows.filter((r) => r.task.done && match(r)).sort((a, b) => b.task.doneAt.localeCompare(a.task.doneAt)).slice(0, 100);

  return (
    <Page
      title="Tasks"
      action={
        <button type="button" class="bar-btn icon-btn" aria-label="New task" onClick={() => setAdding(true)} disabled={!live.length}>
          <Icon name="plus" />
        </button>
      }
    >
      <StatsPanel trips={s.trips} nowMs={nowMs} />
      {rows.length > 0 && (
        <div class="tasks-controls">
          <Segmented label="Show" value={view} options={[["open", `To do (${rows.filter((r) => !r.task.done).length})`], ["done", "Done"]]} onChange={setView} />
          <label class="search">
            <Icon name="search" />
            <input type="search" value={q} placeholder="Search tasks" aria-label="Search tasks" autoComplete="off" enterKeyHint="search" onInput={(e) => setQ(e.currentTarget.value)} />
          </label>
        </div>
      )}
      {view === "open" &&
        groups.map(([title, list]) =>
          list.length ? (
            <Section title={<>{title === "Overdue" ? <span class="overdue-head">{title}</span> : title}<span class="count-chip">{list.length}</span></>}>
              {list.map(({ t, task }) => <TaskRow t={t} task={task} now={now} nowMs={nowMs} onOpen={() => setEditing({ tripId: t.id, taskId: task.id })} />)}
            </Section>
          ) : null,
        )}
      {view === "done" && done.length > 0 && (
        <Section title="Recently done">
          {done.map(({ t, task }) => <TaskRow t={t} task={task} now={now} nowMs={nowMs} onOpen={() => setEditing({ tripId: t.id, taskId: task.id })} />)}
        </Section>
      )}
      {!rows.length && (
        <Empty icon="task" title="No tasks yet">
          <p>Add one with + above, or from a trip. Start a task when you begin it, and you'll be reminded if it is left unfinished.</p>
        </Empty>
      )}
      {rows.length > 0 && ((view === "open" && !open.length) || (view === "done" && !done.length)) && (
        <Empty icon="task" title={needle ? "No matching tasks" : view === "open" ? "All done" : "Nothing done yet"} />
      )}
      <TaskSheet at={editing} onClose={() => setEditing(null)} />
      <NewTaskSheet open={adding} onClose={() => setAdding(false)} />
    </Page>
  );
}

export function TaskRow({ t, task, now, nowMs, onOpen, showTrip = true, canDelete }: { t: Trip; task: Task; now: string; nowMs: number; onOpen: () => void; showTrip?: boolean; canDelete?: boolean }) {
  const running = !!task.startedAt;
  const spent = worked(task, nowMs);
  return (
    <div class={`task${task.done ? " done" : ""}${running ? " running" : ""}`}>
      <button
        type="button"
        class={`check${task.done ? " on" : ""}`}
        role="checkbox"
        aria-checked={task.done}
        aria-label={`${task.done ? "Not done" : "Done"}: ${task.text}`}
        onClick={() => void setTaskDone(t.id, task.id, !task.done)}
      >
        {task.done && <Icon name="check" />}
      </button>
      <button type="button" class="task-open" onClick={onOpen} aria-label={`Edit task: ${task.text}`}>
        <span class="task-text">{task.text}</span>
        <span class="task-meta">
          {showTrip && <span>{tripLabel(t)}</span>}
          {running && <span class="running-text">Started {showDuration(nowMs - Date.parse(task.startedAt))} ago</span>}
          {!running && spent > 0 && !task.done && <span>Paused · {showDuration(spent)} so far</span>}
          {task.done && task.doneAt && <span>Done {relDay(today(new Date(task.doneAt)), now)}</span>}
          {!task.done && task.due && <span class={task.due < now ? "late-text" : ""}>Due {relDay(task.due, now)}</span>}
        </span>
      </button>
      {!task.done && (
        <button
          type="button"
          class={`play${running ? " on" : ""}`}
          aria-label={`${running ? "Pause" : "Start"}: ${task.text}`}
          onClick={() => void (running ? pauseTask(t.id, task.id) : startTask(t.id, task.id))}
        >
          <Icon name={running ? "pause" : "play"} />
        </button>
      )}
      {canDelete && !task.done && (
        <button
          type="button"
          class="icon-only"
          aria-label={`Delete task: ${task.text}`}
          onClick={async () => {
            const copy = structuredClone(task);
            await patchTrip(t.id, (x) => ((x.tasks = x.tasks.filter((y) => y.id !== copy.id)), x));
            toast("Task deleted", () => void patchTrip(t.id, (x) => (x.tasks.push(copy), x)));
          }}
        >
          <Icon name="x" />
        </button>
      )}
    </div>
  );
}

function StatsPanel({ trips, nowMs }: { trips: Trip[]; nowMs: number }) {
  const st = taskStats(trips, nowMs);
  if (!st.open && !st.doneWeek && !st.doneLastWeek && !st.streak) return null;
  const diff = st.doneWeek - st.doneLastWeek;
  const max = Math.max(1, ...st.week.map((d) => d.done));
  const dayName = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });
  return (
    <section class="section stats" aria-label="Task statistics">
      <div class="stat-grid">
        <div class="stat">
          <span class="stat-label">Done this week</span>
          <span class="stat-num">{st.doneWeek}</span>
          <span class="stat-note">{diff === 0 ? "same as last week" : `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than last week`}</span>
        </div>
        <div class="stat">
          <span class="stat-label">Done today</span>
          <span class="stat-num">{st.doneToday}</span>
          <span class="stat-note">{st.streak > 1 ? `${st.streak} days in a row` : st.streak === 1 ? "1 day streak" : "start a streak"}</span>
        </div>
        <div class="stat">
          <span class="stat-label">To do</span>
          <span class="stat-num">{st.open}</span>
          <span class="stat-note">{st.inProgress ? `${st.inProgress} in progress` : "none started"}</span>
        </div>
        <div class="stat">
          <span class="stat-label">Overdue</span>
          <span class={`stat-num${st.overdue ? " late-text" : ""}`}>{st.overdue}</span>
          <span class="stat-note">{st.onTime === null ? "on-time rate: not yet" : `${Math.round(st.onTime * 100)}% on time (30 days)`}</span>
        </div>
      </div>
      <figure class="week-chart">
        <figcaption>
          Done per day, last 7 days
        </figcaption>
        <div class="bars" role="list">
          {st.week.map((d, i) => (
            <div class={`bar-col${i === 6 ? " today" : ""}`} role="listitem" aria-label={`${showDay(d.day, "")}: ${d.done} done`} title={`${showDay(d.day, "")}: ${d.done} done`}>
              <span class="bar-val" aria-hidden="true">{d.done || ""}</span>
              <span class="wk-bar" style={{ height: `${d.done ? Math.max(6, Math.round((d.done / max) * 80)) : 0}px` }} aria-hidden="true" />
              <span class="bar-day" aria-hidden="true">{dayName(d.day)}</span>
            </div>
          ))}
        </div>
      </figure>
    </section>
  );
}

/** Edit one task: text, due date, start/pause, snooze, calendar alert, delete. */
export function TaskSheet({ at, onClose }: { at: TaskRef | null; onClose: () => void }) {
  useStore();
  const t = at ? tripById(at.tripId) : undefined;
  const task = t?.tasks.find((x) => x.id === at?.taskId);
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const shownFor = useRef("");
  const key = at ? `${at.tripId}/${at.taskId}` : "";
  if (key !== shownFor.current) {
    shownFor.current = key;
    if (task) {
      setText(task.text);
      setDue(task.due);
    }
  }
  const open = !!(at && t && task);
  const nowMs = Date.now();
  const now = today();
  const save = async () => {
    if (!at || !text.trim()) return;
    await patchTask(at.tripId, at.taskId, (x) => {
      x.text = text.trim();
      x.due = due;
    });
    onClose();
  };
  const tomorrow9 = () => {
    const d = new Date(`${addDays(now, 1)}T09:00:00`);
    return d.getTime();
  };
  return (
    <Sheet open={open} title="Task" onClose={onClose} onDone={save} doneDisabled={!text.trim()}>
      {t && task && at && (
        <>
          <div class="group">
            <label class="field">
              <span class="field-label">Task</span>
              <input type="text" value={text} maxLength={MAX.task} enterKeyHint="done" aria-label="Task" onInput={(e) => setText(e.currentTarget.value)} />
            </label>
            <div class="field">
              <span class="field-label">Due</span>
              <span class="date-wrap">
                <DateInput label="Due date" value={due} onChange={setDue} />
                {due && (
                  <button type="button" class="clear" aria-label="Clear due date" onClick={() => setDue("")}>
                    <Icon name="x" />
                  </button>
                )}
              </span>
            </div>
          </div>
          <p class="sheet-note">{tripLabel(t)}{worked(task, nowMs) > 0 && ` · ${showDuration(worked(task, nowMs))} spent`}</p>
          <div class="group">
            {!task.done && (
              <button type="button" class="row tappable accent" onClick={() => void (task.startedAt ? pauseTask(at.tripId, at.taskId) : startTask(at.tripId, at.taskId))}>
                <span class="row-lead"><Icon name={task.startedAt ? "pause" : "play"} /></span>
                <span class="row-main"><span class="row-title">{task.startedAt ? "Pause" : "Start working on it"}</span></span>
              </button>
            )}
            {!task.done && task.startedAt && (
              <>
                <button type="button" class="row tappable accent" onClick={async () => { await snoozeTask(at.tripId, at.taskId, nowMs + 3600_000); toast("Reminder in 1 hour"); }}>
                  <span class="row-lead"><Icon name="bell" /></span>
                  <span class="row-main"><span class="row-title">Remind me in 1 hour</span></span>
                </button>
                <button type="button" class="row tappable accent" onClick={async () => { await snoozeTask(at.tripId, at.taskId, tomorrow9()); toast("Reminder tomorrow morning"); }}>
                  <span class="row-lead"><Icon name="bell" /></span>
                  <span class="row-main"><span class="row-title">Remind me tomorrow morning</span></span>
                </button>
              </>
            )}
            <button type="button" class="row tappable accent" onClick={() => void setTaskDone(at.tripId, at.taskId, !task.done).then(onClose)}>
              <span class="row-lead"><Icon name="check" /></span>
              <span class="row-main"><span class="row-title">{task.done ? "Mark as not done" : "Mark as done"}</span></span>
            </button>
            {!task.done && (
              <button type="button" class="row tappable accent" disabled={!due} onClick={() => downloadIcs(text.trim() || task.text, tripLabel(t), due)}>
                <span class="row-lead"><Icon name="today" /></span>
                <span class="row-main">
                  <span class="row-title">Add alert to Calendar</span>
                  <span class="row-detail">{due ? `9:00 on ${showDay(due, now)}. Rings even when the app is closed.` : "Set a due date first"}</span>
                </span>
              </button>
            )}
            <button type="button" class="row tappable accent" onClick={() => { onClose(); go(`#/trip/${t.id}`); }}>
              <span class="row-lead"><Icon name="trips" /></span>
              <span class="row-main"><span class="row-title">Open trip</span></span>
            </button>
            <button
              type="button"
              class="row tappable danger"
              onClick={async () => {
                const copy = structuredClone(task);
                const tripId = at.tripId;
                onClose();
                await patchTrip(tripId, (x) => ((x.tasks = x.tasks.filter((y) => y.id !== copy.id)), x));
                toast("Task deleted", () => void patchTrip(tripId, (x) => (x.tasks.push(copy), x)));
              }}
            >
              <span class="row-lead"><Icon name="trash" /></span>
              <span class="row-main"><span class="row-title">Delete task</span></span>
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/** Add a task to any open trip, from the Tasks tab. */
function NewTaskSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [tripId, setTripId] = useState("");
  const [start, setStart] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const trips = state.trips
    .filter((t) => t.status !== "lost" && t.status !== "done")
    .sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999"));
  useEffect(() => {
    if (!open) return;
    setText("");
    setDue("");
    setStart(false);
    setTripId(trips[0]?.id ?? state.trips[0]?.id ?? "");
    requestAnimationFrame(() => input.current?.focus());
  }, [open]);
  const canSave = !!text.trim() && !!tripById(tripId);
  const save = async () => {
    const t = tripById(tripId);
    if (!t || !text.trim() || t.tasks.length >= MAX.tasks) return;
    const copy = structuredClone(t);
    const task = newTask(text.trim(), due);
    if (start) task.startedAt = new Date().toISOString();
    copy.tasks.push(task);
    await saveTrip(copy);
    onClose();
    toast(start ? "Task added and started" : "Task added");
  };
  const all = trips.length ? trips : state.trips.filter((t) => t.status !== "lost");
  return (
    <Sheet open={open} title="New task" onClose={onClose} onDone={save} doneLabel="Add" doneDisabled={!canSave}>
      <div class="group">
        <label class="field">
          <span class="field-label">Task</span>
          <input ref={input} type="text" value={text} maxLength={MAX.task} placeholder="What needs doing" enterKeyHint="done" onInput={(e) => setText(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="field-label">Trip</span>
          <select value={tripId} onChange={(e) => setTripId(e.currentTarget.value)}>
            {all.map((t) => <option value={t.id}>{tripLabel(t)}</option>)}
          </select>
        </label>
        <div class="field">
          <span class="field-label">Due</span>
          <span class="date-wrap">
            <DateInput label="Due date" value={due} onChange={setDue} />
          </span>
        </div>
        <label class="row toggle">
          <span class="row-main"><span class="row-title">Start it now</span></span>
          <input type="checkbox" {...{ switch: "" }} class="switch" checked={start} onChange={(e) => setStart(e.currentTarget.checked)} />
        </label>
      </div>
    </Sheet>
  );
}

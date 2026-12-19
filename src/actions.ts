// Small edits used from several screens, each with an undo.

import { nowIso, type Task, type Trip } from "./model";
import { saveTrip, toast, tripById } from "./store";

export async function patchTrip(id: string, fn: (t: Trip) => Trip) {
  const t = tripById(id);
  if (!t) return;
  return saveTrip(fn(structuredClone(t)));
}

export async function patchTask(tripId: string, taskId: string, fn: (task: Task) => void) {
  await patchTrip(tripId, (t) => {
    const task = t.tasks.find((x) => x.id === taskId);
    if (task) fn(task);
    return t;
  });
}

/** Adds the time since it was started to the time spent, and stops the clock. */
function stopClock(task: Task, now = Date.now()) {
  if (task.startedAt) task.workedMs += Math.max(0, now - Date.parse(task.startedAt));
  task.startedAt = "";
}

export async function setTaskDone(tripId: string, taskId: string, done: boolean, withUndo = true) {
  const before = structuredClone(tripById(tripId)?.tasks.find((x) => x.id === taskId));
  await patchTask(tripId, taskId, (task) => {
    task.done = done;
    task.doneAt = done ? nowIso() : "";
    if (done) {
      stopClock(task);
      task.snoozedUntil = "";
    }
  });
  if (withUndo && done && before) toast("Task done", () => void patchTask(tripId, taskId, (task) => Object.assign(task, before)));
}

export async function startTask(tripId: string, taskId: string) {
  await patchTask(tripId, taskId, (task) => {
    if (task.done || task.startedAt) return;
    task.startedAt = nowIso();
    task.snoozedUntil = "";
  });
}

export async function pauseTask(tripId: string, taskId: string) {
  await patchTask(tripId, taskId, (task) => {
    stopClock(task);
    task.snoozedUntil = "";
  });
}

export async function snoozeTask(tripId: string, taskId: string, untilMs: number) {
  await patchTask(tripId, taskId, (task) => void (task.snoozedUntil = new Date(untilMs).toISOString()));
}

export async function setPaid(tripId: string, which: "deposit" | "balance", paid: boolean, withUndo = true) {
  await patchTrip(tripId, (t) => {
    t[which].paid = paid;
    return t;
  });
  if (withUndo && paid) toast(which === "deposit" ? "Deposit marked paid" : "Final payment marked paid", () => void setPaid(tripId, which, false, false));
}

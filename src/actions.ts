// Small edits used from several screens, each with an undo.

import { nowIso, type Trip } from "./model";
import { saveTrip, toast, tripById } from "./store";

export async function patchTrip(id: string, fn: (t: Trip) => Trip) {
  const t = tripById(id);
  if (!t) return;
  return saveTrip(fn(structuredClone(t)));
}

export async function setTaskDone(tripId: string, taskId: string, done: boolean, withUndo = true) {
  await patchTrip(tripId, (t) => {
    const task = t.tasks.find((x) => x.id === taskId);
    if (task) {
      task.done = done;
      task.doneAt = done ? nowIso() : "";
    }
    return t;
  });
  if (withUndo && done) toast("Task done", () => void setTaskDone(tripId, taskId, false, false));
}

export async function setPaid(tripId: string, which: "deposit" | "balance", paid: boolean, withUndo = true) {
  await patchTrip(tripId, (t) => {
    t[which].paid = paid;
    return t;
  });
  if (withUndo && paid) toast(which === "deposit" ? "Deposit marked paid" : "Final payment marked paid", () => void setPaid(tripId, which, false, false));
}

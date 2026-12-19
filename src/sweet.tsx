import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./ui";
import { AWAY_MS, nudgeDue, waterDue } from "./water";
import { prefs } from "./prefs";
import { unfinished } from "./reminders";
import { state, subscribe } from "./store";

// Small notes at the top: "I love you" each time she opens the app, a water reminder
// once an hour, and a nudge about a task she started and has not finished.
// Each can be turned off in More > Reminders.

export const LOVE = "I love you";
export const WATER = "Drink some water cutie";

type Kind = "love" | "water" | "task";
interface Note { kind: Kind; text: string; href?: string; go?: string }

const WATER_KEY = "ct-water-last";
const NUDGE_KEY = "ct-nudged";
const ICON: Record<Kind, string> = { love: "heart", water: "drop", task: "bell" };
const STAY_MS: Record<Kind, number> = { love: 5000, water: 20000, task: 30000 };

function readNum(key: string): number | null {
  try {
    const v = Number(localStorage.getItem(key));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}
function readSeen(): Record<string, number> {
  try {
    const o = JSON.parse(localStorage.getItem(NUDGE_KEY) ?? "{}");
    return o && typeof o === "object" ? o : {};
  } catch {
    return {};
  }
}
function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* private mode: the reminders still work for this session */
  }
}

const modalOpen = () => {
  try {
    return !!document.querySelector("dialog:modal");
  } catch {
    return !!document.querySelector("dialog[open]");
  }
};

export function Sweet() {
  const [queue, setQueue] = useState<Note[]>([]);
  const add = (n: Note) => setQueue((q) => (q.some((x) => x.kind === n.kind) ? q : [...q, n]));
  const next = () => setQueue((q) => q.slice(1));

  // Decide when to show what.
  useEffect(() => {
    const p = prefs();
    if (p.love) add({ kind: "love", text: LOVE });
    if (readNum(WATER_KEY) === null) write(WATER_KEY, String(Date.now()));
    const check = () => {
      if (document.hidden || !state.ready) return;
      const now = Date.now();
      const { water, from, until, nudgeHours } = prefs();
      if (water && waterDue(now, readNum(WATER_KEY), from, until)) {
        write(WATER_KEY, String(now));
        add({ kind: "water", text: WATER });
      }
      const h = new Date(now).getHours();
      if (h < from || h >= until) return;
      const open = unfinished(state.clients, state.trips, now, nudgeHours);
      const seen = readSeen();
      const due = nudgeDue(open.map((u) => u.taskId), seen, now, nudgeHours);
      if (!due.length) return;
      // Forget tasks that are no longer unfinished, so the list stays small.
      const keep: Record<string, number> = {};
      for (const u of open) keep[u.taskId] = due.includes(u.taskId) ? now : seen[u.taskId] ?? now;
      write(NUDGE_KEY, JSON.stringify(keep));
      const first = open.find((u) => due.includes(u.taskId))!;
      add(
        due.length === 1
          ? { kind: "task", text: `Still working on “${first.text.length > 60 ? `${first.text.slice(0, 57)}…` : first.text}”?`, href: "#/tasks", go: "Open" }
          : { kind: "task", text: `${due.length} tasks you started are not finished yet`, href: "#/tasks", go: "Open" },
      );
    };
    check();
    // The data loads after the first draw: check once it is there.
    let loaded = state.ready;
    const unsub = subscribe(() => {
      if (loaded || !state.ready) return;
      loaded = true;
      check();
    });
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS && prefs().love) add({ kind: "love", text: LOVE });
      hiddenAt = 0;
      check();
    };
    document.addEventListener("visibilitychange", onVis);
    const t = window.setInterval(check, 30_000);
    return () => {
      unsub();
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(t);
    };
  }, []);

  const current = queue[0];
  const el = useRef<HTMLDivElement>(null);

  // Show the first note, then hide it after a while.
  useEffect(() => {
    const p = el.current;
    if (!current || !p) return;
    let wait = 0;
    let hide = 0;
    const close = () => {
      // Don't take a note away while she is on one of its buttons.
      if (p.contains(document.activeElement)) {
        hide = window.setTimeout(close, 2000);
        return;
      }
      if ("hidePopover" in p && p.matches(":popover-open")) p.hidePopover();
      next();
    };
    const show = () => {
      // Notes wait while a sheet is open, so they are not missed behind it.
      if (modalOpen()) return false;
      if ("showPopover" in p && !p.matches(":popover-open")) p.showPopover();
      hide = window.setTimeout(close, STAY_MS[current.kind]);
      return true;
    };
    if (!show()) {
      wait = window.setInterval(() => {
        if (show()) clearInterval(wait);
      }, 500);
    }
    return () => {
      clearInterval(wait);
      clearTimeout(hide);
    };
  }, [current]);

  const dismiss = () => {
    const p = el.current;
    if (p && "hidePopover" in p && p.matches(":popover-open")) p.hidePopover();
    next();
  };

  return (
    <div ref={el} {...({ popover: "manual" } as object)} class={`sweet${current ? ` ${current.kind}` : ""}`} role="status" aria-live="polite">
      {current && (
        <>
          <span class="sweet-icon"><Icon name={ICON[current.kind]} /></span>
          <span class="sweet-text">{current.text}</span>
          {current.href && (
            <a class="sweet-go" href={current.href} onClick={dismiss}>{current.go}</a>
          )}
          <button type="button" class="sweet-close" onClick={dismiss} aria-label="Close">
            <Icon name="x" />
          </button>
        </>
      )}
    </div>
  );
}

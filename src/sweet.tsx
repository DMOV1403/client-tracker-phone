import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./ui";
import { AWAY_MS, waterDue } from "./water";

// Two small notes: "I love you" each time she opens the app,
// and a water reminder once an hour while she has it open.

export const LOVE = "I love you";
export const WATER = "Drink some water cutie";

function readLast(): number | null {
  try {
    const v = Number(localStorage.getItem(KEY));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}
function writeLast(t: number) {
  try {
    localStorage.setItem(KEY, String(t));
  } catch {
    /* private mode: the reminder still works for this session */
  }
}

type Kind = "love" | "water";
const KEY = "ct-water-last";
const TEXT: Record<Kind, string> = { love: LOVE, water: WATER };
const ICON: Record<Kind, string> = { love: "heart", water: "drop" };
const STAY_MS: Record<Kind, number> = { love: 5000, water: 20000 };

const modalOpen = () => {
  try {
    return !!document.querySelector("dialog:modal");
  } catch {
    return !!document.querySelector("dialog[open]");
  }
};

export function Sweet() {
  const [queue, setQueue] = useState<Kind[]>([]);
  const add = (k: Kind) => setQueue((q) => (q.includes(k) ? q : [...q, k]));
  const next = () => setQueue((q) => q.slice(1));

  // Decide when to show what.
  useEffect(() => {
    add("love");
    let last = readLast();
    if (last === null) writeLast((last = Date.now()));
    const checkWater = () => {
      if (document.hidden) return;
      const now = Date.now();
      if (waterDue(now, readLast())) {
        writeLast(now);
        add("water");
      }
    };
    checkWater();
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS) add("love");
      hiddenAt = 0;
      checkWater();
    };
    document.addEventListener("visibilitychange", onVis);
    const t = window.setInterval(checkWater, 30_000);
    return () => {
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
      // Don't take a note away while she is on its close button.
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
      hide = window.setTimeout(close, STAY_MS[current]);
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
    <div ref={el} {...({ popover: "manual" } as object)} class={`sweet${current ? ` ${current}` : ""}`} role="status" aria-live="polite">
      {current && (
        <>
          <span class="sweet-icon"><Icon name={ICON[current]} /></span>
          <span class="sweet-text">{TEXT[current]}</span>
          <button type="button" class="sweet-close" onClick={dismiss} aria-label="Close">
            <Icon name="x" />
          </button>
        </>
      )}
    </div>
  );
}

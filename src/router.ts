// Hash routes, so the app works from any folder and offline.
// Screens slide in from the right going deeper and back to the right going up.

import { useEffect, useState } from "preact/hooks";

export type Route =
  | { tab: "today" | "trips" | "tasks" | "clients" | "more"; screen: "tab" }
  | { tab: "trips"; screen: "trip"; id: string }
  | { tab: "clients"; screen: "client"; id: string };

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export function parse(hash = location.hash): Route {
  const [, a = "", b = ""] = hash.replace(/^#/, "").split("/");
  if (a === "trip" && b) return { tab: "trips", screen: "trip", id: decode(b) };
  if (a === "client" && b) return { tab: "clients", screen: "client", id: decode(b) };
  if (a === "trips" || a === "tasks" || a === "clients" || a === "more") return { tab: a, screen: "tab" };
  return { tab: "today", screen: "tab" };
}

const depth = (r: Route) => (r.screen === "tab" ? 0 : 1);

// Where each tab was last left, so tapping a tab returns there (like iOS).
const lastInTab: Record<string, string> = {};

let current = parse();
const subs = new Set<(r: Route) => void>();

function apply(next: Route, dir: "forward" | "backward" | "none") {
  const update = () => {
    current = next;
    lastInTab[next.tab] = location.hash || "#/";
    subs.forEach((f) => f(next));
  };
  const vt = (document as Document & { startViewTransition?: (o: unknown) => unknown }).startViewTransition;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!vt || dir === "none" || reduce) return update();
  try {
    vt.call(document, { update: () => { update(); return new Promise((r) => requestAnimationFrame(() => r(null))); }, types: [dir] });
  } catch {
    // Older Safari: no options object. Plain cross-fade instead.
    vt.call(document, update);
  }
}

addEventListener("hashchange", () => {
  const next = parse();
  const dir = next.tab !== current.tab ? "none" : depth(next) > depth(current) ? "forward" : depth(next) < depth(current) ? "backward" : "none";
  apply(next, dir);
});

export function go(hash: string) {
  if (location.hash !== hash) location.hash = hash;
}

/** Back button: return in history when it is ours, else to the tab root. */
export function back() {
  const root = `#/${current.tab === "today" ? "" : current.tab}`;
  if (history.state?.ct || history.length > 1) {
    const before = location.hash;
    history.back();
    // If history had nothing of ours, fall back to the tab root.
    setTimeout(() => {
      if (location.hash === before) go(root);
    }, 250);
  } else go(root);
}

export function tabHref(tab: Route["tab"]): string {
  const root = `#/${tab === "today" ? "" : tab}`;
  // Tapping the tab you are in goes to its root; otherwise return where you were.
  if (current.tab === tab) return root;
  return lastInTab[tab] ?? root;
}

export function useRoute(): Route {
  const [r, set] = useState(current);
  useEffect(() => {
    subs.add(set);
    return () => void subs.delete(set);
  }, []);
  return r;
}

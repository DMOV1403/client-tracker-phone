import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { reminders } from "./reminders";
import { blocked, runUndo, toastAction, toastText, useStore } from "./store";
import { tabHref, useRoute, type Route } from "./router";
import { today } from "./model";
import { Icon, useTick } from "./ui";
import { TodayScreen } from "./today";
import { TripScreen, TripsScreen } from "./trips";
import { ClientScreen, ClientsScreen } from "./clients";
import { MoreScreen } from "./more";
import { TasksScreen } from "./tasks";
import { unfinished } from "./reminders";
import { prefs, usePrefs } from "./prefs";
import { NewClientSheet, NewTripSheet } from "./new";
import { onUpdate, applyUpdate } from "./sw-client";
import { Sweet } from "./sweet";

export function App() {
  const s = useStore();
  const route = useRoute();
  usePrefs();
  useTick();
  const [newTrip, setNewTrip] = useState<{ clientId: string } | null>(null);
  const [newClient, setNewClient] = useState(false);
  const [update, setUpdate] = useState(false);
  useEffect(() => onUpdate(() => setUpdate(true)), []);
  // One scroll container serves every screen, so remember each screen's position.
  const scroller = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  const shown = useRef("");
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const key = location.hash || "#/";
    if (shown.current) positions.current.set(shown.current, el.scrollTop);
    el.scrollTop = positions.current.get(key) ?? 0;
    shown.current = key;
  });

  if (s.error) {
    return (
      <div class="fatal">
        <h1>The data could not be opened</h1>
        <p>{s.error}</p>
        <p>Close the app completely and open it again. Nothing has been deleted.</p>
      </div>
    );
  }
  if (!s.ready) {
    return (
      <div class="loading" aria-busy="true">
        {blocked && <p class="loading-note">The app is open in another tab. Close it there to finish updating.</p>}
      </div>
    );
  }

  const openNewTrip = (clientId = "") => setNewTrip({ clientId });
  const due = reminders(s.clients, s.trips, today(), s.dismissed).filter((r) => r.date <= today()).length + unfinished(s.clients, s.trips, Date.now(), prefs().nudgeHours).length;

  return (
    <>
      <div class="screen" ref={scroller}>{screen(route, openNewTrip, () => setNewClient(true))}</div>
      <TabBar route={route} due={due} />
      {update && (
        <div class="update" role="status">
          <span>A new version is ready.</span>
          <button type="button" class="pill-btn" onClick={applyUpdate}>Update</button>
        </div>
      )}
      <Toast />
      <Sweet />
      <NewTripSheet open={!!newTrip} clientId={newTrip?.clientId ?? ""} onClose={() => setNewTrip(null)} />
      <NewClientSheet open={newClient} onClose={() => setNewClient(false)} />
    </>
  );
}

function screen(r: Route, newTrip: (clientId?: string) => void, newClient: () => void) {
  if (r.screen === "trip") return <TripScreen id={r.id} key={r.id} />;
  if (r.screen === "client") return <ClientScreen id={r.id} key={r.id} onNewTrip={newTrip} />;
  if (r.tab === "trips") return <TripsScreen onNew={() => newTrip()} />;
  if (r.tab === "tasks") return <TasksScreen />;
  if (r.tab === "clients") return <ClientsScreen onNewClient={newClient} />;
  if (r.tab === "more") return <MoreScreen />;
  return <TodayScreen onNew={() => newTrip()} />;
}

const TABS: [Route["tab"], string, string][] = [
  ["today", "Today", "today"],
  ["trips", "Trips", "trips"],
  ["tasks", "Tasks", "task"],
  ["clients", "Clients", "clients"],
  ["more", "More", "more"],
];

function TabBar({ route, due }: { route: Route; due: number }) {
  return (
    <nav class="tabbar" aria-label="Sections">
      {TABS.map(([tab, label, icon]) => (
        <a href={tabHref(tab)} class={route.tab === tab ? "on" : ""} aria-current={route.tab === tab ? "page" : undefined}>
          <span class="tab-icon">
            <Icon name={icon} />
            {tab === "today" && due > 0 && <span class="badge" aria-label={`${due} due`}>{due > 99 ? "99+" : due}</span>}
          </span>
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}

function Toast() {
  useStore();
  const undo = toastAction();
  const el = useRef<HTMLDivElement>(null);
  // A popover sits in the top layer, so messages stay readable above an open sheet.
  // Showing it again moves it above anything opened since.
  useLayoutEffect(() => {
    const t = el.current;
    if (!t || !("showPopover" in t)) return;
    if (t.matches(":popover-open")) t.hidePopover();
    t.showPopover();
  }, [toastText]);
  return (
    <div ref={el} {...({ popover: "manual" } as object)} class={`toast${toastText ? " on" : ""}`} role="status" aria-live="polite">
      {toastText && (
        <>
          <span>{toastText}</span>
          {undo && (
            <button type="button" class="pill-btn" onClick={runUndo}>Undo</button>
          )}
        </>
      )}
    </div>
  );
}


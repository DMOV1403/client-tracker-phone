// Shared building blocks: icons, nav bar, grouped lists, fields, switch, sheet.

import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { back } from "./router";
import { showDay } from "./model";
import { MAX } from "./normalize";

// ---- Icons: one line set, 1.75 stroke, sized by the font (1.25em).
const PATHS: Record<string, string> = {
  today: "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 15l2 2 4-4",
  trips: "M2 9a3 3 0 0 0 0 6v3a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3a3 3 0 0 0 0-6V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2zM14 4v2M14 11v2M14 18v2",
  clients: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  more: "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
  plus: "M12 5v14M5 12h14",
  back: "M15 18l-6-6 6-6",
  chevron: "M9 18l6-6-6-6",
  check: "M20 6L9 17l-5-5",
  x: "M18 6L6 18M6 6l12 12",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35",
  phone: "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z",
  mail: "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6",
  money: "M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 12h.01M18 12h.01",
  plane: "M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z",
  passport: "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 14a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM9 18h6",
  cake: "M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1M2 21h20M7 8v3M12 8v3M17 8v3M7 4h.01M12 4h.01M17 4h.01",
  chat: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  home: "M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 22V12h6v10",
  task: "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11",
  copy: "M9 9h11a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
  trash: "M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2",
  lock: "M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM7 11V7a5 5 0 0 1 10 0v4",
  download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
  upload: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  heart: "M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z",
  share: "M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13",
  addbox: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 8v8M8 12h8",
  drop: "M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z",
  play: "M7 4.5v15l12-7.5z",
  pause: "M8 4h2.5v16H8zM13.5 4H16v16h-2.5z",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0",
  chart: "M3 3v18h18M8 17V11M13 17V7M18 17v-4",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42",
};

export function Icon({ name, label }: { name: keyof typeof PATHS | string; label?: string }) {
  return (
    <svg class="icon" viewBox="0 0 24 24" aria-hidden={label ? undefined : "true"} role={label ? "img" : undefined} aria-label={label}>
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

/** Re-draws every half minute, so times and time-based reminders stay current. Returns now. */
export function useTick(ms = 30_000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => set((n) => n + 1), ms);
    const onVis = () => !document.hidden && set((n) => n + 1);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ms]);
  return Date.now();
}

// ---- Navigation bar with an iOS-style large title that collapses into the bar on scroll.

export function Page({ title, back: backLabel, action, children, sub }: {
  title: string;
  back?: string;
  action?: ComponentChildren;
  sub?: ComponentChildren;
  children: ComponentChildren;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting), { rootMargin: "-44px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <div class="page">
      <header class={`bar${scrolled ? " scrolled" : ""}`}>
        <div class="bar-side">
          {backLabel && (
            <button type="button" class="bar-btn back" onClick={back}>
              <Icon name="back" />
              <span>{backLabel}</span>
            </button>
          )}
        </div>
        <div class="bar-title" aria-hidden="true">{title}</div>
        <div class="bar-side end">{action}</div>
      </header>
      <main class="content">
        <h1 class="large-title">{title}</h1>
        {sub && <div class="large-sub">{sub}</div>}
        <div ref={sentinel} class="sentinel" />
        {children}
      </main>
    </div>
  );
}

// ---- Grouped lists

export function Section({ title, footer, children, action }: { title?: ComponentChildren; footer?: ComponentChildren; action?: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="section">
      {(title || action) && (
        <div class="section-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      <div class="group">{children}</div>
      {footer && <p class="section-foot">{footer}</p>}
    </section>
  );
}

export function Row({ href, onClick, lead, title, detail, trail, chevron, tone }: {
  href?: string;
  onClick?: () => void;
  lead?: ComponentChildren;
  title: ComponentChildren;
  detail?: ComponentChildren;
  trail?: ComponentChildren;
  chevron?: boolean;
  tone?: "danger" | "accent";
}) {
  const body = (
    <>
      {lead && <span class="row-lead">{lead}</span>}
      <span class="row-main">
        <span class="row-title">{title}</span>
        {detail && <span class="row-detail">{detail}</span>}
      </span>
      {trail !== undefined && <span class="row-trail">{trail}</span>}
      {chevron && <span class="row-chev"><Icon name="chevron" /></span>}
    </>
  );
  const cls = `row${href || onClick ? " tappable" : ""}${tone ? ` ${tone}` : ""}`;
  if (href) return <a class={cls} href={href}>{body}</a>;
  if (onClick) return <button type="button" class={cls} onClick={onClick}>{body}</button>;
  return <div class={cls}>{body}</div>;
}

// ---- Fields that save on change: when you leave the field, when the app goes to the
// background, and when the screen closes. Notes also save after a short pause in typing.

export function TextField({ label, value, display, onSave, type = "text", placeholder, inputMode, autoComplete, mono, autoCap = "sentences", enterKeyHint, required, maxLength = MAX.short }: {
  label: string;
  value: string;
  /** Shown while the field is not being edited, e.g. "€3,840.00" for the raw "3840". */
  display?: string;
  onSave: (v: string) => void;
  type?: "text" | "tel" | "email" | "search";
  placeholder?: string;
  inputMode?: "text" | "decimal" | "numeric" | "tel" | "email" | "search" | "url" | "none";
  autoComplete?: string;
  mono?: boolean;
  autoCap?: "none" | "sentences" | "words" | "characters";
  enterKeyHint?: "done" | "next" | "search" | "go" | "send" | "enter" | "previous";
  /** An empty value is not saved; the field goes back to the stored one. */
  required?: boolean;
  maxLength?: number;
}) {
  const [v, setV] = useState(value);
  const [editing, setEditing] = useState(false);
  const focused = useRef(false);
  const draft = useRef<string | null>(null);
  const latest = useRef({ value, onSave, required });
  latest.current = { value, onSave, required };
  useEffect(() => {
    if (!focused.current) setV(value);
  }, [value]);
  const commit = useRef(() => {
    const next = draft.current?.trim();
    draft.current = null;
    const { value: stored, onSave: save, required: must } = latest.current;
    if (next === undefined) return;
    if (must && !next) return setV(stored);
    if (next !== stored.trim()) save(next);
  }).current;
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && commit();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", commit);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", commit);
      commit();
    };
  }, []);
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      <input
        {...({ type } as { type: "text" })}
        class={mono ? "mono" : ""}
        value={editing || display === undefined ? v : display}
        placeholder={placeholder}
        inputMode={inputMode}
        autoComplete={autoComplete ?? "off"}
        autoCapitalize={autoCap}
        autoCorrect={autoCap === "none" || mono ? "off" : "on"}
        spellcheck={!(mono || autoCap === "none")}
        enterKeyHint={enterKeyHint ?? "done"}
        maxLength={maxLength}
        onFocus={() => {
          focused.current = true;
          setEditing(true);
        }}
        onInput={(e) => {
          setV(e.currentTarget.value);
          draft.current = e.currentTarget.value;
        }}
        onBlur={() => {
          focused.current = false;
          setEditing(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}

/** The date as words ("Sat 2 Jan 2027"), with the native picker laid invisibly on top so a tap opens it. */
export function DateInput({ value, onChange, label, min, placeholder = "Add date" }: { value: string; onChange: (v: string) => void; label: string; min?: string; placeholder?: string }) {
  return (
    <span class={`date-input${value ? "" : " is-empty"}`}>
      <span class="date-text" aria-hidden="true">{value ? showDay(value, "") : placeholder}</span>
      <input type="date" aria-label={label} value={value} min={min} onChange={(e) => onChange(e.currentTarget.value)} />
    </span>
  );
}

export function DateField({ label, value, onSave, min }: { label: string; value: string; onSave: (v: string) => void; min?: string }) {
  return (
    <div class="field">
      <span class="field-label">{label}</span>
      <span class="date-wrap">
        <DateInput label={label} value={value} min={min} onChange={onSave} />
        {value && (
          <button type="button" class="clear" aria-label={`Clear ${label}`} onClick={() => onSave("")}>
            <Icon name="x" />
          </button>
        )}
      </span>
    </div>
  );
}

export function NoteField({ label, value, onSave, placeholder, rows = 5, hideLabel }: { label: string; value: string; onSave: (v: string) => void; placeholder?: string; rows?: number; hideLabel?: boolean }) {
  const [v, setV] = useState(value);
  const [saved, setSaved] = useState(false);
  const focused = useRef(false);
  const pending = useRef<string | null>(null);
  const timer = useRef(0);
  // Latest props, so a delayed save never uses an old value or callback.
  const latest = useRef({ value, onSave });
  latest.current = { value, onSave };
  const flush = useRef(() => {
    clearTimeout(timer.current);
    const next = pending.current;
    pending.current = null;
    if (next !== null && next !== latest.current.value) {
      latest.current.onSave(next);
      setSaved(true);
    }
  }).current;
  useEffect(() => {
    if (!focused.current) setV(value);
  }, [value]);
  useEffect(() => {
    // Save when the app goes to the background or the screen closes.
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
  return (
    <label class="field note">
      <span class="field-label">
        <span class={hideLabel ? "sr-only" : undefined}>{label}</span>
        <span class={`saved${saved ? " on" : ""}`} aria-hidden={!saved}>Saved</span>
      </span>
      <textarea
        rows={rows}
        maxLength={MAX.note}
        value={v}
        placeholder={placeholder}
        onFocus={() => {
          focused.current = true;
          setSaved(false);
        }}
        onInput={(e) => {
          const next = e.currentTarget.value;
          setV(next);
          setSaved(false);
          pending.current = next;
          clearTimeout(timer.current);
          timer.current = window.setTimeout(flush, 700);
        }}
        onBlur={() => {
          focused.current = false;
          flush();
        }}
      />
    </label>
  );
}

/** A switch row. Uses Safari's native switch control (with haptics) where available. */
export function Toggle({ label, detail, checked, onChange }: { label: string; detail?: ComponentChildren; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="row toggle">
      <span class="row-main">
        <span class="row-title">{label}</span>
        {detail && <span class="row-detail">{detail}</span>}
      </span>
      <input type="checkbox" {...{ switch: "" }} class="switch" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} />
    </label>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div
      class="segmented"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const i = options.findIndex(([k]) => k === value);
        const next = options[(i + step + options.length) % options.length][0];
        onChange(next);
        const group = e.currentTarget;
        requestAnimationFrame(() => group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
      }}
    >
      {options.map(([k, text]) => (
        <button type="button" role="radio" aria-checked={k === value} tabIndex={k === value ? 0 : -1} class={k === value ? "on" : ""} onClick={() => k !== value && onChange(k)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onInput, placeholder }: { value: string; onInput: (v: string) => void; placeholder: string }) {
  return (
    <label class="search">
      <Icon name="search" />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellcheck={false}
        enterKeyHint="search"
        onInput={(e) => onInput(e.currentTarget.value)}
      />
    </label>
  );
}

// ---- Sheet: a native modal <dialog>, styled as an iOS sheet that rises from the bottom.

export function Sheet({ open, title, onClose, onDone, doneLabel = "Save", doneDisabled, children, cancelLabel = "Cancel" }: {
  open: boolean;
  title: string;
  onClose: () => void;
  onDone?: () => void;
  doneLabel?: string;
  doneDisabled?: boolean;
  cancelLabel?: string;
  children: ComponentChildren;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useRef(`sheet-${Math.random().toString(36).slice(2, 8)}`);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} class="sheet" aria-labelledby={id.current} onClose={onClose} onCancel={onClose}>
      <form
        method="dialog"
        class="sheet-inner"
        onSubmit={(e) => {
          e.preventDefault();
          if (onDone && !doneDisabled) onDone();
        }}
        onKeyDown={(e) => {
          // Return on a field whose key says "next" moves on instead of saving the sheet.
          const t = e.target as HTMLElement;
          if (e.key !== "Enter" || !(t instanceof HTMLInputElement) || t.getAttribute("enterkeyhint") !== "next") return;
          e.preventDefault();
          const fields = [...e.currentTarget.querySelectorAll<HTMLElement>("input:not([type=hidden]):not([disabled]), textarea, select")];
          fields[fields.indexOf(t) + 1]?.focus();
        }}
      >
        <header class="sheet-bar">
          <button type="button" class="bar-btn" onClick={onClose}>{cancelLabel}</button>
          <h1 id={id.current}>{title}</h1>
          {onDone ? (
            <button type="submit" class="bar-btn strong" disabled={doneDisabled}>{doneLabel}</button>
          ) : (
            <span class="bar-btn-spacer" />
          )}
        </header>
        <div class="sheet-body">{children}</div>
      </form>
    </dialog>
  );
}

/** Confirmation for destructive actions. Safe choice is focused first. */
export function Confirm({ open, title, body, action, onConfirm, onClose }: { open: boolean; title: string; body: string; action: string; onConfirm: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} class="alert" aria-labelledby="alert-title" aria-describedby="alert-body" onClose={onClose}>
      <h1 id="alert-title">{title}</h1>
      <p id="alert-body">{body}</p>
      <div class="alert-actions">
        <button type="button" autofocus onClick={onClose}>Cancel</button>
        <button
          type="button"
          class="danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {action}
        </button>
      </div>
    </dialog>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <span class="empty-icon"><Icon name={icon} /></span>
      <p class="empty-title">{title}</p>
      {children && <div class="empty-body">{children}</div>}
    </div>
  );
}

export function Avatar({ name }: { name: string }) {
  // A stable, quiet tint per name so faces are easy to tell apart in a list.
  let h = 2166136261; // FNV-1a spreads similar names across the eight tints
  for (const ch of name.trim().toLowerCase()) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619) >>> 0;
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const text = ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  return <span class={`avatar h${h % 8}`} aria-hidden="true">{text}</span>;
}

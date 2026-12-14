// Registers the offline worker and offers updates instead of reloading by surprise.

let waiting: ServiceWorker | null = null;
const listeners = new Set<() => void>();

export function onUpdate(f: () => void) {
  listeners.add(f);
  if (waiting) f();
  return () => void listeners.delete(f);
}

export function applyUpdate() {
  if (!waiting) return location.reload();
  waiting.postMessage("SKIP_WAITING");
}

export async function register() {
  if (!("serviceWorker" in navigator) || !isSecureContext) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // Only reload when the user asked for the update; first install takes control silently.
    if (waiting && !reloading) {
      reloading = true;
      location.reload();
    }
  });
  const reg = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
  const found = (w: ServiceWorker | null) => {
    if (!w) return;
    const ready = () => {
      if (w.state === "installed" && navigator.serviceWorker.controller) {
        waiting = w;
        listeners.forEach((f) => f());
      }
    };
    ready();
    w.addEventListener("statechange", ready);
  };
  found(reg.waiting);
  reg.addEventListener("updatefound", () => found(reg.installing));
  // iOS keeps Home Screen apps alive for days; look for updates when the app comes back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") reg.update().catch(() => {});
  });
}

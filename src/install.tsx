import { useState } from "preact/hooks";
import { Icon } from "./ui";

// iPhone has no install button for web apps: the only way is Share, then Add to Home Screen.
// Show those steps when the app is opened in Safari instead of from the Home Screen.

const KEY = "ct-install-hint-hidden";

export function isStandalone(): boolean {
  return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function isIPhone(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function hidden(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function InstallHint() {
  const [show, setShow] = useState(() => isIPhone() && !isStandalone() && !hidden());
  if (!show) return null;
  return (
    <section class="install" aria-labelledby="install-title">
      <h2 id="install-title">Put Client Tracker on your Home Screen</h2>
      <ol>
        <li>
          <span class="install-num">1</span>
          <span>Tap <strong>Share</strong> in Safari<small>On newer iPhones, tap ⋯ first</small></span>
          <Icon name="share" />
        </li>
        <li>
          <span class="install-num">2</span>
          <span>Tap <strong>Add to Home Screen</strong></span>
          <Icon name="addbox" />
        </li>
        <li>
          <span class="install-num">3</span>
          <span>Tap <strong>Add</strong>, then open it from the new icon</span>
          <Icon name="home" />
        </li>
      </ol>
      <p>Your clients are kept in the Home Screen app, not in this Safari tab.</p>
      <button
        type="button"
        class="link-btn"
        onClick={() => {
          try {
            localStorage.setItem(KEY, "1");
          } catch {
            /* keep it hidden for now at least */
          }
          setShow(false);
        }}
      >
        Not now
      </button>
    </section>
  );
}

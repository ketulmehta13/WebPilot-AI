import { api } from "./api";

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const LOAD_MS = 15_000;
let loading;

function loadTurnstile() {
  loading ??= new Promise((resolve, reject) => {
    const script = Object.assign(document.createElement("script"), { src: SCRIPT, async: true });
    script.onload = () => resolve(window.turnstile);
    script.onerror = reject;
    document.head.append(script);
    setTimeout(reject, LOAD_MS);
  }).catch(() => {
    loading = null; // the next try loads it again
    return null;
  });
  return loading;
}

/** Cloudflare Turnstile. Most people see nothing; a box appears at the bottom of the page if they have to click. Null: it did not work, and the server says why. */
async function proveHuman(siteKey) {
  const turnstile = await loadTurnstile();
  if (!turnstile) return null;
  const box = document.createElement("div");
  box.className = "fixed inset-x-0 bottom-6 z-[100] flex justify-center";
  // Inside an open dialog, because everything outside of it cannot be clicked.
  (document.querySelector("[role=dialog]") ?? document.body).append(box);
  let widget;
  try {
    return await new Promise((resolve) => {
      widget = turnstile.render(box, {
        sitekey: siteKey, action: "start-task", appearance: "interaction-only",
        callback: resolve, "error-callback": () => { resolve(null); return true; }, "timeout-callback": () => resolve(null), "unsupported-callback": () => resolve(null),
      });
    });
  } finally {
    if (widget) turnstile.remove(widget);
    box.remove();
  }
}

/** Every request that starts a new task goes through here. */
export async function startTask(path, { body, idempotencyKey }) {
  const { siteKey } = await api("/demo");
  const proof = siteKey ? await proveHuman(siteKey) : null;
  return api(path, { method: "POST", body, idempotencyKey, proof });
}

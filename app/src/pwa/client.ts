/**
 * Runs on every page: registers the service worker and shows the three notices
 * (offline, new version, Add to Home Screen). It builds its own elements, so no
 * other component has to make room for them.
 */
import { uiLang } from "../lib/i18n";
import { offlineTranslator, strings } from "../lib/strings/offline";
import { allPositions } from "../lib/store";

type Key = keyof typeof strings;
const base = import.meta.env.BASE_URL.replace(/\/?$/, "/");
/** On the reader pages a notice takes its own room: it must never lie over the text. */
const reading = location.pathname.startsWith(`${base}read`);
const HINT = "khazana:install-hint";
const LATER = "khazana:update-later";

const flag = (store: () => Storage, key: string, set?: boolean) => {
  try {
    if (set) store().setItem(key, "1");
    return store().getItem(key) === "1";
  } catch {
    return false;
  }
};

let registration: ServiceWorkerRegistration | undefined;
let updateReady = false;
let updateAccepted = false;
let offlineClosed = false;
let installHint = false;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const made = document.createElement(tag);
  made.className = className;
  if (text) made.textContent = text;
  return made;
}

const dock = element("div", "kk-dock");
const banner = element("div", "kk-banner");
banner.setAttribute("role", "status");

function render() {
  const t = offlineTranslator(uiLang());
  const button = (key: Key, action: () => void) => {
    const made = element("button", "", t(key));
    made.type = "button";
    made.addEventListener("click", action);
    return made;
  };

  const offline = !navigator.onLine && !(reading && offlineClosed);
  banner.replaceChildren();
  banner.hidden = !offline;
  if (offline) {
    banner.append(element("p", "", t("offline")));
    if (reading) {
      banner.append(
        button("close", () => {
          offlineClosed = true;
          render();
        }),
      );
    }
  }

  const cards: HTMLElement[] = [];
  if (updateReady && !flag(() => sessionStorage, LATER)) {
    const card = element("div", "kk-update");
    card.setAttribute("role", "status");
    card.append(
      element("p", "", t("updateReady")),
      button("later", () => {
        flag(() => sessionStorage, LATER, true);
        render();
      }),
      button("openNow", openUpdate),
    );
    cards.push(card);
  } else if (installHint) {
    const card = element("section", "kk-install");
    card.setAttribute("aria-label", t("installTitle"));
    card.append(
      element("h2", "", t("installTitle")),
      element("p", "", t("installHow")),
      element("p", "", t("installStorage")),
      button("gotIt", () => {
        installHint = false;
        render();
      }),
    );
    cards.push(card);
  }
  dock.replaceChildren(...cards);
  place();
}

/** Keeps the notices clear of the page's own navigation, and the page clear of them. */
function place() {
  if (reading) {
    if (banner.parentElement !== dock && !banner.hidden) dock.prepend(banner);
  } else {
    // A page may offer a spot under its header; otherwise the banner goes first.
    const slot = document.querySelector("[data-notices]");
    if (slot && banner.parentElement !== slot) slot.append(banner);
    else if (!slot && banner.parentElement !== document.body) document.body.prepend(banner);
  }

  const inset = { bottom: 0, left: 0, right: 0 };
  if (!reading) {
    for (const nav of document.querySelectorAll("nav, aside")) {
      const box = nav.getBoundingClientRect();
      const position = getComputedStyle(nav).position;
      if (!box.width || (position !== "fixed" && position !== "sticky")) continue;
      if (box.width >= innerWidth * 0.9 && box.bottom >= innerHeight - 2 && box.height < innerHeight / 3) {
        inset.bottom = Math.max(inset.bottom, innerHeight - box.top);
      } else if (box.height >= innerHeight * 0.8 && box.width < innerWidth * 0.4) {
        if (box.left <= 2) inset.left = box.right;
        else if (box.right >= document.documentElement.clientWidth - 2) inset.right = innerWidth - box.left;
      }
    }
  }
  dock.style.bottom = `${inset.bottom}px`;
  dock.style.left = `${inset.left}px`;
  dock.style.right = `${inset.right}px`;
  if (!reading && !document.querySelector("[data-notices]")) {
    banner.style.marginLeft = inset.left ? `${inset.left + 16}px` : "";
    banner.style.marginRight = inset.right ? `${inset.right + 16}px` : "";
  }

  const height = dock.childElementCount ? dock.offsetHeight : 0;
  const html = document.documentElement;
  html.classList.toggle("kk-reader-notice", reading && height > 0);
  html.style.setProperty("--kk-notice", `${height}px`);
}

function openUpdate() {
  updateAccepted = true;
  const waiting = registration?.waiting;
  // Another tab may already have switched versions: then a reload is enough.
  if (waiting) waiting.postMessage("SKIP_WAITING");
  else location.reload();
}

function watch(worker: ServiceWorker | null) {
  if (!worker) return;
  const check = () => {
    // With no controller this is the first install, not an update.
    if (worker.state === "installed" && navigator.serviceWorker.controller) {
      updateReady = true;
      render();
    }
  };
  worker.addEventListener("statechange", check);
  check();
}

async function register() {
  registration = await navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
  // Undefined where a browser or setting blocks service workers: the app works without one.
  if (!registration) return;
  watch(registration.waiting);
  watch(registration.installing);
  registration.addEventListener("updatefound", () => watch(registration!.installing));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") registration!.update().catch(() => {});
  });
}

/** iPhone and iPad only: Safari has no install button of its own. */
function canSuggestInstall() {
  const agent = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  const safari = /Safari/.test(agent) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(agent);
  const installed =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    matchMedia("(display-mode: standalone)").matches;
  return ios && safari && !installed && !reading && !flag(() => localStorage, HINT);
}

async function suggestInstall() {
  if (!canSuggestInstall()) return;
  const positions = await allPositions();
  if (!positions.some((p) => p.fraction >= 0.05)) return;
  // Said once: seeing it counts, whether or not the button is pressed.
  flag(() => localStorage, HINT, true);
  installHint = true;
  render();
}

function themeColour() {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = element("meta", "");
    meta.name = "theme-color";
    document.head.append(meta);
  }
  const colour = getComputedStyle(document.documentElement).getPropertyValue("--ground").trim();
  if (colour) meta.content = colour;
}

document.body.append(dock);
addEventListener("online", () => {
  offlineClosed = false;
  render();
});
addEventListener("offline", render);
addEventListener("resize", place);
new MutationObserver(() => {
  themeColour();
  render();
}).observe(document.documentElement, { attributes: true, attributeFilter: ["lang", "data-theme"] });
// Pages draw themselves after this script runs, so look again when they do.
let pending = 0;
if (!reading) {
  new MutationObserver(() => {
    pending ||= requestAnimationFrame(() => {
      pending = 0;
      place();
    });
  }).observe(document.body, { childList: true, subtree: true });
}
themeColour();
render();
void suggestInstall().catch(() => {});

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // Reload only the tab where the reader asked for it.
    if (updateAccepted) location.reload();
  });
  // After the page has loaded, so saving the app never slows the first visit.
  const start = () => void register().catch((error) => console.error("Offline support unavailable", error));
  if (document.readyState === "complete") start();
  else addEventListener("load", start, { once: true });
}

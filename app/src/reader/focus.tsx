/** Focused reading: full screen, the screen kept on, and the reading guide. */
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type { UiLang } from "../lib/i18n";
import { typeStrings } from "../lib/strings/type";

const sheetOpen = () => !!document.querySelector("dialog[open]");

/**
 * Browsers only allow this from a tap or a key press; iPhone Safari does not have it at all.
 * Never with a sheet open: Safari draws the full screen over it, and it could not be closed.
 */
export function enterFullscreen() {
  if (!document.fullscreenElement && !sheetOpen()) void document.documentElement.requestFullscreen?.({ navigationUI: "hide" })?.catch(() => {});
}
export function leaveFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
}

export function useFocusMode(on: boolean, onFullscreenLeft: () => void) {
  const left = useRef(onFullscreenLeft);
  left.current = onFullscreenLeft;
  // Offered once: a reader who leaves full screen is not pulled back into it.
  const asked = useRef(false);

  useEffect(() => {
    if (!on) return;
    let active = true;
    let lock: WakeLockSentinel | undefined;
    const keepAwake = async () => {
      if (!active || document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock?.request("screen");
        if (active) lock = next;
        else void next?.release();
      } catch {
        /* low battery, or not allowed: reading carries on */
      }
    };
    // The first tap or key with no sheet left open may take the full screen.
    const first = (event: Event) => {
      if (asked.current || (event instanceof KeyboardEvent && event.key === "Escape")) return;
      // After the tap has had its effect, which may be closing the sheet.
      setTimeout(() => {
        if (!active || asked.current || sheetOpen()) return;
        asked.current = true;
        enterFullscreen();
      }, 100);
    };
    // Escape in full screen goes to the browser, not the page: show the controls then.
    let full = !!document.fullscreenElement;
    const changed = () => {
      if (full && !document.fullscreenElement) left.current();
      full = !!document.fullscreenElement;
      if (full) asked.current = true;
    };
    void keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    document.addEventListener("fullscreenchange", changed);
    addEventListener("pointerup", first);
    addEventListener("keydown", first);
    return () => {
      active = false;
      void lock?.release().catch(() => {});
      document.removeEventListener("visibilitychange", keepAwake);
      document.removeEventListener("fullscreenchange", changed);
      removeEventListener("pointerup", first);
      removeEventListener("keydown", first);
    };
  }, [on]);
}

/** Dims the lines above and below the middle of the screen. It never takes a tap. */
export function ReadingGuide({ stage }: { stage: RefObject<HTMLDivElement | null> }) {
  const above = useRef<HTMLElement>(null);
  const below = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = stage.current!;
    const place = () => {
      const eye = Number(box.dataset.eye ?? 0);
      const band = Number(box.dataset.band ?? 0);
      const height = box.clientHeight;
      // Nothing is dimmed that cannot be scrolled into the clear: the first and last lines of a chapter.
      const top = band ? Math.min(eye, box.scrollTop) : 0;
      const rest = Math.max(0, box.scrollHeight - height - box.scrollTop);
      const bottom = band ? Math.min(Math.max(0, height - eye - band), rest) : 0;
      above.current!.style.height = `${top}px`;
      below.current!.style.top = `${height - bottom}px`;
      below.current!.style.height = `${bottom}px`;
    };
    place();
    box.addEventListener("scroll", place, { passive: true });
    box.addEventListener("relaid", place);
    return () => {
      box.removeEventListener("scroll", place);
      box.removeEventListener("relaid", place);
    };
  }, []);
  return (
    <div class="surface reading-guide" aria-hidden="true">
      <i ref={above} />
      <i ref={below} />
    </div>
  );
}

export function FocusChip({ lang, onLeave }: { lang: UiLang; onLeave: () => void }) {
  return (
    <button
      class="chip" dir="auto"
      onClick={() => {
        leaveFullscreen();
        onLeave();
      }}
    >
      {typeStrings(lang)("leaveFocus")}
    </button>
  );
}

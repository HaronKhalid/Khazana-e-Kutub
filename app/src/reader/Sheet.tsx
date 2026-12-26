import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Close } from "./icons";

/** A native modal dialog: focus stays inside, and Esc closes it. */
export function Sheet(props: {
  class?: string;
  label: string;
  closeLabel: string;
  head?: ComponentChildren;
  onClose: () => void;
  children: ComponentChildren;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      class={`sheet ${props.class ?? ""}`}
      // The interface language lays out panels, whatever direction the book reads.
      dir={document.documentElement.dir === "rtl" ? "rtl" : "ltr"}
      aria-label={props.label}
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
      onClick={(e) => e.target === ref.current && props.onClose()}
    >
      <div class="sheet-head">
        {props.head ?? <h2>{props.label}</h2>}
        <button class="icon" aria-label={props.closeLabel} onClick={props.onClose}>
          <Close />
        </button>
      </div>
      <div class="sheet-body">{props.children}</div>
    </dialog>
  );
}

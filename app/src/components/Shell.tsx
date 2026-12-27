/** App frame around every page except the readers: header and navigation. Stub. */
import type { ComponentChildren } from "preact";

export type Section = "home" | "library" | "my-books" | "contribute";

export function Shell({ children }: { current: Section; children: ComponentChildren }) {
  return <div class="home">{children}</div>;
}

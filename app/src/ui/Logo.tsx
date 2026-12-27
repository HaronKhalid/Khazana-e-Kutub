/** The owl from the owner's logo. Navy follows the text colour; the two pages stay gold. */
import { LOGO_BOX, LOGO_GOLD, LOGO_NAVY } from "./logo-paths";

export const Logo = ({ size = 32 }: { size?: number }) => (
  <svg class="logo" viewBox={LOGO_BOX} style={{ width: size, height: size }} aria-hidden="true">
    <path d={LOGO_NAVY} fill="currentColor" stroke="none" />
    <path d={LOGO_GOLD} fill="var(--gold)" stroke="none" />
  </svg>
);

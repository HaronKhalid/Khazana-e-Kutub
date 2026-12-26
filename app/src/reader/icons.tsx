/** The nuqta is used only for: progress marker, bookmark, logo. */
export const Nuqta = ({ hollow }: { hollow?: boolean }) => (
  <svg class={hollow ? "nuqta hollow" : "nuqta"} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M15 3 21 11 9 21 3 13Z" />
  </svg>
);
export const Back = () => (
  <svg class="mirror" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
);
export const ContentsIcon = () => (
  <svg class="mirror" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
);
export const SearchIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M16.500 16.500 21 21" /></svg>
);
export const Close = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
);

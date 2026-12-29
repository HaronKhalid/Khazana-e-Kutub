/** Used by the home screen. */
export const Nuqta = ({ hollow }: { hollow?: boolean }) => (
  <svg class={hollow ? "nuqta hollow" : "nuqta"} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M15 3 21 11 9 21 3 13Z" />
  </svg>
);
/** The bookmark: gold once the page is marked. */
export const Ribbon = ({ on }: { on?: boolean }) => (
  <svg class={on ? "ribbon on" : "ribbon"} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 4h10v16l-5-3.6L7 20Z" stroke-linejoin="round" />
  </svg>
);
export const Back = () => (
  <svg class="mirror" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
);
export const ContentsIcon = () => (
  <svg class="mirror" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11M4 12h11M4 18h11M19 6h1M19 12h1M19 18h1" /></svg>
);
export const SearchIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
);
/** An open book with a letter on it: word meanings. */
export const DictionaryIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v16H7.500A1.500 1.500 0 0 1 6 18.500ZM6 18.500A1.500 1.500 0 0 1 7.500 17H18M9.500 13.500 12 7.500l2.500 6M10.400 11.500h3.200" stroke-linejoin="round" /></svg>
);
export const Close = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const PhoneIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 17.500h2" /></svg>
);
export const PinIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3ZM12 13v7" stroke-linejoin="round" /></svg>
);
export const FlagIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4M6 5h11l-2.500 4 2.500 4H6" stroke-linejoin="round" /></svg>
);

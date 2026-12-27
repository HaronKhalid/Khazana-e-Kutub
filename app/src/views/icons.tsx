const Icon = ({ d, mirror }: { d: string; mirror?: boolean }) => (
  <svg class={mirror ? "mirror" : undefined} viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);
export const HomeIcon = () => <Icon d="M4 11 12 4l8 7v9h-5v-6H9v6H4Z" />;
export const LibraryIcon = () => <Icon d="M5 4v16M10 4v16M14 4l5 16" />;
export const FolderIcon = () => <Icon d="M3 6h6l2 2h10v11H3Z" />;
export const BookIcon = () => <Icon d="M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-1H4ZM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-1h6Z" />;
export const UploadIcon = () => <Icon d="M12 15V4M7 9l5-5 5 5M5 19h14" />;
export const DownloadIcon = () => <Icon d="M12 4v11M7 10l5 5 5-5M5 19h14" />;
export const CheckIcon = () => <Icon d="M4 12l5 5L20 6" />;
export const PhoneIcon = () => <Icon d="M7 3h10v18H7ZM11 17h2" />;
export const BackIcon = () => <Icon mirror d="M15 5l-7 7 7 7" />;
export const AlertIcon = () => <Icon d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v6M12 16.500v.500" />;
export const RibbonIcon = () => (
  <svg class="ribbon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4Z" /></svg>
);
export { Close as CloseIcon, SearchIcon } from "../reader/icons";

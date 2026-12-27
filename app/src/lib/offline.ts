/** Saving library books for offline reading. Stub until the service worker lands. */
import type { Book } from "./types";

export const savedBooks = async (): Promise<string[]> => [];
export const isSaved = async (_bookId: string): Promise<boolean> => false;
export async function saveForOffline(_book: Book): Promise<void> {
  throw new Error("Not implemented yet");
}
export async function removeOffline(_bookId: string): Promise<void> {}

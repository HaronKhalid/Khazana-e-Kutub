/** Cache names shared by the page and the service worker. */
export const BOOKS_CACHE = "kk-books"; // books the reader chose to save: never cleared by an update
export const SHELL_PREFIX = "kk-shell-"; // the app itself, one cache per version
export const RUNTIME_CACHE = "kk-files"; // hashed and font files fetched along the way

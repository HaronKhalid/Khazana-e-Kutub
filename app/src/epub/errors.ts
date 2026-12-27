import type { Key } from "../lib/i18n";

export type EpubCode = "drm" | "damaged" | "fixed" | "too-big" | "pdf-damaged" | "pdf-password";
export class EpubError extends Error {
  constructor(readonly code: EpubCode, detail = "") {
    super(`${code} ${detail}`);
  }
}

const KEYS: Record<EpubCode, Key> = {
  drm: "errDrm", damaged: "errDamaged", fixed: "errFixed", "too-big": "errTooBig",
  "pdf-damaged": "errPdfDamaged", "pdf-password": "errPdfPassword",
};

export function errorKey(error: unknown): Key {
  if (error instanceof EpubError) return KEYS[error.code];
  const name = (error as { name?: string; inner?: { name?: string } }) ?? {};
  if (name.name === "QuotaExceededError" || name.inner?.name === "QuotaExceededError") return "errFull";
  return "errDamaged";
}

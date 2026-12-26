import { unzipSync, type Unzipped } from "fflate";
import { EpubError } from "./errors";

export const LIMITS = { entries: 3000, total: 150 * 1024 * 1024, one: 30 * 1024 * 1024 };

/** Unzips with hard limits, to stop zip bombs. fflate never writes past the declared size. */
export function safeUnzip(data: Uint8Array): Unzipped {
  let entries = 0;
  let total = 0;
  try {
    return unzipSync(data, {
      filter: (file) => {
        entries++;
        total += file.originalSize;
        if (entries > LIMITS.entries || total > LIMITS.total || file.originalSize > LIMITS.one) {
          throw new EpubError("too-big");
        }
        return !file.name.endsWith("/");
      },
    });
  } catch (error) {
    if (error instanceof EpubError) throw error;
    throw new EpubError("damaged", String(error));
  }
}

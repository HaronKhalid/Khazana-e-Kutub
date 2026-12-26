import { EpubError } from "./errors";
import { safeUnzip } from "./unzip";

onmessage = (event: MessageEvent<ArrayBuffer>) => {
  try {
    const files = safeUnzip(new Uint8Array(event.data));
    postMessage({ files });
  } catch (error) {
    postMessage({ code: error instanceof EpubError ? error.code : "damaged" });
  }
};

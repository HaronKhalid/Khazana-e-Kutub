import preact from "@astrojs/preact";
import { defineConfig } from "astro/config";

// GitHub Pages serves the site under /repo-name/. The workflow sets BASE_PATH.
export default defineConfig({
  output: "static",
  base: process.env.BASE_PATH || "/",
  integrations: [preact()],
  devToolbar: { enabled: false },
  build: { inlineStylesheets: "never" },
  // Nothing is inlined, so the Content Security Policy can stay strict.
  vite: { build: { assetsInlineLimit: 0 }, worker: { format: "es" } },
});

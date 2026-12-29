import preact from "@astrojs/preact";
import { AstroPWAIntegration } from "@vite-pwa/astro";
import { defineConfig } from "astro/config";
import { modulePreload } from "./src/content-build/preload.ts";

// Installing and working offline. The worker is our own (src/pwa/sw.ts); the
// plugin builds it, lists the app's files for it and writes the manifest.
const pwa = AstroPWAIntegration({
  strategies: "buildSW",
  filename: "sw.js",
  maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
  injectRegister: false,
  includeManifestIcons: false, // the glob below already lists them
  manifest: {
    name: "Khazana-e-Kutub",
    short_name: "Khazana",
    description: "Urdu and English books to read, online and offline.",
    display: "standalone",
    background_color: "#F6EFE2",
    theme_color: "#F6EFE2",
    icons: [
      { src: "icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  },
  buildSW: {
    swSrc: "src/pwa/sw.ts",
    // The whole app, PDF viewer and fonts included, saved after the first visit.
    globPatterns: ["**/*.{html,js,mjs,css,json,woff2,wasm,png,svg}"],
    // The dictionary is kept piece by piece as words are looked up (src/lib/dictionary-store.ts).
    // Books are saved one by one, and scripts the reader may never need are kept when first used.
    globIgnores: ["data/*/**", "dictionary/**", "**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese,math,symbols}-*.woff2",
      // Optional reading fonts are saved when a reader first chooses one.
      "**/{gulzar,scheherazade-new,amiri,lateef,source-serif-4,source-sans-3,atkinson-hyperlegible}-*.woff2"],
    dontCacheBustURLsMatching: /^_astro\//,
  },
});

// GitHub Pages serves the site under /repo-name/. The workflow sets BASE_PATH.
export default defineConfig({
  output: "static",
  base: process.env.BASE_PATH || "/",
  // The preload links are written first, so the worker records the finished pages.
  integrations: [preact(), modulePreload(), pwa],
  devToolbar: { enabled: false },
  build: { inlineStylesheets: "never" },
  // Nothing is inlined, so the Content Security Policy can stay strict.
  vite: { build: { assetsInlineLimit: 0 }, worker: { format: "es" } },
});

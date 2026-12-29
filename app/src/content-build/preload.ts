/**
 * Tells the browser about every script a page needs as soon as it reads the
 * page. Without this each file is only discovered after the one that imports it
 * has arrived, one network round trip after another.
 */
import type { AstroIntegration } from "astro";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Static imports only: `import(...)` is fetched when, and if, it is asked for.
const IMPORTS = /(?:\bfrom|\bimport)\s*["']\.\/([^"']+\.js)["']/g;

export function modulePreload(): AstroIntegration {
  return {
    name: "module-preload",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        const root = fileURLToPath(dir);
        const imports = new Map<string, string[]>();
        const importsOf = async (file: string) => {
          let found = imports.get(file);
          if (!found) {
            const code = await readFile(`${root}_astro/${file}`, "utf8");
            imports.set(file, (found = [...code.matchAll(IMPORTS)].map((m) => m[1]!)));
          }
          return found;
        };
        for (const page of await readdir(root, { recursive: true })) {
          if (!page.endsWith(".html")) continue;
          const html = await readFile(root + page, "utf8");
          const scripts = [...html.matchAll(/<script type="module" src="([^"]*\/_astro\/)([^"/]+\.js)"/g)];
          if (!scripts.length) continue;
          const folder = scripts[0]![1]!;
          const entries = scripts.map((m) => m[2]!);
          const all = new Set(entries);
          for (const file of all) for (const next of await importsOf(file)) all.add(next);
          const links = [...all].filter((f) => !entries.includes(f)).map((f) => `<link rel="modulepreload" href="${folder}${f}">`).join("");
          await writeFile(root + page, html.replace("</head>", () => `${links}</head>`));
        }
      },
    },
  };
}

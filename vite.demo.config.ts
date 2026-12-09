import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sharePages } from "./demo/share-pages";
import { DEFAULT_TILE_URL } from "./src/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// map and tiles preload at low priority; routing at normal, since a shared route is spoken as soon as it lands
function loadHints(): Plugin {
  let base = "/";
  return {
    name: "load-hints",
    apply: "build",
    configResolved: (config) => void (base = config.base),
    transformIndexHtml: (_html, { bundle, path: page }) => {
      if (page !== "/index.html") return []; // the static reach and qr pages never load the map
      const chunk = (name: string) => Object.values(bundle ?? {}).find((c) => c.type === "chunk" && c.name === name);
      const map = chunk("maplibre-gl");
      const routing = chunk("routing");
      if (!map) return [];
      return [
        ...(routing ? [{ tag: "link", attrs: { rel: "modulepreload", crossorigin: true, href: base + routing.fileName }, injectTo: "head" as const }] : []),
        { tag: "link", attrs: { rel: "preconnect", href: new URL(DEFAULT_TILE_URL).origin, crossorigin: true }, injectTo: "head" },
        { tag: "link", attrs: { rel: "modulepreload", crossorigin: true, fetchpriority: "low", href: base + map.fileName }, injectTo: "head" },
      ];
    },
  };
}

// the worker precaches the build's files, versioned by them; b/ pages, images and tiles have their own path
function precacheList(): Plugin {
  let outDir = "";
  return {
    name: "precache-list",
    apply: "build",
    configResolved: (config) => void (outDir = path.resolve(config.root, config.build.outDir)),
    closeBundle() {
      const sw = path.join(outDir, "sw.js");
      if (!fs.existsSync(sw)) return;
      const keep = /^(assets|webfonts|icons)\/|^(manifest\.webmanifest|iitb-logo\.svg)$/;
      const files = fs
        .readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => path.relative(outDir, path.join(d.parentPath, d.name)).split(path.sep).join("/"))
        .filter((f) => keep.test(f) && !f.endsWith(".map"))
        .sort();
      const hash = crypto.createHash("sha256").update(files.join("\n")).update(fs.readFileSync(path.join(outDir, "index.html"))).digest("hex").slice(0, 10);
      const build = `self.__BUILD__ = ${JSON.stringify({ version: hash, files })};\n`;
      fs.writeFileSync(sw, build + fs.readFileSync(sw, "utf8").replace(/^self\.__BUILD__ = .*\n/, ""));
    },
  };
}

// Demo-only config; the package itself builds via tsup (see tsup.config.ts).
// root=demo lets App.tsx import "../../src/index" directly (no build step needed
// to test changes); publicDir=assets serves the committed fonts/ (and, if you
// copy/symlink one in locally, a tiles/ dir) at "/fonts/..." / "/tiles/...".
export default defineConfig({
  root: "demo",
  publicDir: "../assets",
  server: { port: 5183 },
  define: { "import.meta.env.VITE_LOCAL_TILES": JSON.stringify(fs.existsSync(path.resolve(__dirname, "assets/tiles"))) },
  plugins: [react(), tailwindcss(), loadHints(), sharePages(), precacheList()],
  resolve: { alias: { "@": path.resolve(__dirname, "demo/src") } },
  build: { rollupOptions: { input: { main: path.resolve(__dirname, "demo/index.html"), reach: path.resolve(__dirname, "demo/reach/index.html"), qr: path.resolve(__dirname, "demo/qr/index.html") } } },
  // no manualChunks: it pulls rollup's shared helpers into maplibre-gl, which then loads before the panel
});

import { defineConfig, searchForWorkspaceRoot } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build:sandbox` produces one self-contained HTML file (dist-sandbox/index.html)
// with the in-browser simulation: the file to send around. `npm run build:site` builds the same
// simulation as ordinary files (dist-site/) for public hosting, where the server can compress
// and cache them. The normal build (dist/) talks to a real chain.
//
// No <link rel="preload"> for the fonts: measured on a throttled phone (4x CPU, 1.6 Mbps) it
// made the first paint 0.6 s later, because the fonts then compete with the script the page
// can't paint without. They load on first use instead (font-display: swap).
export default defineConfig(({ mode }) => ({
  plugins: mode === "sandbox" ? [react(), viteSingleFile()] : [react()],
  base: "./",
  build: { outDir: mode === "sandbox" ? "dist-sandbox" : mode === "site" ? "dist-site" : "dist", sourcemap: false },
  // the dev-only deploy page (#/deploy) reads the realm sources next to web/
  server: { fs: { allow: [searchForWorkspaceRoot(process.cwd()), "../contracts", "../demo-verifier"] } },
}));

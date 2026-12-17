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
//
// `npm run build:hosted` is the public site (dist-hosted/): the live app at the root, talking to
// mainnet and Onyx, and the same simulation in dist-hosted/sandbox/. It refuses to build without
// the real namespace, so the public site can't point at the placeholder realm.
export default defineConfig(({ mode }) => {
  if (mode === "hosted" && (!process.env.VITE_PP_NAMESPACE || process.env.VITE_PP_NAMESPACE === "ppass")) {
    throw new Error("build:hosted needs VITE_PP_NAMESPACE set to the deployed namespace (see vercel.json)");
  }
  return {
    plugins: mode === "sandbox" ? [react(), viteSingleFile()] : [react()],
    base: "./",
    build: {
      outDir: mode === "sandbox" ? "dist-sandbox" : mode === "site" ? "dist-site" : mode === "hosted" ? "dist-hosted" : "dist",
      sourcemap: false,
    },
    // the dev-only deploy page (#/deploy) reads the realm sources next to web/
    server: { fs: { allow: [searchForWorkspaceRoot(process.cwd()), "../contracts", "../demo-verifier"] } },
  };
});

import monaco from "@tomjs/vite-plugin-monaco-editor";
import react from "@vitejs/plugin-react-swc";
import { defineConfig } from "vite";

// C5.T1.1: local monaco assets (no CDN dependency)
export default defineConfig({
  plugins: [react(), monaco({ local: true })],
  build: {
    // C6.T2.3: disable preload helper so deferred wasm chunk is never eagerly fetched.
    modulePreload: false,
    rollupOptions: {
      output: {
        hoistTransitiveImports: false,
        // C6.T2.3 / ST.C6.06: explicit deferred chunk for wasm package import().
        manualChunks(id) {
          if (id.includes("vite/preload-helper")) {
            return "preload-helper";
          }
          if (id.endsWith("/packages/commands-wasm/dist/index.js")) {
            return "wasm-pack";
          }
          return undefined;
        },
      },
    },
  },
});

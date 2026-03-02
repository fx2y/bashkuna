import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import monaco from "@tomjs/vite-plugin-monaco-editor";

// C5.T1.1: local monaco assets (no CDN dependency)
export default defineConfig({
  plugins: [react(), monaco({ local: true })],
});

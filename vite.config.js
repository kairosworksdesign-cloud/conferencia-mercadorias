import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Capacitor loads the built app from ./dist as a local file (or via the
// dev server during `npx cap run android -l`), so we keep base relative.
export default defineConfig({
  plugins: [react()],
  base: "./",
  server: {
    host: true,
    port: 5173,
  },
  build: {
    outDir: "dist",
  },
});

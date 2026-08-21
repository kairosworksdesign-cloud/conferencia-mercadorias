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
  // O Tesseract.js (usado no OCR) carrega dependências pensadas
  // originalmente pra rodar no Node, que esperam encontrar uma variável
  // global chamada "global" — isso não existe dentro do navegador/WebView
  // do Android por padrão, e sem isso o app inteiro travava com tela
  // branca assim que abria. Isso resolve, apontando "global" pra
  // "globalThis" (o equivalente que existe em qualquer navegador).
  define: {
    global: "globalThis",
  },
});

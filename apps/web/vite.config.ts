import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the pages run on :5173 and pass /api calls to the server on :8080.
// The build goes to /dist/public, next to the bundled server, so one container serves both.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy: { "/api": "http://localhost:8080" } },
  build: { outDir: "../../dist/public", emptyOutDir: true },
});

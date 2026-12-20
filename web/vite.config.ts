import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// En dev, /api va al backend local (npm run dev en server/), como hace nginx
// en producción: la web siempre llama por rutas relativas.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": "http://localhost:4000" },
  },
});

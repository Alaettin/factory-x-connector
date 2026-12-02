import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5373,
    // Gleicher Ursprung wie im Betrieb: das Sitzungscookie braucht dann kein CORS.
    proxy: { "/api": "http://localhost:8091", "/healthz": "http://localhost:8091" },
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});

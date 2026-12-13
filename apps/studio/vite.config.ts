import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // The same build runs on localhost, a project subpath or a custom Pages domain.
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("/node_modules/")) return;
          if (id.includes("/@dnd-kit/")) return "arrange";
          if (["/yaml/", "/ajv/", "/ajv-formats/", "/dexie/"].some((part) => id.includes(part)))
            return "data";
          if (["/react/", "/react-dom/", "/scheduler/"].some((part) => id.includes(part)))
            return "react";
        }
      }
    }
  }
});

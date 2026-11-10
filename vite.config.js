import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Site servido na raiz do domínio (Firebase Hosting).
  base: "/",
});

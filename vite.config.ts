import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:4310" },
    fs: {
      deny: [
        ".env",
        ".env.*",
        "**/*.pem",
        "**/data/**",
        "**/server/**",
        "**/scripts/**",
        "**/tests/**",
      ],
    },
  },
  build: { sourcemap: true },
});

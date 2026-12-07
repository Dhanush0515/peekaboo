import { defineConfig } from "vite";
export default defineConfig({
  base: "/v07/",
  server: {
    watch: { ignored: ["**/.checkpoints/**", "**/review/**"] },
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.checkpoints/**", "**/server/**"] },
  },
  build: { rollupOptions: { input: ["index.html", "solo.html"] } },
});

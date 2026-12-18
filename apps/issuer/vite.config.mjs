import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
// Use depd's published browser entry in workerd, where dynamic eval is unavailable.
export default defineConfig({
  resolve: {
    alias: [{ find: /^depd$/, replacement: "depd/lib/browser/index.js" }],
  },
  plugins: [cloudflare()],
});

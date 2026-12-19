import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    base: process.env.GITHUB_ACTIONS ? "/cheap_ev_charging/" : "/",
    plugins: [react()],
    define: {
      "import.meta.env.VITE_NEON_AUTH_URL": JSON.stringify(
        env.VITE_NEON_AUTH_URL || env.NEON_AUTH_BASE_URL || "",
      ),
      "import.meta.env.VITE_NEON_DATA_API_URL": JSON.stringify(
        env.VITE_NEON_DATA_API_URL || env.NEON_DATA_API_URL || "",
      ),
    },
  };
});

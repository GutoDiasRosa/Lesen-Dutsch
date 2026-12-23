import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => {
  // Sem isto, um deploy mal configurado só falharia no navegador do usuário.
  if (command === "build" && !loadEnv(mode, import.meta.dirname).VITE_API_URL) {
    throw new Error("Defina VITE_API_URL antes do build (veja apps/web/.env.example).");
  }
  return { plugins: [react()], server: { port: 5173, strictPort: true } };
});

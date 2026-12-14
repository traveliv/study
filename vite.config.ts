import { defineConfig } from "vite";

export default defineConfig({
  // Относительные пути: сборка работает и на GitHub Pages (адрес /study/), и с любого другого адреса
  base: "./",
  server: {
    port: 5173,
    // Вторая часть учебника Python и её задачи берут главы и код сайта из соседней папки ../project
    fs: { allow: [".", "../project/backend", "../project/docs/learn"] },
    // Windows + Docker: изменения файлов замечаем опросом
    watch: { usePolling: process.env.VITE_POLLING === "true" },
  },
  worker: { format: "es" },
  build: { target: "es2022", chunkSizeWarningLimit: 4000 },
});

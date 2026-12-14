import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import {
  assertBuildEnvironment,
  PRODUCTION_OUT_DIR,
  readProductionReference,
  STAGING_MODE,
  STAGING_OUT_DIR,
  stagingAppPlugin,
} from "./scripts/lib/build-environment.mjs";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Antes de compilar: un build de pruebas nunca sale hablando con producción,
  // ni uno de producción con la banda de pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md §13).
  assertBuildEnvironment({
    mode,
    env: loadEnv(mode, __dirname, "VITE_"),
    production: readProductionReference(__dirname),
  });
  const staging = mode === STAGING_MODE;
  return {
    // Las mismas variables que acaba de revisar la regla de arriba.
    envDir: __dirname,
    server: {
      host: "::",
      port: 8080,
    },
    plugins: [react(), mode === "development" && componentTagger(), staging && stagingAppPlugin()].filter(Boolean),
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    build: {
      // Pruebas compila en su propia carpeta: `wrangler deploy` de producción sube dist/.
      outDir: staging ? STAGING_OUT_DIR : PRODUCTION_OUT_DIR,
      rollupOptions: {
        output: {
          manualChunks: {
            // Radix primitives import React directly. Keeping both in the same
            // chunk prevents a react-vendor <-> radix-ui cycle in Vite 7.
            'react-ui-vendor': [
              'react',
              'react-dom',
              'react-router-dom',
              '@radix-ui/react-accordion',
              '@radix-ui/react-dialog',
              '@radix-ui/react-dropdown-menu',
              '@radix-ui/react-popover',
              '@radix-ui/react-select',
              '@radix-ui/react-slot',
              '@radix-ui/react-tabs',
            ],
            'ui-vendor': ['lucide-react', 'recharts', 'date-fns'],
          },
        },
      },
    },
  };
});

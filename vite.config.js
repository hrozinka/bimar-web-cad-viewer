import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const CSP = readFileSync('public/.htaccess', 'utf8').match(/Content-Security-Policy "(.*)"/)[1]

export default defineConfig({
  // číslo sestavení v adresách workerů – hosting je jinak drží v cache 7 dní
  define: { __BUILD_ID__: JSON.stringify(String(Date.now())) },
  base: './', // běží z libovolné podsložky (bimar.cz/cad-viewer/)
  // při "npm run preview" simuluje hlavičku CSP pro složku /cad-viewer (viz public/.htaccess)
  preview: { headers: { 'Content-Security-Policy': CSP } },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 8000 },
})

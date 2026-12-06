import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import { imagetools } from 'vite-imagetools'

// Office area at admin.9arquitetura.com.br. The build goes into the Worker, which serves it
// behind Cloudflare Access; in development /api goes to `wrangler dev` on port 8787.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [
    react(),
    imagetools({
      include: /^[^?]+\.(jpe?g|JPG)(\?.*)?$/,
      defaultDirectives: new URLSearchParams({
        w: '1600',
        withoutEnlargement: 'true',
        format: 'webp',
        quality: '78',
      }),
    }),
  ],
  build: {
    outDir: fileURLToPath(new URL('../worker/admin-dist', import.meta.url)),
    emptyOutDir: true,
  },
  server: {
    port: 5174,
    proxy: { '/api': 'http://localhost:8787' },
  },
})

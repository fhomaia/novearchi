import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react-swc'
import { imagetools } from 'vite-imagetools'

// Static hosts answer 404 for client-side routes on a direct access, so each
// route gets its own copy of the entry HTML. A route can also get its own title and
// link-preview tags (WhatsApp and others read them without running the app).
interface RouteMeta {
  title: string
  description: string
  image: string
  url: string
}

const escapeAttr = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

const previewTags = (meta: RouteMeta) =>
  [
    `<meta name="description" content="${escapeAttr(meta.description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Nove Arquitetura">`,
    `<meta property="og:locale" content="pt_BR">`,
    `<meta property="og:title" content="${escapeAttr(meta.title)}">`,
    `<meta property="og:description" content="${escapeAttr(meta.description)}">`,
    `<meta property="og:url" content="${meta.url}">`,
    `<meta property="og:image" content="${meta.image}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('\n    ')

const spaRoutes = (routes: Record<string, RouteMeta | null>): Plugin => ({
  name: 'spa-routes',
  apply: 'build',
  closeBundle() {
    const entry = readFileSync(resolve('dist/index.html'), 'utf8')
    for (const [route, meta] of Object.entries(routes)) {
      mkdirSync(resolve('dist', route), { recursive: true })
      const html = meta
        ? entry.replace(/<title>[^<]*<\/title>/, `<title>${escapeAttr(meta.title)}</title>\n    ${previewTags(meta)}`)
        : entry
      writeFileSync(resolve('dist', route, 'index.html'), html)
    }
  },
})

const SITE = 'https://www.9arquitetura.com.br'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Originals stay in src/assets; only these optimized versions are deployed.
    // An import can override the defaults, e.g. photo.jpg?w=800
    imagetools({
      include: /^[^?]+\.(jpe?g|JPG)(\?.*)?$/,
      defaultDirectives: new URLSearchParams({
        w: '1600',
        withoutEnlargement: 'true',
        format: 'webp',
        quality: '78',
      }),
    }),
    spaRoutes({
      about: null,
      privacidade: {
        title: 'Política de privacidade | Nove Arquitetura',
        description: 'Como a Nove Arquitetura trata os dados do site, do briefing e da área interna.',
        image: `${SITE}/og/briefing.jpg`,
        url: `${SITE}/privacidade/`,
      },
      // The personal link sent by WhatsApp shows this card under the message
      briefing: {
        title: 'Briefing de projeto | Nove Arquitetura',
        description: 'Conta pra gente como é a casa dos seus sonhos. Suas respostas ficam salvas se precisar parar no meio.',
        image: `${SITE}/og/briefing.jpg`,
        url: `${SITE}/briefing/`,
      },
    }),
  ],
  base: '/',
});

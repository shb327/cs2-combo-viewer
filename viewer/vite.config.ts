import { cpSync, createReadStream, existsSync, readdirSync, readFileSync, stat } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'

/**
 * The build copies public/ without public/assets: the game assets are served from elsewhere (VITE_ASSET_BASE).
 * In development they come from the local asset folder (localAssets below).
 */
function publicWithoutAssets(): Plugin {
  let outDir = 'dist'
  return {
    name: 'public-without-assets',
    apply: 'build',
    configResolved(config) { outDir = config.build.outDir },
    closeBundle() {
      for (const entry of readdirSync('public')) {
        if (entry !== 'assets') cpSync(path.join('public', entry), path.join(outDir, entry), { recursive: true })
      }
    },
  }
}

/**
 * assets/404.html in the build: Cloudflare Pages answers a missing file with the nearest 404.html above it, as an
 * uncached 404. Without it a file asked for while a deploy spreads got index.html as a 200, kept for a year by the
 * /assets/* rule in public/_headers. There must be no 404.html at the top: page links rely on Pages serving index.html.
 */
function assetsNotFound(): Plugin {
  return {
    name: 'assets-not-found',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'assets/404.html',
        source: '<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><title>Not found</title></head>\n<body>Not found</body>\n</html>\n',
      })
    },
  }
}

/** Where the extracted assets live on this machine (outside the repo); the dev server serves them at /assets/. */
const DEFAULT_ASSET_DIR = 'C:/cs2-data/extracted/web'

const CONTENT_TYPES: Record<string, string> = {
  '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png',
  '.exr': 'image/x-exr', '.hdr': 'image/vnd.radiance', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.bin': 'application/octet-stream',
}

/** Serves /assets/* from the local asset folder in development and preview; a file that isn't there is a 404. */
function localAssets(dir: string): Plugin {
  const root = path.resolve(dir)
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const rel = decodeURIComponent((req.url ?? '/').split('?')[0])
    const file = path.resolve(root, '.' + rel)
    if (!file.startsWith(root + path.sep)) { res.statusCode = 403; res.end(); return }
    stat(file, (err, st) => {
      if (err || !st.isFile()) { if (rel.endsWith('/')) next(); else { res.statusCode = 404; res.end() } return }
      res.setHeader('Content-Type', CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream')
      res.setHeader('Content-Length', st.size)
      res.setHeader('Cache-Control', 'no-cache')
      createReadStream(file).pipe(res)
    })
  }
  return {
    name: 'local-assets',
    configureServer(server) { server.middlewares.use('/assets', handler) },
    // The build's own scripts are under /assets/ too: preview only takes the asset folder's paths.
    configurePreviewServer(server) {
      server.middlewares.use('/assets', (req, res, next) => (req.url?.startsWith('/extracted/') ? handler(req, res, next) : next()))
    },
  }
}

/**
 * public/_headers (Cloudflare Pages' format) on vite preview too, so the production build is checked under the same
 * Content-Security-Policy and frame-ancestors as the hosted viewer. Not in development: Vite's dev client needs inline
 * scripts.
 */
function previewHeaders(): Plugin {
  const rules: Array<{ pattern: RegExp; headers: Array<[string, string]> }> = []
  const glob = (p: string) => new RegExp('^' + p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$')
  for (const line of readFileSync('public/_headers', 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) rules.push({ pattern: glob(line.trim()), headers: [] })
    else {
      const i = line.indexOf(':')
      rules[rules.length - 1]?.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()])
    }
  }
  return {
    name: 'preview-headers',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '/').split('?')[0]
        for (const rule of rules) if (rule.pattern.test(url)) for (const [k, v] of rule.headers) res.setHeader(k, v)
        next()
      })
    },
  }
}

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }

export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react(), tailwindcss(), localAssets(loadEnv(mode, process.cwd(), '').CS2_ASSET_DIR || DEFAULT_ASSET_DIR), publicWithoutAssets(), assetsNotFound(), previewHeaders()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: { port: 5320, strictPort: true, host: '127.0.0.1' },
  preview: { port: 5321, strictPort: true, host: '127.0.0.1' },
  build: {
    copyPublicDir: false,
    rollupOptions: {
      output: {
        // Libraries apart from the app's code: they change rarely (cached across deploys) and three.js
        // (the heaviest) is only fetched by the routes that draw 3D.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/node_modules[\\/](three)[\\/]/.test(id)) return 'three'
          if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'react'
          if (/node_modules[\\/](@base-ui)[\\/]/.test(id)) return 'base-ui'
          return 'vendor'
        },
      },
    },
  },
}))

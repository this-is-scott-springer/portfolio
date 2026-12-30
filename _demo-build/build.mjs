// Builds the fitness app into a folder of static files that works from any path.
//
// Usage: node build.mjs <output folder> [--title "Page title"]
//
// The app's own build uses Vite. Vite isn't available here, so this bundles the
// same source with esbuild and the same library versions from node_modules.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const esbuild = require(process.env.ESBUILD || 'esbuild')

const root = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const outdir = path.resolve(root, args[0] || 'out')
const demo = args.includes('--demo')
const titleAt = args.indexOf('--title')
const title = titleAt > -1 ? args[titleAt + 1] : demo ? 'Personal Training (demo)' : 'Personal Training'

fs.rmSync(outdir, { recursive: true, force: true })
fs.mkdirSync(outdir, { recursive: true })

// The demo is built from a copy of src with two small, checked edits. src itself is never changed.
let srcDir = 'src'
if (demo) {
  srcDir = '.src-demo'
  const work = path.join(root, srcDir)
  fs.rmSync(work, { recursive: true, force: true })
  fs.cpSync(path.join(root, 'src'), work, { recursive: true })
  fs.mkdirSync(path.join(work, 'demo'))
  fs.copyFileSync(path.join(root, 'demo-src/demoSeed.ts'), path.join(work, 'demo/demoSeed.ts'))
  const edit = (file, from, to, times) => {
    const f = path.join(work, file)
    const text = fs.readFileSync(f, 'utf8')
    const found = text.split(from).length - 1
    if (found !== times) throw new Error(`${file}: expected ${times} of "${from}", found ${found}`)
    fs.writeFileSync(f, text.split(from).join(to))
  }
  // 1. Hash routing, so the app works from any folder and a refresh never 404s on a static host.
  edit('main.tsx', 'BrowserRouter', 'HashRouter', 3)
  // 2. Load the sample data right after the app's own first-run setup.
  edit('App.tsx', "import { ensureSeeded } from './db/db'\n", "import { ensureSeeded } from './db/db'\nimport { seedDemo } from './demo/demoSeed'\n", 1)
  edit('App.tsx', 'ensureSeeded()\n      .catch(', 'ensureSeeded()\n      .then(seedDemo)\n      .catch(', 1)
}

const result = await esbuild.build({
  absWorkingDir: root,
  entryPoints: { app: `${srcDir}/main.tsx` },
  bundle: true,
  format: 'esm',
  splitting: true,
  outdir,
  entryNames: 'assets/[name]-[hash]',
  chunkNames: 'assets/[name]-[hash]',
  minify: true,
  target: ['es2020'],
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: {
    'date-fns': path.resolve(root, 'shims/date-fns.js'),
    recharts: path.resolve(root, 'node_modules/recharts/umd/Recharts.js'),
    dexie: path.resolve(root, 'node_modules/dexie/dist/modern/dexie.mjs'),
  },
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
})

const outputs = Object.entries(result.metafile.outputs)
const rel = (p) => path.relative(outdir, path.resolve(root, p)).split(path.sep).join('/')
const entry = outputs.find(([, o]) => o.entryPoint === `${srcDir}/main.tsx`)
const entryJs = rel(entry[0])
const entryCss = rel(entry[1].cssBundle)

for (const f of fs.readdirSync(path.join(root, 'public'))) {
  fs.copyFileSync(path.join(root, 'public', f), path.join(outdir, f))
}

const piece = (name) => (demo ? fs.readFileSync(path.join(root, 'demo-src', name), 'utf8').trim() + '\n    ' : '')
const extraHead = piece('head-extra.html')
const extraBody = piece('body-extra.html')

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="favicon.svg" />
    <link rel="apple-touch-icon" href="apple-touch-icon.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover, maximum-scale=1.0, user-scalable=no" />
    <meta name="theme-color" content="#0f172a" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Training" />
    <title>${title}</title>
    <link rel="stylesheet" href="${entryCss}" />
    <link rel="manifest" href="manifest.webmanifest" />
    ${extraHead}<script type="module" src="${entryJs}"></script>
  </head>
  <body>
    ${extraBody}<div id="root"></div>
  </body>
</html>
`
fs.writeFileSync(path.join(outdir, 'index.html'), html)

const manifest = {
  name: title,
  short_name: 'Training',
  description: 'Log workouts, plan routines, and track progress, offline.',
  start_url: './',
  scope: './',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#0f172a',
  theme_color: '#0f172a',
  lang: 'en',
  icons: [
    { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}
fs.writeFileSync(path.join(outdir, 'manifest.webmanifest'), JSON.stringify(manifest))

// Third-party licences for everything bundled into the JavaScript.
const packs = ['react', 'react-dom', 'scheduler', 'react-router', 'react-router-dom', '@remix-run/router', 'dexie', 'dexie-react-hooks', 'date-fns', 'recharts', 'prop-types']
let notices = 'This app bundles the open-source libraries below. Their licences follow.\n'
for (const p of packs) {
  const dir = path.join(root, 'node_modules', p)
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  notices += `\n\n================================================================\n${pkg.name} ${pkg.version} (${pkg.license})\n================================================================\n`
  for (const f of ['LICENSE', 'LICENSE.md', 'NOTICE']) {
    if (fs.existsSync(path.join(dir, f))) notices += '\n' + fs.readFileSync(path.join(dir, f), 'utf8').trim() + '\n'
  }
}
notices += '\n\n================================================================\nRecharts also bundles the libraries named in its own notice:\n================================================================\n\n'
notices += fs.readFileSync(path.join(root, 'node_modules/recharts/umd/Recharts.js.LICENSE.txt'), 'utf8')
fs.writeFileSync(path.join(outdir, 'third-party-licenses.txt'), notices)

if (demo) {
  // Same promise as the real app: once opened, it keeps working with no connection.
  const files = ['index.html', 'manifest.webmanifest', 'favicon.svg', 'apple-touch-icon.png', 'pwa-192.png', 'pwa-512.png']
  for (const [file] of outputs) files.push(rel(file))
  const version = path.basename(entryJs, '.js').split('-').pop() + path.basename(entryCss, '.css').split('-').pop()
  const sw = fs
    .readFileSync(path.join(root, 'demo-src/sw.js'), 'utf8')
    .replace('__VERSION__', version)
    .replace('__FILES__', JSON.stringify(files))
  fs.writeFileSync(path.join(outdir, 'sw.js'), sw)
}

for (const [file, o] of outputs) console.log(String(o.bytes).padStart(8), rel(file))
console.log('built', path.relative(root, outdir) || '.', '| entry', entryJs, entryCss)

// Copies the Pyodide runtime out of node_modules into public/pyodide/ so it's
// self-hosted on the same origin as the app (served as static files by
// Cloudflare Pages / Vite) rather than pulled from a third-party CDN.
// public/pyodide/ is gitignored - this runs on postinstall, so the files
// always match the installed (pinned) pyodide package version.
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'node_modules', 'pyodide')
const target = join(root, 'public', 'pyodide')

const RUNTIME_FILES = [
  'pyodide.mjs',
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
]

mkdirSync(target, { recursive: true })
for (const file of RUNTIME_FILES) {
  copyFileSync(join(source, file), join(target, file))
}
console.log(`Copied ${RUNTIME_FILES.length} Pyodide runtime files to public/pyodide/`)

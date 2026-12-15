import { defineConfig } from 'vitest/config'
import type { PluginOption } from 'vite'
import react from '@vitejs/plugin-react'
import { problemData } from './vite-plugin-problem-data.ts'

// Phase 0 spike for annotating the running app (not just a static Lavish
// artifact) - see lavish-axi's docs/adr/0001-live-app-annotation-overlay.md.
// Dev-only (apply: 'serve' inside the plugin itself), and it fails soft if
// the Lavish server isn't running.
//
// lavish-axi is `npm link`-ed on the dev machine only, never a package.json
// dependency, so a clean install - Cloudflare Pages' build, or any fresh
// clone - doesn't have it. A static import broke every deploy, so it's
// loaded optionally: skipped when the package is absent, any other error
// still surfaces.
async function optionalLavishLive(): Promise<PluginOption[]> {
  try {
    const { lavishLive } = await import('lavish-axi/vite-plugin')
    return [lavishLive({ name: 'dsa-prep-live' })]
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_MODULE_NOT_FOUND') return []
    throw error
  }
}

// Top-level await (not a config function) keeps the default export a plain
// object, which e2e/vite.config.e2e.ts passes to mergeConfig.
const lavishPlugins = await optionalLavishLive()

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), problemData(), ...lavishPlugins],
  // Vite only exposes env vars to client code (import.meta.env) when their
  // name matches this prefix - normally 'VITE_'. FEEDBACK_ENDPOINT/SECRET
  // are the only env vars this app reads client-side, so they're named
  // explicitly here instead of using the 'VITE_' prefix.
  envPrefix: 'FEEDBACK_',
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // React + framer-motion change far less often than the app's own
            // code, so a deploy doesn't make returning visitors re-download
            // them. Listed by name, not /node_modules/: a catch-all group
            // would also pull the lazily loaded CodeMirror chunk into the
            // eager one.
            {
              name: 'vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|framer-motion|motion-dom|motion-utils)[\\/]/,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
  },
})
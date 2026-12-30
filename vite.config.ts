import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { framePolicyPlugin, sitePlugin } from './vite.site.ts'
import { VitePWA } from 'vite-plugin-pwa'

const BUILD_TIME = new Date().toISOString()

export default defineConfig(({ mode }) => ({
  build: {
    // Firestore is a single module of about 560 kB that can't be split further
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Firebase in separate files: they change rarely, so they stay cached between releases
        codeSplitting: {
          groups: [
            { name: 'firestore', test: /node_modules[\\/]@firebase[\\/]firestore/ },
            { name: 'firebase', test: /node_modules[\\/]@?firebase[\\/]/ },
          ],
        },
      },
    },
  },
  define: {
    __BUILD_TIME__: JSON.stringify(BUILD_TIME),
  },
  plugins: [
    sitePlugin(loadEnv(mode, process.cwd()).VITE_SITE_URL),
    framePolicyPlugin(loadEnv(mode, process.cwd()).VITE_FIREBASE_AUTH_DOMAIN),
    react(),
    tailwindcss(),
    VitePWA({
      // the new version waits until the user taps "Оновити" (see src/ui/pwa.ts) — no surprise reloads mid-input
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icon-180.png'],
      manifest: {
        name: 'TutorWeek — розклад і оплати репетитора',
        short_name: 'TutorWeek',
        description: 'Розклад занять, оплати учнів, борги, канікули та заробіток репетитора',
        id: '/',
        scope: '/',
        categories: ['education', 'productivity', 'business'],
        shortcuts: [
          { name: 'Розклад', url: '/', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Як встановити', url: '/install', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }] },
        ],
        lang: 'uk',
        display: 'standalone',
        start_url: '/',
        background_color: '#f8fafc',
        theme_color: '#4f46e5',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Firebase auth helper pages must never be served from the cache
        navigateFallbackDenylist: [/^\/__\//],
      },
    }),
  ],
}))

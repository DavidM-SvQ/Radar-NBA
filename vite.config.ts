import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          id: '/',
          name: 'RadarNBA — Inteligencia Estadística',
          short_name: 'RadarNBA',
          description:
            'Análisis profundo de la NBA: anomalías, rachas, comparativas avanzadas, Mi NBA y juegos diarios.',
          lang: 'es',
          theme_color: '#0B1120',
          background_color: '#0B1120',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              // Public NBA API data: always fetch fresh when online, seamlessly serve cached snapshot when offline
              urlPattern: ({ url, request }) =>
                request.method === 'GET' && url.pathname.startsWith('/api/nba/'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'radarnba-api-cache',
                networkTimeoutSeconds: 6,
                expiration: {
                  maxEntries: 90,
                  maxAgeSeconds: 60 * 60 * 24 * 7, // 7 days offline fallback
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Team logos & NBA player headshots for offline readability
              urlPattern:
                /^https:\/\/(cdn\.nba\.com|a\.espncdn\.com|s\.espncdn\.com)\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'radarnba-media-cache',
                expiration: {
                  maxEntries: 250,
                  maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: process.env.ENABLE_DEV_PWA === 'true',
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    },
    optimizeDeps: {
      // All client dependencies are explicitly listed below. Disabling runtime
      // discovery prevents Vite from rotating `browserHash` (?v=...) mid-session
      // when navigating to React.lazy routes while HMR is disabled, which would
      // otherwise load a second copy of React and break hooks.
      noDiscovery: true,
      holdUntilCrawlEnd: true,
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'recharts',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
      ],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (
                id.includes('/react/') ||
                id.includes('/react-dom/') ||
                id.includes('/scheduler/')
              ) {
                return 'vendor-react';
              }
              if (id.includes('/lucide-react/')) {
                return 'vendor-icons';
              }
              if (
                id.includes('/recharts/') ||
                id.includes('/d3-') ||
                id.includes('/victory-vendor/')
              ) {
                return 'vendor-charts';
              }
              if (id.includes('/firebase/') || id.includes('/@firebase/')) {
                return 'vendor-firebase';
              }
            }
            return undefined;
          },
        },
      },
    },
  };
});

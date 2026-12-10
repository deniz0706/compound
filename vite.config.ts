import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Relative asset URLs work both on GitHub Pages project paths and inside Capacitor's file:// shell.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [],
      manifest: {
        name: 'COMPOUND',
        short_name: 'COMPOUND',
        description: 'Kişisel finans ve sermaye yönetimi',
        theme_color: '#101512',
        background_color: '#101512',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [{ src: 'compound-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }]
      },
      workbox: { navigateFallback: './index.html' }
    })
  ]
})
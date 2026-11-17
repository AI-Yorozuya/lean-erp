import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [vue(), tailwindcss()],

  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:8000',
        // 外部限制：Django 的 CSRF 會比對瀏覽器送的 Origin 和後端看到的 Host，proxy 改了 Host，登入後的 POST 都會 403（https://docs.djangoproject.com/en/stable/ref/csrf/）
        changeOrigin: false,
      },
      '/admin': {
        target: process.env.VITE_ADMIN_PROXY_TARGET || 'http://localhost:5174',
        changeOrigin: false,
        ws: true,
      },
    },
  },
})

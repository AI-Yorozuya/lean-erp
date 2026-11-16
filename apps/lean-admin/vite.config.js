import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  // 後台掛在 /admin：前台（apps/lean-web）在 /，後台在 /admin，跟正式環境的 Caddy 一樣、同一個網址（登入的 cookie 同一份）。
  // 本機從前台那個網址 http://localhost:5173/admin/ 進來（前台的 vite 把 /admin 轉到這裡）；直接開 http://localhost:5174/admin/ 也行。
  base: '/admin/',

  // tailwindcss()：Tailwind v4 的官方 Vite plugin（v4 不需要 tailwind.config.js /
  // postcss.config.js，主題 token 直接寫在 src/assets/index.css 的 @theme 裡）。
  plugins: [vue(), tailwindcss()],

  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  server: {
    // 後台用 5174。
    port: 5174,
    // 把打到 /api 的請求，dev 時轉給後端的 :8000。
    // 好處：前端程式碼一律用相對路徑 /api/...，不用管 CORS、也不用寫死後端網址。
    proxy: {
      '/api': {
        // 容器內跑（docker compose）時由 VITE_API_PROXY_TARGET 指到 compose 內網的 backend；
        // host 上直接跑則 fallback localhost。兩種起法共用同一份 config。
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:8000',
        // 不改 Host：瀏覽器送來的 Origin（localhost:5174）要跟後端看到的 Host 一致，
        // Django 的 CSRF 才認得這是同一個站；改了 Host 每個登入後的 POST 都會 403。
        changeOrigin: false,
      },
    },
  },
})

import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// 前台（客人用的網站）：跟後台 apps/lean-admin 同一套（Vue 3 + Vite + Tailwind v4 + shadcn-vue）；設計 token 各自一份（前台的在 src/assets/theme.css，換成店的顏色後台不跟著變）。
// 網址怎麼分（跟正式環境的 Caddy 一樣，見 infra/DEPLOY.md「網址怎麼分」）：
//   /        前台（這個 app）
//   /admin/  後台（apps/lean-admin，vite 的 base 是 /admin/）
//   /api/    後端
// 本機只開這一個網址 http://localhost:5173：/api 轉給後端、/admin 轉給後台的 vite。前後台同一個網址，登入的 cookie 同一份，
// 不用管 CORS；會員和員工的登入在後端分開記（apps/members/auth.py），會員進不了後台。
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
      // 容器內跑（docker compose）時由環境變數指到 compose 內網的 backend、admin；host 上直接跑則 fallback localhost。
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:8000',
        // 不改 Host：瀏覽器送來的 Origin（localhost:5173）要跟後端看到的 Host 一致，Django 的 CSRF 才認得是同一個站
        changeOrigin: false,
      },
      '/admin': {
        target: process.env.VITE_ADMIN_PROXY_TARGET || 'http://localhost:5174',
        changeOrigin: false,
        ws: true, // 後台改程式自動更新（vite 的 HMR）走 websocket，一起轉
      },
    },
  },
})

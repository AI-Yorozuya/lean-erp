<script setup>
// 種子首頁：骨架跑起來的證據頁。你的系統照 intents/ 的頁面清單長出來後，這頁會被第一張列表頁取代。
import { ref, onMounted } from 'vue'
import { getHealth } from '@/api'
import { useSession } from '@/session'

const { user } = useSession()
const health = ref(null)
onMounted(async () => {
  try { health.value = await getHealth() } catch { health.value = { status: 'down' } }
})
</script>

<template>
  <div class="p-8">
    <h1 class="text-2xl font-semibold">lean-stack</h1>
    <p class="mt-2 text-muted-foreground">商業系統的基礎骨架：登入、背景任務、部署。你的資料與頁面從這裡長出來。</p>
    <p class="mt-6 text-sm">
      後端連線：<span class="font-mono">{{ health?.status ?? '…' }}</span>
      <span class="ml-4">登入者：<span class="font-mono">{{ user?.display_name ?? '…' }}</span></span>
    </p>
    <p class="mt-8 text-sm text-muted-foreground">
      這個系統的判斷寫在 <span class="font-mono">intents/</span>：把意圖收斂做出來的意圖清單、頁面清單、原型放進去，再照頁面清單一頁一頁蓋。
    </p>
  </div>
</template>

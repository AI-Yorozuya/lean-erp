<script setup>
import { useRouter } from 'vue-router'
import { ArrowLeft } from '@lucide/vue'

const props = defineProps({
  title: { type: String, required: true },
  backText: { type: String, default: '回上一頁' },
  fallback: { type: String, default: '/' }
})

const router = useRouter()
function goBack() {
  if (window.history.state?.back) router.back()
  else router.push(props.fallback)
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
    <button
      v-ripple
      type="button"
      class="state-layer relative flex h-8 shrink-0 cursor-pointer whitespace-nowrap items-center gap-1.5 rounded-full bg-primary px-5 text-sm text-primary-foreground"
      @click="goBack"
    >
      <ArrowLeft class="size-4" />
      <span>{{ backText }}</span>
    </button>
    <span class="text-border">|</span>
    <h1 class="whitespace-nowrap text-xl font-semibold">{{ title }}</h1>
    <div class="flex min-w-0 flex-1 basis-[32rem] flex-wrap items-center gap-3"><slot /></div>
  </div>
</template>

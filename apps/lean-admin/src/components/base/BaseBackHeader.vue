<script setup>
import { useRouter } from 'vue-router'
import { ArrowLeft } from '@lucide/vue'
import { Button } from '@/components/ui/button'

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
  <div class="-mt-1 mb-3 flex min-h-[var(--height-control-sm)] flex-wrap items-center gap-x-2.5 gap-y-2">
    <Button type="button" size="xs" shape="pill" class="px-3" @click="goBack"><ArrowLeft class="size-3.5" />{{ backText }}</Button>
    <span class="mx-0.5 h-4 w-px bg-foreground/25" aria-hidden="true" />
    <h1 class="whitespace-nowrap text-lg font-bold">{{ title }}</h1>
    <div class="flex min-w-0 flex-1 basis-[32rem] flex-wrap items-center gap-3"><slot /></div>
  </div>
</template>

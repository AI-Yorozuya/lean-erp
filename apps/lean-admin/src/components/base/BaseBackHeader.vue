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
  <div class="back-header mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-2 pb-1">
    <Button type="button" size="xs" shape="pill" class="px-3" @click="goBack"><ArrowLeft class="size-3.5" />{{ backText }}</Button>
    <span class="mx-0.5 h-4 w-px bg-foreground/25" aria-hidden="true" />
    <h1 class="whitespace-nowrap text-lg font-bold">{{ title }}</h1>
    <div class="flex min-w-0 flex-1 basis-[32rem] flex-wrap items-center gap-3"><slot /></div>
  </div>
</template>

<style scoped>
.back-header {
  min-height: calc(var(--height-control-sm) + 4px);
  margin-top: -4px;
}
@media (width >= 768px) {
  .back-header {
    position: sticky;
    top: calc(-1 * var(--page-top));
    z-index: 20;
    min-height: calc(var(--height-control-sm) + 20px);
    padding: 16px var(--page-x) 4px;
    margin: calc(-1 * var(--page-top)) calc(-1 * var(--page-x)) 8px;
    background: var(--background);
  }
  .back-header::after {
    position: absolute;
    inset: 100% 0 auto;
    height: 8px;
    pointer-events: none;
    content: '';
    background: linear-gradient(var(--background), transparent);
  }
}
</style>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useDevice } from '@/composables/useDevice'

const props = defineProps({
  title: { type: String, required: true },
  backText: { type: String, default: '回上一頁' },
  fallback: { type: String, default: '/' }
})

const { isMobile } = useDevice()
const router = useRouter()
function goBack() {
  if (window.history.state?.back) router.back()
  else router.push(props.fallback)
}

const header = ref(null)
const scrolled = ref(false)
let scroller = null
const onScroll = () => { scrolled.value = scroller.scrollTop > 0 }
onMounted(() => {
  scroller = header.value.closest('main')
  scroller.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})
onBeforeUnmount(() => scroller.removeEventListener('scroll', onScroll))
</script>

<template>
  <div ref="header" :class="scrolled && 'is-scrolled'" class="back-header mb-2 flex items-center md:flex-wrap gap-x-2.5 gap-y-2 pb-1">
    <Button type="button" size="xs" shape="pill" class="hit-44 px-3 max-md:h-8" @click="goBack"><ArrowLeft class="size-3.5" /><span class="max-md:sr-only">{{ backText }}</span></Button>
    <span class="mx-0.5 h-4 w-px bg-foreground/25" aria-hidden="true" />
    <h1 class="truncate text-lg font-bold md:whitespace-nowrap">{{ title }}</h1>
    <div class="flex shrink-0 items-center gap-3 md:min-w-0 md:flex-1 md:basis-[32rem] md:flex-wrap">
      <slot />
      <div v-if="$slots.actions" class="ml-auto flex flex-wrap items-center gap-2 max-md:hidden">
        <Teleport defer to="#page-actions" :disabled="!isMobile"><slot name="actions" /></Teleport>
      </div>
    </div>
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
    padding: 16px var(--page-x) 8px;
    margin: calc(-1 * var(--page-top)) calc(-1 * var(--page-x)) 4px;
    background: var(--background);
    transition: box-shadow 0.15s;
  }
  .back-header.is-scrolled {
    box-shadow:
      0 1px 0 var(--header-line),
      0 6px 12px -8px rgb(20 38 74 / 0.18);
  }
}
</style>

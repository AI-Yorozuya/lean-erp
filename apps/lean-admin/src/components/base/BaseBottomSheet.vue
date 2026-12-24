<script setup>
import { onBeforeUnmount, watch } from 'vue'
import { X } from '@lucide/vue'

const props = defineProps({
  title: { type: String, default: '' },
  // 外部限制：iOS 的 100vh 把網址列算進去，底部會被切，所以用 dvh。
  maxHeight: { type: String, default: '85dvh' },
  closeText: { type: String, default: '關閉' }
})
const open = defineModel('open', { type: Boolean, default: false })

let counted = false
function lockBackground(on) {
  if (on === counted) return
  counted = on
  const html = document.documentElement
  const n = Number(html.dataset.sheets || 0) + (on ? 1 : -1)
  html.dataset.sheets = String(Math.max(n, 0))
  html.classList.toggle('sheet-open', n > 0)
}
watch(open, (v) => lockBackground(v), { immediate: true })
onBeforeUnmount(() => lockBackground(false))
</script>

<template>
  <Teleport to="body">
    <transition
      enter-active-class="transition-opacity duration-200"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-150"
      leave-to-class="opacity-0"
    >
      <div v-if="open" class="fixed inset-0 z-50 bg-[var(--scrim)]" @click="open = false" />
    </transition>
    <transition
      enter-active-class="transition-transform duration-200 ease-out"
      enter-from-class="translate-y-full"
      leave-active-class="transition-transform duration-150 ease-in"
      leave-to-class="translate-y-full"
    >
      <div
        v-if="open"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        class="fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl bg-card text-card-foreground shadow-2xl"
        :style="{ maxHeight: props.maxHeight }"
      >
        <div class="flex shrink-0 items-center justify-between pt-1 pl-5">
          <h2 class="text-base font-semibold">{{ title }}</h2>
          <button
            v-ripple
            type="button"
            aria-label="關閉"
            class="state-layer relative inline-flex size-11 items-center justify-center text-muted-foreground"
            @click="open = false"
          >
            <X class="size-5" />
          </button>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3">
          <slot />
        </div>

        <div
          class="flex shrink-0 flex-col gap-2 border-t border-border pt-3"
          style="
            padding-bottom: calc(12px + env(safe-area-inset-bottom));
            padding-left: max(20px, env(safe-area-inset-left));
            padding-right: max(20px, env(safe-area-inset-right));
          "
        >
          <slot name="footer" />
          <button
            v-if="closeText"
            v-ripple
            type="button"
            class="state-layer relative h-11 w-full rounded-md border border-border text-sm font-medium"
            @click="open = false"
          >
            {{ closeText }}
          </button>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

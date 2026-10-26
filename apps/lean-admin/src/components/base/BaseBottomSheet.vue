<script setup>
// 底部抽屜：手機的對話框、選單、表單都用它（.agents/skills/admin-ui/手機與前台.md 第四節）。
// 四段固定：把手 → 標題列（右上 44×44 的 ✕）→ 中間內容（只有這裡捲）→ 底部按鈕（主要動作滿寬在上、「關閉」在下）。
// 拖動關閉只綁在把手和標題列、拖超過 80px 才關；打開時背景不能捲；最高 85dvh（100vh 在 iOS 會被切）。
// 桌機用 BaseFormDialog、手機用這個，裡面的內容元件共用一份：
//   <component :is="isMobile ? BaseBottomSheet : BaseFormDialog" v-model:open="open" title="新增員工"> … </component>
import { onBeforeUnmount, ref, watch } from 'vue'
import { X } from '@lucide/vue'

const props = defineProps({
  title: { type: String, default: '' },
  maxHeight: { type: String, default: '85dvh' },
  closeText: { type: String, default: '關閉' }, // 底部那顆；傳空字串就不出現（有自己的「取消」時）
})
const open = defineModel('open', { type: Boolean, default: false })

// 打開幾個抽屜：html 加 sheet-open，背景不能捲、PWA 的浮動導覽列先藏起來（iOS 上它會蓋住抽屜）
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

// 拖把手、標題列往下關
const drag = ref(0)
let startY = null
function onDown(e) { startY = e.clientY; e.currentTarget.setPointerCapture?.(e.pointerId) }
function onMove(e) { if (startY !== null) drag.value = Math.max(0, e.clientY - startY) }
function onUp() {
  if (startY === null) return
  if (drag.value > 80) open.value = false
  drag.value = 0
  startY = null
}
</script>

<template>
  <Teleport to="body">
    <transition enter-active-class="transition-opacity duration-200" enter-from-class="opacity-0" leave-active-class="transition-opacity duration-150" leave-to-class="opacity-0">
      <div v-if="open" class="fixed inset-0 z-50 bg-black/40" @click="open = false" />
    </transition>
    <transition enter-active-class="transition-transform duration-200 ease-out" enter-from-class="translate-y-full" leave-active-class="transition-transform duration-150 ease-in" leave-to-class="translate-y-full">
      <div
        v-if="open"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        class="fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl bg-card text-card-foreground shadow-2xl"
        :style="{ maxHeight: props.maxHeight, transform: drag ? `translateY(${drag}px)` : undefined }"
      >
        <!-- 把手＋標題列：拖這裡才會關 -->
        <div class="shrink-0 touch-none select-none" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp">
          <div class="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/30" />
          <div class="flex items-center justify-between pl-5">
            <h2 class="text-base font-semibold">{{ title }}</h2>
            <button type="button" aria-label="關閉" class="inline-flex size-11 items-center justify-center text-muted-foreground" @click="open = false" @pointerdown.stop>
              <X class="size-5" />
            </button>
          </div>
        </div>

        <!-- 只有這裡捲 -->
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3">
          <slot />
        </div>

        <!-- 底部按鈕：主要動作（slot footer）滿寬在上，「關閉」在下 -->
        <div class="flex shrink-0 flex-col gap-2 border-t border-border px-5 pt-3" style="padding-bottom: calc(12px + env(safe-area-inset-bottom))">
          <slot name="footer" />
          <button v-if="closeText" type="button" class="h-11 w-full rounded-md border border-border text-sm font-medium" @click="open = false">{{ closeText }}</button>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
// 手機的浮動按鈕：拇指位置只放一個（.agents/skills/intent-driven-design/手機與前台.md 第三節）。
// 置中的膠囊、最小寬 120、高 36（點擊範圍用 ::before 撐到 44），擺在下方導覽列上面；
// 往下捲就藏、往上捲就回來。通常是打開一個抽屜（「新增」「篩選」）。只在手機用；桌機用頁首的按鈕。
// 捲動容器由 MobileShell provide（'scrollEl'）。內容區底部要留 80px，最後一張卡才不會被它擋住。
import { inject, ref } from 'vue'
import { useScrollHide } from '@/composables/useScrollHide'

defineProps({
  label: { type: String, required: true },
  icon: { type: [Object, Function], default: null },
  badge: { type: [Number, String], default: null }, // 篩選套了幾個條件
  disabled: { type: Boolean, default: false },
})
defineEmits(['click'])

const { hidden, reset } = useScrollHide(inject('scrollEl', ref(null)))
defineExpose({ reset })
</script>

<template>
  <Teleport to="body">
    <button
      type="button"
      :disabled="disabled"
      class="fab fixed left-1/2 z-40 inline-flex h-9 min-w-[120px] -translate-x-1/2 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-lg transition-[opacity,translate] duration-150 active:scale-[.97] disabled:opacity-60"
      :class="hidden ? 'pointer-events-none translate-y-5 opacity-0' : ''"
      style="bottom: calc(var(--bottom-reserve) + 12px)"
      @click="$emit('click')"
    >
      <component :is="icon" v-if="icon" class="size-4" />
      {{ label }}
      <span v-if="badge" class="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs text-white">{{ badge }}</span>
    </button>
  </Teleport>
</template>

<style scoped>
/* 看起來 36 高，手指點得到的範圍撐到 44 */
.fab::before {
  content: '';
  position: absolute;
  inset: -4px;
}
</style>

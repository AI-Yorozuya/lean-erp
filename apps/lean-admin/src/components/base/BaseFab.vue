<script setup>
import { inject, ref } from 'vue'
import { useScrollHide } from '@/composables/useScrollHide'

defineProps({
  label: { type: String, required: true },
  icon: { type: [Object, Function], default: null },
  badge: { type: [Number, String], default: null },
  disabled: { type: Boolean, default: false }
})
defineEmits(['click'])

const { hidden, reset } = useScrollHide(inject('scrollEl', ref(null)))
defineExpose({ reset })
</script>

<template>
  <Teleport to="body">
    <button
      v-ripple
      type="button"
      :disabled="disabled"
      class="state-layer fab fixed left-1/2 z-40 inline-flex h-9 min-w-[120px] -translate-x-1/2 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-lg press-scale transition-[opacity,translate] duration-150 disabled:opacity-60"
      :class="hidden ? 'pointer-events-none translate-y-5 opacity-0' : ''"
      style="bottom: calc(var(--bottom-reserve) + 12px)"
      @click="$emit('click')"
    >
      <component :is="icon" v-if="icon" class="size-4" />
      {{ label }}
      <span
        v-if="badge"
        class="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-semibold text-destructive-foreground"
        >{{ badge }}</span
      >
    </button>
  </Teleport>
</template>

<style scoped>
.fab::before {
  content: '';
  position: absolute;
  inset: -4px;
}
</style>

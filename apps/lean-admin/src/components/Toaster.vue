<script setup>
import { X } from '@lucide/vue'
import { toasts, dismiss } from '@/lib/toast'
</script>

<template>
  <div class="pointer-events-none fixed right-4 top-16 z-[100] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
    <transition-group
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="translate-y-1 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-100 ease-in"
      leave-to-class="opacity-0"
    >
      <div
        v-for="t in toasts"
        :key="t.id"
        :class="[
          'pointer-events-auto flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm shadow-lg',
          t.kind === 'error'
            ? 'border-destructive/30 bg-destructive text-destructive-foreground'
            : 'border-border bg-foreground text-background'
        ]"
      >
        <span class="min-w-0 flex-1">{{ t.message }}</span>
        <button v-ripple type="button" class="state-layer relative -m-1 shrink-0 cursor-pointer rounded-full p-1 opacity-70" title="關閉" @click="dismiss(t.id)">
          <X class="size-4" />
        </button>
      </div>
    </transition-group>
  </div>
</template>

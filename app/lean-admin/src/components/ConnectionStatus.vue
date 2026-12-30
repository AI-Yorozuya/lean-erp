<script setup>
import { WifiOff } from '@lucide/vue'
import { useConnection } from '@/composables/useConnection'

const { down } = useConnection()
</script>

<template>
  <div role="status">
    <span v-if="down" class="flex items-center gap-1.5 text-sm text-destructive"><WifiOff class="size-4 shrink-0" />連線中斷，請稍後再試</span>
  </div>
</template>

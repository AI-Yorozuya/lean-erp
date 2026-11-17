<script setup>
defineProps({
  status: {
    type: String,
    default: 'checking',
  },
})
</script>

<template>
  <div class="flex items-center gap-2 text-sm">
    <span
      :class="[
        'inline-block size-2 rounded-full',
        status === 'ok' ? 'bg-success' : status === 'error' ? 'bg-destructive' : 'bg-muted-foreground animate-pulse',
      ]"
    />
    <span class="text-muted-foreground">
      <template v-if="status === 'ok'">後端連線正常</template>
      <template v-else-if="status === 'error'">後端連線失敗</template>
      <template v-else>檢查連線中…</template>
    </span>
  </div>
</template>

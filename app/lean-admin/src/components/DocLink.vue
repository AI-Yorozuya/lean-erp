<script setup>
import { RouterLink } from 'vue-router'
import { ArrowRight } from '@lucide/vue'
import { Button } from '@/components/ui/button'

defineProps({
  doc: { type: String, required: true },
  number: { type: String, required: true },
  status: { type: String, default: '' },
  to: { type: String, required: true },
})
</script>

<template>
  <span class="inline-flex min-h-control items-center text-sm">
    <span class="font-medium tabular-nums">{{ number }}</span>
    <span v-if="status" class="ml-1.5 text-muted-foreground">{{ status }}</span>
    <Button :as="RouterLink" :to="to" variant="subtle" size="icon" class="hit-44 ml-2 size-5 rounded-full border-input" :title="`打開${doc}`" :aria-label="`打開${doc} ${number}`">
      <ArrowRight class="size-3" />
    </Button>
  </span>
</template>

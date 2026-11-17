<script setup>
import { provide, useId, computed } from 'vue'

const props = defineProps({ label: String, required: Boolean, hint: String, error: String })
const id = useId()
const describedBy = computed(() => [props.hint && `${id}-hint`, props.error && `${id}-error`].filter(Boolean).join(' ') || undefined)
provide('formItem', { id, describedBy, invalid: computed(() => !!props.error) })
</script>

<template>
  <div class="space-y-1.5">
    <div v-if="label || hint">
      <label v-if="label" :for="id" class="block text-sm font-medium text-foreground">
        {{ label }}<span v-if="required" class="ml-0.5 text-destructive" aria-hidden="true">*</span>
      </label>
      <p v-if="hint" :id="`${id}-hint`" class="mt-0.5 text-xs text-muted-foreground">{{ hint }}</p>
    </div>
    <slot />
    <p v-if="error" :id="`${id}-error`" class="text-xs text-destructive" role="alert">{{ error }}</p>
  </div>
</template>

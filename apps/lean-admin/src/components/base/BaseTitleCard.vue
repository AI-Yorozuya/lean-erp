<script setup>
defineProps({ title: { type: String, required: true } })
</script>

<template>
  <div class="surface flex flex-col">
    <div class="flex min-h-[41px] shrink-0 items-center justify-between border-b border-border px-[var(--spacing-card)] py-1">
      <h3 class="text-[15px] font-semibold text-foreground">{{ title }}</h3>
      <div v-if="$slots.actions" class="flex items-center gap-1.5">
        <slot name="actions" />
      </div>
    </div>
    <div class="card-body min-h-0 flex-1 px-[var(--spacing-card)] py-5">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.card-body > :slotted(.form-grid:last-child) {
  margin-bottom: -18px;
}
</style>

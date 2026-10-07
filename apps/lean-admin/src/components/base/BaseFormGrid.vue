<script setup>
defineProps({ cols: { type: Number, default: 1 } })
</script>

<template>
  <div class="grid gap-x-6 gap-y-5" :class="{ 'grid-cols-1': cols === 1, 'sm:grid-cols-2': cols === 2, 'sm:grid-cols-3': cols === 3 }">
    <slot />
  </div>
</template>

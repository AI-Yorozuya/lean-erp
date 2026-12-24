<script setup>
import { cn } from "@/lib/utils";

const props = defineProps({
  class: {
    type: [Boolean, null, String, Object, Array],
    required: false,
    skipCheck: true,
  },
});
</script>

<template>
  <tr
    data-slot="table-row"
    :class="
      cn(
        'hover:bg-foreground/4 data-[state=selected]:bg-foreground/12 transition-colors',
        props.class,
      )
    "
  >
    <slot />
  </tr>
</template>

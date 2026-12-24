<script setup>
import { Primitive } from "reka-ui";
import { LoaderCircle } from "@lucide/vue";
import { cn } from "@/lib/utils";
import { ripple as vRipple } from "@/lib/ripple";
import { buttonVariants } from ".";

const props = defineProps({
  variant: { type: null, required: false },
  size: { type: null, required: false },
  shape: { type: null, required: false },
  loading: { type: Boolean, default: false },
  ripple: { type: Boolean, default: true },
  disabled: { type: Boolean, default: false },
  class: { type: [Boolean, null, String, Object, Array], required: false, skipCheck: true },
  asChild: { type: Boolean, required: false },
  as: { type: null, required: false, default: "button" },
});
</script>

<template>
  <Primitive
    v-ripple="ripple && !loading"
    data-slot="button"
    :data-variant="variant"
    :data-size="size"
    :as="as"
    :as-child="asChild"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    :class="cn(buttonVariants({ variant, size, shape }), loading && '!opacity-100', props.class)"
  >
    <slot v-if="asChild" />
    <template v-else>
      <span v-if="loading" class="absolute inset-0 flex items-center justify-center"><LoaderCircle class="animate-spin" /></span>
      <span class="contents" :class="loading && 'invisible'"><slot /></span>
    </template>
  </Primitive>
</template>

<script setup>
import { money } from '@/lib/format'

defineProps({ totals: { type: Object, required: true }, taxIncluded: Boolean })
</script>

<template>
  <div class="-mx-card mt-card -mb-card grid border-t border-border sm:grid-cols-[1fr_360px]">
    <div><slot /></div>
    <dl class="totals">
      <template v-if="!taxIncluded">
        <dt>小計</dt><dd>{{ money(totals.subtotal) }}</dd>
        <dt>營業稅 5%</dt><dd>{{ money(totals.tax) }}</dd>
      </template>
      <dt>{{ taxIncluded ? '總計（含稅）' : '總計' }}</dt>
      <dd class="grand" data-testid="total">{{ money(totals.total) }}</dd>
    </dl>
  </div>
</template>

<style scoped>
.totals {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 8px 12px;
  align-content: center;
  align-items: center;
  padding: var(--spacing-card);
  font-size: var(--text-sm);
  border-top: 1px solid var(--border);
}
.totals dt {
  text-align: right;
}
.totals dd {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  height: var(--height-control);
  padding-inline: 12px;
  font-variant-numeric: tabular-nums;
  border: 1px solid var(--foreground);
  border-radius: var(--radius-md);
}
.totals .grand {
  font-size: var(--text-base);
  font-weight: 700;
}
@media (width >= 640px) {
  .totals {
    border-top: 0;
    border-left: 1px solid var(--border);
  }
}
</style>

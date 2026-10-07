<script setup>
// 卡片頂的狀態頁籤（照 top-admin BaseTabs 的用法：tabs＋v-model＋change，要行動的狀態掛數字）。
// 長相跟版面三層走：頁籤在白卡裡、白底，作用中＝深海軍藍字＋鋼藍底線（跟側欄作用中同一個色），
// 不用底色區塊，卡片才不會像被內容區的底咬掉一塊。
defineProps({
  tabs: { type: Array, required: true }, // [{ key, label, count? }]
  modelValue: { type: [String, Number], required: true },
})
const emit = defineEmits(['update:modelValue', 'change'])
function pick(key) {
  emit('update:modelValue', key)
  emit('change', key)
}
</script>

<template>
  <!-- 不加 overflow：作用中那格的底線用 -mb-px 蓋住這條線，加了 overflow 會冒出捲軸。
       頁籤一格接一格，第一格從卡片左緣開始（左內距＝卡片內距，字跟下面的搜尋框、表格對齊），
       底線是整格寬，所以作用中的底線貼齊卡片左緣。 -->
  <div class="flex border-b border-border" role="tablist">
    <button
      v-for="(tab, i) in tabs"
      :key="tab.key"
      type="button"
      role="tab"
      :aria-selected="modelValue === tab.key"
      class="-mb-px inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 pt-3.5 pb-3 text-[15px] whitespace-nowrap transition-colors"
      :class="[
        i === 0 ? 'pr-5 pl-[var(--spacing-card)]' : 'px-5',
        modelValue === tab.key
          ? 'border-[var(--nav-active-bar)] font-semibold text-[var(--nav-active-foreground)]'
          : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground',
      ]"
      @click="pick(tab.key)"
    >
      {{ tab.label }}
      <span
        v-if="tab.count > 0"
        class="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums"
        :class="modelValue === tab.key ? 'bg-[var(--nav-active-bar)] text-white' : 'bg-destructive/10 text-destructive'"
      >
        {{ tab.count > 999 ? '999+' : tab.count }}
      </span>
    </button>
  </div>
</template>

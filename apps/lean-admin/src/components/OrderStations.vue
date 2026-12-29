<script setup>
import { computed, ref, watch } from 'vue'
import { listLastStations, listWorkStations } from '@/api'
import { BaseCheckbox, BaseTitleCard } from '@/components/base'
import { errorText } from '@/lib/errors'

const props = defineProps({ editable: Boolean, customerId: Number, saved: { type: Array, default: () => [] } })
const ids = defineModel('ids', { type: Array, default: null })

const active = ref([])
const loaded = ref(false)
const failed = ref('')
async function load() {
  try {
    active.value = await listWorkStations()
    loaded.value = true
  } catch (err) {
    failed.value = errorText(err, '站別載入失敗，重新整理再試一次')
  }
}
load()

watch(
  () => (props.editable && ids.value === null ? props.customerId : null),
  async (customerId) => {
    if (!customerId) return
    try {
      const last = await listLastStations(customerId)
      if (ids.value === null && props.customerId === customerId) ids.value = last.map((s) => s.id)
    } catch (err) {
      failed.value = errorText(err, '上次的站別載入失敗，請自己勾')
    }
  },
  { immediate: true },
)

const stations = computed(() => {
  const known = new Set(active.value.map((s) => s.id))
  return loaded.value ? [...active.value, ...props.saved.filter((s) => !known.has(s.id))] : []
})
const picked = (id) => ids.value?.includes(id) ?? false
const finished = (id) => props.saved.some((s) => s.id === id && s.finished)
function toggle(id, on) {
  const rest = (ids.value ?? []).filter((x) => x !== id)
  ids.value = on ? [...rest, id] : rest
}
const names = computed(() => stations.value.filter((s) => picked(s.id)).map((s) => s.name).join('、'))
</script>

<template>
  <BaseTitleCard v-if="editable || names" title="生產站別">
    <p v-if="failed" class="mb-3 text-sm text-destructive" role="alert">{{ failed }}</p>
    <p v-if="loaded && !stations.length" class="text-sm text-muted-foreground">還沒有站別，請老闆先到「生產 → 站別」設定。</p>
    <template v-else-if="loaded && editable">
      <div class="flex flex-wrap gap-x-8 gap-y-1" role="group" aria-label="生產站別">
        <BaseCheckbox
          v-for="s in stations"
          :key="s.id"
          class="min-h-10"
          :model-value="picked(s.id)"
          :disabled="finished(s.id)"
          :title="finished(s.id) ? '這一站做完了，先退回才能拿掉' : undefined"
          @update:model-value="toggle(s.id, $event)"
        >{{ s.name }}</BaseCheckbox>
      </div>
    </template>
    <p v-else-if="loaded" class="text-sm">{{ names }}</p>
  </BaseTitleCard>
</template>

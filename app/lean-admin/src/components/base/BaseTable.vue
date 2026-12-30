<script setup>
import { ref } from 'vue'
import { useDevice } from '@/composables/useDevice'
import BaseDataTable from './BaseDataTable.vue'
import BaseRowCards from './BaseRowCards.vue'

const { isMobile } = useDevice()
const view = ref(null)
defineExpose({ scrollToEnd: () => view.value.scrollToEnd() })
</script>

<template>
  <component :is="isMobile ? BaseRowCards : BaseDataTable" ref="view">
    <template v-for="(_, name) in $slots" :key="name" #[name]="cell"><slot :name="name" v-bind="cell ?? {}" /></template>
  </component>
</template>

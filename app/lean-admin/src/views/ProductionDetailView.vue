<script setup>
// 畫面：生產內容、印出來的生產單
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Badge } from '@/components/ui/badge'
import { BaseBackHeader } from '@/components/base'
import DocLink from '@/components/DocLink.vue'
import ProductionPanel from '@/components/ProductionPanel.vue'
import { PRODUCTION_VARIANT } from '@/lib/order'
import { useSession } from '@/session'

const route = useRoute()
const router = useRouter()
const id = ref(Number(route.params.id))
const session = useSession()
const production = ref(null)
const isWorker = computed(() => session.user.value?.role === 'WORKER')
</script>

<template>
  <div class="space-y-4">
    <BaseBackHeader :title="production ? `生產 ${production.number}` : '生產'" fallback="/production">
      <Badge v-if="production" :variant="PRODUCTION_VARIANT[production.production]">{{ production.production_label }}</Badge>
    </BaseBackHeader>
    <div v-if="production" class="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
      <span>{{ production.customer_name }}</span>
      <span v-if="!isWorker" class="inline-flex items-center gap-2 text-muted-foreground">訂單 <DocLink doc="訂單" :number="production.number" :to="`/orders/${id}`" class="text-foreground" /></span>
    </div>
    <div class="card-surface"><ProductionPanel :order-id="id" @loaded="production = $event" @change="production = $event" @pick="router.push(`/orders/${id}`)" /></div>
  </div>
</template>

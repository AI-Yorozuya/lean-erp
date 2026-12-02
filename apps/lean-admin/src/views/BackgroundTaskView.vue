<script setup>
// 畫面：背景任務
import { ref, onMounted, onUnmounted } from 'vue'
import { RefreshCw, Play } from '@lucide/vue'
import { listJobs, startDemoJob } from '@/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { BaseFab } from '@/components/base'
import { useDevice } from '@/composables/useDevice'

const STATUS = { PENDING: 'outline', RUNNING: 'secondary', SUCCESS: 'default', FAILED: 'destructive' }

const { isMobile } = useDevice()
const jobs = ref([])
const loading = ref(false)
const running = ref(false)
let pollTimer = null

async function load() {
  loading.value = true
  try {
    jobs.value = await listJobs()
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    if (jobs.value.some((j) => j.status === 'RUNNING' || j.status === 'PENDING')) {
      pollTimer = setInterval(load, 2000)
    }
  } catch (e) {
    console.error('load jobs failed:', e)
  } finally {
    loading.value = false
  }
}

async function runDemo() {
  running.value = true
  try {
    await startDemoJob()
    await load()
  } catch (e) {
    console.error('run demo failed:', e)
  } finally {
    running.value = false
  }
}

const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('zh-TW', { hour12: false }) : '-')
const fmtElapsed = (s) => (s == null ? '-' : `${s} 秒`)

onMounted(load)
onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<template>
  <div v-if="isMobile" class="flex flex-col gap-3 pb-20">
    <div v-for="j in jobs" :key="j.id" class="surface flex flex-col gap-2 p-4">
      <div class="flex items-center justify-between gap-2">
        <span class="truncate font-medium">{{ j.name }}</span>
        <Badge :variant="STATUS[j.status]">{{ j.status_display }}</Badge>
      </div>
      <div class="bg-secondary h-2 w-full overflow-hidden rounded-full">
        <div class="h-full rounded-full transition-all duration-300" :class="j.status === 'FAILED' ? 'bg-destructive' : 'bg-primary'" :style="{ width: j.progress + '%' }" />
      </div>
      <div class="flex justify-between text-sm text-muted-foreground tabular-nums">
        <span>{{ j.trigger_display }}・{{ fmtTime(j.started_at) }}</span>
        <span>{{ fmtElapsed(j.elapsed_seconds) }}</span>
      </div>
      <div v-if="j.message" class="truncate text-sm text-muted-foreground">{{ j.message }}</div>
    </div>
    <p v-if="!loading && jobs.length === 0" class="py-16 text-center text-muted-foreground">還沒有背景任務——按下面「跑一個示範任務」開始</p>
    <BaseFab label="跑一個示範任務" :icon="Play" :disabled="running" @click="runDemo" />
  </div>

  <div v-else class="flex h-full flex-col">
    <div class="flex shrink-0 items-center justify-between gap-2">
      <h1 class="text-lg font-semibold leading-none tracking-tight">背景任務</h1>
      <div class="flex items-center gap-2">
        <Button variant="outline" :disabled="loading" @click="load"><RefreshCw class="size-4" /> 重新整理</Button>
        <Button :disabled="running" @click="runDemo"><Play class="size-4" /> 跑一個示範任務</Button>
      </div>
    </div>

    <div class="surface mt-5 flex min-h-0 flex-1 flex-col p-5">
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border">
        <div class="scroll-thin bg-card shrink-0 overflow-y-auto">
          <Table class="table-fixed">
            <colgroup>
              <col class="w-14" /><col class="w-40" /><col class="w-20" /><col class="w-24" /><col class="w-48" /><col class="w-28" /><col class="w-24" /><col />
            </colgroup>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead>
                <TableHead>名稱</TableHead>
                <TableHead>觸發</TableHead>
                <TableHead>狀態</TableHead>
                <TableHead>進度</TableHead>
                <TableHead>開始</TableHead>
                <TableHead>花費</TableHead>
                <TableHead>訊息</TableHead>
              </TableRow>
            </TableHeader>
          </Table>
        </div>
        <div class="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <Table class="table-fixed">
            <colgroup>
              <col class="w-14" /><col class="w-40" /><col class="w-20" /><col class="w-24" /><col class="w-48" /><col class="w-28" /><col class="w-24" /><col />
            </colgroup>
            <TableBody>
              <TableRow v-for="j in jobs" :key="j.id">
                <TableCell class="text-muted-foreground">{{ j.id }}</TableCell>
                <TableCell class="font-medium">{{ j.name }}</TableCell>
                <TableCell class="text-muted-foreground">{{ j.trigger_display }}</TableCell>
                <TableCell><Badge :variant="STATUS[j.status]">{{ j.status_display }}</Badge></TableCell>
                <TableCell>
                  <div class="bg-secondary h-2 w-full overflow-hidden rounded-full">
                    <div
                      class="h-full rounded-full transition-all duration-300"
                      :class="j.status === 'FAILED' ? 'bg-destructive' : 'bg-primary'"
                      :style="{ width: j.progress + '%' }"
                    />
                  </div>
                </TableCell>
                <TableCell class="text-muted-foreground tabular-nums">{{ fmtTime(j.started_at) }}</TableCell>
                <TableCell class="text-muted-foreground tabular-nums">{{ fmtElapsed(j.elapsed_seconds) }}</TableCell>
                <TableCell class="text-muted-foreground truncate">{{ j.message || '-' }}</TableCell>
              </TableRow>
              <TableRow v-if="!loading && jobs.length === 0">
                <TableCell colspan="8" class="text-muted-foreground py-16 text-center">
                  還沒有背景任務——按右上「跑一個示範任務」開始
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  </div>
</template>

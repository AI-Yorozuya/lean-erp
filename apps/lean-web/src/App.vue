<script setup>
// 前台的殼（上面一條選單）包住每一頁
import WebShell from '@/components/layout/WebShell.vue'
</script>

<template>
  <WebShell>
    <router-view />
  </WebShell>
</template>

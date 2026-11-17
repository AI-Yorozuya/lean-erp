<script setup>
import { useRoute } from 'vue-router'
import AppShell from '@/components/layout/AppShell.vue'
const route = useRoute()
</script>

<template>
  <router-view v-if="route.meta.public" />
  <AppShell v-else>
    <router-view />
  </AppShell>
</template>

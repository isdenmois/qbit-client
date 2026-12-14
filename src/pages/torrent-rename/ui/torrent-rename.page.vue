<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { maindata } from '@/entities/torrents'
import { TorrentRename } from '@/features/torrent-rename'

const route = useRoute()
const id = route.params.id as string

const torrent = computed(() => maindata.value?.torrents[id])
</script>

<template>
  <TorrentRename :id="id" :title="torrent?.name ?? ''" />
</template>

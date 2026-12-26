<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { isRenameAndSubtitlesCategory, maindata } from '@/entities/torrents'
import { icons, Modal, ModalButton, ModalPanel } from '@/shared/ui'

const route = useRoute()
const id = route.params.id as string

const torrent = computed(() => maindata.value?.torrents[id])
const showRenameAndSubtitles = computed(() => isRenameAndSubtitlesCategory(torrent.value?.category))
</script>

<template>
  <Modal>
    <RouterView />

    <template #panel>
      <ModalPanel>
        <ModalButton :to="`/torrent/${id}`" title="Home" :icon="icons.search" />
        <ModalButton :to="`/torrent/${id}/content`" title="Content" :icon="icons.list" />
        <ModalButton :to="`/torrent/${id}/category`" title="Category" :icon="icons.folder" />
        <template v-if="showRenameAndSubtitles">
          <ModalButton :to="`/torrent/${id}/rename`" title="Rename" :icon="icons.edit" />
          <ModalButton :to="`/torrent/${id}/subtitles`" title="Subtitles" :icon="icons.documentCheck" />
        </template>
      </ModalPanel>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { useRoute } from 'vue-router'
import { icons, Modal, ModalButton, ModalPanel } from '@/shared/ui'

const route = useRoute()
const id = route.params.id as string
</script>

<template>
  <Modal>
    <RouterView />

    <template #panel>
      <ModalPanel>
        <ModalButton :to="`/torrent/${id}`" title="Home" :icon="icons.search" />
        <ModalButton :to="`/torrent/${id}/content`" title="Content" :icon="icons.list" />
        <ModalButton :to="`/torrent/${id}/category`" title="Category" :icon="icons.folder" />
        <ModalButton :to="`/torrent/${id}/rename`" title="Rename" :icon="icons.edit" />
        <ModalButton :to="`/torrent/${id}/subtitles`" title="Subtitles" :icon="icons.documentCheck" />
      </ModalPanel>
    </template>
  </Modal>
</template>

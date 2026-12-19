<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import { MainDataPollerKey, maindata } from '@/entities/torrents'
import { api, type TorrentFile } from '@/shared/api'
import { ConfirmDialog, Icon, icons, Loading, ModalContent, showToast } from '@/shared/ui'
import {
  createSubtitleFormState,
  executeSubtitlePlan,
  resolveSubtitlePlan,
  type SubtitleApplySummary,
  type SubtitleFormState,
  type SubtitleRow,
} from '../model'

const props = defineProps<{ id: string; title?: string }>()

const poller = inject(MainDataPollerKey)
const torrent = computed(() => maindata.value?.torrents[props.id])
const currentName = computed(() => torrent.value?.name ?? props.title ?? '')

const files = ref<TorrentFile[]>([])
const loading = ref(true)
const loadError = ref('')
const folderLanguages = ref(new Map<string, string>())
const rowLanguageOverrides = ref(new Map<string, string>())
const selected = ref(new Set<string>())
const videoPicks = ref(new Map<string, number>())
const asideFolders = ref(new Map<string, string>())
const showConfirm = ref(false)
const applying = ref(false)
const summary = ref<SubtitleApplySummary | null>(null)

const applyState = (state: SubtitleFormState) => {
  folderLanguages.value = state.folderLanguages
  rowLanguageOverrides.value = state.rowLanguageOverrides
  selected.value = state.selected
  videoPicks.value = state.videoPicks
  asideFolders.value = state.asideFolders
}

const resetState = (list: TorrentFile[]) => applyState(createSubtitleFormState(list))

const loadFiles = async () => {
  loading.value = true
  loadError.value = ''

  try {
    const next = await api.torrent.files(props.id)
    files.value = next
    resetState(next)
    summary.value = null
  } catch {
    loadError.value = 'Failed to load torrent files'
  } finally {
    loading.value = false
  }
}

onMounted(loadFiles)

const plan = computed(() =>
  resolveSubtitlePlan({
    files: files.value,
    selected: selected.value,
    folderLanguages: folderLanguages.value,
    rowLanguageOverrides: rowLanguageOverrides.value,
    videoPicks: videoPicks.value,
    asideFolders: asideFolders.value,
  }),
)

const selectedCount = computed(() => plan.value.rows.filter((row) => row.selected).length)

const issueCount = computed(
  () =>
    plan.value.rows.filter((row) => row.selected && row.errors.length > 0).length +
    plan.value.collisionFolders.filter((folder) => folder.errors.length > 0).length,
)

const confirmMessage = computed(() => {
  const subtitleCount = plan.value.changes.length
  const asideCount = plan.value.asideMoves.length
  const parts = [`Move ${subtitleCount} subtitle file${subtitleCount === 1 ? '' : 's'} next to their videos`]

  if (asideCount > 0) {
    parts.push(`move ${asideCount} existing subtitle file${asideCount === 1 ? '' : 's'} aside`)
  }

  return `${parts.join(' and ')}?`
})

const summaryClass = computed(() => {
  const current = summary.value

  if (!current) {
    return ''
  }

  const hasError = current.asideFailed.length > 0 || current.failed.length > 0 || current.blocked.length > 0

  return hasError ? 'error' : 'success'
})

const videosForRow = (row: SubtitleRow) => plan.value.videos.filter((video) => video.dir !== row.dir)

const setFolderLanguage = (dir: string, value: string) => {
  const next = new Map(folderLanguages.value)
  next.set(dir, value)
  folderLanguages.value = next
}

const setRowLanguage = (row: SubtitleRow, value: string) => {
  const next = new Map(rowLanguageOverrides.value)

  if (value === '') {
    next.delete(row.key)
  } else {
    next.set(row.key, value)
  }

  rowLanguageOverrides.value = next
}

const setAsideFolder = (dir: string, value: string) => {
  const next = new Map(asideFolders.value)
  next.set(dir, value)
  asideFolders.value = next
}

const toggleRow = (row: SubtitleRow) => {
  if (!row.selectable) {
    return
  }

  const next = new Set(selected.value)

  if (next.has(row.key)) {
    next.delete(row.key)
  } else {
    next.add(row.key)
  }

  selected.value = next
}

const setVideo = (row: SubtitleRow, event: Event) => {
  const value = (event.target as HTMLSelectElement).value

  if (!value) {
    return
  }

  const next = new Map(videoPicks.value)
  next.set(row.key, Number(value))
  videoPicks.value = next

  if (row.videoIndex === null) {
    const nextSelected = new Set(selected.value)
    nextSelected.add(row.key)
    selected.value = nextSelected
  }
}

const apply = async () => {
  const currentPlan = plan.value

  if (!currentPlan.canApply || applying.value) {
    return
  }

  applying.value = true
  summary.value = null

  try {
    summary.value = await executeSubtitlePlan({
      id: props.id,
      subtitleMoves: currentPlan.changes,
      asideMoves: currentPlan.asideMoves,
      client: {
        renameFile: (id, oldPath, newPath) => api.torrent.renameFile(id, oldPath, newPath),
      },
    })

    try {
      const next = await api.torrent.files(props.id)
      files.value = next
      resetState(next)
    } catch {
      showToast('Failed to reload torrent files', 'error')
    }

    poller?.refresh()
  } finally {
    applying.value = false
  }
}
</script>

<template>
  <ConfirmDialog
    v-model="showConfirm"
    title="Move subtitles"
    :message="confirmMessage"
    confirm-label="Move"
    :busy="applying"
    @confirm="apply"
  />

  <ModalContent :title="currentName || title || 'Subtitles'">
    <Loading v-if="loading" class="loading" />

    <div v-else class="flex flex-col gap-4">
      <section v-if="summary" class="summary" :class="summaryClass" aria-label="Move result">
        <h3>Move result</h3>

        <p v-if="summary.moved.length > 0">
          Moved {{ summary.moved.length }} subtitle file{{ summary.moved.length === 1 ? '' : 's' }}.
        </p>

        <p v-if="summary.asideMoved.length > 0">
          Moved {{ summary.asideMoved.length }} existing subtitle file{{ summary.asideMoved.length === 1 ? '' : 's' }}
          aside.
        </p>

        <ul v-if="summary.asideFailed.length > 0 || summary.failed.length > 0 || summary.blocked.length > 0">
          <li v-for="failure in summary.asideFailed" :key="`aside-${failure.oldPath}`">
            Failed to move {{ failure.oldPath }} aside: {{ failure.error }}
          </li>
          <li v-for="failure in summary.failed" :key="`move-${failure.oldPath}`">
            Failed to move {{ failure.oldPath }}: {{ failure.error }}
          </li>
          <li v-for="move in summary.blocked" :key="`blocked-${move.oldPath}`">
            Skipped moving {{ move.oldPath }}: {{ move.reason }}
          </li>
        </ul>

        <p
          v-if="
            summary.moved.length === 0 &&
            summary.asideMoved.length === 0 &&
            summary.asideFailed.length === 0 &&
            summary.failed.length === 0 &&
            summary.blocked.length === 0
          "
        >
          No files were moved.
        </p>
      </section>

      <div v-if="loadError" class="load-error">
        <p>{{ loadError }}</p>
        <button class="secondary retry" @click="loadFiles">Try again</button>
      </div>

      <div v-else-if="plan.rows.length === 0" class="empty">
        <span class="empty-icon"><Icon :icon="icons.documentCheck" :size="40" /></span>
        <p class="empty-title">No misplaced subtitles found.</p>
        <p class="empty-hint">Every subtitle already sits next to a video.</p>
      </div>

      <form v-else class="subtitles-form flex flex-col gap-4" @submit.prevent>
        <p class="intro">
          These subtitles aren't in a folder with their video. Choose the video and language for each — Move places the
          file next to it.
        </p>

        <section v-for="group in plan.groups" :key="group.dir" class="group" :aria-label="group.dir || '/'">
          <div class="group-head">
            <h3>
              <span class="group-icon"><Icon :icon="icons.folder" :size="16" /></span>
              <span class="group-dir">{{ group.dir || '/' }}</span>
            </h3>

            <label class="folder-language">
              <span>Folder language</span>
              <input
                type="text"
                :value="group.folderLanguage"
                :aria-label="`Language for ${group.dir || '/'}`"
                placeholder="und"
                title="Default language for subtitles in this folder"
                @input="setFolderLanguage(group.dir, ($event.target as HTMLInputElement).value)"
              >
            </label>
          </div>

          <div class="table-wrap">
            <table class="subtitle-table">
              <thead>
                <tr>
                  <th aria-label="Select" />
                  <th>Subtitle</th>
                  <th>Video</th>
                  <th>Language</th>
                  <th>Moves to</th>
                </tr>
              </thead>

              <tbody>
                <tr
                  v-for="row in group.rows"
                  :key="row.key"
                  :class="{ selected: row.selected, muted: !row.selectable }"
                >
                  <td>
                    <input
                      type="checkbox"
                      :checked="row.selected"
                      :disabled="!row.selectable"
                      :aria-label="`Select ${row.paths[0]}`"
                      @change="toggleRow(row)"
                    >
                  </td>

                  <td class="original">
                    <div v-for="path in row.paths" :key="path">{{ path }}</div>
                  </td>

                  <td>
                    <select
                      :class="{ 'needs-video': !row.selectable }"
                      :value="row.videoIndex === null ? '' : String(row.videoIndex)"
                      :aria-label="`Video for ${row.paths[0]}`"
                      @change="setVideo(row, $event)"
                    >
                      <option value="" disabled>Choose video…</option>
                      <option v-for="video in videosForRow(row)" :key="video.index" :value="String(video.index)">
                        {{ video.path }}
                      </option>
                    </select>
                  </td>

                  <td>
                    <input
                      class="language"
                      type="text"
                      :value="row.languageOverride ?? ''"
                      :placeholder="group.folderLanguage.trim() || 'und'"
                      :aria-label="`Language for ${row.paths[0]}`"
                      @input="setRowLanguage(row, ($event.target as HTMLInputElement).value)"
                    >
                  </td>

                  <td class="target">
                    <template v-if="row.targetPaths.length > 0">
                      <div v-for="path in row.targetPaths" :key="path">{{ path }}</div>
                    </template>
                    <span v-else class="target-empty">—</span>

                    <div v-if="row.errors.length > 0" class="row-errors" role="alert">
                      <div v-for="error in row.errors" :key="error">{{ error }}</div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section
          v-for="collision in plan.collisionFolders"
          :key="collision.dir"
          class="collision"
          :aria-label="`Existing subtitles in ${collision.dir || '/'}`"
        >
          <h3>Existing subtitles in {{ collision.dir || '/' }}</h3>
          <p class="collision-hint">Moved into a subfolder so the new files fit next to the video.</p>

          <label class="folder-language">
            <span>Move existing subtitles to folder</span>
            <input
              type="text"
              :value="collision.folder"
              :aria-label="`Folder for existing subtitles in ${collision.dir || '/'}`"
              :placeholder="collision.suggested"
              @input="setAsideFolder(collision.dir, ($event.target as HTMLInputElement).value)"
            >
          </label>

          <ul class="collision-list">
            <li v-for="move in collision.moves" :key="move.oldPath">{{ move.oldPath }} → {{ move.newPath }}</li>
          </ul>

          <ul v-if="collision.errors.length > 0" class="errors" role="alert">
            <li v-for="error in collision.errors" :key="error">{{ error }}</li>
          </ul>
        </section>
      </form>
    </div>

    <template #bottom>
      <div
        v-if="!loading && !loadError && plan.rows.length > 0"
        class="bottom flex items-center justify-between gap-4 px-4 md:px-8 py-2"
      >
        <span class="selection-info">
          {{ selectedCount }} selected · {{ plan.changes.length }} to move
          <span v-if="issueCount > 0" class="issues">· {{ issueCount }} to fix</span>
        </span>
        <button :disabled="!plan.canApply || applying" @click="showConfirm = true">
          {{ applying ? 'Moving…' : 'Move' }}
        </button>
      </div>
    </template>
  </ModalContent>
</template>

<style scoped>
.loading {
  margin: 2rem auto;
}

.load-error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.75rem;
  color: var(--error);
}

.retry {
  padding: 0.5rem 1rem;
  font-size: 14px;
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  padding: 2.5rem 1rem;
  text-align: center;
}

.empty-icon {
  display: inline-flex;
  color: var(--success);
}

.empty-title {
  color: var(--primary);
  font-size: 16px;
  font-weight: bold;
}

.empty-hint {
  color: var(--secondary);
  font-size: 14px;
}

.intro {
  color: var(--secondary);
  font-size: 14px;
  line-height: 1.5;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.group-head,
.collision {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.group-head {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}

.group-head h3,
.collision h3 {
  color: var(--selected);
  font-size: 14px;
  font-weight: bold;
  word-break: break-word;
}

.group-icon {
  display: inline-flex;
  align-items: center;
  margin-right: 0.375rem;
  color: var(--secondary);
  vertical-align: middle;
}

.folder-language {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--secondary);
  font-size: 14px;
}

.folder-language input {
  width: 8rem;
}

.collision {
  border: 1px solid var(--card);
  padding: 0.75rem 1rem;
}

.collision-hint {
  color: var(--secondary);
  font-size: 14px;
}

.collision-list {
  font-size: 14px;
  word-break: break-word;
}

.table-wrap {
  overflow-x: auto;
}

.subtitle-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}

.subtitle-table th {
  padding: 0.5rem;
  border-bottom: 1px solid var(--card);
  color: var(--secondary);
  font-weight: normal;
  text-align: left;
}

.subtitle-table td {
  padding: 0.4rem 0.5rem;
  border-bottom: 1px solid var(--card);
  vertical-align: top;
}

.subtitle-table tr.selected {
  background-color: color-mix(in srgb, var(--selected) 10%, transparent);
}

.subtitle-table tr.selected td:first-child {
  box-shadow: inset 2px 0 0 var(--selected);
}

.original,
.target {
  word-break: break-word;
}

.original {
  min-width: 12rem;
}

.target {
  min-width: 14rem;
}

.target-empty {
  color: var(--secondary);
}

.subtitle-table select {
  max-width: 14rem;
  min-width: 8rem;
  background-color: var(--card);
  color: var(--primary);
  border: 0;
  padding: 0.35rem;
}

.subtitle-table select.needs-video {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--selected) 70%, transparent);
}

.language {
  width: 5rem;
  padding: 0.25rem 0.5rem;
}

tr.muted {
  color: var(--secondary);
}

tr.muted input[type='checkbox'] {
  cursor: not-allowed;
}

.subtitles-form input:focus-visible,
.subtitles-form select:focus-visible {
  outline: 2px solid var(--selected);
  outline-offset: 1px;
}

.row-errors,
.errors {
  color: var(--error);
  font-size: 14px;
}

.errors {
  list-style: disc;
  padding-left: 1.25rem;
}

.summary {
  padding: 0.75rem 1rem;
  border: 1px solid var(--success);
  color: var(--primary);
}

.summary.error {
  border-color: var(--error);
}

.summary h3 {
  margin-bottom: 0.5rem;
  font-weight: bold;
}

.summary p + p,
.summary ul {
  margin-top: 0.25rem;
}

.summary ul {
  padding-left: 1.25rem;
  list-style: disc;
}

.selection-info {
  color: var(--secondary);
  font-size: 14px;
}

.issues {
  color: var(--error);
}

@media (max-width: 639px) {
  .original {
    min-width: 9rem;
  }

  .target {
    min-width: 10rem;
  }

  .subtitle-table select {
    min-width: 7rem;
  }

  .language {
    width: 4.5rem;
  }
}
</style>

<script setup lang="ts">
import { computed, inject, onMounted, reactive, ref, watch } from 'vue'
import { isPaused, MainDataPollerKey, maindata, pauseTorrent, resumeTorrent } from '@/entities/torrents'
import { api, type TorrentFile } from '@/shared/api'
import { ConfirmDialog, Icon, icons, Loading, ModalContent, showToast } from '@/shared/ui'
import {
  defaultSettings,
  executeRenamePlan,
  guessSeason,
  normalizeSelection,
  preselectCards,
  type RenameCard,
  type RenameFolderCard,
  type RenameRow,
  type RenameSettings,
  type RenameSummary,
  type RowOverride,
  resolveRenamePlan,
} from '../model'

const props = defineProps<{ id: string; title?: string }>()

const poller = inject(MainDataPollerKey)
const torrent = computed(() => maindata.value?.torrents[props.id])
const currentName = computed(() => torrent.value?.name ?? props.title ?? '')

const files = ref<TorrentFile[]>([])
const loading = ref(true)
const loadError = ref('')
const settings = reactive<RenameSettings>(defaultSettings(''))
const selected = ref(new Set<number>())
const overrides = ref(new Map<number, RowOverride>())
const suffixOverrides = ref(new Map<number, string>())
const showConfirm = ref(false)
const applying = ref(false)
const summary = ref<RenameSummary | null>(null)
const seasonExplicit = ref(false)
const inferredSeason = ref<number | null>(null)

let defaultsApplied = false
let suppressSeasonExplicit = false

watch(
  () => settings.season,
  () => {
    if (!suppressSeasonExplicit) {
      seasonExplicit.value = true
    }
  },
  { flush: 'sync' },
)

const applyDefaults = (name: string) => {
  if (defaultsApplied || !name) {
    return
  }

  suppressSeasonExplicit = true
  Object.assign(settings, defaultSettings(name))

  if (inferredSeason.value !== null) {
    settings.season = String(inferredSeason.value)
  }

  suppressSeasonExplicit = false
  seasonExplicit.value = false
  defaultsApplied = true
}

watch(currentName, (name) => applyDefaults(name), { immediate: true })

watch(
  () => [
    settings.series,
    settings.year,
    settings.includeTitle,
    settings.includeSeason,
    settings.includeYear,
    settings.season,
    settings.startEpisode,
  ],
  () => {
    if (!settings.includeTitle && settings.includeYear) {
      settings.includeYear = false
    }

    overrides.value = new Map()
  },
)

const loadFiles = async () => {
  loading.value = true
  loadError.value = ''

  try {
    const loadedFiles = await api.torrent.files(props.id)
    const nextSelected = preselectCards(loadedFiles)
    const guessedSeason = guessSeason(loadedFiles, nextSelected)

    files.value = loadedFiles
    selected.value = nextSelected
    overrides.value = new Map()
    suffixOverrides.value = new Map()
    summary.value = null
    inferredSeason.value = guessedSeason

    if (guessedSeason !== null && !seasonExplicit.value && settings.season !== String(guessedSeason)) {
      suppressSeasonExplicit = true
      settings.season = String(guessedSeason)
      suppressSeasonExplicit = false
    }
  } catch {
    loadError.value = 'Failed to load torrent files'
  } finally {
    loading.value = false
  }
}

onMounted(loadFiles)

const plan = computed(() =>
  resolveRenamePlan({
    files: files.value,
    selected: selected.value,
    overrides: overrides.value,
    suffixOverrides: suffixOverrides.value,
    settings: { ...settings },
    currentTorrentName: currentName.value,
    seasonExplicit: seasonExplicit.value,
  }),
)

const rowByIndex = computed(() => new Map(plan.value.rows.map((row) => [row.index, row])))

const cardIndexes = computed(
  () =>
    new Set([
      ...plan.value.cards.flatMap((card) => [card.videoIndex, ...card.sidecarIndexes]),
      ...plan.value.folderCards.flatMap((card) => card.fileIndexes),
    ]),
)

const flatRows = computed(() => plan.value.rows.filter((row) => !cardIndexes.value.has(row.index)))

const wasPaused = computed(() => (torrent.value ? isPaused(torrent.value) : true))

const selectedCount = computed(() => plan.value.rows.filter((row) => row.selected).length)

const issueCount = computed(() => plan.value.rows.filter((row) => row.selected && row.errors.length > 0).length)

const confirmMessage = computed(() => {
  const parts: string[] = []
  const changes = plan.value.changes.length

  if (changes > 0) {
    parts.push(`Rename ${changes} file${changes === 1 ? '' : 's'}`)
  }

  if (plan.value.torrentName && plan.value.torrentNameChanged) {
    parts.push(`set torrent name to "${plan.value.torrentName}"`)
  }

  const body = parts.length > 0 ? `${parts.join(' and ')}?` : 'Apply changes?'
  let message = body.charAt(0).toUpperCase() + body.slice(1)

  if (!wasPaused.value) {
    message += ' The torrent will be paused during the rename and resumed afterward.'
  }

  return message
})

const summaryClass = computed(() => {
  const current = summary.value
  if (!current) {
    return ''
  }

  const hasError =
    current.failed.length > 0 ||
    Boolean(current.pauseError) ||
    Boolean(current.resumeError) ||
    Boolean(current.torrentRename && !current.torrentRename.ok)

  return hasError ? 'error' : 'success'
})

const toggleCard = (card: RenameCard) => {
  const next = new Set(selected.value)
  const checked = next.has(card.videoIndex)

  for (const index of [card.videoIndex, ...card.sidecarIndexes]) {
    if (checked) {
      next.delete(index)
    } else {
      next.add(index)
    }
  }

  selected.value = normalizeSelection(files.value, next)
}

const toggleFolderCard = (card: RenameFolderCard) => {
  const next = new Set(selected.value)
  const checked = card.fileIndexes.some((index) => next.has(index))

  for (const index of card.fileIndexes) {
    if (checked) {
      next.delete(index)
    } else {
      next.add(index)
    }
  }

  selected.value = normalizeSelection(files.value, next)
}

const editSuffix = (row: RenameRow, event: Event) => {
  const next = new Map(suffixOverrides.value)
  next.set(row.index, (event.target as HTMLInputElement).value)
  suffixOverrides.value = next
}

const editRow = (row: RenameRow, field: 'season' | 'episode', event: Event) => {
  if (row.kind !== 'video' || !row.selected) {
    return
  }

  const input = event.target as HTMLInputElement
  const current: RowOverride = overrides.value.get(row.index) ?? {
    season: row.season === null ? '' : String(row.season),
    episode: row.episode === null ? '' : String(row.episode),
  }
  const next = new Map(overrides.value)
  next.set(row.index, { ...current, [field]: input.value })
  overrides.value = next
}

const apply = async () => {
  const currentPlan = plan.value

  if (!currentPlan.canApply || applying.value) {
    return
  }

  applying.value = true
  summary.value = null

  try {
    const result = await executeRenamePlan({
      id: props.id,
      changes: currentPlan.changes,
      torrentName: currentPlan.torrentName,
      wasPaused: wasPaused.value,
      client: {
        pause: (id) => pauseTorrent(id),
        resume: (id) => resumeTorrent(id),
        renameFile: (id, oldPath, newPath) => api.torrent.renameFile(id, oldPath, newPath),
        renameTorrent: (id, name) => api.torrent.rename(id, name),
      },
    })

    summary.value = result

    try {
      files.value = await api.torrent.files(props.id)
      selected.value = preselectCards(files.value)
      overrides.value = new Map()
      suffixOverrides.value = new Map()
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
    title="Rename series files"
    :message="confirmMessage"
    confirm-label="Apply"
    :busy="applying"
    @confirm="apply"
  />

  <ModalContent :title="currentName || title || 'Rename'">
    <Loading v-if="loading" class="loading" />

    <div v-else-if="loadError" class="load-error">
      <p>{{ loadError }}</p>
      <button class="secondary retry" @click="loadFiles">Try again</button>
    </div>

    <div v-else-if="plan.rows.length === 0" class="empty">
      <span class="empty-icon"><Icon :icon="icons.file" :size="40" /></span>
      <p class="empty-title">No files in this torrent.</p>
      <p class="empty-hint">There's nothing to rename yet.</p>
    </div>

    <form v-else class="rename-form flex flex-col gap-4" @submit.prevent>
      <section v-if="summary" class="summary" :class="summaryClass" aria-label="Rename result">
        <h3>Rename result</h3>

        <p v-if="summary.pauseError">Failed to pause torrent: {{ summary.pauseError }}</p>

        <template v-else>
          <p v-if="summary.succeeded.length > 0">
            Renamed {{ summary.succeeded.length }} file{{ summary.succeeded.length === 1 ? '' : 's' }}.
          </p>

          <ul v-if="summary.failed.length > 0">
            <li v-for="failure in summary.failed" :key="failure.oldPath">
              Failed to rename {{ failure.oldPath }}: {{ failure.error }}
            </li>
          </ul>

          <p v-if="summary.succeeded.length === 0 && summary.failed.length === 0">No files were renamed.</p>

          <p v-if="summary.torrentRename">
            <template v-if="summary.torrentRename.ok">
              Torrent renamed to "{{ summary.torrentRename.name }}".
            </template>
            <template v-else>
              Failed to rename torrent to "{{ summary.torrentRename.name }}": {{ summary.torrentRename.error }}
            </template>
          </p>

          <p v-if="summary.resumeError">Failed to resume torrent: {{ summary.resumeError }}</p>
        </template>
      </section>

      <p class="intro">
        These files will be renamed to a clean series layout. Set the series, season, and folders below, then check each
        card to rename its video together with its sidecars, and review the preview before you apply.
      </p>

      <div class="fields">
        <label class="field">
          <span>Series</span>
          <input v-model="settings.series" type="text" aria-label="Series" placeholder="Series name">
        </label>

        <label class="field">
          <span>Year</span>
          <input
            v-model="settings.year"
            type="text"
            inputmode="numeric"
            aria-label="Year"
            placeholder="2024"
            title="Shown as (YYYY) in the series folder"
            :disabled="!settings.includeTitle"
          >
        </label>

        <label class="field">
          <span>Season number</span>
          <input v-model="settings.season" type="number" min="0" aria-label="Season number">
        </label>

        <label class="field">
          <span>Start episode</span>
          <input v-model="settings.startEpisode" type="number" min="0" aria-label="Start episode">
        </label>
      </div>

      <fieldset class="folders">
        <legend>Folders</legend>

        <label class="check">
          <input v-model="settings.includeTitle" type="checkbox" aria-label="Title">
          <span>Title <small>series folder</small></span>
        </label>

        <label class="check">
          <input v-model="settings.includeSeason" type="checkbox" aria-label="Season folder">
          <span>Season <small>season folder</small></span>
        </label>

        <label class="check" :class="{ disabled: !settings.includeTitle }">
          <input
            v-model="settings.includeYear"
            type="checkbox"
            aria-label="Include year"
            :disabled="!settings.includeTitle"
          >
          <span>Year <small>(YYYY) in series folder</small></span>
        </label>
      </fieldset>

      <ul v-if="plan.errors.length > 0" class="errors" role="alert">
        <li v-for="error in plan.errors" :key="error">{{ error }}</li>
      </ul>

      <div class="cards">
        <section v-for="card in plan.cards" :key="card.videoIndex" class="card">
          <template v-if="rowByIndex.get(card.videoIndex)">
            <div class="card-header">
              <input
                type="checkbox"
                :checked="selected.has(card.videoIndex)"
                :aria-label="`Select card for ${rowByIndex.get(card.videoIndex)?.path}`"
                @change="toggleCard(card)"
              >
              <span class="card-title">{{ rowByIndex.get(card.videoIndex)?.path }}</span>
              <label class="card-field">
                <span>Season</span>
                <input
                  class="number"
                  type="number"
                  min="0"
                  :value="rowByIndex.get(card.videoIndex)?.season ?? ''"
                  :disabled="!selected.has(card.videoIndex)"
                  :aria-label="`${rowByIndex.get(card.videoIndex)?.path} season`"
                  @input="
                    rowByIndex.get(card.videoIndex) &&
                      editRow(rowByIndex.get(card.videoIndex) as RenameRow, 'season', $event)
                  "
                >
              </label>
              <label class="card-field">
                <span>Episode</span>
                <input
                  class="number"
                  type="number"
                  min="0"
                  :value="rowByIndex.get(card.videoIndex)?.episode ?? ''"
                  :disabled="!selected.has(card.videoIndex)"
                  :aria-label="`${rowByIndex.get(card.videoIndex)?.path} episode`"
                  @input="
                    rowByIndex.get(card.videoIndex) &&
                      editRow(rowByIndex.get(card.videoIndex) as RenameRow, 'episode', $event)
                  "
                >
              </label>
            </div>

            <div class="table-wrap">
              <table class="rename-table">
                <thead>
                  <tr>
                    <th>Original file</th>
                    <th>Season</th>
                    <th>Episode</th>
                    <th>Suffix</th>
                    <th>New path</th>
                  </tr>
                </thead>
                <tbody>
                  <tr :class="{ selected: rowByIndex.get(card.videoIndex)?.selected }">
                    <td class="original">{{ rowByIndex.get(card.videoIndex)?.path }}</td>
                    <td>{{ rowByIndex.get(card.videoIndex)?.season ?? '—' }}</td>
                    <td>{{ rowByIndex.get(card.videoIndex)?.episode ?? '—' }}</td>
                    <td>—</td>
                    <td class="target">
                      <span v-if="rowByIndex.get(card.videoIndex)?.targetPath">{{
                        rowByIndex.get(card.videoIndex)?.targetPath
                      }}</span>
                      <span v-else>—</span>
                      <div
                        v-if="(rowByIndex.get(card.videoIndex)?.errors.length ?? 0) > 0"
                        class="row-errors"
                        role="alert"
                      >
                        <div v-for="error in rowByIndex.get(card.videoIndex)?.errors" :key="error">{{ error }}</div>
                      </div>
                    </td>
                  </tr>
                  <tr
                    v-for="sidecarIndex in card.sidecarIndexes"
                    :key="sidecarIndex"
                    :class="{ selected: rowByIndex.get(sidecarIndex)?.selected }"
                  >
                    <td class="original">{{ rowByIndex.get(sidecarIndex)?.path }}</td>
                    <td>{{ rowByIndex.get(sidecarIndex)?.season ?? '—' }}</td>
                    <td>{{ rowByIndex.get(sidecarIndex)?.episode ?? '—' }}</td>
                    <td>
                      <input
                        class="suffix"
                        type="text"
                        :value="suffixOverrides.get(sidecarIndex) ?? rowByIndex.get(sidecarIndex)?.suffix"
                        :disabled="!selected.has(card.videoIndex)"
                        :aria-label="`${rowByIndex.get(sidecarIndex)?.path} suffix`"
                        @input="
                          rowByIndex.get(sidecarIndex) && editSuffix(rowByIndex.get(sidecarIndex) as RenameRow, $event)
                        "
                      >
                    </td>
                    <td class="target">
                      <span v-if="rowByIndex.get(sidecarIndex)?.targetPath">{{
                        rowByIndex.get(sidecarIndex)?.targetPath
                      }}</span>
                      <span v-else>—</span>
                      <div
                        v-if="(rowByIndex.get(sidecarIndex)?.errors.length ?? 0) > 0"
                        class="row-errors"
                        role="alert"
                      >
                        <div v-for="error in rowByIndex.get(sidecarIndex)?.errors" :key="error">{{ error }}</div>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </section>

        <section v-for="folderCard in plan.folderCards" :key="folderCard.dir" class="card folder-card">
          <div class="card-header">
            <input
              type="checkbox"
              :checked="rowByIndex.get(folderCard.fileIndexes[0])?.selected"
              :disabled="!rowByIndex.get(folderCard.fileIndexes[0])?.selectable"
              :aria-label="`Select folder card for ${folderCard.dir}`"
              @change="toggleFolderCard(folderCard)"
            >
            <span class="card-title">
              <Icon :icon="icons.folder" :size="14" />
              {{ folderCard.dir }}
            </span>
          </div>

          <div class="table-wrap">
            <table class="rename-table">
              <thead>
                <tr>
                  <th>Original file</th>
                  <th>New path</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="fileIndex in folderCard.fileIndexes"
                  :key="fileIndex"
                  :class="{ selected: rowByIndex.get(fileIndex)?.selected }"
                >
                  <td class="original">{{ rowByIndex.get(fileIndex)?.path }}</td>
                  <td class="target">
                    <span v-if="rowByIndex.get(fileIndex)?.targetPath">{{
                      rowByIndex.get(fileIndex)?.targetPath
                    }}</span>
                    <span v-else>—</span>
                    <div v-if="(rowByIndex.get(fileIndex)?.errors.length ?? 0) > 0" class="row-errors" role="alert">
                      <div v-for="error in rowByIndex.get(fileIndex)?.errors" :key="error">{{ error }}</div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div v-if="flatRows.length > 0" class="table-wrap">
        <table class="rename-table flat-table">
          <thead>
            <tr>
              <th aria-label="Select" />
              <th>Original file</th>
              <th>Season</th>
              <th>Episode</th>
              <th>New path</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in flatRows"
              :key="row.index"
              :class="{ selected: row.selected, muted: !row.selectable }"
              :data-index="row.index"
            >
              <td>
                <input type="checkbox" :checked="row.selected" disabled :aria-label="`Select ${row.path}`">
              </td>
              <td class="original">{{ row.path }}</td>
              <td><span v-if="row.season !== null">{{ row.season }}</span><span v-else>—</span></td>
              <td><span v-if="row.episode !== null">{{ row.episode }}</span><span v-else>—</span></td>
              <td class="target">
                <span v-if="row.targetPath">{{ row.targetPath }}</span>
                <span v-else>—</span>
                <div v-if="row.errors.length > 0" class="row-errors" role="alert">
                  <div v-for="error in row.errors" :key="error">{{ error }}</div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </form>

    <template #bottom>
      <div
        v-if="!loading && !loadError && plan.rows.length > 0"
        class="bottom flex items-center justify-between gap-4 px-4 md:px-8 py-2"
      >
        <span class="selection-info">
          {{ selectedCount }} selected · {{ plan.changes.length }} changes
          <span v-if="issueCount > 0" class="issues">· {{ issueCount }} to fix</span>
        </span>
        <button :disabled="!plan.canApply || applying" @click="showConfirm = true">
          {{ applying ? 'Renaming…' : 'Apply' }}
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

.fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: 1rem;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  color: var(--secondary);
  font-size: 14px;
}

.field input {
  width: 100%;
}

.field input:disabled {
  opacity: 0.5;
}

.folders {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  border: 1px solid var(--card);
  padding: 0.75rem 1rem;
}

.folders legend {
  color: var(--secondary);
  padding: 0 0.5rem;
}

.check {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
}

.check small {
  color: var(--secondary);
  font-size: 12px;
}

.check.disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.errors,
.row-errors {
  color: var(--error);
  font-size: 14px;
}

.errors {
  list-style: disc;
  padding-left: 1.25rem;
}

.table-wrap {
  overflow-x: auto;
}

.rename-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}

.rename-table th {
  padding: 0.5rem;
  border-bottom: 1px solid var(--card);
  color: var(--secondary);
  font-weight: normal;
  text-align: left;
}

.rename-table td {
  padding: 0.4rem 0.5rem;
  border-bottom: 1px solid var(--card);
  vertical-align: top;
}

.rename-table tr.selected {
  background-color: color-mix(in srgb, var(--selected) 10%, transparent);
}

.rename-table tr.selected td:first-child {
  box-shadow: inset 2px 0 0 var(--selected);
}

.cards {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.card {
  border: 1px solid var(--card);
  padding: 0.75rem;
}

.card-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  margin-bottom: 0.5rem;
}

.card-title {
  font-weight: bold;
  word-break: break-word;
}

.card-field {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  color: var(--secondary);
  font-size: 14px;
}

.suffix {
  width: 6rem;
  padding: 0.25rem 0.5rem;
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

.number {
  width: 4.5rem;
  padding: 0.25rem 0.5rem;
}

tr.muted {
  color: var(--secondary);
}

tr.muted input[type='checkbox'] {
  cursor: not-allowed;
}

.rename-form input:focus-visible {
  outline: 2px solid var(--selected);
  outline-offset: 1px;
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

/* Stack each file into a card: name + S/E on one line, the new path on its own
   full-width line so the preview is visible without horizontal scrolling. */
@media (max-width: 639px) {
  .rename-table thead {
    display: none;
  }

  .rename-table tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto auto;
    align-items: center;
    gap: 0.375rem 0.5rem;
    padding: 0.5rem 0.25rem;
    border-bottom: 1px solid var(--card);
  }

  .rename-table.flat-table tr {
    grid-template-columns: auto minmax(0, 1fr) auto auto;
  }

  .rename-table td {
    padding: 0;
    border-bottom: 0;
  }

  .rename-table .original,
  .rename-table .target {
    min-width: 0;
  }

  .rename-table td.target {
    grid-column: 1 / -1;
  }

  .rename-table.flat-table td:nth-child(3)::before {
    content: 'S';
    margin-right: 0.375rem;
    color: var(--secondary);
  }

  .rename-table.flat-table td:nth-child(4)::before {
    content: 'E';
    margin-right: 0.375rem;
    color: var(--secondary);
  }

  .rename-table tr.selected td:first-child {
    box-shadow: none;
  }

  .rename-table tr.selected {
    box-shadow: inset 3px 0 0 var(--selected);
  }

  .number {
    width: 4rem;
  }
}
</style>

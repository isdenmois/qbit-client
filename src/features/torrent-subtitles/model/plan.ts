import type { TorrentFile } from '@/shared/api'
import { getBaseName, getDir, naturalCompare, splitFilePath } from '@/shared/lib/files'
import type { SubtitleMove } from './apply'
import {
  detectLanguageFromFilename,
  detectLanguageFromFolder,
  FALLBACK_ASIDE_FOLDER,
  UNDETERMINED_LANGUAGE,
  validateFolderName,
  validateLanguage,
} from './language'
import {
  autoMatchVideo,
  collectMisplacedSubtitleUnits,
  getVideoCandidates,
  type SubtitleUnit,
  type VideoCandidate,
} from './units'

export interface SubtitleRow {
  key: string
  paths: string[]
  indexes: number[]
  dir: string
  stem: string
  videoIndex: number | null
  videoPath: string | null
  autoVideoIndex: number | null
  manual: boolean
  language: string
  languageOverride: string | null
  selected: boolean
  selectable: boolean
  targetPaths: string[]
  changes: SubtitleMove[]
  errors: string[]
}

export interface SubtitleGroup {
  dir: string
  folderLanguage: string
  rows: SubtitleRow[]
}

export interface SubtitleCollisionFolder {
  dir: string
  folder: string
  suggested: string
  existingPaths: string[]
  moves: SubtitleMove[]
  errors: string[]
}

export interface SubtitlePlan {
  videos: VideoCandidate[]
  groups: SubtitleGroup[]
  rows: SubtitleRow[]
  changes: SubtitleMove[]
  asideMoves: SubtitleMove[]
  collisionFolders: SubtitleCollisionFolder[]
  canApply: boolean
}

export interface SubtitleFormState {
  folderLanguages: Map<string, string>
  rowLanguageOverrides: Map<string, string>
  selected: Set<string>
  videoPicks: Map<string, number>
  asideFolders: Map<string, string>
}

export interface ResolveSubtitlePlanParams {
  files: TorrentFile[]
  selected: ReadonlySet<string>
  folderLanguages: ReadonlyMap<string, string>
  rowLanguageOverrides: ReadonlyMap<string, string>
  videoPicks: ReadonlyMap<string, number>
  asideFolders: ReadonlyMap<string, string>
}

interface PendingRow {
  row: SubtitleRow
  unit: SubtitleUnit
  video: VideoCandidate
  language: string
}

const joinPath = (...parts: string[]) => parts.filter(Boolean).join('/')

export const resolveSubtitlePlan = ({
  files,
  selected,
  folderLanguages,
  rowLanguageOverrides,
  videoPicks,
  asideFolders,
}: ResolveSubtitlePlanParams): SubtitlePlan => {
  const videos = getVideoCandidates(files)
  const videoByIndex = new Map(videos.map((video) => [video.index, video]))
  const units = collectMisplacedSubtitleUnits(files)
  const existingByLower = new Map(files.map((file) => [file.name.toLowerCase(), file]))
  const folderValues = new Map<string, string>()
  const rows: SubtitleRow[] = []
  const pending: PendingRow[] = []

  const getFolderValue = (dir: string) => {
    let value = folderValues.get(dir)

    if (value === undefined) {
      value = folderLanguages.has(dir)
        ? (folderLanguages.get(dir) as string)
        : (detectLanguageFromFolder(dir) ?? UNDETERMINED_LANGUAGE)
      folderValues.set(dir, value)
    }

    return value
  }

  for (const unit of units) {
    const folderValue = getFolderValue(unit.dir)
    const folderTag = folderValue.trim()
    const autoVideo = autoMatchVideo(unit, videos)
    const manual = videoPicks.has(unit.key)
    const errors: string[] = []
    let video: VideoCandidate | null = autoVideo
    let videoError: string | null = null

    if (manual) {
      const picked = videoByIndex.get(videoPicks.get(unit.key) as number)

      if (!picked) {
        video = null
        videoError = 'Unknown video'
      } else if (picked.dir === unit.dir) {
        video = null
        videoError = 'Video must be in a different folder'
      } else {
        video = picked
      }
    }

    const overrideRaw = rowLanguageOverrides.get(unit.key)
    const overrideTag = overrideRaw?.trim() ?? ''
    const language = overrideTag || folderTag
    const isSelected = selected.has(unit.key)

    if (isSelected) {
      if (videoError) {
        errors.push(videoError)
      } else if (!video) {
        errors.push('Choose a video')
      }

      const languageError = validateLanguage(language)
      if (languageError) {
        errors.push(languageError)
      }
    }

    const row: SubtitleRow = {
      key: unit.key,
      paths: unit.paths,
      indexes: unit.indexes,
      dir: unit.dir,
      stem: unit.stem,
      videoIndex: video?.index ?? null,
      videoPath: video?.path ?? null,
      autoVideoIndex: autoVideo?.index ?? null,
      manual,
      language,
      languageOverride: overrideRaw ?? null,
      selected: isSelected,
      selectable: video !== null,
      targetPaths: [],
      changes: [],
      errors,
    }

    rows.push(row)

    if (isSelected && video && errors.length === 0) {
      pending.push({ row, unit, video, language })
    }
  }

  const sortedPending = [...pending].sort(
    (a, b) => naturalCompare(a.unit.paths[0], b.unit.paths[0]) || naturalCompare(a.unit.key, b.unit.key),
  )
  const targetCounters = new Map<string, number>()

  for (const item of sortedPending) {
    const videoStem = splitFilePath(item.video.path).stem
    const targetKey = `${item.video.dir.toLowerCase()}\0${videoStem.toLowerCase()}\0${item.language.toLowerCase()}`
    const count = (targetCounters.get(targetKey) ?? 0) + 1
    targetCounters.set(targetKey, count)

    const suffix = count === 1 ? '' : `.${count}`
    const base = `${videoStem}.${item.language}${suffix}`
    const changes: SubtitleMove[] = item.unit.paths.map((path, index) => ({
      index: item.unit.indexes[index],
      oldPath: path,
      newPath: joinPath(item.video.dir, `${base}${splitFilePath(path).ext}`),
    }))

    item.row.targetPaths = changes.map((change) => change.newPath)
    item.row.changes = changes
  }

  const plannedSourceIndexes = new Set<number>()

  for (const row of rows) {
    if (row.selected && row.errors.length === 0) {
      for (const change of row.changes) {
        plannedSourceIndexes.add(change.index)
      }
    }
  }

  for (const row of rows) {
    if (!row.selected || row.errors.length > 0) {
      continue
    }

    const hasConflict = row.changes.some((change) => {
      const owner = existingByLower.get(change.newPath.toLowerCase())
      return owner !== undefined && owner.index !== change.index && plannedSourceIndexes.has(owner.index)
    })

    if (hasConflict) {
      row.errors.push('Target path conflicts with another planned move')
      row.changes = []
    }
  }

  const collisionsByDir = new Map<string, Map<number, TorrentFile>>()

  for (const row of rows) {
    if (!row.selected || row.errors.length > 0) {
      continue
    }

    for (const change of row.changes) {
      const owner = existingByLower.get(change.newPath.toLowerCase())

      if (!owner) {
        continue
      }

      const dir = getDir(change.newPath)
      const bucket = collisionsByDir.get(dir) ?? new Map<number, TorrentFile>()
      bucket.set(owner.index, owner)
      collisionsByDir.set(dir, bucket)
    }
  }

  const collisionFolders: SubtitleCollisionFolder[] = []

  for (const [dir, bucket] of [...collisionsByDir.entries()].sort(([a], [b]) => naturalCompare(a, b))) {
    const existingFiles = [...bucket.values()].sort((a, b) => naturalCompare(a.name, b.name))
    const [first] = existingFiles
    const suggested = detectLanguageFromFilename(first.name) ?? FALLBACK_ASIDE_FOLDER
    const folder = asideFolders.has(dir) ? (asideFolders.get(dir) as string) : suggested
    const folderError = validateFolderName(folder)
    const errors: string[] = folderError ? [folderError] : []
    const moves: SubtitleMove[] = []

    if (!folderError) {
      const folderName = folder.trim()
      const seen = new Set<string>()

      for (const existing of existingFiles) {
        const newPath = joinPath(dir, folderName, getBaseName(existing.name))
        const key = newPath.toLowerCase()

        if (existingByLower.has(key)) {
          errors.push(`Target path already exists: ${newPath}`)
          continue
        }

        if (seen.has(key)) {
          errors.push(`Duplicate target path: ${newPath}`)
          continue
        }

        seen.add(key)
        moves.push({ index: existing.index, oldPath: existing.name, newPath })
      }
    }

    collisionFolders.push({
      dir,
      folder,
      suggested,
      existingPaths: existingFiles.map((file) => file.name),
      moves,
      errors,
    })
  }

  const asideMoves = collisionFolders.flatMap((folder) => folder.moves)
  const changes = rows.flatMap((row) => (row.selected && row.errors.length === 0 ? row.changes : []))
  const groupsByDir = new Map<string, SubtitleRow[]>()

  for (const row of rows) {
    const groupRows = groupsByDir.get(row.dir) ?? []
    groupRows.push(row)
    groupsByDir.set(row.dir, groupRows)
  }

  const groups: SubtitleGroup[] = [...groupsByDir.entries()]
    .map(([dir, groupRows]) => ({ dir, folderLanguage: getFolderValue(dir), rows: groupRows }))
    .sort((a, b) => naturalCompare(a.dir, b.dir))

  const hasRowErrors = rows.some((row) => row.selected && row.errors.length > 0)
  const hasCollisionErrors = collisionFolders.some((folder) => folder.errors.length > 0)
  const canApply = changes.length > 0 && !hasRowErrors && !hasCollisionErrors

  return {
    videos,
    groups,
    rows,
    changes,
    asideMoves,
    collisionFolders,
    canApply,
  }
}

export const createSubtitleFormState = (files: TorrentFile[]): SubtitleFormState => {
  const videos = getVideoCandidates(files)
  const units = collectMisplacedSubtitleUnits(files)
  const folderLanguages = new Map<string, string>()
  const rowLanguageOverrides = new Map<string, string>()
  const selected = new Set<string>()

  for (const unit of units) {
    if (!folderLanguages.has(unit.dir)) {
      folderLanguages.set(unit.dir, detectLanguageFromFolder(unit.dir) ?? UNDETERMINED_LANGUAGE)
    }

    const language = detectLanguageFromFilename(unit.paths[0])
    if (language) {
      rowLanguageOverrides.set(unit.key, language)
    }

    if (autoMatchVideo(unit, videos)) {
      selected.add(unit.key)
    }
  }

  return {
    folderLanguages,
    rowLanguageOverrides,
    selected,
    videoPicks: new Map(),
    asideFolders: new Map(),
  }
}
